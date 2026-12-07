import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Input,
  PageContainer
} from '@tarojs/components';
import Taro, {
  pageScrollTo,
  useDidShow,
  usePageScroll,
  useReady,
  useRouter
} from '@tarojs/taro';
import dayjs from 'dayjs';
import {
  navigateTo,
  playSound,
  redirectTo,
  showActionSheet,
  showModal,
  showToast,
  switchTab,
  vibrate
} from '@/utils/taro';
import classnames from 'classnames';
import {
  REST_OPTIONS,
  cardioFieldsOf,
  hasSetIssue,
  paceTextOf,
  restSoundSrc,
  treadmillDistanceKm
} from '@/constants';
import { useSessionStore } from '@/store/useSessionStore';
import { usePlanStore } from '@/store/usePlanStore';
import { useProfileStore } from '@/store/useProfileStore';
import { exerciseMuscleTag, getExerciseById } from '@/store/useExerciseStore';
import type { ExerciseVariants, SessionExercise, WorkoutSet } from '@/types';
import SetRow from '@/components/SetRow';
import SessionActionDrawer from '@/components/SessionActionDrawer';
import ExerciseActionConfig from '@/components/ExerciseActionConfig';
import ExercisePicker, { type PickedExercise } from '@/components/ExercisePicker';
import ScrollLock from '@/components/ScrollLock';
import ActionSheet from '@/components/ActionSheet';
import SupersetPicker from '@/components/SupersetPicker';
import MuscleTag from '@/components/MuscleTag';
import EmptyState from '@/components/EmptyState';
import { type ExerciseHistoryRecord } from '@/components/ExerciseHistorySheet';
import {
  EXERCISE_HISTORY_COPY_EVENT,
  type ExerciseHistoryCopyPayload,
  hasCardio,
  isAssistExercise,
  isExerciseFinished,
  isSessionPaused,
  isTimedExercise,
  sessionCardioMin,
  sessionDoneSets,
  sessionDurationSec,
  supersetLetters,
  sessionTotalSets,
  sessionTotalWeight,
  sessionVolume,
  setLabels,
  planFromSession,
  variantFingerprint
} from '@/utils/workout';
import {
  barbellBarWeight,
  hasAddedLoad,
  isDumbbellExercise,
  reconcileVariants,
  variantBadges
} from '@/data/exerciseVariants';
import { formatClock, formatTimer, withAlpha } from '@/utils/format';
import { uid } from '@/utils/id';
import { usePageTheme } from '@/hooks/usePageTheme';
import { loadJSON, removeKey, saveJSON, STORAGE_KEYS } from '@/utils/storage';
import styles from './index.module.scss';

interface RestState {
  endAt: number;
  /** 本次间歇的总秒数（用于圆环进度与 ±30s 调节） */
  total: number;
}

/** 多久没操作页面就提醒一次（毫秒） */
const IDLE_ALERT_MS = 10 * 60 * 1000;

interface ExerciseSetSummary {
  label: string;
  detail: string;
  color: string;
}

/** 根据每组状态、问题和备注自动汇总动作结果 */
function summarizeExerciseSets(exercise: SessionExercise): ExerciseSetSummary | null {
  const done = exercise.sets.filter((set) => set.done);
  if (!done.length) return null;
  const half = Math.ceil(done.length / 2);
  const hard = done.filter((set) => set.effort === 'hard').length;
  const easy = done.filter((set) => set.effort === 'easy').length;
  const incomplete = done.filter((set) => set.effort === 'incomplete').length;
  const pain = done.some((set) => hasSetIssue(set.issues, 'pain'));
  const unstable = done.some((set) => hasSetIssue(set.issues, 'stability'));
  const targetWeak = done.some((set) => hasSetIssue(set.issues, 'target'));
  const light = done.filter((set) => hasSetIssue(set.issues, 'light')).length;
  const fatigue = done.filter((set) => hasSetIssue(set.issues, 'fatigue')).length;
  const recorded = done.filter(
    (set) => set.effort || set.issues?.length || set.note?.trim()
  ).length;
  const detail = `完成 ${done.length}/${exercise.sets.length} 组${
    recorded ? ` · ${recorded} 组有反馈` : ''
  }`;

  if (pain) return { label: '有不适', detail, color: '#f87171' };
  if (unstable) return { label: '稳定性需关注', detail, color: '#fbbf24' };
  if (targetWeak) return { label: '目标感偏弱', detail, color: '#fbbf24' };
  if (incomplete > 0) {
    return { label: '有未完成组', detail, color: '#94a3b8' };
  }
  if (hard >= half || fatigue >= half) {
    return { label: '强度偏高', detail, color: '#fb923c' };
  }
  if (easy >= half || light >= half) {
    return { label: '余力较多', detail, color: '#38bdf8' };
  }
  const hasState = done.some((set) => set.effort || set.issues?.length);
  return hasState
    ? { label: '完成稳定', detail, color: '#34d399' }
    : { label: '全部完成', detail, color: '#94a3b8' };
}

/** 改完某组后浮出的「应用到后续组」卡片 */
interface ApplyTip {
  exerciseKey: string;
  sourceId: string;
  targetIds: string[];
}

const SessionPage: React.FC = () => {
  const themeClass = usePageTheme();
  const active = useSessionStore((state) => state.active);
  const startSession = useSessionStore((state) => state.startSession);
  const finishActive = useSessionStore((state) => state.finishActive);
  const attachPlanToSession = useSessionStore((state) => state.attachPlanToSession);
  const addPlan = usePlanStore((state) => state.addPlan);
  const pauseActive = useSessionStore((state) => state.pauseActive);
  const resumeActive = useSessionStore((state) => state.resumeActive);
  const renameActive = useSessionStore((state) => state.renameActive);
  const patchActiveMeta = useSessionStore((state) => state.patchActiveMeta);
  const addExerciseToActive = useSessionStore((state) => state.addExerciseToActive);
  const removeExerciseFromActive = useSessionStore((state) => state.removeExerciseFromActive);
  const reorderExercisesInActive = useSessionStore((state) => state.reorderExercisesInActive);
  const replaceExerciseInActive = useSessionStore((state) => state.replaceExerciseInActive);
  const patchExerciseInActive = useSessionStore((state) => state.patchExerciseInActive);
  const setRestTimer = useSessionStore((state) => state.setRestTimer);
  const clearRestTimer = useSessionStore((state) => state.clearRestTimer);
  const storedRestTimer = useSessionStore((state) => state.restTimer);
  const groupSupersetInActive = useSessionStore((state) => state.groupSupersetInActive);
  const ungroupSupersetInActive = useSessionStore((state) => state.ungroupSupersetInActive);
  const addSetToActive = useSessionStore((state) => state.addSetToActive);
  const addDropSetToActive = useSessionStore((state) => state.addDropSetToActive);
  const removeSetFromActive = useSessionStore((state) => state.removeSetFromActive);
  const updateSetInActive = useSessionStore((state) => state.updateSetInActive);
  const toggleSetDone = useSessionStore((state) => state.toggleSetDone);
  const profile = useProfileStore((state) => state.profile);
  const updateProfile = useProfileStore((state) => state.updateProfile);

  const router = useRouter();
  /** 点「继续训练」进来才定位到在做的那组；刚开练第一次进来停在页面顶部 */
  const resumeOnEnter = router.params?.resume === '1';

  const [pickerVisible, setPickerVisible] = useState(false);
  /** 超级组弹层：训练中临时把几个动作合并成一组 */
  const [supersetOpen, setSupersetOpen] = useState(false);
  /** 正在打开「···」菜单的动作 key */
  const [moreKey, setMoreKey] = useState<string | null>(null);
  /** 排序模式：从「···」菜单点「移动」进入，进入后全部折叠、长按拖动 */
  const [moveMode, setMoveMode] = useState(false);
  /** 从哪个动作的「···」进来的，默认给这个动作标橙框做引导 */
  const [moveSeedKey, setMoveSeedKey] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragTarget, setDragTarget] = useState<number | null>(null);
  const [dragBlocks, setDragBlocks] = useState<
    { start: number; end: number; top: number; height: number; center: number }[] | null
  >(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStartRef = useRef<{ key: string; pageY: number } | null>(null);
  const dragStartPageY = useRef(0);
  const dragOffsetRef = useRef(0);
  const dragTargetRef = useRef<number | null>(null);
  const lastMoveYRef = useRef(0);
  /** 最近一次单动作复制前的完整快照 */
  const [copyUndo, setCopyUndo] = useState<{
    key: string;
    previous: SessionExercise;
    dateLabel: string;
  } | null>(null);
  const [rest, setRest] = useState<RestState | null>(null);
  const activeRest = rest ?? storedRestTimer;

  useEffect(() => {
    setRest(storedRestTimer);
  }, [storedRestTimer]);
  const [actionDrawerMinimized, setActionDrawerMinimized] = useState(true);
  /** 自定义左滑已经完成退场，PageContainer 不再重复播放横向动画 */
  const [feedbackContainerInstantClose, setFeedbackContainerInstantClose] =
    useState(false);
  const [feedbackContainerMounted, setFeedbackContainerMounted] = useState(false);
  const feedbackUnmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState(Date.now());
  /** 手动点开某个折叠动作时临时聚焦；为空则跟随自动推进 */
  const [focusKey, setFocusKey] = useState<string | null>(null);
  /** 最后一组 ACTION CHECK 待确认的组：保证动作重建后仍然展开 */
  const [pendingFeedbackSetId, setPendingFeedbackSetId] = useState<string | null>(null);
  /** 上一组反馈未处理时，用户继续点新组完成所触发的提示 */
  const [pendingFeedbackPrompt, setPendingFeedbackPrompt] = useState(false);
  /** 长时间没操作时弹出的提醒 */
  const [idleAlert, setIdleAlert] = useState(false);
  /** 改完某组后出现的「应用到后续组」卡片 */
  const [applyTip, setApplyTip] = useState<ApplyTip | null>(null);
  /** 最近一次编辑的组：等键盘收起后再把卡片亮出来 */
  const pendingEditRef = useRef<{ exerciseKey: string; setId: string } | null>(null);
  const keyboardOpenRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  /** 应用/撤销后让组行重新按 store 值渲染（SetRow 内部是非受控输入） */
  const [rowRevision, setRowRevision] = useState(0);
  /** 正在替换的动作 key（弹出动作选择器） */
  const [replaceKey, setReplaceKey] = useState<string | null>(null);
  /** 正在修改标签 / 器械名称的动作 key */
  const [variantEditKey, setVariantEditKey] = useState<string | null>(null);
  const [variantDraft, setVariantDraft] = useState<ExerciseVariants>({});
  const [equipmentDraft, setEquipmentDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  /** 变式标签展开状态：默认只显示一行，多的收成「+N」 */
  const [tagExpanded, setTagExpanded] = useState<Record<string, boolean>>({});
  /** 最近一次操作时间（触摸页面即刷新），用 ref 避免每秒重渲染 */
  const lastActiveAt = useRef(Date.now());
  /** 暂停中不计入「没操作」，用 ref 供定时器读取最新值 */
  const pausedRef = useRef(false);
  pausedRef.current = isSessionPaused(active);
  /** 点 √ 打开组反馈前的页面位置：结束或左滑后原样恢复 */
  const feedbackScrollTopRef = useRef(0);
  /** 打开反馈时的冻结位置，后续页面滚动或布局变化不得覆盖 */
  const feedbackReturnScrollTopRef = useRef(0);
  /** 结束训练跳转中：finishActive 会把 active 清空，期间不要闪「没有进行中训练」空态 */
  const finishingRef = useRef(false);

  const openFeedbackPage = (exerciseKey: string, setId: string) => {
    if (feedbackUnmountTimerRef.current) {
      clearTimeout(feedbackUnmountTimerRef.current);
      feedbackUnmountTimerRef.current = null;
    }
    // 反馈层挂载前读取当前页位置，确保拿到的是用户点击时的真实 scrollTop。
    Taro.createSelectorQuery()
      .selectViewport()
      .scrollOffset()
      .exec((result) => {
        const offset = result?.[0] as { scrollTop?: number } | undefined;
        feedbackReturnScrollTopRef.current =
          typeof offset?.scrollTop === 'number'
            ? offset.scrollTop
            : feedbackScrollTopRef.current;
        setFeedbackContainerMounted(true);
        setFocusKey(exerciseKey);
        setPendingFeedbackSetId(setId);
        setFeedbackContainerInstantClose(false);
        setActionDrawerMinimized(false);
      });
  };

  const scheduleFeedbackContainerUnmount = (afterClose?: () => void) => {
    if (feedbackUnmountTimerRef.current) {
      clearTimeout(feedbackUnmountTimerRef.current);
    }
    feedbackUnmountTimerRef.current = setTimeout(() => {
      feedbackUnmountTimerRef.current = null;
      afterClose?.();
      setFeedbackContainerMounted(false);
      // PageContainer 完成卸载后页面滚动容器才稳定，再原值恢复，避免读到旧容器。
      setTimeout(restoreFeedbackScroll, 80);
    }, 240);
  };

  useEffect(
    () => () => {
      if (feedbackUnmountTimerRef.current) {
        clearTimeout(feedbackUnmountTimerRef.current);
      }
    },
    []
  );

  const restoreFeedbackScroll = () => {
    setTimeout(() => {
      pageScrollTo({ scrollTop: feedbackReturnScrollTopRef.current, duration: 0 });
    }, 0);
  };

  /** 最小化、右滑、确认进入下一组统一从这里返回训练页 */
  const returnToTrainingPosition = (
    instantAnimation: boolean,
    afterClose?: () => void
  ) => {
    setFeedbackContainerInstantClose(instantAnimation);
    setActionDrawerMinimized(true);
    scheduleFeedbackContainerUnmount(afterClose);
  };

  usePageScroll(({ scrollTop }) => {
    feedbackScrollTopRef.current = scrollTop;
  });

  // 动作被删除或替换后，旧动作的撤回快照随即失效
  useEffect(() => {
    if (!copyUndo) return;
    const current = active?.exercises.find((item) => item.key === copyUndo.key);
    if (!current || current.exerciseId !== copyUndo.previous.exerciseId) setCopyUndo(null);
  }, [active?.exercises, copyUndo]);

  /** 键盘收起后，按最新一次编辑生成「应用到后续组」卡片 */
  const flushPendingEditRef = useRef<() => void>(() => {});
  flushPendingEditRef.current = () => {
    const pending = pendingEditRef.current;
    if (!pending) return;
    const exercise = activeRef.current?.exercises.find(
      (item) => item.key === pending.exerciseKey
    );
    if (!exercise) return;
    const index = exercise.sets.findIndex((item) => item.id === pending.setId);
    if (index < 0) return;
    const targets = exercise.sets.slice(index + 1).filter((item) => !item.done && !item.drop);
    if (!targets.length) {
      setApplyTip(null);
      return;
    }
    setApplyTip({
      exerciseKey: exercise.key,
      sourceId: pending.setId,
      targetIds: targets.map((item) => item.id)
    });
  };

  // 微信端：等键盘真正收起（高度回到 0）再显示卡片，避免输入时挡住视线
  useEffect(() => {
    if (typeof Taro.onKeyboardHeightChange !== 'function') return;
    const handler = (res: { height: number }) => {
      keyboardOpenRef.current = res.height > 0;
      if (res.height === 0) flushPendingEditRef.current();
    };
    Taro.onKeyboardHeightChange(handler);
    return () => {
      if (typeof Taro.offKeyboardHeightChange === 'function') {
        Taro.offKeyboardHeightChange(handler);
      }
    };
  }, []);

  // 秒级刷新，用于训练计时与休息倒计时；顺带检测长时间无操作
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      if (pausedRef.current) {
        // 已暂停：时间本来就不走，不需要提醒
        lastActiveAt.current = Date.now();
        return;
      }
      if (Date.now() - lastActiveAt.current >= IDLE_ALERT_MS) {
        // 先重置，避免每秒重复弹窗
        lastActiveAt.current = Date.now();
        setIdleAlert(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 回到训练页（首次进入 / 从主页切回）时，把持久化的组间歇续上：
  // endAt 是绝对时间戳，离开期间照常流逝，回来直接按 endAt - now 显示剩余
  useDidShow(() => {
    const timer = useSessionStore.getState().restTimer;
    const pendingSetId = loadJSON<string | null>(
      STORAGE_KEYS.pendingFeedbackSet,
      null
    );
    if (!timer) {
      setRest(null);
      setPendingFeedbackSetId(null);
      removeKey(STORAGE_KEYS.pendingFeedbackSet);
      return;
    }
    if (timer.endAt > Date.now()) {
      setRest(timer);
      if (pendingSetId) {
        setPendingFeedbackSetId(pendingSetId);
        setActionDrawerMinimized(true);
      }
    } else {
      // 离开期间已经到期：清掉残留，不重放结束提示音
      useSessionStore.getState().clearRestTimer();
      removeKey(STORAGE_KEYS.pendingFeedbackSet);
    }
  });

  /** 有任何触摸就视为「在操作」 */
  const markActive = () => {
    lastActiveAt.current = Date.now();
  };

  useEffect(() => {
    if (rest && now >= rest.endAt) {
      setRest(null);
      setActionDrawerMinimized(false);
      setPendingFeedbackSetId(null);
      removeKey(STORAGE_KEYS.pendingFeedbackSet);
      clearRestTimer();
      showToast({ title: '间歇结束 · 进入下一组', icon: 'none', duration: 2000 });
      if (focusKey) {
        setTimeout(
          () => pageScrollTo({ selector: `#ex-${focusKey}`, duration: 250 }),
          80
        );
      }
      // 按「我的 → 训练偏好」里的设置提醒（提示音 + 震动可分别配置）
      const sound = restSoundSrc(profile.restSoundId);
      if (sound) playSound(sound, profile.restVolume);
      if (profile.restVibrate) vibrate();
    }
  }, [now, rest, focusKey, profile.restSoundId, profile.restVibrate, profile.restVolume, clearRestTimer]);

  const doneSets = active ? sessionDoneSets(active) : 0;
  const totalSets = active ? sessionTotalSets(active) : 0;
  const volume = active ? sessionVolume(active) : 0;
  const progress = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;

  /** 计划预设：所有组的重量和（含还没做的组） */
  const planWeight = active
    ? active.exercises.reduce(
        (sum, item) => sum + item.sets.reduce((acc, set) => acc + Math.abs(set.weight), 0),
        0
      )
    : 0;
  const doneWeight = active ? sessionTotalWeight(active) : 0;
  /** 计划预设容量：所有组的 重量 × 次数（含还没做的组） */
  const planVolume = active
    ? active.exercises.reduce(
        (sum, item) =>
          sum +
          (isTimedExercise(item.exerciseId)
            ? 0
            : item.sets.reduce((acc, set) => acc + Math.abs(set.weight) * set.reps, 0)),
        0
      )
    : 0;
  const doneExercises = active ? active.exercises.filter(isExerciseFinished).length : 0;

  /** 「当天已完成 / 计划预设」：计划过千就换成 t，三格才放得下 */
  const pairOf = (done: number, plan: number) => {
    if (plan >= 1000) {
      const one = (value: number) => String(Math.round(value / 100) / 10);
      return { done: one(done), plan: one(plan), unit: 't' };
    }
    return { done: String(Math.round(done)), plan: String(Math.round(plan)), unit: 'kg' };
  };
  const weightPair = pairOf(doneWeight, planWeight);
  const volumePair = pairOf(volume, planVolume);

  /** 当前正在做的动作：优先保留手动聚焦；否则取第一个还没做完的动作 */
  const currentKey = useMemo(() => {
    const list = active?.exercises ?? [];
    if (!list.length) return '';
    if (focusKey && list.some((item) => item.key === focusKey)) return focusKey;
    const index = list.findIndex((item) => !isExerciseFinished(item));
    return index === -1 ? list[list.length - 1].key : list[index].key;
  }, [active, focusKey]);

  /**
   * 进入训练页：
   * - 刚开练（第一次进来）停在页面顶部，先看计划头图和整体
   * - 点「继续训练」才滚动到「最近要完成的那个动作」
   */
  useReady(() => {
    if (!resumeOnEnter || !currentKey) return;
    setTimeout(() => pageScrollTo({ selector: `#ex-${currentKey}`, duration: 250 }), 200);
  });

  /** 超级组编号 → A/B/C…（按动作顺序） */
  const supersetMap = useMemo(
    () => supersetLetters(active?.exercises ?? []),
    [active?.exercises]
  );

  /** 当前页面级反馈抽屉对应的动作与组 */
  const feedbackTarget = useMemo(() => {
    if (!active || !pendingFeedbackSetId) return null;
    for (const exercise of active.exercises) {
      const setIndex = exercise.sets.findIndex((item) => item.id === pendingFeedbackSetId);
      if (setIndex < 0) continue;
      return {
        exercise,
        set: exercise.sets[setIndex],
        isLastSet: setIndex === exercise.sets.length - 1
      };
    }
    return null;
  }, [active, pendingFeedbackSetId]);

  useEffect(() => {
    if (!pendingFeedbackSetId && pendingFeedbackPrompt) {
      setPendingFeedbackPrompt(false);
    }
  }, [pendingFeedbackPrompt, pendingFeedbackSetId]);

  /** 打开历史日训页：名字 + 标签 + 器械名必须完全一致才进同一份历史 */
  const openHistory = (exercise: SessionExercise) => {
    const vk = variantFingerprint(exercise.variants) || '-';
    const eq = exercise.equipmentName?.trim()
      ? encodeURIComponent(exercise.equipmentName.trim())
      : '-';
    navigateTo({
      url: `/subpackages/misc/exercise-detail/index?id=${exercise.exerciseId}&vk=${encodeURIComponent(vk)}&eq=${eq}&from=session&target=${encodeURIComponent(exercise.key)}&count=${exercise.sets.length}`
    });
  };

  /** 动作记录完成后，直接展开下一项，不再要求手动结算动作 */
  const goToNextExercise = (exerciseKey: string) => {
    const list = active?.exercises ?? [];
    const index = list.findIndex((item) => item.key === exerciseKey);
    const next = index >= 0 ? list[index + 1] : undefined;
    setFocusKey(next?.key ?? null);
    if (next) {
      setTimeout(() => pageScrollTo({ selector: `#ex-${next.key}`, duration: 250 }), 60);
    }
  };

  /** 结束编辑：键盘已收起就立刻亮出卡片（H5 没有键盘高度事件，走这里） */
  const handleEditEnd = () => {
    if (keyboardOpenRef.current) return;
    flushPendingEditRef.current();
  };

  /** 改了某组的重量/次数：先记住这一组，等键盘收起再显示卡片 */
  const handleSetPatch = (
    exercise: SessionExercise,
    set: WorkoutSet,
    patch: Partial<WorkoutSet>
  ) => {
    updateSetInActive(exercise.key, set.id, patch);
    if (!('weight' in patch) && !('reps' in patch) && !('addedWeight' in patch)) return;
    pendingEditRef.current = { exerciseKey: exercise.key, setId: set.id };
    if (applyTip) setApplyTip(null);
  };

  /** 关掉卡片，同时忘掉待展示的那一组 */
  const clearApplyTip = () => {
    pendingEditRef.current = null;
    setApplyTip(null);
  };

  /** 沿用单个动作的历史内容：只改当前动作，其他动作保持原样 */
  const applyExerciseHistory = (targetKey: string, record: ExerciseHistoryRecord) => {
    const exercise = activeRef.current?.exercises.find((item) => item.key === targetKey);
    if (!exercise) return;
    const previous: SessionExercise = {
      ...exercise,
      variants: exercise.variants ? { ...exercise.variants } : undefined,
      sets: exercise.sets.map((set) => ({ ...set }))
    };
    const source = record.exercise;
    const sets: WorkoutSet[] = source.sets.map((set) => ({
      id: uid('set'),
      weight: set.weight,
      addedWeight: set.addedWeight,
      reps: set.reps,
      drop: set.drop,
      done: false
    }));
    setCopyUndo({
      key: exercise.key,
      previous,
      dateLabel: dayjs(record.session.startedAt).format('M月D日')
    });
    patchExerciseInActive(exercise.key, {
      sets,
      targetSets: sets.length,
      restSeconds: source.restSeconds,
      variants: source.variants ? { ...source.variants } : undefined,
      equipmentName: source.equipmentName,
      feel: undefined,
      feelNote: undefined
    });
    clearApplyTip();
    setRowRevision((value) => value + 1);
    setFocusKey(exercise.key);
  };

  // 历史详情页返回前会发来所选记录；处理函数通过 activeRef 读取最新训练
  useEffect(() => {
    const handleDetailCopy = (payload: ExerciseHistoryCopyPayload) => {
      if (payload.target === 'session') applyExerciseHistory(payload.targetKey, payload.record);
    };
    Taro.eventCenter.on(EXERCISE_HISTORY_COPY_EVENT, handleDetailCopy);
    return () => {
      Taro.eventCenter.off(EXERCISE_HISTORY_COPY_EVENT, handleDetailCopy);
    };
  }, []);

  const undoExerciseHistory = () => {
    if (!copyUndo) return;
    const snapshot = copyUndo;
    patchExerciseInActive(snapshot.key, {
      ...snapshot.previous,
      variants: snapshot.previous.variants ? { ...snapshot.previous.variants } : undefined,
      equipmentName: snapshot.previous.equipmentName,
      feel: snapshot.previous.feel,
      feelNote: snapshot.previous.feelNote,
      sets: snapshot.previous.sets.map((set) => ({ ...set }))
    });
    setCopyUndo(null);
    clearApplyTip();
    setRowRevision((value) => value + 1);
  };

  // 卡片出现后 3 秒自动隐藏（等同点了 ✕，不改任何数据）
  useEffect(() => {
    if (!applyTip) return;
    const timer = setTimeout(clearApplyTip, 3000);
    return () => clearTimeout(timer);
  }, [applyTip]);

  /** 把本组重量 + 次数同步到后续未完成、非递减的组 */
  const applyToFollowing = () => {
    if (!applyTip) return;
    const exercise = active?.exercises.find((item) => item.key === applyTip.exerciseKey);
    const source = exercise?.sets.find((item) => item.id === applyTip.sourceId);
    const count = applyTip.targetIds.length;
    if (!exercise || !source) {
      clearApplyTip();
      return;
    }
    applyTip.targetIds.forEach((id) => {
      updateSetInActive(exercise.key, id, {
        weight: source.weight,
        reps: source.reps,
        addedWeight: source.addedWeight
      });
    });
    setRowRevision((value) => value + 1);
    clearApplyTip();
    showToast({ title: `已同步 ${count} 组`, icon: 'none' });
  };

  /** 正在替换的动作：选择器默认定位到同部位，并把相近动作排前面 */
  const replaceExercise = active?.exercises.find((item) => item.key === replaceKey) ?? null;
  const replaceInfo = replaceExercise ? getExerciseById(replaceExercise.exerciseId) : undefined;

  /** 正在打开「···」菜单的动作 */
  const moreExercise = active?.exercises.find((item) => item.key === moreKey) ?? null;
  const moreIsCardio = moreExercise
    ? getExerciseById(moreExercise.exerciseId)?.muscle === 'cardio'
    : false;
  const moreItems = moreExercise
    ? [
        ...(moreIsCardio
          ? []
          : [
              profile.feelNotePromptEnabled
                ? '关闭组后反馈'
                : '开启组后反馈'
            ]),
        // 有氧动作不设组间休息，也没有递减组
        ...(moreIsCardio
          ? ['替换动作', '移动']
          : ['替换动作', '移动', '设置组间休息', '添加递减组']),
        ...(moreExercise.supersetId ? ['解散超级组'] : []),
        '删除动作'
      ]
    : [];

  /** 正在改标签的动作（点动作名或标签打开底部弹层） */
  const variantEditExercise =
    active?.exercises.find((item) => item.key === variantEditKey) ?? null;
  const variantEditInfo = variantEditExercise
    ? getExerciseById(variantEditExercise.exerciseId)
    : undefined;
  const variantEditName = variantEditInfo ? variantEditInfo.name : '';
  const openVariantEditor = (exercise: SessionExercise) => {
    const name = getExerciseById(exercise.exerciseId)?.name ?? '';
    setVariantEditKey(exercise.key);
    setVariantDraft(reconcileVariants(name, { ...(exercise.variants ?? {}) }));
    setEquipmentDraft(exercise.equipmentName ?? '');
    setNoteDraft(exercise.note ?? '');
  };

  const saveVariantEditor = () => {
    if (!variantEditExercise) return;
    patchExerciseInActive(variantEditExercise.key, {
      variants: reconcileVariants(variantEditName, variantDraft),
      equipmentName: equipmentDraft.trim() || undefined,
      note: noteDraft.trim() || undefined
    });
    setVariantEditKey(null);
  };

  const startRest = (seconds: number) => {
    if (!profile.restEnabled || !seconds) return;
    const endAt = Date.now() + seconds * 1000;
    setActionDrawerMinimized(false);
    setRest({ endAt, total: seconds });
    setRestTimer({ endAt, total: seconds });
  };

  /** ACTION CHECK 确认后收起反馈，进入组间歇并推进到下一组/动作 */
  const confirmSetFeedback = (
    exerciseKey: string,
    setId: string,
    isLastSet: boolean
  ) => {
    if (isLastSet) {
      returnToTrainingPosition(false, () => {
        setPendingFeedbackSetId((current) => (current === setId ? null : current));
        setRest(null);
        removeKey(STORAGE_KEYS.pendingFeedbackSet);
        clearRestTimer();
      });
      return;
    }
    setFocusKey(exerciseKey);
    if (rest) {
      showToast({ title: '反馈已保存 · 进入下一组', icon: 'none', duration: 1600 });
    }
    returnToTrainingPosition(false, () => {
      setPendingFeedbackSetId((current) => (current === setId ? null : current));
      setRest(null);
      removeKey(STORAGE_KEYS.pendingFeedbackSet);
      clearRestTimer();
    });
  };

  /** 结束间歇计时（手动完成 / 跳过时不再提醒） */
  const finishRest = () => {
    setRest(null);
    setActionDrawerMinimized(false);
    clearRestTimer();
  };

  /** 调节间歇时长：±30 秒；减到 0 以内直接结束 */
  const adjustRest = (delta: number) => {
    if (!activeRest) return;
    const endAt = activeRest.endAt + delta * 1000;
    if (endAt <= Date.now()) {
      finishRest();
      return;
    }
    const total = Math.max(5, activeRest.total + delta);
    setRest({ endAt, total });
    setRestTimer({ endAt, total });
  };

  /** 间歇剩余秒数 */
  const restRemaining = activeRest
    ? Math.max(0, Math.ceil((activeRest.endAt - now) / 1000))
    : 0;

  const handleToggleSet = (
    exerciseKey: string,
    setId: string,
    wasDone: boolean,
    restSeconds: number
  ) => {
    const list = active?.exercises ?? [];
    const exercise = list.find((item) => item.key === exerciseKey);
    if (
      !wasDone &&
      pendingFeedbackSetId &&
      pendingFeedbackSetId !== setId &&
      feedbackTarget
    ) {
      setPendingFeedbackPrompt(true);
      return;
    }
    const shouldOpenFeedback = !wasDone && profile.feelNotePromptEnabled;
    if (shouldOpenFeedback) {
      saveJSON(STORAGE_KEYS.pendingFeedbackSet, setId);
      setPendingFeedbackSetId(setId);
      setActionDrawerMinimized(true);
    } else if (wasDone) {
      setPendingFeedbackSetId((current) => (current === setId ? null : current));
      removeKey(STORAGE_KEYS.pendingFeedbackSet);
    }
    // 先固定当前动作，再写入完成状态。Zustand 更新会立即触发外部渲染，
    // 如果顺序反过来，动作可能先自动收起，当前组的反馈状态随之丢失。
    setFocusKey(shouldOpenFeedback ? exerciseKey : null);
    toggleSetDone(exerciseKey, setId);
    if (wasDone) {
      return;
    }
    // 超级组：轮内动作连着做，本轮最后一个动作做完才休息
    const members = exercise?.supersetId
      ? list.filter((item) => item.supersetId === exercise.supersetId)
      : [];
    if (exercise && members.length > 1) {
      const setIndex = exercise.sets.findIndex((set) => set.id === setId);
      // 轮数按组内最少组数算：多出来的组按普通组单独做
      const rounds = Math.min(...members.map((item) => item.sets.length));
      if (setIndex >= 0 && setIndex < rounds) {
        const pending = members.filter(
          (item) =>
            item.key !== exerciseKey && item.sets[setIndex] && !item.sets[setIndex].done
        );
        if (pending.length) {
          // 本轮还没做完：直接推进到下一个动作，不计时
          setFocusKey(pending[0].key);
          if (shouldOpenFeedback) openFeedbackPage(exerciseKey, setId);
          return;
        }
        const moreWork = members.some((item) => item.sets.some((set) => !set.done));
        if (moreWork) {
          startRest(members[members.length - 1].restSeconds);
        }
        if (shouldOpenFeedback) openFeedbackPage(exerciseKey, setId);
        return;
      }
    }
    // 组间歇只作用于「单个动作内部」：该动作还有没做完的组才计时；
    // 最后一组做完就结束，换下一个动作的间隙不计时
    const hasRemaining = !!exercise?.sets.some((set) => set.id !== setId && !set.done);
    if (hasRemaining) startRest(restSeconds);
    if (shouldOpenFeedback) openFeedbackPage(exerciseKey, setId);
  };

  /** 点某一组的 ✕：还有别的组就删这一组，只剩这一组时等同于把该动作移出本次训练 */
  const handleSetRemove = (exerciseKey: string, setId: string, exerciseName: string) => {
    const exercise = active?.exercises.find((item) => item.key === exerciseKey);
    if (!exercise) return;
    if (exercise.sets.length > 1) {
      removeSetFromActive(exerciseKey, setId);
      return;
    }
    showModal({
      title: '删除动作',
      content: `确定把「${exerciseName}」从本次训练中移除吗？`,
      confirmColor: '#f8736a',
      success: (res) => {
        if (res.confirm) removeExerciseFromActive(exerciseKey);
      }
    });
  };

  const handleAddExercises = (items: PickedExercise[]) => {
    items.forEach(({ exerciseId, variants, equipmentName }) =>
      addExerciseToActive(exerciseId, 3, profile.defaultRest || 90, variants, equipmentName)
    );
    // 只关掉选择器：页面停留在点「添加动作」之前的位置，不跳到新动作
    setPickerVisible(false);
  };

  const selectRestForExercise = (key: string, current: number) => {
    const itemList = REST_OPTIONS.map((item) => `${item} 秒${item === current ? '（当前）' : ''}`);
    showActionSheet({
      itemList,
      success: (res) => {
        const seconds = REST_OPTIONS[res.tapIndex];
        patchExerciseInActive(key, { restSeconds: seconds });
        showToast({ title: `组间休息 ${seconds} 秒`, icon: 'none' });
      }
    });
  };

  /** 打开某个动作的「···」菜单（自己画，动作多了原生菜单会弹不出来） */
  const openExerciseMore = (key: string) => {
    setMoreKey(key);
  };

  /** 「···」菜单里点了某一项 */
  const runExerciseMore = (action: string) => {
    if (!moreExercise) return;
    const key = moreExercise.key;
    const name = getExerciseById(moreExercise.exerciseId)?.name ?? '该动作';
    if (action === '开启组后反馈' || action === '关闭组后反馈') {
      const next = !profile.feelNotePromptEnabled;
      updateProfile({ feelNotePromptEnabled: next });
      showToast({
        title: next ? '组后反馈已开启' : '组后反馈已关闭',
        icon: 'none'
      });
      return;
    }
    if (action === '替换动作') {
      setReplaceKey(key);
      return;
    }
    if (action === '移动') {
      enterMoveMode(key);
      return;
    }
    if (action === '设置组间休息') {
      selectRestForExercise(key, moreExercise.restSeconds);
      return;
    }
    if (action === '添加递减组') {
      addDropSetToActive(key);
      return;
    }
    if (action === '解散超级组') {
      ungroupSupersetInActive(key);
      showToast({ title: '已解散超级组', icon: 'none' });
      return;
    }
    showModal({
      title: '删除动作',
      content: `确定删除「${name}」吗？`,
      confirmColor: '#f8736a',
      success: (modalRes) => {
        if (modalRes.confirm) removeExerciseFromActive(key);
      }
    });
  };

  /** 长按多久进入拖动 */
  const LONG_PRESS_MS = 230;

  /** 取触点纵向页面坐标：拖动时页面可以自然滚动，用 pageY 才能让卡片始终贴手 */
  const touchPageY = (event: any): number | null => {
    const touch = event?.touches?.[0] ?? event?.changedTouches?.[0];
    if (!touch) return null;
    if (typeof touch.pageY === 'number') return touch.pageY;
    if (typeof touch.clientY === 'number') return touch.clientY;
    return null;
  };

  /** 按超级组切块：同 supersetId 且连续的动作算一块，拖动时整块走 */
  const buildDragBlocks = () => {
    const list = active?.exercises ?? [];
    const blocks: { start: number; end: number }[] = [];
    list.forEach((item, index) => {
      const last = blocks[blocks.length - 1];
      if (item.supersetId && last && list[last.start].supersetId === item.supersetId) {
        last.end = index;
        return;
      }
      blocks.push({ start: index, end: index });
    });
    return blocks;
  };

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  useEffect(() => () => clearLongPress(), []);

  /** 进入拖动：排序模式下卡片已全部折叠，直接量各块位置 */
  const startDrag = (key: string, pageY: number) => {
    const list = active?.exercises ?? [];
    const blocks = buildDragBlocks();
    const keyIndex = list.findIndex((item) => item.key === key);
    const from = blocks.findIndex((block) => keyIndex >= block.start && keyIndex <= block.end);
    if (from < 0) return;
    const query = Taro.createSelectorQuery();
    query.selectViewport().scrollOffset();
    list.forEach((item) => query.select(`#ex-${item.key}`).boundingClientRect());
    query.exec((res) => {
      const scrollTop = (res?.[0] as any)?.scrollTop ?? 0;
      const rects = ((res ?? []) as any[]).slice(1);
      if (rects.length !== list.length || rects.some((rect) => !rect)) return;
      const measured = blocks.map((block) => {
        const top = rects[block.start].top + scrollTop;
        const bottom = rects[block.end].bottom + scrollTop;
        return { ...block, top, height: bottom - top, center: (top + bottom) / 2 };
      });
      setDragBlocks(measured);
      setDragKey(key);
      setDragFrom(from);
      setDragTarget(from);
      setDragOffset(0);
      dragStartPageY.current = pageY;
      dragOffsetRef.current = 0;
      dragTargetRef.current = from;
      lastMoveYRef.current = pageY;
      vibrate();
    });
  };

  const handleDragTouchStart = (exercise: SessionExercise, event: any) => {
    if (!moveMode || dragKey || (active?.exercises.length ?? 0) < 2) return;
    const pageY = touchPageY(event);
    if (pageY === null) return;
    clearLongPress();
    pressStartRef.current = { key: exercise.key, pageY };
    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = null;
      const press = pressStartRef.current;
      if (!press || press.key !== exercise.key) return;
      startDrag(exercise.key, press.pageY);
    }, LONG_PRESS_MS);
  };

  /** 根据手指位置更新拖动位移与目标位置（state 只用于渲染，判定用 ref，避免收起时读到旧值） */
  const applyDragMove = (pageY: number) => {
    if (!dragBlocks || dragFrom === null) return;
    const delta = pageY - dragStartPageY.current;
    dragOffsetRef.current = delta;
    const draggedCenter = dragBlocks[dragFrom].center + delta;
    let target = 0;
    dragBlocks.forEach((block, index) => {
      if (index !== dragFrom && block.center < draggedCenter) target += 1;
    });
    if (target !== dragTargetRef.current) {
      dragTargetRef.current = target;
      setDragTarget(target);
      // 每跨过一个位置给一次轻震动，手感更明确
      if (target !== dragFrom) vibrate();
    }
    setDragOffset(delta);
  };

  const handleDragTouchMove = (event: any) => {
    const pageY = touchPageY(event);
    if (pageY === null) return;
    lastMoveYRef.current = pageY;
    if (!dragKey) {
      const press = pressStartRef.current;
      if (press && Math.abs(pageY - press.pageY) > 12) {
        clearLongPress();
        pressStartRef.current = null;
      }
      return;
    }
    applyDragMove(pageY);
  };

  const finishDrag = () => {
    clearLongPress();
    pressStartRef.current = null;
    // 松手前再按最后一次手指位置算一次，避免快速松手时目标位置还停在上一帧
    applyDragMove(lastMoveYRef.current);
    const from = dragFrom;
    const target = dragTargetRef.current;
    const list = active?.exercises ?? [];
    if (dragKey && dragBlocks && from !== null && target !== null && target !== from) {
      const blockKeys = dragBlocks.map((block) =>
        list.slice(block.start, block.end + 1).map((item) => item.key)
      );
      const [moved] = blockKeys.splice(from, 1);
      blockKeys.splice(target, 0, moved);
      reorderExercisesInActive(blockKeys.flat());
      vibrate();
    }
    setDragKey(null);
    setDragBlocks(null);
    setDragFrom(null);
    setDragTarget(null);
    setDragOffset(0);
    dragTargetRef.current = null;
  };

  const handleDragTouchEnd = () => {
    if (dragKey) {
      finishDrag();
      return;
    }
    clearLongPress();
    pressStartRef.current = null;
  };

  /** 进入排序模式：全部折叠、长按拖动；seedKey 是入口动作，默认标橙框引导 */
  const enterMoveMode = (seedKey: string) => {
    setMoreKey(null);
    setMoveSeedKey(seedKey);
    setMoveMode(true);
    vibrate();
  };

  const exitMoveMode = () => {
    const seedKey = moveSeedKey;
    setMoveMode(false);
    setMoveSeedKey(null);
    setDragKey(null);
    setDragBlocks(null);
    setDragFrom(null);
    setDragTarget(null);
    setDragOffset(0);
    dragTargetRef.current = null;
    // 排序完默认回到从哪个动作点进来的那一条，接着看它
    if (seedKey) {
      setFocusKey(seedKey);
      // 等折叠行换回完整卡片后再定位，避免量到旧的紧凑行
      setTimeout(() => pageScrollTo({ selector: `#ex-${seedKey}`, duration: 250 }), 120);
    }
  };

  /** 卡片在拖动/让位时的位移 */
  const cardDragStyle = (index: number): React.CSSProperties | undefined => {
    if (!dragKey || dragFrom === null || !dragBlocks) return undefined;
    const blockIndex = dragBlocks.findIndex((block) => index >= block.start && index <= block.end);
    if (blockIndex < 0) return undefined;
    const dragged = blockIndex === dragFrom;
    const moved = dragBlocks[dragFrom];
    const gaps = dragBlocks
      .slice(1)
      .map((block, i) => block.top - (dragBlocks[i].top + dragBlocks[i].height))
      .filter((gap) => gap > 0);
    const gap = gaps.length ? Math.min(...gaps) : 0;
    let offset = 0;
    if (dragged) {
      offset = dragOffset;
    } else if (dragTarget !== null) {
      if (dragFrom < dragTarget && blockIndex > dragFrom && blockIndex <= dragTarget) {
        offset = -(moved.height + gap);
      } else if (dragFrom > dragTarget && blockIndex >= dragTarget && blockIndex < dragFrom) {
        offset = moved.height + gap;
      }
    }
    if (!dragged && offset === 0) return undefined;
    return {
      // 被拖的行不加缩放，避免起身时“弹”一下；高亮由样式过渡淡入
      transform: `translate3d(0, ${offset}px, 0)`,
      transition: dragged ? 'none' : 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)',
      ...(dragged
        ? {
            position: 'relative' as const,
            zIndex: 30,
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.5)'
          }
        : {})
    };
  };

  /** 拖动中：按当前目标位置推算出松手后落在第几个动作 */
  const dragLandingIndex = (): number | null => {
    if (dragFrom === null || dragTarget === null || !dragBlocks) return null;
    const sizes = dragBlocks.map((block) => block.end - block.start + 1);
    const order = dragBlocks.map((_, index) => index);
    const [moved] = order.splice(dragFrom, 1);
    order.splice(dragTarget, 0, moved);
    const position = order.indexOf(dragFrom);
    let count = 0;
    for (let i = 0; i < position; i += 1) count += sizes[order[i]];
    return count + 1;
  };

  /** 有氧动作名（不是有氧动作就返回空串）：结束时用来判断要不要提醒补数据 */
  const cardioNameOf = (exerciseId: string) => {
    const info = getExerciseById(exerciseId);
    return info?.muscle === 'cardio' ? info.name : '';
  };

  const handleFinish = () => {
    if (!active) return;
    const doFinish = () => {
      showModal({
        title: '结束训练',
        content: '结束并保存这次训练记录？',
        confirmText: '确定结束',
        success: (res) => {
          if (!res.confirm) return;
          // 结束前先标记：finishActive 会同步把 active 清空，标记后渲染层不再回退到空态，避免闪屏
          finishingRef.current = true;
          const finished = finishActive();
          if (!finished) return;
          if (finished.planId) {
            // 计划训练：进训练报告页，看系统评价、可写自我评价
            redirectTo({
              url: `/subpackages/misc/session-result/index?id=${finished.id}`
            });
            return;
          }
          // 自由训练：按这次练的内容生成一个计划挂上去，同样落到计划详情
          if (!finished.exercises.length) {
            // 一个动作都没加：不留空计划，直接回首页
            switchTab({ url: '/pages/home/index' });
            return;
          }
          const plan = planFromSession(finished);
          addPlan(plan);
          attachPlanToSession(finished.id, plan.id);
          redirectTo({
            url: `/subpackages/misc/session-result/index?id=${finished.id}`
          });
        }
      });
    };

    // 有氧要自己填时长 / 距离：没填就在结束时提醒一下，补不补都行
    const missing = active.exercises.filter(
      (item) => cardioNameOf(item.exerciseId) && !item.sets.some((set) => (set.durationMin ?? 0) > 0)
    );
    if (!missing.length) {
      doFinish();
      return;
    }
    const first = missing[0];
    showModal({
      title: '有氧还没填数据',
      content: `「${missing
        .map((item) => cardioNameOf(item.exerciseId))
        .join('、')}」还差时长（距离选填），现在补一下？`,
      confirmText: '现在补',
      cancelText: '直接结束',
      success: (res) => {
        if (!res.confirm) {
          doFinish();
          return;
        }
        setFocusKey(first.key);
        setTimeout(() => pageScrollTo({ selector: `#ex-${first.key}`, duration: 300 }), 200);
      }
    });
  };


  if (!active) {
    // 结束训练的跳转瞬间：保持当前页面背景，不闪现「没有进行中的训练」空态
    if (finishingRef.current) {
      return <View className={classnames(styles.page, themeClass)} />;
    }
    return (
      <View className={classnames(styles.page, themeClass)}>
        <View className={styles.emptyWrap}>
          <EmptyState
            glyph="🏋️"
            title="当前没有进行中的训练"
            desc="点击下方按钮开始一次自由训练"
            actionText="开始训练"
            onAction={() => startSession()}
          />
        </View>
      </View>
    );
  }

  return (
    <View className={classnames(styles.page, themeClass)} onTouchStart={markActive}>
      {/* 任一浮层打开时锁住页面滚动，避免滑动遮罩/缝隙把底下的画布一起滚 */}
      <ScrollLock
        lock={
          pickerVisible ||
          !!replaceKey ||
          !!variantEditKey ||
          idleAlert ||
          supersetOpen ||
          !!moreKey ||
          moveMode ||
          !!pendingFeedbackSetId && !actionDrawerMinimized
        }
      />
      <View className={styles.summary}>
        <View className={styles.summaryTop}>
          <Input
            className={styles.nameInput}
            value={active.name}
            maxlength={20}
            onInput={(event) => renameActive(event.detail.value)}
          />
          <View
            className={classnames(
              styles.pauseBtn,
              isSessionPaused(active) && styles.pauseBtnActive
            )}
            onClick={() => {
              if (isSessionPaused(active)) {
                resumeActive();
                showToast({ title: '继续训练', icon: 'none' });
                return;
              }
              pauseActive();
              showToast({ title: '已暂停计时', icon: 'none' });
            }}
          >
            <Text className={styles.pauseBtnText}>
              {isSessionPaused(active) ? '继续' : '暂停'}
            </Text>
          </View>
        </View>
        <Text className={styles.summaryMeta}>
          {formatClock(active.startedAt)} 开始 · 已用时 {formatTimer(sessionDurationSec(active))}
        </Text>

        <View className={styles.progressTrack}>
          <View className={styles.progressFill} style={{ width: `${progress}%` }} />
        </View>

        <View className={styles.summaryStats}>
          {hasCardio(active) ? (
            <>
              <View className={styles.summaryStat}>
                <Text className={styles.summaryStatLabel}>总时长</Text>
                <Text className={styles.summaryStatValue}>
                  {sessionCardioMin(active)}
                  <Text className={styles.summaryStatUnit}>分钟</Text>
                </Text>
              </View>
              <View className={styles.summaryStat}>
                <Text className={styles.summaryStatLabel}>消耗热量</Text>
                <Input
                  className={styles.statInput}
                  type="number"
                  value={active.calories !== undefined ? String(active.calories) : ''}
                  placeholder="kcal"
                  placeholderStyle="color:#4a4a55"
                  onInput={(event) => {
                    const value = parseInt(event.detail.value, 10);
                    patchActiveMeta({
                      calories: Number.isFinite(value) && value > 0 ? value : undefined
                    });
                  }}
                />
              </View>
              <View className={styles.summaryStat}>
                <Text className={styles.summaryStatLabel}>平均心率</Text>
                <Input
                  className={styles.statInput}
                  type="number"
                  value={active.avgHeartRate !== undefined ? String(active.avgHeartRate) : ''}
                  placeholder="bpm"
                  placeholderStyle="color:#4a4a55"
                  onInput={(event) =>
                    patchActiveMeta({ avgHeartRate: parseInt(event.detail.value, 10) || 0 })
                  }
                />
              </View>
            </>
          ) : (
            <>
              <View className={styles.summaryStat}>
                <Text className={styles.summaryStatLabel}>总重量</Text>
                <Text className={styles.summaryStatValue}>
                  {weightPair.done}
                  <Text className={styles.summaryStatUnit}>
                    /{weightPair.plan}
                    {weightPair.unit}
                  </Text>
                </Text>
              </View>
              <View className={styles.summaryStat}>
                <Text className={styles.summaryStatLabel}>总组数</Text>
                <Text className={styles.summaryStatValue}>
                  {doneSets}
                  <Text className={styles.summaryStatUnit}>
                    /{totalSets}
                    组
                  </Text>
                </Text>
              </View>
              <View className={styles.summaryStat}>
                <Text className={styles.summaryStatLabel}>总动作数</Text>
                <Text className={styles.summaryStatValue}>
                  {doneExercises}
                  <Text className={styles.summaryStatUnit}>/{active.exercises.length}</Text>
                </Text>
              </View>
            </>
          )}
        </View>
      </View>

      {/* 动作区：训练中也能临时把几个动作合并成超级组（有氧不参与，只有两个以上力量动作才给入口） */}
      {active.exercises.filter((item) => getExerciseById(item.exerciseId)?.muscle !== 'cardio')
        .length >= 2 ? (
        <View className={styles.sectionHeader}>
          <Text className={styles.sectionTitle}>动作</Text>
          <View className={styles.supersetBtn} onClick={() => setSupersetOpen(true)}>
            <Text className={styles.supersetBtnText}>超级组</Text>
          </View>
        </View>
      ) : null}

      {active.exercises.length ? (
        active.exercises.map((exercise, index) => {
          const info = getExerciseById(exercise.exerciseId);
          const isCardio = info?.muscle === 'cardio';
          /** 有氧动作名：决定要显示哪些附加字段（配速 / 坡度 / 阻力） */
          const cardioName = info?.name ?? '';
          // 当前正在进行的动作：展开 + 橙色边框；排序模式下全部折叠
          const isCurrent = exercise.key === currentKey && !moveMode;
          const doneCount = exercise.sets.filter((set) => set.done).length;
          const finished = isExerciseFinished(exercise);
          const autoSummary = finished ? summarizeExerciseSets(exercise) : null;
          const assist = isAssistExercise(exercise.exerciseId);
          const addedMode = hasAddedLoad(exercise.variants);
          const muscleTag = info ? exerciseMuscleTag(info, exercise.variants) : undefined;
          const badges = variantBadges(info ? info.name : '已下架', exercise.variants);
          /** 标签默认只露 3 个，多出来的收成「+N」，点一下展开 */
          const tagOpen = !!tagExpanded[exercise.key];
          const visibleBadges = tagOpen ? badges : badges.slice(0, 3);
          const overflowTags = badges.length - visibleBadges.length;
          /** 组编号：普通组 1、2；递减组 2-1 递减 / 2-2 递减 */
          const labels = setLabels(exercise.sets);
          // 杠铃类动作固定按「杆+总杠铃片」记重，杆重按杠铃 / 小直杠 区分
          const baseVariants = exercise.variants ?? {};
          const barbellLoad = barbellBarWeight(info ? info.name : '', baseVariants);
          // 哑铃类动作按单只哑铃记重
          const dumbbellLoad = isDumbbellExercise(info ? info.name : '', baseVariants);
          // 当前动作不显示摘要文案（下面就是组表头，避免卡片太挤）；其余显示进度
          const superset = exercise.supersetId ? supersetMap[exercise.supersetId] : '';
          // 折叠行展示自动汇总，右侧状态标签同步显示结果
          const progressText = isCardio
            ? '填时长 / 距离'
            : isCurrent
              ? ''
              : autoSummary?.detail ??
                `${doneCount ? '已完成' : '待完成'} ${doneCount}/${exercise.sets.length} 组`;
          // 排序模式：用轻量紧凑行代替完整动作卡，渲染更轻、拖动更跟手
          if (moveMode) {
            return (
              <View
                key={exercise.key}
                id={`ex-${exercise.key}`}
                className={classnames(
                  styles.sortRow,
                  moveSeedKey === exercise.key && !dragKey && styles.sortRowSeed,
                  dragKey === exercise.key && styles.sortRowDragging
                )}
                style={cardDragStyle(index)}
                onTouchStart={(event) => handleDragTouchStart(exercise, event)}
                onTouchMove={handleDragTouchMove}
                onTouchEnd={handleDragTouchEnd}
                onTouchCancel={handleDragTouchEnd}
              >
                <Text className={styles.sortGrip}>⠿</Text>
                <View className={styles.sortIndexWrap}>
                  <Text className={styles.sortIndex}>{index + 1}</Text>
                </View>
                <Text className={styles.sortName} numberOfLines={1}>
                  {exercise.supersetId ? `${superset} · ${info?.name ?? '动作'}` : info?.name ?? '动作'}
                </Text>
                <Text className={styles.sortMeta}>
                  {isCardio ? '有氧' : `${exercise.sets.length} 组`}
                </Text>
              </View>
            );
          }
          return (
            <View
              key={exercise.key}
              id={`ex-${exercise.key}`}
              className={classnames(
                styles.exerciseCard,
                isCurrent ? styles.exerciseCardActive : styles.exerciseCardCollapsed,
                dragKey === exercise.key && styles.exerciseCardDragging
              )}
              style={cardDragStyle(index)}
              onTouchStart={(event) => handleDragTouchStart(exercise, event)}
              onTouchMove={handleDragTouchMove}
              onTouchEnd={handleDragTouchEnd}
              onTouchCancel={handleDragTouchEnd}
              onClick={() => {
                // 排序模式 / 拖动中不响应展开
                if (moveMode || dragKey) return;
                // 收起状态：点卡片任意地方都能展开
                if (!isCurrent) setFocusKey(exercise.key);
              }}
            >
              <View
                className={styles.exerciseHeader}
                onClick={() => {
                  if (moveMode || dragKey) return;
                  // 点整行只负责展开，不打开标签编辑，避免误点；编辑只走动作名和标签
                  if (!isCurrent) setFocusKey(exercise.key);
                }}
              >
                <View className={styles.orderBadge}>
                  <Text className={styles.orderBadgeText}>{index + 1}</Text>
                </View>
                <View className={styles.exerciseTitleWrap}>
                  <View className={styles.exerciseNameRow}>
                    <Text
                      className={styles.exerciseName}
                      numberOfLines={2}
                      onClick={(event) => {
                        // 折叠状态：先展开这个动作的配置，不直接进标签编辑
                        if (!isCurrent) return;
                        event.stopPropagation();
                        openVariantEditor(exercise);
                      }}
                    >
                      {info ? info.name : '已下架'}
                      {exercise.note ?? ''}
                      {exercise.equipmentName ? `（${exercise.equipmentName}）` : ''}
                    </Text>
                  </View>
                  <View
                    className={styles.exerciseMeta}
                    onClick={(event) => {
                      // 折叠状态：先展开这个动作的配置，不直接进标签编辑
                      if (!isCurrent) return;
                      event.stopPropagation();
                      openVariantEditor(exercise);
                    }}
                  >
                    {badges.length ? (
                      <View className={styles.exerciseTags}>
                        {visibleBadges.map((badge) => (
                          <Text
                            key={badge.label}
                            className={
                              badge.locked ? styles.exerciseTagLocked : styles.exerciseTag
                            }
                          >
                            {badge.label}
                          </Text>
                        ))}
                        {overflowTags > 0 || tagOpen ? (
                          <Text
                            className={styles.exerciseTagMore}
                            onClick={(event) => {
                              event.stopPropagation();
                              setTagExpanded((prev) => ({
                                ...prev,
                                [exercise.key]: !tagOpen
                              }));
                            }}
                          >
                            {tagOpen ? '收起' : `+${overflowTags}`}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  {progressText ? (
                    <Text className={styles.exerciseMetaText}>{progressText}</Text>
                  ) : null}
                </View>
                {/* 右侧竖排：超级组 / 训练部位在最上面，和「···」右边缘对齐 */}
                <View className={styles.exerciseSide}>
                  {superset ? (
                    <Text className={styles.supersetTag}>超级组 {superset}</Text>
                  ) : null}
                  {muscleTag ? (
                    <MuscleTag
                      muscle={muscleTag.muscle}
                      label={muscleTag.label}
                      className={styles.exerciseSideTag}
                    />
                  ) : null}
                  {/* 完成状态：挂在训练部位下面，和计划详情 / 复盘的位置一致 */}
                  {autoSummary ? (
                    <View
                      className={styles.exerciseFeel}
                      style={{ backgroundColor: withAlpha(autoSummary.color, 0.16) }}
                    >
                      <View
                        className={styles.exerciseFeelDot}
                        style={{ backgroundColor: autoSummary.color }}
                      />
                      <Text
                        className={styles.exerciseFeelText}
                        style={{ color: autoSummary.color }}
                      >
                        {autoSummary.label}
                      </Text>
                    </View>
                  ) : null}
                  {/* 折叠状态也保留「···」：位置和展开时一致，挂在训练部位下面 */}
                  <View className={styles.exerciseActions}>
                    <View
                      className={styles.iconBtn}
                      onClick={(event) => {
                        event.stopPropagation();
                        openExerciseMore(exercise.key);
                      }}
                    >
                      <Text className={styles.iconBtnText}>···</Text>
                    </View>
                  </View>
                </View>
              </View>

              {copyUndo?.key === exercise.key ? (
                <View className={styles.copyAppliedBar} onClick={(event) => event.stopPropagation()}>
                  <Text className={styles.copyAppliedText} numberOfLines={1}>
                    ✓ 已沿用 {copyUndo.dateLabel} 的{info?.name ?? '动作'}安排
                  </Text>
                  <Text className={styles.copyUndo} onClick={undoExerciseHistory}>
                    撤回
                  </Text>
                </View>
              ) : null}

              {!isCurrent ? null : (
                <>
                  {isCardio ? (
                <>
                {exercise.sets.map((set) => {
                  const fields = cardioFieldsOf(cardioName);
                  const isTreadmill = cardioName === '跑步机';
                  const segmentField = fields.find((field) => field.kind === 'segment');
                  const numericFields = fields.filter(
                    (field) => field.kind === 'number' && field.key !== 'durationMin'
                  );
                  const rawOf = (key: string) =>
                    (set as unknown as Record<string, string | number | undefined>)[key];
                  /** 改任意字段：跑步机顺手把距离按速度 × 时长算出来 */
                  const patchSet = (patch: Partial<WorkoutSet>) => {
                    const merged = { ...set, ...patch };
                    const next: Partial<WorkoutSet> = { ...patch };
                    if (isTreadmill) {
                      next.distanceKm =
                        treadmillDistanceKm(merged.durationMin, merged.speedKmh) ?? undefined;
                    }
                    updateSetInActive(exercise.key, set.id, next);
                  };
                  const distance = isTreadmill
                    ? treadmillDistanceKm(set.durationMin, set.speedKmh) ?? null
                    : set.distanceKm ?? null;
                  const pace = paceTextOf(set.durationMin, distance ?? undefined);
                  return (
                    <View key={set.id} className={styles.cardioPanel}>
                      <View className={styles.cardioPanelHead}>
                        <Text className={styles.cardioPanelTitle}>有氧记录</Text>
                        <Text className={styles.cardioPanelHint}>
                          {set.durationMin ? `本次 ${set.durationMin} 分钟` : '练完填实际数据'}
                        </Text>
                      </View>

                      {segmentField ? (
                        <View className={styles.cardioMode}>
                          <Text className={styles.cardioModeLabel}>{segmentField.label}</Text>
                          <View className={styles.cardioModeTrack}>
                            {(segmentField.options ?? []).map((option) => {
                              const on = rawOf(segmentField.key) === option.value;
                              return (
                                <View
                                  key={option.value}
                                  className={classnames(
                                    styles.cardioModeItem,
                                    on && styles.cardioModeItemOn
                                  )}
                                  onClick={() =>
                                    patchSet({ [segmentField.key]: option.value } as Partial<WorkoutSet>)
                                  }
                                >
                                  <Text
                                    className={classnames(
                                      styles.cardioModeText,
                                      on && styles.cardioModeTextOn
                                    )}
                                  >
                                    {option.label}
                                  </Text>
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      ) : null}

                      {/* 时长是这一块的主指标：大号数字，配速跟在右边 */}
                      <View className={styles.cardioHero}>
                        <View className={styles.cardioHeroMain}>
                          <Text className={styles.cardioHeroLabel}>时长</Text>
                          <View className={styles.cardioHeroValueRow}>
                            <Input
                              className={styles.cardioHeroInput}
                              type="number"
                              value={set.durationMin ? String(set.durationMin) : ''}
                              placeholder="30"
                              placeholderStyle="color:#4a4a55"
                              onInput={(event) =>
                                patchSet({ durationMin: parseInt(event.detail.value, 10) || 0 })
                              }
                            />
                            <Text className={styles.cardioHeroUnit}>分钟</Text>
                          </View>
                        </View>
                        {pace ? (
                          <View className={styles.cardioHeroSide}>
                            <Text className={styles.cardioHeroSideValue}>
                              {pace.replace('/km', '')}
                            </Text>
                            <Text className={styles.cardioHeroSideLabel}>配速 /km</Text>
                          </View>
                        ) : null}
                      </View>

                      {numericFields.length || (isTreadmill && distance) ? (
                        <View className={styles.cardioGrid}>
                          {isTreadmill && distance ? (
                            <View className={styles.cardioTile}>
                              <Text className={styles.cardioTileLabel}>距离</Text>
                              <View className={styles.cardioTileValueRow}>
                                <Text className={styles.cardioTileStatic}>{distance}</Text>
                                <Text className={styles.cardioTileUnit}>公里</Text>
                              </View>
                            </View>
                          ) : null}
                          {numericFields.map((field) => {
                            const raw = rawOf(field.key);
                            return (
                              <View key={field.key} className={styles.cardioTile}>
                                <Text className={styles.cardioTileLabel}>{field.label}</Text>
                                <View className={styles.cardioTileValueRow}>
                                  <Input
                                    className={styles.cardioTileInput}
                                    type={field.decimal ? 'digit' : 'number'}
                                    value={raw !== undefined && raw !== 0 ? String(raw) : ''}
                                    placeholder={field.placeholder}
                                    placeholderStyle="color:#4a4a55"
                                    onInput={(event) => {
                                      const text = event.detail.value;
                                      const num = field.decimal
                                        ? parseFloat(text) || 0
                                        : parseInt(text, 10) || 0;
                                      patchSet({ [field.key]: num } as Partial<WorkoutSet>);
                                    }}
                                  />
                                  <Text className={styles.cardioTileUnit}>{field.unit}</Text>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
                <View className={styles.setActionRow}>
                  <View
                    className={styles.historyBtnWide}
                    onClick={() => openHistory(exercise)}
                  >
                    <Text className={styles.setActionText}>历史日训</Text>
                  </View>
                </View>
                </>
              ) : (
                <>
                  <View className={styles.setHead}>
                    <Text className={styles.headIndex}>组</Text>
                    <Text className={styles.headWeight}>
                      {barbellLoad
                        ? `重量（杆${barbellLoad}kg+总杠铃片）`
                        : dumbbellLoad
                          ? '重量（单只）'
                          : addedMode
                            ? profile.weight
                              ? `${profile.weight}+负重(kg)`
                              : '负重(kg)'
                            : '重量(kg)'}
                    </Text>
                    <Text className={styles.headTimes} />
                    <Text className={styles.headReps}>
                      {isTimedExercise(exercise.exerciseId) ? '秒数' : '次数'}
                    </Text>
                    <Text className={styles.headDone}>完成</Text>
                    <Text className={styles.headRemove} />
                  </View>

                  {exercise.sets.map((set, setIndex) => (
                    <View
                      id={`set-${set.id}`}
                      key={`${set.id}-${rowRevision}`}
                      className={styles.setRowWrap}
                    >
                      <SetRow
                        label={labels[setIndex]}
                        set={set}
                        assist={assist}
                        addedMode={addedMode}
                        timed={isTimedExercise(exercise.exerciseId)}
                        onPatch={(patch) => handleSetPatch(exercise, set, patch)}
                        onEditEnd={handleEditEnd}
                        onToggle={() =>
                          handleToggleSet(exercise.key, set.id, set.done, exercise.restSeconds)
                        }
                        onOpenFeedback={() => {
                          setFocusKey(exercise.key);
                          saveJSON(STORAGE_KEYS.pendingFeedbackSet, set.id);
                          setPendingFeedbackSetId(set.id);
                          setActionDrawerMinimized(true);
                          openFeedbackPage(exercise.key, set.id);
                        }}
                        onRemove={() =>
                          handleSetRemove(exercise.key, set.id, info ? info.name : '该动作')
                        }
                      />
                      {applyTip &&
                      applyTip.exerciseKey === exercise.key &&
                      applyTip.sourceId === set.id ? (
                        <View className={styles.applyCard}>
                          <Text className={styles.applyCardText}>
                            应用到后续 {applyTip.targetIds.length} 组
                          </Text>
                          <View className={styles.applyOk} onClick={applyToFollowing}>
                            <Text className={styles.applyOkText}>✓</Text>
                          </View>
                          <View className={styles.applyNo} onClick={clearApplyTip}>
                            <Text className={styles.applyNoText}>✕</Text>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ))}

                  <View className={styles.setActionRow}>
                    <View
                      className={styles.historyBtnWide}
                      onClick={() => openHistory(exercise)}
                    >
                      <Text className={styles.setActionText}>历史日训</Text>
                    </View>
                    <View className={styles.addSet} onClick={() => addSetToActive(exercise.key)}>
                      <Text className={styles.setActionText}>+ 添加一组</Text>
                    </View>
                  </View>
                </>
              )}

              {autoSummary ? (
                <View className={styles.actionSummary}>
                  <View className={styles.actionSummaryMain}>
                    <Text className={styles.actionSummaryKicker}>ACTION SUMMARY</Text>
                    <View className={styles.actionSummaryStateRow}>
                      <View
                        className={styles.actionSummaryDot}
                        style={{ backgroundColor: autoSummary.color }}
                      />
                      <Text
                        className={styles.actionSummaryState}
                        style={{ color: autoSummary.color }}
                      >
                        {autoSummary.label}
                      </Text>
                    </View>
                    <Text className={styles.actionSummaryDetail}>{autoSummary.detail}</Text>
                  </View>
                  {index < active.exercises.length - 1 ? (
                    <View
                      className={styles.actionSummaryNext}
                      onClick={(event) => {
                        event.stopPropagation();
                        goToNextExercise(exercise.key);
                      }}
                    >
                      <Text className={styles.actionSummaryNextText}>继续下一项</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
                </>
              )}
            </View>
          );
        })
      ) : (
        <View className={styles.emptyWrap}>
          <EmptyState
            glyph="💪"
            title="还没有添加动作"
            desc="点击下方「添加动作」开始记录吧"
          />
        </View>
      )}

      {feedbackTarget
        ? (() => {
            const drawer = (
              <SessionActionDrawer
                pageContainer={process.env.TARO_ENV === 'weapp'}
                exerciseName={
                  getExerciseById(feedbackTarget.exercise.exerciseId)?.name ?? '动作'
                }
                set={feedbackTarget.set}
                isLastSet={feedbackTarget.isLastSet}
                restActive={Boolean(activeRest)}
                restEnabled={profile.restEnabled}
                feedbackEnabled={profile.feelNotePromptEnabled}
                restRemaining={restRemaining}
                restTotal={activeRest?.total ?? 0}
                restEndAt={activeRest?.endAt ?? 0}
                onPatchSet={(patch) =>
                  updateSetInActive(
                    feedbackTarget.exercise.key,
                    feedbackTarget.set.id,
                    patch
                  )
                }
                onConfirmFeedback={() =>
                  confirmSetFeedback(
                    feedbackTarget.exercise.key,
                    feedbackTarget.set.id,
                    feedbackTarget.isLastSet
                  )
                }
                onAdjustRest={adjustRest}
                onToggleRestEnabled={() => {
                  const next = !profile.restEnabled;
                  updateProfile({ restEnabled: next });
                  if (!next) finishRest();
                }}
                onToggleFeedbackEnabled={() =>
                  updateProfile({
                    feelNotePromptEnabled: !profile.feelNotePromptEnabled
                  })
                }
                onMinimize={() => {
                  returnToTrainingPosition(false);
                }}
                onSwipeMinimize={() => {
                  returnToTrainingPosition(true);
                }}
              />
            );
            if (process.env.TARO_ENV !== 'weapp') {
              return actionDrawerMinimized ? null : drawer;
            }
            if (!feedbackContainerMounted) return null;
            return (
              <PageContainer
                show={!actionDrawerMinimized}
                duration={feedbackContainerInstantClose ? 0 : 220}
                position="right"
                overlay={false}
                zIndex={170}
                customStyle="width:100vw;height:100vh;background:transparent;"
                onBeforeLeave={() => {
                  setActionDrawerMinimized(true);
                  if (!feedbackUnmountTimerRef.current) {
                    scheduleFeedbackContainerUnmount();
                  }
                  restoreFeedbackScroll();
                }}
              >
                {drawer}
              </PageContainer>
            );
          })()
        : null}

      {activeRest && (!feedbackTarget || actionDrawerMinimized) ? (
        <View className={styles.restBar}>
          <View className={styles.restInfo}>
            <Text className={styles.restLabel}>组间歇</Text>
            <Text className={styles.restTime}>{formatTimer(restRemaining)}</Text>
          </View>
          {pendingFeedbackSetId ? (
            <View
              className={styles.restSkip}
              onClick={() => {
                if (feedbackTarget) {
                  openFeedbackPage(
                    feedbackTarget.exercise.key,
                    feedbackTarget.set.id
                  );
                }
              }}
            >
              <Text className={styles.restSkipText}>展开</Text>
            </View>
          ) : null}
          <View
            className={styles.restSkip}
            onClick={() => {
              setPendingFeedbackSetId(null);
              removeKey(STORAGE_KEYS.pendingFeedbackSet);
              finishRest();
            }}
          >
            <Text className={styles.restSkipText}>跳过</Text>
          </View>
        </View>
      ) : null}

      {pendingFeedbackPrompt && feedbackTarget ? (
        <View className={styles.feedbackGuardMask} catchMove>
          <View className={styles.feedbackGuardCard} catchMove>
            <View className={styles.feedbackGuardTop}>
              <View className={styles.feedbackGuardLive}>
                <View className={styles.feedbackGuardDot} />
                <Text>ACTION CHECK</Text>
              </View>
              <Text className={styles.feedbackGuardBadge}>未完成</Text>
            </View>

            <View className={styles.feedbackGuardHead}>
              <View className={styles.feedbackGuardIcon}>
                <Text>!</Text>
              </View>
              <View className={styles.feedbackGuardCopy}>
                <Text className={styles.feedbackGuardTitle}>上一组还没处理</Text>
                <Text className={styles.feedbackGuardDesc}>
                  先完成上一组反馈，再继续下一组训练。
                </Text>
              </View>
            </View>

            <View className={styles.feedbackGuardTimer}>
              <Text className={styles.feedbackGuardTimerLabel}>组间歇仍在计时</Text>
              <Text className={styles.feedbackGuardTimerValue}>
                {formatTimer(restRemaining)}
              </Text>
            </View>

            <View className={styles.feedbackGuardActions}>
              <View
                className={styles.feedbackGuardExpand}
                onClick={() => {
                  setPendingFeedbackPrompt(false);
                  openFeedbackPage(
                    feedbackTarget.exercise.key,
                    feedbackTarget.set.id
                  );
                }}
              >
                <Text className={styles.feedbackGuardExpandText}>展开</Text>
              </View>
              <View
                className={styles.feedbackGuardSkip}
                onClick={() => {
                  setPendingFeedbackPrompt(false);
                  setPendingFeedbackSetId(null);
                  removeKey(STORAGE_KEYS.pendingFeedbackSet);
                  finishRest();
                }}
              >
                <Text className={styles.feedbackGuardSkipText}>跳过</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* 排序模式下「添加动作 / 结束训练」用不上，整条底栏换成拖动提示 + 完成 */}
      <View className={classnames(styles.bottomBar, moveMode && styles.bottomBarMove)}>
        {moveMode ? (
          <>
            <View className={styles.moveBarInfo}>
              <View className={styles.moveBarIcon}>
                <Text className={styles.moveBarIconText}>⠿</Text>
              </View>
              <View className={styles.moveBarTextBox}>
                <Text className={styles.moveBarText}>
                  {dragKey ? `松手放到第 ${dragLandingIndex() ?? '—'} 位` : '按住动作上下拖动'}
                </Text>
                <Text className={styles.moveBarSub}>
                  {dragKey ? '继续拖动可调整位置' : '松手即保存，点「完成」退出'}
                </Text>
              </View>
            </View>
            <View className={styles.moveBarDone} onClick={exitMoveMode}>
              <Text className={styles.moveBarDoneText}>完成</Text>
            </View>
          </>
        ) : (
          <>
            <View className={classnames(styles.bottomBtn, styles.bottomBtnGhost)} onClick={() => setPickerVisible(true)}>
              <Text className={styles.bottomBtnTextGhost}>添加动作</Text>
            </View>
            <View className={classnames(styles.bottomBtn, styles.bottomBtnPrimary)} onClick={handleFinish}>
              <Text className={styles.bottomBtnTextPrimary}>结束训练</Text>
            </View>
          </>
        )}
      </View>

      <ExercisePicker
        visible={pickerVisible}
        title="添加动作"
        confirmText="添加"
        onClose={() => setPickerVisible(false)}
        onConfirm={handleAddExercises}
      />

      {/* 动作的「···」菜单 */}
      <ActionSheet
        visible={!!moreExercise}
        items={moreItems}
        danger="删除动作"
        onClose={() => setMoreKey(null)}
        onSelect={(action) => {
          setMoreKey(null);
          runExerciseMore(action);
        }}
      />

      {/* 超级组：训练中把几个动作合并成一组，按顺序连着做 */}
      <SupersetPicker
        visible={supersetOpen}
        exercises={active.exercises}
        onClose={() => setSupersetOpen(false)}
        onConfirm={(keys) => {
          groupSupersetInActive(keys);
          setSupersetOpen(false);
          showToast({ title: '已合并为超级组', icon: 'none' });
        }}
      />

      {/* 替换动作：没器械 / 身体不适时换一个（默认同部位 + 相近动作排前面，点一下即替换） */}
      <ExercisePicker
        visible={!!replaceKey}
        single
        title="替换动作"
        defaultMuscle={replaceInfo?.muscle ?? null}
        similarToId={replaceExercise?.exerciseId}
        onClose={() => setReplaceKey(null)}
        onConfirm={(items) => {
          const picked = items[0];
          if (replaceKey && picked) {
            replaceExerciseInActive(
              replaceKey,
              picked.exerciseId,
              picked.variants,
              picked.equipmentName
            );
          }
          setReplaceKey(null);
        }}
      />

      {/* 标签编辑器：与添加动作共用 ACTION CONFIG */}
      {variantEditExercise && variantEditInfo ? (
        <ExerciseActionConfig
          exerciseName={variantEditName}
          muscle={exerciseMuscleTag(variantEditInfo, variantDraft).muscle}
          equipment={variantEditInfo.equipment}
          variants={variantDraft}
          equipmentName={equipmentDraft}
          note={noteDraft}
          showNote
          onVariantsChange={setVariantDraft}
          onEquipmentNameChange={setEquipmentDraft}
          onNoteChange={setNoteDraft}
          onClose={() => setVariantEditKey(null)}
          onConfirm={saveVariantEditor}
        />
      ) : null}

      {/* 10 分钟没有任何操作：确认是否还在训练，避免忘了结束一直计时 */}
      {idleAlert ? (
        <View className={styles.idleMask}>
          <View className={styles.idleCard}>
            <Text className={styles.idleTitle}>还在训练吗？</Text>
            <Text className={styles.idleDesc}>
              已经 10 分钟没有操作了，训练计时还在走。如果是接电话、临时离开，可以继续；如果已经练完，建议现在结束并保存记录。
            </Text>
            <View className={styles.idleActions}>
              <View
                className={styles.idleGhost}
                onClick={() => {
                  markActive();
                  setIdleAlert(false);
                }}
              >
                <Text className={styles.idleGhostText}>继续训练</Text>
              </View>
              <View
                className={styles.idlePrimary}
                onClick={() => {
                  markActive();
                  setIdleAlert(false);
                  handleFinish();
                }}
              >
                <Text className={styles.idlePrimaryText}>结束训练</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
};

export default SessionPage;
