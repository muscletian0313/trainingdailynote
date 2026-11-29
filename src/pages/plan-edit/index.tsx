import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, Picker, Image, ScrollView, Textarea, Switch } from '@tarojs/components';
import Taro, { useRouter, pageScrollTo, useUnload } from '@tarojs/taro';
import dayjs from 'dayjs';
import { navigateTo, showActionSheet, showModal, showToast, switchTab, vibrate } from '@/utils/taro';
import classnames from 'classnames';
import type { CardioFieldKey, ExerciseVariants, MuscleGroup, Plan, PlanExercise, PlanSet, Session } from '@/types';
import {
  CARDIO_INTENSITY_OPTIONS,
  CARDIO_MIN_PRESETS,
  DEFAULT_CARDIO_MIN,
  DEFAULT_REPS,
  DEFAULT_WEIGHT,
  cardioFieldsOf,
  equipmentNamePlaceholder,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  paceTextOf,
  REST_OPTIONS,
  supportsEquipmentName,
  treadmillDistanceKm
} from '@/constants';
import { getPlanById, usePlanStore } from '@/store/usePlanStore';
import { useProfileStore } from '@/store/useProfileStore';
import { useSessionStore } from '@/store/useSessionStore';
import { exerciseMuscleTag, getExerciseById } from '@/store/useExerciseStore';
import {
  EXERCISE_HISTORY_COPY_EVENT,
  type ExerciseHistoryCopyPayload,
  DEFAULT_HOLD_SECONDS,
  sessionDisplayCalories,
  isAddedWeightExercise,
  isAssistExercise,
  isCardioPlan,
  isPlanFinished,
  isTimedExercise,
  planMuscleTags,
  planPrimaryMuscle,
  recentPerformances,
  sessionCardioMin,
  sessionTotalSets,
  sessionTotalWeight,
  setLabels,
  supersetLetters,
  variantFingerprint
} from '@/utils/workout';
import { estimateStartWeight } from '@/utils/strengthEstimate';
import { formatVolume } from '@/utils/format';
import { muscleImageOf } from '@/utils/muscleImage';
import { uid } from '@/utils/id';
import {
  barbellBarWeight,
  hasAddedLoad,
  isDumbbellExercise,
  lockedVariantsOf,
  reconcileVariants,
  variantBadges,
  variantGroupsOf,
  variantOptionsOf
} from '@/data/exerciseVariants';
import { clearPlanDraft, loadPlanDraft, savePlanDraft, type PlanDraft } from '@/utils/planDraft';
import { shareExercisesOf } from '@/utils/planShare';
import ScrollLock from '@/components/ScrollLock';
import ExercisePicker, { type PickedExercise } from '@/components/ExercisePicker';
import MuscleTag from '@/components/MuscleTag';
import ActionSheet from '@/components/ActionSheet';
import SupersetPicker from '@/components/SupersetPicker';
import { type ExerciseHistoryRecord } from '@/components/ExerciseHistorySheet';
import { usePageTheme } from '@/hooks/usePageTheme';
import styles from './index.module.scss';

const PLAN_MUSCLE_GROUPS = MUSCLE_GROUPS.filter((muscle) => muscle !== 'other');

const PLAN_MUSCLE_CODES: Record<MuscleGroup, string> = {
  chest: 'CHEST',
  back: 'BACK',
  legs: 'LEGS',
  shoulders: 'SHOULDERS',
  biceps: 'BICEPS',
  triceps: 'TRICEPS',
  core: 'CORE',
  cardio: 'CARDIO',
  fullbody: 'FULL BODY',
  other: 'OTHER'
};

const PLAN_MUSCLE_LABELS: Record<MuscleGroup, string> = {
  ...MUSCLE_LABELS,
  biceps: '肱二头',
  triceps: '肱三头'
};

interface MuscleTileProps {
  muscle: MuscleGroup;
  active: boolean;
  onClick: () => void;
}

const MuscleTile: React.FC<MuscleTileProps> = ({ muscle, active, onClick }) => (
  <View
    className={classnames(styles.muscleTile, active && styles.muscleTileActive)}
    onClick={onClick}
  >
    <Text className={styles.muscleTileCode}>{PLAN_MUSCLE_CODES[muscle]}</Text>
    <Text className={styles.muscleTileName}>{PLAN_MUSCLE_LABELS[muscle]}</Text>
    <View className={styles.muscleTileRing} />
  </View>
);

interface MuscleChipProps {
  muscle: MuscleGroup;
  active: boolean;
  /** 灰掉且不可点（主训已经选过的部位，次训里不能再选） */
  disabled?: boolean;
  onClick: () => void;
}

const MuscleChip: React.FC<MuscleChipProps> = ({
  muscle,
  active,
  disabled = false,
  onClick
}) => (
  <View
    className={classnames(
      styles.muscleChip,
      active && styles.muscleChipActive,
      disabled && styles.muscleChipDisabled
    )}
    onClick={disabled ? undefined : onClick}
  >
    <Text className={styles.muscleChipText}>
      {PLAN_MUSCLE_LABELS[muscle]}
      {active ? ' ✓' : ''}
    </Text>
  </View>
);

interface PlanSetRowProps {
  /** 组编号文案：普通组「2」，递减组「2-1 递减」 */
  label: string;
  set: PlanSet;
  /** 辅助类动作：重量记负数，输入框前面加「−」 */
  assist?: boolean;
  /** 负重自重动作：输入的是额外负重，总重 = 自重 + 负重 */
  addedMode?: boolean;
  /** 计时类动作（平板支撑）：这一格填的是秒数，不是次数 */
  timed?: boolean;
  onPatch: (patch: Partial<PlanSet>) => void;
  onRemove: () => void;
  /** 输入结束（失焦）：用于「键盘收起后再显示应用到后续组」 */
  onEditEnd?: () => void;
}

/** 计划里的一行组：逐组填重量 / 次数，方便做递减组 */
const PlanSetRow: React.FC<PlanSetRowProps> = ({
  label,
  set,
  assist = false,
  addedMode = false,
  timed = false,
  onPatch,
  onRemove,
  onEditEnd
}) => {
  const bodyWeight = useProfileStore((state) => state.profile.weight ?? 0);
  /** 只有辅助类的「−」放在输入框里（负号是数值的一部分）；
      负重档的体重统一写在列标题上，行内只留额外负重 */
  const hasSign = assist;

  /** 负重档填的是「额外负重」，其余填的是重量本身（辅助类是绝对值） */
  const toText = (item: PlanSet) => {
    if (addedMode) return item.addedWeight ? String(item.addedWeight) : '';
    return item.weight ? String(Math.abs(item.weight)) : '';
  };

  const [weightText, setWeightText] = useState(() => toText(set));
  const [repsText, setRepsText] = useState(set.reps ? String(set.reps) : '');

  useEffect(() => {
    setWeightText(toText(set));
    setRepsText(set.reps ? String(set.reps) : '');
    // 只在切换不同组时重置输入内容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set.id]);

  return (
    <View className={classnames(styles.setRow, set.drop && styles.setRowDrop)}>
      <Text className={classnames(styles.setIndex, set.drop && styles.setIndexDrop)}>
        {label}
      </Text>

      <View
        className={classnames(styles.setWeightField, hasSign && styles.setWeightFieldHasSign)}
      >
        {hasSign ? <Text className={styles.setSign}>−</Text> : null}
        <Input
          className={styles.setInput}
          type="digit"
          value={weightText}
          placeholder="0"
          placeholderStyle="color:#4a4a55"
          onInput={(event) => {
            setWeightText(event.detail.value);
            const num = parseFloat(event.detail.value) || 0;
            if (addedMode) {
              // 值没变就别写回（重渲染时可能会重复触发 input）
              if (num === (set.addedWeight ?? 0)) return;
              onPatch({ addedWeight: num, weight: bodyWeight + num });
              return;
            }
            const nextWeight = assist ? -Math.abs(num) : num;
            if (nextWeight === (set.weight ?? 0)) return;
            onPatch({ weight: nextWeight });
          }}
          onBlur={onEditEnd}
        />
        <Text className={styles.setUnit}>kg</Text>
      </View>

      <Text className={styles.setTimes}>×</Text>

      <View className={styles.setRepsField}>
        <Input
          className={styles.setInput}
          type="number"
          value={repsText}
          placeholder={timed ? '60' : '0'}
          placeholderStyle="color:#4a4a55"
          onInput={(event) => {
            setRepsText(event.detail.value);
            const nextReps = parseInt(event.detail.value, 10) || 0;
            if (nextReps === (set.reps ?? 0)) return;
            onPatch({ reps: nextReps });
          }}
          onBlur={onEditEnd}
        />
        {timed ? <Text className={styles.setUnit}>秒</Text> : null}
      </View>

      <View className={styles.setRemove} onClick={onRemove}>
        <Text className={styles.setRemoveText}>✕</Text>
      </View>
    </View>
  );
};

/** 边填边存的防抖间隔 */
const DRAFT_SAVE_DELAY = 600;

const PlanEditPage: React.FC = () => {
  const themeClass = usePageTheme();
  const router = useRouter();
  const planId = router.params?.id;
  /** 从计划详情点「复制计划」进来：带着原计划内容，保存后才落库 */
  const copyFromId = router.params?.copyFrom;
  /** 从计划详情页点某个动作进来时，自动滚到那个动作 */
  const focusKey = router.params?.focusKey;
  const addPlan = usePlanStore((state) => state.addPlan);
  const updatePlan = usePlanStore((state) => state.updatePlan);
  const plans = usePlanStore((state) => state.plans);
  const defaultRest = useProfileStore((state) => state.profile.defaultRest);
  const profile = useProfileStore((state) => state.profile);
  const updateProfile = useProfileStore((state) => state.updateProfile);
  const sessions = useSessionStore((state) => state.sessions);

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [exercises, setExercises] = useState<PlanExercise[]>([]);
  /** 超级组弹层：在里面勾选要合并的动作 */
  const [supersetOpen, setSupersetOpen] = useState(false);
  /** 正在打开「···」菜单的动作 */
  const [moreKey, setMoreKey] = useState<string | null>(null);
  /** 最近一次单动作复制：只保留一份快照，点撤回即恢复 */
  const [copyUndo, setCopyUndo] = useState<{
    key: string;
    previous: PlanExercise;
    dateLabel: string;
  } | null>(null);
  /** 超级组编号 → A/B/C…（按动作顺序） */
  const supersetMap = useMemo(() => supersetLetters(exercises), [exercises]);
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleGroup | null>(null);
  const [secondaryMuscles, setSecondaryMuscles] = useState<MuscleGroup[]>([]);
  /** 次训部位默认收起，没选就直接不占空间 */
  const [secondaryOpen, setSecondaryOpen] = useState(true);
  /** 上一次自动填进去的名称：名称还是它（或空）时，换主训部位可以整体替换 */
  const autoNameRef = useRef('');
  const [pickerVisible, setPickerVisible] = useState(false);
  /** 当前展开编辑的动作 key：其余动作自动折叠，避免一次性占满屏幕 */
  const [activeKey, setActiveKey] = useState<string | null>(null);
  /** 长按「···」拖动排序：拖动中所有动作折叠，超级组整体移动 */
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
  /** 排序模式：从「···」菜单点「移动」进入，进入后全部折叠、按住拖动 */
  const [moveMode, setMoveMode] = useState(false);
  /** 进入排序模式前展开的动作，退出后恢复 */
  const moveRestoreKey = useRef<string | null>(null);
  /** 是否恢复了上次没写完的草稿（仅新建计划） */
  const [draftRestored, setDraftRestored] = useState(false);
  /** 正在修改标签（变式 / 器械名称）的动作 key */
  const [variantEditKey, setVariantEditKey] = useState<string | null>(null);
  const [variantDraft, setVariantDraft] = useState<ExerciseVariants>({});
  const [equipmentDraft, setEquipmentDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  /** 正在替换的动作 key：打开选动作弹层，选完换掉这个动作 */
  const [replaceKey, setReplaceKey] = useState<string | null>(null);
  /** 标签默认只占一行：key → 是否展开全部标签 */
  const [tagExpanded, setTagExpanded] = useState<Record<string, boolean>>({});
  /** 改完某组后浮出的「应用到后续组」卡片（和开始训练时一致） */
  const [applyTip, setApplyTip] = useState<{
    exerciseKey: string;
    sourceId: string;
    targetIds: string[];
  } | null>(null);
  /** 最近一次编辑的组：等键盘收起后再亮出卡片 */
  const pendingEditRef = useRef<{ exerciseKey: string; setId: string } | null>(null);
  const keyboardOpenRef = useRef(false);
  const exercisesRef = useRef(exercises);
  exercisesRef.current = exercises;
  /** 应用后让组行按最新值重渲染（PlanSetRow 内部是非受控输入） */
  const [rowRevision, setRowRevision] = useState(0);
  /** 停止输入后的兜底定时器（H5 没有键盘高度事件） */
  const editFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 动作被删除或替换后，不再允许把旧动作快照撤回到新动作上
  useEffect(() => {
    if (!copyUndo) return;
    const current = exercises.find((item) => item.key === copyUndo.key);
    if (!current || current.exerciseId !== copyUndo.previous.exerciseId) setCopyUndo(null);
  }, [exercises, copyUndo]);

  /** 键盘收起后，按最新一次编辑生成「应用到后续组」卡片 */
  const flushPendingEditRef = useRef<() => void>(() => {});
  flushPendingEditRef.current = () => {
    const pending = pendingEditRef.current;
    if (!pending) return;
    const item = exercisesRef.current.find((entry) => entry.key === pending.exerciseKey);
    if (!item) return;
    const index = item.sets.findIndex((set) => set.id === pending.setId);
    if (index < 0) return;
    const targets = item.sets.slice(index + 1).filter((set) => !set.drop);
    if (!targets.length) {
      setApplyTip(null);
      return;
    }
    setApplyTip({
      exerciseKey: item.key,
      sourceId: pending.setId,
      targetIds: targets.map((set) => set.id)
    });
  };

  // 微信端：键盘真正收起（高度回到 0）再显示卡片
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

  // 卡片出现后 3 秒自动隐藏（等同点了 ✕，不改任何数据）
  useEffect(() => {
    if (!applyTip) return undefined;
    const timer = setTimeout(() => {
      pendingEditRef.current = null;
      setApplyTip(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [applyTip]);

  /** 关掉卡片，同时忘掉待展示的那一组 */
  const clearApplyTip = () => {
    pendingEditRef.current = null;
    setApplyTip(null);
  };

  /** 把本组重量 + 次数同步到后续组（递减组不动） */
  const applyToFollowing = () => {
    if (!applyTip) return;
    const item = exercisesRef.current.find((entry) => entry.key === applyTip.exerciseKey);
    const source = item?.sets.find((set) => set.id === applyTip.sourceId);
    if (!item || !source) return;
    const sourceWeight = source.weight;
    const sourceAdded = source.addedWeight;
    const sourceReps = source.reps;
    const targetIds = applyTip.targetIds;
    setExercises((prev) =>
      prev.map((entry) =>
        entry.key !== item.key
          ? entry
          : {
              ...entry,
              sets: entry.sets.map((set) =>
                targetIds.includes(set.id)
                  ? { ...set, weight: sourceWeight, addedWeight: sourceAdded, reps: sourceReps }
                  : set
              )
            }
      )
    );
    pendingEditRef.current = null;
    setApplyTip(null);
    setRowRevision((prev) => prev + 1);
  };

  /** 输入结束：键盘已收起就立刻亮出卡片 */
  const handleSetEditEnd = () => {
    if (keyboardOpenRef.current) return;
    flushPendingEditRef.current();
  };

  /** 改了某组的重量 / 次数：先记住这一组，等键盘收起再显示卡片 */
  const markSetEdit = (exerciseKey: string, setId: string) => {
    pendingEditRef.current = { exerciseKey, setId };
    if (applyTip) setApplyTip(null);
    // H5 拿不到键盘高度事件，停止输入 0.8 秒兜底；微信端由键盘收起事件触发
    if (editFlushTimer.current) clearTimeout(editFlushTimer.current);
    editFlushTimer.current = setTimeout(() => {
      if (!keyboardOpenRef.current) flushPendingEditRef.current();
    }, 800);
  };

  useEffect(
    () => () => {
      if (editFlushTimer.current) clearTimeout(editFlushTimer.current);
    },
    []
  );

  /** 只有新建计划需要草稿：编辑已有计划时原始数据本来就在本地 */
  const isDraftMode = !planId;
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 首帧不写草稿，避免把恢复前的空状态覆盖上去 */
  const draftReady = useRef(false);
  /** 当前填写内容的快照，供自动保存与退出兜底使用（避免闭包读到旧值） */
  const draftRef = useRef<PlanDraft>({
    name: '',
    startDate: '',
    primaryMuscle: null,
    secondaryMuscles: [],
    exercises: []
  });
  draftRef.current = { name, startDate, primaryMuscle, secondaryMuscles, exercises };

  /** 已经正式保存过：卸载时就别再写草稿了 */
  const savedRef = useRef(false);

  /** 有内容才留草稿，避免存下一份空白草稿 */
  const hasDraftContent = () =>
    !!draftRef.current.name.trim() ||
    draftRef.current.exercises.length > 0 ||
    !!draftRef.current.primaryMuscle;

  const persistDraft = () => {
    if (!isDraftMode || savedRef.current || !hasDraftContent()) return;
    savePlanDraft(draftRef.current);
  };

  /** 清空草稿，回到空白的新建页 */
  const discardDraft = () => {
    clearPlanDraft();
    setName('');
    setStartDate(dayjs().format('YYYY-MM-DD'));
    setExercises([]);
    setPrimaryMuscle(null);
    setSecondaryMuscles([]);
    setDraftRestored(false);
  };

  /** 返回键 / 意外退出时兜底写一次，防止防抖还没触发就丢了 */
  useUnload(() => {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    persistDraft();
  });

  // 边填边存草稿（防抖），退出后再进来就能接着填
  useEffect(() => {
    if (!isDraftMode) return undefined;
    if (!draftReady.current) {
      draftReady.current = true;
      return undefined;
    }
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(persistDraft, DRAFT_SAVE_DELAY);
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDraftMode, name, startDate, exercises, primaryMuscle, secondaryMuscles]);

  useEffect(() => {
    if (!planId) {
      // 复制计划：把原计划内容带进来，当成新建计划；不保存就只会留下草稿
      if (copyFromId) {
        const source = getPlanById(copyFromId);
        if (source) {
          // 已经执行过：按那次实际练的内容复制；没执行过：直接复制计划模板
          const record = sessions.find((item) => item.planId === source.id);
          const sourceExercises = record ? shareExercisesOf(source, record) : source.exercises;
          setName(source.name);
          setStartDate(dayjs().format('YYYY-MM-DD'));
          const copied = sourceExercises.map((item) => ({
            ...item,
            key: uid('pe'),
            variants: item.variants ? { ...item.variants } : undefined,
            sets: item.sets.map((set) => ({ ...set, id: uid('ps') }))
          }));
          setExercises(copied);
          setActiveKey(copied[0]?.key ?? null);
          setPrimaryMuscle(source.primaryMuscle ?? planPrimaryMuscle(source));
          setSecondaryMuscles(source.secondaryMuscles ?? []);
        } else {
          console.error('[PlanEdit] 复制的原计划不存在:', copyFromId);
        }
        return;
      }
      const draft = loadPlanDraft();
      if (draft) {
        setName(draft.name);
        setStartDate(draft.startDate || dayjs().format('YYYY-MM-DD'));
        setExercises(draft.exercises);
        setActiveKey(draft.exercises[0]?.key ?? null);
        setPrimaryMuscle(draft.primaryMuscle);
        setSecondaryMuscles(draft.secondaryMuscles);
        setDraftRestored(true);
      }
      return;
    }
    const plan = getPlanById(planId);
    if (plan) {
      setName(plan.name);
      setStartDate(plan.startDate || dayjs().format('YYYY-MM-DD'));
      setExercises(plan.exercises);
      setActiveKey(plan.exercises[0]?.key ?? null);
      // 老计划没显式选过部位，用推断结果预填，玩家不用从零开始选
      setPrimaryMuscle(plan.primaryMuscle ?? planPrimaryMuscle(plan));
      setSecondaryMuscles(plan.secondaryMuscles ?? []);
    } else {
      console.error('[PlanEdit] 未找到计划:', planId);
    }
  }, [planId, copyFromId]);

  // 定位到指定动作：先展开它，等列表渲染完再滚，否则量不到位置
  useEffect(() => {
    if (!focusKey) return;
    setActiveKey(focusKey);
    const timer = setTimeout(() => {
      pageScrollTo({ selector: `#ex-${focusKey}`, duration: 300 });
    }, 350);
    return () => clearTimeout(timer);
  }, [focusKey]);

  /** 切换次训部位（可多选） */
  const toggleSecondary = (muscle: MuscleGroup) => {
    setSecondaryMuscles((prev) =>
      prev.includes(muscle) ? prev.filter((item) => item !== muscle) : [...prev, muscle]
    );
  };

  /**
   * 选主训部位：忘了写计划名称就顺手填上（名称被自己改过就不动）。
   * 次训里同一个部位只是变灰不可点，不再自动移除，避免界面跳动。
   */
  const pickPrimary = (muscle: MuscleGroup) => {
    setPrimaryMuscle(muscle);
    setSecondaryMuscles((prev) => prev.filter((item) => item !== muscle));
    setName((prev) => {
      const untouched = !prev.trim() || prev === autoNameRef.current;
      if (!untouched) return prev;
      autoNameRef.current = MUSCLE_LABELS[muscle];
      return autoNameRef.current;
    });
  };

  /** 只有新建计划才推荐历史；编辑已有计划 / 复制计划都不打扰 */
  const showHistory = !planId && !copyFromId && Boolean(primaryMuscle);

  /** 历史计划推荐：最近 4 次练过该部位的训练（同一天只算一次） */
  const recentHistory = useMemo(() => {
    if (!primaryMuscle) return [] as { key: string; plan: Plan; session: Session }[];
    const list: { key: string; plan: Plan; session: Session }[] = [];
    const seenDays = new Set<string>();
    for (const session of sessions) {
      if (!session.planId || session.status === 'active') continue;
      const plan = plans.find((item) => item.id === session.planId);
      if (!plan) continue;
      if ((plan.primaryMuscle ?? planPrimaryMuscle(plan)) !== primaryMuscle) continue;
      const dayKey = dayjs(session.startedAt).format('YYYY-MM-DD');
      if (seenDays.has(dayKey)) continue;
      seenDays.add(dayKey);
      list.push({ key: session.id, plan, session });
      if (list.length === 4) break;
    }
    return list;
  }, [sessions, plans, primaryMuscle]);

  /**
   * 历史计划卡：和首页「我的计划」同一个视觉体系，
   * 只有最近一次带肌群底图，其余纯色，避免同图重复。
   */
  const renderHistoryCard = (
    entry: { key: string; plan: Plan; session: Session },
    hero: boolean
  ) => {
    const { plan, session } = entry;
    const muscles = planMuscleTags(plan, 2);
    const cover = hero ? muscleImageOf(muscles[0]) : undefined;
    const cardioOnly = isCardioPlan(plan.exercises);
    const burn = sessionDisplayCalories(session, profile.weight ?? 0, profile.gender);

    return (
      <View
        key={entry.key}
        className={classnames(styles.historyCard, hero && styles.historyCardHero)}
        onClick={() => navigateTo({ url: `/pages/plan-detail/index?id=${plan.id}` })}
      >
        {cover ? (
          <>
            <Image className={styles.historyCover} src={cover} mode="aspectFill" />
            <View className={styles.historyScrim} />
          </>
        ) : null}
        <View className={styles.historyBody}>
          <View className={styles.historyTop}>
            <Text className={classnames(styles.historyDate, hero && styles.historyDim)}>
              {dayjs(session.startedAt).format('M月D日')}
            </Text>
            <Text className={classnames(styles.historyBadge, hero && styles.historyBadgeHero)}>
              {hero ? '上次' : '已完成'}
            </Text>
          </View>
          <Text
            className={classnames(styles.historyName, hero && styles.historyStrong)}
            numberOfLines={1}
          >
            {plan.name || '未命名计划'}
          </Text>
          <View className={styles.historyTags}>
            {muscles.map((muscle, index) => (
              <MuscleTag
                key={muscle}
                muscle={muscle}
                solid={index === 0}
                className={styles.historyTag}
              />
            ))}
          </View>
          <View className={classnames(styles.historyStats, hero && styles.historyStatsHero)}>
            <View className={styles.historyStat}>
              <Text className={classnames(styles.historyValue, hero && styles.historyStrong)}>
                {cardioOnly ? sessionCardioMin(session) : formatVolume(sessionTotalWeight(session))}
                <Text className={classnames(styles.historyUnit, hero && styles.historyDim)}>
                  {cardioOnly ? 'min' : 'kg'}
                </Text>
              </Text>
              <Text className={classnames(styles.historyLabel, hero && styles.historyDim)}>
                {cardioOnly ? '总时长' : '总重量'}
              </Text>
            </View>
            <View className={classnames(styles.historyDivider, hero && styles.historyDividerHero)} />
            <View className={styles.historyStat}>
              <Text className={classnames(styles.historyValue, hero && styles.historyStrong)}>
                {sessionTotalSets(session)}
                <Text className={classnames(styles.historyUnit, hero && styles.historyDim)}>组</Text>
              </Text>
              <Text className={classnames(styles.historyLabel, hero && styles.historyDim)}>
                总组数
              </Text>
            </View>
            <View className={classnames(styles.historyDivider, hero && styles.historyDividerHero)} />
            <View className={styles.historyStat}>
              <Text className={classnames(styles.historyValue, hero && styles.historyStrong)}>
                {session.exercises.length}
                <Text className={classnames(styles.historyUnit, hero && styles.historyDim)}>个</Text>
              </Text>
              <Text className={classnames(styles.historyLabel, hero && styles.historyDim)}>
                动作数
              </Text>
            </View>
            <View className={classnames(styles.historyDivider, hero && styles.historyDividerHero)} />
            <View className={styles.historyStat}>
              <Text className={classnames(styles.historyValue, hero && styles.historyStrong)}>
                {burn.value !== null ? `${burn.estimated ? '≈' : ''}${burn.value}` : '—'}
                {burn.value !== null ? (
                  <Text className={classnames(styles.historyUnit, hero && styles.historyDim)}>
                    {' '}kcal
                  </Text>
                ) : null}
              </Text>
              <Text className={classnames(styles.historyLabel, hero && styles.historyDim)}>
                消耗
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  };

  /** 把一个选中的动作组装成计划里的一条：按历史 / 默认值预填重量与组数 */
  const buildPlanExercise = ({ exerciseId, variants, equipmentName }: PickedExercise): PlanExercise => {
    const sessions = useSessionStore.getState().sessions;
    // 有氧动作只配时长，不涉及重量 / 组数 / 次数
    const cardio = getExerciseById(exerciseId)?.muscle === 'cardio';
    // 计时类动作（平板支撑）填的是秒数，默认给 60 秒
    const repsDefault = isTimedExercise(exerciseId) ? DEFAULT_HOLD_SECONDS : DEFAULT_REPS;
    // 没历史记录时的默认重量：
    // 自重动作（引体 / 双杠）带出用户体重；其余按问卷预估一个起步重量
    const fallbackWeight = isAddedWeightExercise(exerciseId)
      ? profile.weight ?? 0
      : estimateStartWeight(exerciseId, profile, { reps: DEFAULT_REPS, variants }) ??
        (isAssistExercise(exerciseId) ? -DEFAULT_WEIGHT : DEFAULT_WEIGHT);
    // 有历史记录：按最近一次训练逐组预填，用户微调即可；没有：默认 1 组自己加
    const lastRecord = recentPerformances(sessions, exerciseId, 1)[0];
    const sets: PlanSet[] = cardio
      ? []
      : lastRecord?.sets.length
        ? lastRecord.sets.map((item) => ({
            id: uid('ps'),
            weight: item.weight,
            reps: item.reps || repsDefault,
            drop: item.drop
          }))
        : [{ id: uid('ps'), weight: fallbackWeight, reps: repsDefault }];
    return {
      key: uid('pe'),
      exerciseId,
      variants,
      equipmentName,
      sets,
      restSeconds: defaultRest,
      targetDurationMin: cardio ? DEFAULT_CARDIO_MIN : undefined
    };
  };

  const addExercises = (items: PickedExercise[]) => {
    const built = items.map(buildPlanExercise);
    if (!built.length) return;
    setExercises((prev) => [...prev, ...built]);
    // 只关掉选择器：页面停留在点「添加动作」之前的位置和展开状态，不跳到新动作
    setPickerVisible(false);
  };

  /** 替换某个动作：保持原位、保留原来设置的组间休息 */
  const replaceItem = (key: string, picked: PickedExercise) => {
    setExercises((prev) =>
      prev.map((item) =>
        item.key === key
          ? { ...buildPlanExercise(picked), key, restSeconds: item.restSeconds }
          : item
      )
    );
  };

  const updateItem = (key: string, patch: Partial<PlanExercise>) => {
    setExercises((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  /** 只回填当前动作：组次生成新 id，备注、超级组和其他动作均不动 */
  const applyExerciseHistory = (targetKey: string, record: ExerciseHistoryRecord) => {
    const item = exercisesRef.current.find((entry) => entry.key === targetKey);
    if (!item) return;
    const previous: PlanExercise = {
      ...item,
      variants: item.variants ? { ...item.variants } : undefined,
      sets: item.sets.map((set) => ({ ...set }))
    };
    const source = record.exercise;
    const sets: PlanSet[] = source.sets.map((set) => ({
      id: uid('ps'),
      weight: set.weight,
      addedWeight: set.addedWeight,
      reps: set.reps,
      drop: set.drop
    }));
    setCopyUndo({
      key: item.key,
      previous,
      dateLabel: dayjs(record.session.startedAt).format('M月D日')
    });
    updateItem(item.key, {
      sets,
      restSeconds: source.restSeconds,
      variants: source.variants ? { ...source.variants } : undefined,
      equipmentName: source.equipmentName
    });
    clearApplyTip();
    if (editFlushTimer.current) clearTimeout(editFlushTimer.current);
    setRowRevision((value) => value + 1);
    setActiveKey(item.key);
  };

  // 历史详情页返回前会发来所选记录；处理函数通过 exercisesRef 读取最新计划
  useEffect(() => {
    const handleDetailCopy = (payload: ExerciseHistoryCopyPayload) => {
      if (payload.target === 'plan') applyExerciseHistory(payload.targetKey, payload.record);
    };
    Taro.eventCenter.on(EXERCISE_HISTORY_COPY_EVENT, handleDetailCopy);
    return () => {
      Taro.eventCenter.off(EXERCISE_HISTORY_COPY_EVENT, handleDetailCopy);
    };
  }, []);

  const undoExerciseHistory = () => {
    if (!copyUndo) return;
    const snapshot = copyUndo;
    setExercises((prev) =>
      prev.map((item) => (item.key === snapshot.key ? snapshot.previous : item))
    );
    setCopyUndo(null);
    clearApplyTip();
    setRowRevision((value) => value + 1);
  };

  /** 打开标签编辑器：变式 + 器械名称 */
  const openVariantEditor = (item: PlanExercise) => {
    const exerciseName = getExerciseById(item.exerciseId)?.name ?? '';
    setVariantEditKey(item.key);
    setVariantDraft(reconcileVariants(exerciseName, { ...(item.variants ?? {}) }));
    setEquipmentDraft(item.equipmentName ?? '');
    setNoteDraft(item.note ?? '');
  };

  /** 标签编辑器里点「确定」：写回动作 */
  const saveVariantEditor = () => {
    const item = exercises.find((entry) => entry.key === variantEditKey);
    if (!item) return;
    const exerciseName = getExerciseById(item.exerciseId)?.name ?? '';
    updateItem(item.key, {
      variants: reconcileVariants(exerciseName, variantDraft),
      equipmentName: equipmentDraft.trim() || undefined,
      note: noteDraft.trim() || undefined
    });
    setVariantEditKey(null);
  };

  /** 计划内某组的增删改（逐组配置，支持递减组） */
  const updatePlanSet = (key: string, setId: string, patch: Partial<PlanSet>) => {
    setExercises((prev) =>
      prev.map((item) =>
        item.key === key
          ? {
              ...item,
              sets: item.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set))
            }
          : item
      )
    );
  };

  /**
   * 添加一组：如果最后一组是递减链（1-1、1-2…），
   * 就整条链复制一份（2-1、2-2…），重量次数原样带过来；
   * 最后一组是普通组时，只加一个普通组。
   */
  const addPlanSet = (key: string) => {
    setExercises((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        if (!item.sets.length) {
          return { ...item, sets: [{ id: uid('ps'), weight: 0, reps: DEFAULT_REPS }] };
        }
        // 找到最后一组所在递减链的基础组
        let chainStart = item.sets.length - 1;
        while (chainStart > 0 && item.sets[chainStart].drop) chainStart -= 1;
        const copies: PlanSet[] = item.sets.slice(chainStart).map((set) => ({
          id: uid('ps'),
          weight: set.weight,
          addedWeight: set.addedWeight,
          reps: set.reps,
          drop: set.drop
        }));
        return { ...item, sets: [...item.sets, ...copies] };
      })
    );
  };

  const removePlanSet = (key: string, setId: string) => {
    setExercises((prev) =>
      prev.map((item) => {
        if (item.key !== key || item.sets.length <= 1) return item;
        const index = item.sets.findIndex((set) => set.id === setId);
        if (index < 0) return item;
        // 删基础组时，跟着的递减组一起删
        let end = index + 1;
        if (!item.sets[index].drop) {
          while (item.sets[end]?.drop) end += 1;
        }
        const sets = [...item.sets.slice(0, index), ...item.sets.slice(end)];
        return sets.length ? { ...item, sets } : item;
      })
    );
  };

  /** 点某一组的 ✕：还有别的组就删这一组，只剩这一组时等同于删除整个动作 */
  const handleSetRemove = (key: string, setId: string, exerciseName: string) => {
    const item = exercises.find((exercise) => exercise.key === key);
    if (!item) return;
    if (item.sets.length > 1) {
      removePlanSet(key, setId);
      return;
    }
    removeItem(key, exerciseName);
  };

  const removeItem = (key: string, exerciseName: string) => {
    showModal({
      title: '删除动作',
      content: `确定从计划中移除「${exerciseName}」吗？`,
      confirmColor: '#f8736a',
      success: (res) => {
        if (!res.confirm) return;
        setExercises((prev) => prev.filter((item) => item.key !== key));
        if (activeKey === key) setActiveKey(null);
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
    const blocks: { start: number; end: number }[] = [];
    exercises.forEach((item, index) => {
      const last = blocks[blocks.length - 1];
      if (item.supersetId && last && exercises[last.start].supersetId === item.supersetId) {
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
  const startDrag = (item: PlanExercise, pageY: number) => {
    const blocks = buildDragBlocks();
    const keyIndex = exercises.findIndex((entry) => entry.key === item.key);
    const from = blocks.findIndex((block) => keyIndex >= block.start && keyIndex <= block.end);
    if (from < 0) return;
    const query = Taro.createSelectorQuery();
    query.selectViewport().scrollOffset();
    exercises.forEach((entry) => query.select(`#ex-${entry.key}`).boundingClientRect());
    query.exec((res) => {
      const scrollTop = (res?.[0] as any)?.scrollTop ?? 0;
      const rects = ((res ?? []) as any[]).slice(1);
      if (rects.length !== exercises.length || rects.some((rect) => !rect)) return;
      const measured = blocks.map((block) => {
        const top = rects[block.start].top + scrollTop;
        const bottom = rects[block.end].bottom + scrollTop;
        return { ...block, top, height: bottom - top, center: (top + bottom) / 2 };
      });
      setDragBlocks(measured);
      setDragKey(item.key);
      setDragFrom(from);
      setDragTarget(from);
      setDragOffset(0);
      dragStartPageY.current = pageY;
      vibrate();
    });
  };

  const handleDragTouchStart = (item: PlanExercise, event: any) => {
    if (!moveMode || dragKey || exercises.length < 2) return;
    const pageY = touchPageY(event);
    if (pageY === null) return;
    clearLongPress();
    pressStartRef.current = { key: item.key, pageY };
    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = null;
      const press = pressStartRef.current;
      if (!press || press.key !== item.key) return;
      startDrag(item, press.pageY);
    }, LONG_PRESS_MS);
  };

  const handleDragTouchMove = (event: any) => {
    const pageY = touchPageY(event);
    if (pageY === null) return;
    if (!dragKey) {
      // 还没到长按时长就开始滑：当成页面滚动，取消长按
      const press = pressStartRef.current;
      if (press && Math.abs(pageY - press.pageY) > 12) {
        clearLongPress();
        pressStartRef.current = null;
      }
      return;
    }
    if (!dragBlocks || dragFrom === null) return;
    const delta = pageY - dragStartPageY.current;
    setDragOffset(delta);
    const draggedCenter = dragBlocks[dragFrom].center + delta;
    let target = 0;
    dragBlocks.forEach((block, index) => {
      if (index !== dragFrom && block.center < draggedCenter) target += 1;
    });
    if (target !== dragTarget) {
      setDragTarget(target);
      // 每跨过一个位置给一次轻震动
      if (target !== dragFrom) vibrate();
    }
  };

  const finishDrag = () => {
    clearLongPress();
    pressStartRef.current = null;
    const from = dragFrom;
    const target = dragTarget;
    if (dragKey && dragBlocks && from !== null && target !== null && target !== from) {
      const blockKeys = dragBlocks.map((block) =>
        exercises.slice(block.start, block.end + 1).map((item) => item.key)
      );
      const [moved] = blockKeys.splice(from, 1);
      blockKeys.splice(target, 0, moved);
      const order = blockKeys.flat();
      setExercises((prev) => {
        const map = new Map(prev.map((item) => [item.key, item]));
        return order.map((key) => map.get(key)).filter(Boolean) as PlanExercise[];
      });
      vibrate();
    }
    setDragKey(null);
    setDragBlocks(null);
    setDragFrom(null);
    setDragTarget(null);
    setDragOffset(0);
  };

  /** 「···」菜单点「移动」：进入排序模式，全部折叠，按住任意动作拖动 */
  const enterMoveMode = (seedKey: string) => {
    // 记住是哪个动作的「···」进来的，退出时回到它
    moveRestoreKey.current = seedKey;
    setActiveKey(null);
    setMoreKey(null);
    setMoveMode(true);
    vibrate();
  };

  const exitMoveMode = () => {
    const restoreKey = moveRestoreKey.current;
    setMoveMode(false);
    setActiveKey(restoreKey);
    moveRestoreKey.current = null;
    setDragKey(null);
    setDragBlocks(null);
    setDragFrom(null);
    setDragTarget(null);
    setDragOffset(0);
    // 等折叠行换回完整卡片后再定位，避免量到旧的紧凑行
    if (restoreKey) {
      setTimeout(() => pageScrollTo({ selector: `#ex-${restoreKey}`, duration: 250 }), 120);
    }
  };

  const handleDragTouchEnd = () => {
    if (dragKey) {
      finishDrag();
      return;
    }
    clearLongPress();
    pressStartRef.current = null;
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
      // 被拖的卡片不加缩放，避免起身时弹一下
      transform: `translate3d(0, ${offset}px, 0)`,
      transition: dragged ? 'none' : 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)',
      ...(dragged
        ? {
            position: 'relative' as const,
            zIndex: 30,
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.5)',
            borderColor: 'rgba(255, 107, 44, 0.65)'
          }
        : {})
    };
  };

  const selectRest = (key: string, current: number) => {
    const itemList = REST_OPTIONS.map((item) => `${item} 秒${item === current ? '（当前）' : ''}`);
    showActionSheet({
      itemList,
      success: (res) => updateItem(key, { restSeconds: REST_OPTIONS[res.tapIndex] })
    });
  };

  /** 添加递减组：直接在最后一行下面加一条，重量/次数沿用上一行 */
  const addDropSet = (item: PlanExercise) => {
    setExercises((prev) =>
      prev.map((entry) => {
        if (entry.key !== item.key) return entry;
        const last = entry.sets[entry.sets.length - 1];
        if (!last) return entry;
        const dropSet: PlanSet = {
          id: uid('ps'),
          weight: last.weight,
          addedWeight: last.addedWeight,
          reps: last.reps,
          drop: true
        };
        return { ...entry, sets: [...entry.sets, dropSet] };
      })
    );
  };

  /** 打开超级组弹层 */
  const openSuperset = () => {
    setSupersetOpen(true);
  };

  /** 把选中的动作合并成一个超级组：整理成连续排列，并打上同一个编号 */
  const mergeSuperset = (keys: string[]) => {
    if (keys.length < 2) {
      showToast({ title: '至少选 2 个动作', icon: 'none' });
      return;
    }
    const nextId = uid('ss');
    setExercises((prev) => {
      const firstIndex = prev.findIndex((item) => keys.includes(item.key));
      const picked = prev
        .filter((item) => keys.includes(item.key))
        .map((item) => ({ ...item, supersetId: nextId }));
      const result: PlanExercise[] = [];
      prev.forEach((item, index) => {
        // 选中的动作归到第一个选中项的位置，顺序保持不变
        if (index === firstIndex) result.push(...picked);
        if (!keys.includes(item.key)) result.push(item);
      });
      return result;
    });
    setSupersetOpen(false);
    showToast({ title: '已合并为超级组', icon: 'none' });
  };

  /** 解散某个动作所在的超级组 */
  const ungroupSuperset = (item: PlanExercise) => {
    setExercises((prev) =>
      prev.map((entry) =>
        entry.supersetId === item.supersetId ? { ...entry, supersetId: undefined } : entry
      )
    );
    showToast({ title: '已解散超级组', icon: 'none' });
  };

  /** 动作右上角的「···」：和开始训练后的菜单保持一致 */
  const openItemMore = (item: PlanExercise) => {
    setMoreKey(item.key);
  };

  /** 「···」菜单里点了某一项 */
  const runItemMore = (action: string) => {
    if (!moreItem) return;
    const item = moreItem;
    const exerciseName = getExerciseById(item.exerciseId)?.name ?? '已下架';
    if (action === '查看动作') {
      const vk = variantFingerprint(item.variants) || '-';
      const eq = item.equipmentName?.trim() ? encodeURIComponent(item.equipmentName.trim()) : '-';
      navigateTo({
        url: `/subpackages/misc/exercise-detail/index?id=${item.exerciseId}&vk=${encodeURIComponent(vk)}&eq=${eq}&from=plan&target=${encodeURIComponent(item.key)}&count=${item.sets.length}`
      });
      return;
    }
    if (action === '替换动作') {
      setActiveKey(item.key);
      setReplaceKey(item.key);
      return;
    }
    if (action === '移动') {
      enterMoveMode(item.key);
      return;
    }
    if (action === '设置组间休息') {
      setActiveKey(item.key);
      selectRest(item.key, item.restSeconds);
      return;
    }
    if (action === '添加递减组') {
      setActiveKey(item.key);
      addDropSet(item);
      return;
    }
    if (action === '解散超级组') {
      ungroupSuperset(item);
      return;
    }
    removeItem(item.key, exerciseName);
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      showToast({ title: '请输入计划名称', icon: 'none' });
      return;
    }
    if (!primaryMuscle) {
      showToast({ title: '请选择主训部位', icon: 'none' });
      return;
    }
    if (!exercises.length) {
      showToast({ title: '请至少添加一个动作', icon: 'none' });
      return;
    }
    // 次训里若重复选了主训，保存时去掉
    const secondary = secondaryMuscles.filter((muscle) => muscle !== primaryMuscle);
    if (planId) {
      const current = getPlanById(planId);
      if (!current) {
        showToast({ title: '计划不存在', icon: 'none' });
        return;
      }
      updatePlan({
        ...current,
        id: planId,
        name: trimmed,
        startDate,
        exercises,
        createdAt: current.createdAt,
        updatedAt: Date.now(),
        primaryMuscle,
        secondaryMuscles: secondary
      });
      console.info('[PlanEdit] 更新计划', planId);
    } else {
      addPlan({
        id: uid('plan'),
        name: trimmed,
        startDate,
        exercises,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        primaryMuscle,
        secondaryMuscles: secondary
      });
      console.info('[PlanEdit] 新建计划', trimmed);
    }
    // 正式保存成功：草稿使命结束，卸载时也不要再写回去
    savedRef.current = true;
    if (isDraftMode) clearPlanDraft();
    showToast({ title: '已保存', icon: 'success' });
    // 复制 / 新建保存后统一回首页（计划列表已并入首页）
    setTimeout(() => switchTab({ url: '/pages/home/index' }), 400);
  };

  // 标签编辑器：当前正在改的动作
  const variantEditItem = variantEditKey
    ? exercises.find((entry) => entry.key === variantEditKey)
    : undefined;
  const variantEditInfo = variantEditItem ? getExerciseById(variantEditItem.exerciseId) : undefined;
  const variantEditName = variantEditInfo ? variantEditInfo.name : '';
  const variantEditGroups = variantEditItem
    ? variantGroupsOf(variantEditName, variantDraft)
    : [];

  // 替换动作：参照当前动作的肌群与练法做推荐
  const replaceTarget = exercises.find((entry) => entry.key === replaceKey);
  const replaceInfo = replaceTarget ? getExerciseById(replaceTarget.exerciseId) : undefined;

  /** 打开历史日训页：名字 + 标签 + 器械名必须完全一致才进同一份历史 */
  const openHistory = (item: PlanExercise) => {
    const vk = variantFingerprint(item.variants) || '-';
    const eq = item.equipmentName?.trim() ? encodeURIComponent(item.equipmentName.trim()) : '-';
    navigateTo({
      url: `/subpackages/misc/exercise-detail/index?id=${item.exerciseId}&vk=${encodeURIComponent(vk)}&eq=${eq}&from=plan&target=${encodeURIComponent(item.key)}&count=${item.sets.length}`
    });
  };

  /** 正在打开「···」菜单的动作 */
  const moreItem = exercises.find((item) => item.key === moreKey) ?? null;
  const moreIsCardio = moreItem
    ? getExerciseById(moreItem.exerciseId)?.muscle === 'cardio'
    : false;
  const moreItems = moreItem
    ? [
        // 「查看动作」放第一位：先看示范，再决定怎么改
        '查看动作',
        // 有氧动作不设组间休息，也没有递减组
        ...(moreIsCardio
          ? ['替换动作', '移动']
          : ['替换动作', '移动', '设置组间休息', '添加递减组']),
        ...(moreItem.supersetId ? ['解散超级组'] : []),
        '删除动作'
      ]
    : [];
  /** 已完成计划仍可编辑模板；历史训练记录在独立 store 中，不会被这次保存覆盖 */
  const editingFinishedPlan = planId ? isPlanFinished(sessions, planId) : false;

  return (
    <View className={classnames(styles.page, themeClass)}>
      {/* 任一浮层打开时锁住页面滚动，避免滑动遮罩/缝隙把底下的画布一起滚 */}
      <ScrollLock
        lock={
          pickerVisible ||
          !!replaceKey ||
          !!variantEditKey ||
          supersetOpen ||
          !!moreKey ||
          moveMode
        }
      />
      {draftRestored && (
        <View className={styles.draftBar}>
          <Text className={styles.draftBarText}>草稿已恢复，接着填就行</Text>
          <Text className={styles.draftBarAction} onClick={discardDraft}>
            清空
          </Text>
        </View>
      )}
      {editingFinishedPlan && (
        <View className={styles.finishedBar}>
          <Text className={styles.finishedBarText}>
            已完成计划可以继续修改设定；保存不会改变已经完成的训练记录。
          </Text>
        </View>
      )}

      <View className={styles.card}>
        <Text className={styles.fieldLabel}>计划名称</Text>
        <Input
          className={styles.nameInput}
          value={name}
          maxlength={16}
          placeholder="随便起，例如：背容量组+二头"
          placeholderStyle="color:#6f6f7d"
          onInput={(event) => setName(event.detail.value)}
        />
        <Text className={styles.fieldHint}>名称随意填，训练部位在下面单独选</Text>

        <View className={styles.cardDivider} />

        <View className={styles.musclePanel}>
          <View className={styles.musclePanelGlow} />
          <Text className={styles.muscleWatermark}>TRAIN</Text>

          <View className={styles.musclePanelHead}>
            <View className={styles.muscleHeadText}>
              <Text className={styles.musclePanelTitle}>选择训练部位</Text>
              <Text className={styles.fieldHint}>
                主训决定计划归类和详情页背景，次训用于统计
              </Text>
            </View>
            <Text className={styles.requiredBadge}>主训必选</Text>
          </View>

          <View className={styles.selectionSummary}>
            {primaryMuscle ? (
              <Text className={styles.summaryPrimary}>
                主训 · {PLAN_MUSCLE_LABELS[primaryMuscle]}
              </Text>
            ) : (
              <Text className={styles.summaryEmpty}>请选择主训部位</Text>
            )}
            {secondaryMuscles.map((muscle) => (
              <Text key={muscle} className={styles.summarySecondary}>
                次训 · {PLAN_MUSCLE_LABELS[muscle]}
              </Text>
            ))}
          </View>

          <View className={styles.muscleMatrix}>
            {PLAN_MUSCLE_GROUPS.map((muscle) => (
              <MuscleTile
                key={muscle}
                muscle={muscle}
                active={primaryMuscle === muscle}
                onClick={() => pickPrimary(muscle)}
              />
            ))}
          </View>

          <View className={styles.secondaryBlock}>
            <View
              className={styles.secondaryHead}
              onClick={() => setSecondaryOpen((prev) => !prev)}
            >
              <View className={styles.muscleHeadText}>
                <Text className={styles.secondaryTitle}>补充次训部位</Text>
                <Text className={styles.fieldHint}>
                  {secondaryMuscles.length
                    ? `已选 ${secondaryMuscles.length} 个`
                    : '可多选，没别的就留空'}
                </Text>
              </View>
              <Text className={styles.secondaryToggle}>{secondaryOpen ? '收起' : '＋'}</Text>
            </View>

            {secondaryOpen ? (
              <View className={styles.secondaryGrid}>
                {PLAN_MUSCLE_GROUPS.map((muscle) => (
                  <MuscleChip
                    key={muscle}
                    muscle={muscle}
                    active={secondaryMuscles.includes(muscle)}
                    disabled={primaryMuscle === muscle}
                    onClick={() => toggleSecondary(muscle)}
                  />
                ))}
              </View>
            ) : null}

            <View className={styles.muscleLegend}>
              <Text className={styles.legendPrimary}>■ 主训</Text>
              <Text className={styles.legendSecondary}>■ 次训</Text>
              <Text className={styles.legendHint}>点击矩阵切换主训</Text>
            </View>
          </View>
        </View>

        {showHistory ? (
          <View className={styles.history}>
            <View className={styles.historyHead}>
              <Text className={styles.historyTitle}>历史计划推荐</Text>
              <Switch
                checked={profile.historyPlanPromptEnabled}
                color="#ff6b2c"
                onChange={(event) =>
                  updateProfile({ historyPlanPromptEnabled: event.detail.value })
                }
              />
            </View>

            {profile.historyPlanPromptEnabled ? (
              recentHistory.length ? (
                <>
                  {recentHistory.map((entry, index) => renderHistoryCard(entry, index === 0))}
                  <View className={styles.historyFoot}>
                    <Text className={styles.historyFootText}>想找更早的</Text>
                    <Text
                      className={styles.historyFootLink}
                      onClick={() => switchTab({ url: '/pages/stats/index' })}
                    >
                      去日历 →
                    </Text>
                  </View>
                </>
              ) : (
                <View className={styles.historyEmpty}>
                  <Text className={styles.historyFootText}>
                    还没有{primaryMuscle ? MUSCLE_LABELS[primaryMuscle] : ''}训练记录
                  </Text>
                  <Text
                    className={styles.historyFootLink}
                    onClick={() => switchTab({ url: '/pages/stats/index' })}
                  >
                    去日历复制 →
                  </Text>
                </View>
              )
            ) : null}
          </View>
        ) : null}

        <View className={styles.cardDivider} />

        <Picker
          mode="date"
          value={startDate}
          start="2020-01-01"
          end="2035-12-31"
          onChange={(event) => setStartDate(event.detail.value)}
        >
          <View className={styles.configRow}>
            <Text className={styles.configLabel}>计划开始日期</Text>
            <View className={styles.configValue}>
              <Text className={styles.configValueText}>
                {dayjs(startDate).format('YYYY年M月D日')}
              </Text>
              <Text className={styles.configArrow}>›</Text>
            </View>
          </View>
        </Picker>
      </View>

      <View className={styles.sectionHeader}>
        <Text className={styles.sectionTitle}>动作</Text>
        <View className={styles.sectionRight}>
          <Text className={styles.sectionExtra}>
            {exercises.length} 个 · {exercises.reduce((sum, item) => sum + item.sets.length, 0)} 组
          </Text>
          {exercises.length >= 2 ? (
            <View className={styles.supersetBtn} onClick={openSuperset}>
              <Text className={styles.supersetBtnText}>超级组</Text>
            </View>
          ) : null}
        </View>
      </View>

      {moveMode ? (
        <View className={styles.moveBar}>
          <Text className={styles.moveBarText}>按住动作上下拖动排序</Text>
          <View className={styles.moveBarDone} onClick={exitMoveMode}>
            <Text className={styles.moveBarDoneText}>完成</Text>
          </View>
        </View>
      ) : null}

      {exercises.map((item, index) => {
        const info = getExerciseById(item.exerciseId);
        const exerciseName = info ? info.name : '已下架';
        const muscleTag = info ? exerciseMuscleTag(info, item.variants) : undefined;
        const badges = variantBadges(exerciseName, item.variants);
        /** 组编号：普通组 1、2；递减组 2-1 递减 / 2-2 递减 */
        const labels = setLabels(item.sets);
        const isCardio = info?.muscle === 'cardio';
        /** 有氧目标时长：没设过就用默认 30 分钟 */
        const cardioMinutes = item.targetDurationMin ?? DEFAULT_CARDIO_MIN;
        const assist = isAssistExercise(item.exerciseId);
        const addedMode = hasAddedLoad(item.variants);
        // 杠铃类动作固定按「杆+总杠铃片」记重，杆重按杠铃 / 小直杠 区分
        const barbellLoad = barbellBarWeight(exerciseName, item.variants);
        // 哑铃类动作按单只哑铃记重
        const dumbbellLoad = isDumbbellExercise(exerciseName, item.variants);
        // 标签区可点开修改
        const editableGroups = variantGroupsOf(exerciseName, item.variants);
        const editableTags = editableGroups.length > 0 || supportsEquipmentName(exerciseName);
        // 折叠状态：只留标题行，点一下展开（同时折叠其他动作）
        // 折叠状态：只留标题行，点一下展开（同时折叠其他动作）；排序模式 / 拖动中强制全部折叠
        const isOpen = activeKey === item.key && !dragKey && !moveMode;
        const superset = item.supersetId ? supersetMap[item.supersetId] : '';
        /** 标签默认只显示一行：按估算宽度决定放几个，剩下的收成「+N」 */
        const tagOpen = !!tagExpanded[item.key];
        let tagFit = 0;
        let tagWidth = 0;
        for (let i = 0; i < badges.length; i += 1) {
          const width = badges[i].label.length * 25 + 40;
          const hasMore = i < badges.length - 1;
          if (tagFit > 0 && tagWidth + width + (hasMore ? 90 : 0) > 410) break;
          tagWidth += width;
          tagFit += 1;
        }
        const overflowTags = badges.length - tagFit;
        const visibleBadges = tagOpen ? badges : badges.slice(0, tagFit);
        return (
          <View
            key={item.key}
            id={`ex-${item.key}`}
            className={classnames(
              styles.exerciseCard,
              !isOpen && styles.exerciseCardCollapsed,
              dragKey === item.key && styles.exerciseCardDragging
            )}
            style={cardDragStyle(index)}
            onTouchStart={(event) => handleDragTouchStart(item, event)}
            onTouchMove={handleDragTouchMove}
            onTouchEnd={handleDragTouchEnd}
            onTouchCancel={handleDragTouchEnd}
          >
            <View
              className={styles.exerciseHeader}
              onClick={() => {
                // 拖动排序中不响应展开
                if (dragKey || moveMode) return;
                // 点整行只负责展开，不打开标签编辑，避免误点；编辑只走动作名和标签
                if (!isOpen) setActiveKey(item.key);
              }}
            >
              <View className={styles.exerciseTitleWrap}>
                <View className={styles.exerciseNameRow}>
                  <Text
                    className={styles.exerciseName}
                    numberOfLines={2}
                    onClick={(event) => {
                      // 备注所有动作都能加，所以任何动作名都可以点开编辑
                      event.stopPropagation();
                      if (!isOpen) {
                        setActiveKey(item.key);
                        return;
                      }
                      openVariantEditor(item);
                    }}
                  >
                    {exerciseName}
                    {item.note ?? ''}
                    {item.equipmentName ? `（${item.equipmentName}）` : ''}
                  </Text>
                  {/* 训练部位：跟动作名同一行，右对齐 */}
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
                  </View>
                </View>
                {/* 变式标签 + 操作按钮：同一行，按钮固定贴右边 */}
                <View className={styles.exerciseMetaRow}>
                  {editableTags ? (
                    <View
                      className={styles.exerciseMeta}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!isOpen) {
                          setActiveKey(item.key);
                          return;
                        }
                        openVariantEditor(item);
                      }}
                    >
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
                        {overflowTags > 0 ? (
                          <Text
                            className={styles.exerciseTagMore}
                            onClick={(event) => {
                              event.stopPropagation();
                              setTagExpanded((prev) => ({ ...prev, [item.key]: !tagOpen }));
                            }}
                          >
                            {tagOpen ? '收起' : `+${overflowTags}`}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                  <View className={styles.exerciseActions}>
                    <View
                      className={classnames(
                        styles.iconBtn,
                        dragKey === item.key && styles.iconBtnDragging
                      )}
                      onClick={(event) => {
                        event.stopPropagation();
                        openItemMore(item);
                      }}
                    >
                      <Text className={styles.iconBtnText}>⋯</Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>

            {copyUndo?.key === item.key ? (
              <View className={styles.copyAppliedBar}>
                <Text className={styles.copyAppliedText} numberOfLines={1}>
                  ✓ 已沿用 {copyUndo.dateLabel} 的{exerciseName}安排
                </Text>
                <Text className={styles.copyUndo} onClick={undoExerciseHistory}>
                  撤回
                </Text>
              </View>
            ) : null}

            {isOpen ? (
              isCardio ? (
              <>
                <View className={styles.cardioCard}>
                  <View className={styles.cardioHead}>
                    <Text className={styles.cardioLabel}>目标时长</Text>
                    <View className={styles.cardioAdjust}>
                      <View
                        className={classnames(
                          styles.cardioStep,
                          cardioMinutes <= 5 && styles.cardioStepDisabled
                        )}
                        onClick={() =>
                          updateItem(item.key, {
                            targetDurationMin: Math.max(5, cardioMinutes - 5)
                          })
                        }
                      >
                        <Text className={styles.cardioStepText}>−</Text>
                      </View>
                      <Text className={styles.cardioBigValue}>{cardioMinutes}</Text>
                      <Text className={styles.cardioBigUnit}>分钟</Text>
                      <View
                        className={classnames(
                          styles.cardioStep,
                          cardioMinutes >= 300 && styles.cardioStepDisabled
                        )}
                        onClick={() =>
                          updateItem(item.key, {
                            targetDurationMin: Math.min(300, cardioMinutes + 5)
                          })
                        }
                      >
                        <Text className={styles.cardioStepText}>+</Text>
                      </View>
                    </View>
                  </View>

                  <View className={styles.cardioPresets}>
                    {CARDIO_MIN_PRESETS.map((value) => (
                      <View
                        key={value}
                        className={classnames(
                          styles.cardioPreset,
                          cardioMinutes === value && styles.cardioPresetOn
                        )}
                        onClick={() => updateItem(item.key, { targetDurationMin: value })}
                      >
                        <Text
                          className={classnames(
                            styles.cardioPresetText,
                            cardioMinutes === value && styles.cardioPresetTextOn
                          )}
                        >
                          {value}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* 器械参数：跑步机速度/坡度、划船机距离等，按动作类型出现 */}
                  {(() => {
                    const fields = cardioFieldsOf(exerciseName).filter(
                      (field) => field.key !== 'durationMin'
                    );
                    if (!fields.length) return null;
                    const target = item.cardioTarget ?? {};
                    const setTarget = (key: CardioFieldKey, value?: number | string) => {
                      const next = { ...target };
                      if (value === undefined || value === '' || value === 0) {
                        delete next[key];
                      } else {
                        next[key] = value;
                      }
                      updateItem(item.key, {
                        cardioTarget: Object.keys(next).length ? next : undefined
                      });
                    };
                    const speed = Number(target.speedKmh) || 0;
                    const distance =
                      exerciseName === '跑步机' ? treadmillDistanceKm(cardioMinutes, speed) : null;
                    const pace = distance ? paceTextOf(cardioMinutes, distance) : null;
                    return (
                      <View className={styles.cardioFields}>
                        {fields.map((field) => {
                          const value = target[field.key];
                          if (field.kind === 'segment') {
                            return (
                              <View key={field.key} className={styles.cardioFieldRow}>
                                <Text className={styles.cardioLabel}>{field.label}</Text>
                                <View className={styles.cardioSegments}>
                                  {(field.options ?? []).map((option) => (
                                    <View
                                      key={option.value}
                                      className={classnames(
                                        styles.cardioSegment,
                                        value === option.value && styles.cardioSegmentOn
                                      )}
                                      onClick={() =>
                                        setTarget(
                                          field.key,
                                          value === option.value ? undefined : option.value
                                        )
                                      }
                                    >
                                      <Text
                                        className={classnames(
                                          styles.cardioSegmentText,
                                          value === option.value && styles.cardioSegmentTextOn
                                        )}
                                      >
                                        {option.label}
                                      </Text>
                                    </View>
                                  ))}
                                </View>
                              </View>
                            );
                          }
                          return (
                            <View key={field.key} className={styles.cardioFieldRow}>
                              <Text className={styles.cardioLabel}>{field.label}</Text>
                              <View className={styles.cardioFieldBox}>
                                <Input
                                  className={styles.cardioFieldInput}
                                  type={field.decimal ? 'digit' : 'number'}
                                  value={value !== undefined ? String(value) : ''}
                                  placeholder={field.placeholder}
                                  placeholderStyle="color:#4a4a55"
                                  onInput={(event) => {
                                    const text = event.detail.value;
                                    const num = field.decimal
                                      ? parseFloat(text) || 0
                                      : parseInt(text, 10) || 0;
                                    setTarget(field.key, num);
                                  }}
                                />
                                <Text className={styles.cardioFieldUnit}>{field.unit}</Text>
                              </View>
                            </View>
                          );
                        })}
                        {distance ? (
                          <View className={styles.cardioDerived}>
                            <Text className={styles.cardioDerivedLabel}>自动计算</Text>
                            <Text className={styles.cardioDerivedText}>
                              {distance} 公里{pace ? ` · 配速 ${pace}` : ''}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    );
                  })()}

                  <View className={styles.cardioIntensity}>
                    <Text className={styles.cardioLabel}>强度</Text>
                    <View className={styles.cardioSegments}>
                      {CARDIO_INTENSITY_OPTIONS.map((option) => (
                        <View
                          key={option.value}
                          className={classnames(
                            styles.cardioSegment,
                            item.targetIntensity === option.value && styles.cardioSegmentOn
                          )}
                          onClick={() =>
                            updateItem(item.key, {
                              targetIntensity:
                                item.targetIntensity === option.value ? undefined : option.value
                            })
                          }
                        >
                          <Text
                            className={classnames(
                              styles.cardioSegmentText,
                              item.targetIntensity === option.value &&
                                styles.cardioSegmentTextOn
                            )}
                          >
                            {option.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>
                <View className={styles.setActionRow}>
                  <View
                    className={styles.historyBtnWide}
                    onClick={() => openHistory(item)}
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
                    {isTimedExercise(item.exerciseId) ? '秒数' : '次数'}
                  </Text>
                  <Text className={styles.headRemove} />
                </View>

                {item.sets.map((set, setIndex) => (
                  <React.Fragment key={`${set.id}-${rowRevision}`}>
                    <PlanSetRow
                      label={labels[setIndex]}
                      set={set}
                      assist={assist}
                      addedMode={addedMode}
                      timed={isTimedExercise(item.exerciseId)}
                      onPatch={(patch) => {
                        updatePlanSet(item.key, set.id, patch);
                        if ('weight' in patch || 'reps' in patch || 'addedWeight' in patch) {
                          markSetEdit(item.key, set.id);
                        }
                      }}
                      onRemove={() => handleSetRemove(item.key, set.id, exerciseName)}
                      onEditEnd={handleSetEditEnd}
                    />
                    {applyTip && applyTip.sourceId === set.id ? (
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
                  </React.Fragment>
                ))}

                <View className={styles.setActionRow}>
                  <View
                    className={styles.historyBtnWide}
                    onClick={() => openHistory(item)}
                  >
                    <Text className={styles.setActionText}>历史日训</Text>
                  </View>
                  <View className={styles.addSet} onClick={() => addPlanSet(item.key)}>
                    <Text className={styles.setActionText}>+ 添加一组</Text>
                  </View>
                </View>

                <View
                  className={styles.configRow}
                  onClick={() => selectRest(item.key, item.restSeconds)}
                >
                  <Text className={styles.configLabel}>组间休息</Text>
                  <View className={styles.configValue}>
                    <Text className={styles.configValueText}>{item.restSeconds} 秒</Text>
                    <Text className={styles.configArrow}>›</Text>
                  </View>
                </View>
              </>
              )
            ) : null}
          </View>
        );
      })}

      {exercises.length ? null : (
        <View className={styles.emptyTip}>
          <Text className={styles.emptyText}>还没有动作，点击下方按钮添加</Text>
        </View>
      )}

      <View className={styles.bottomBar}>
        <View className={styles.addBtn} onClick={() => setPickerVisible(true)}>
          <Text className={styles.addBtnText}>添加动作</Text>
        </View>
        <View className={styles.saveBtn} onClick={handleSave}>
          <Text className={styles.saveBtnText}>保存计划</Text>
        </View>
      </View>

      {/* 动作的「···」菜单 */}
      <ActionSheet
        visible={!!moreItem}
        items={moreItems}
        danger="删除动作"
        onClose={() => setMoreKey(null)}
        onSelect={(action) => {
          setMoreKey(null);
          runItemMore(action);
        }}
      />

      {/* 超级组弹层：勾选要合并的动作，至少 2 个 */}
      <SupersetPicker
        visible={supersetOpen}
        exercises={exercises}
        onClose={() => setSupersetOpen(false)}
        onConfirm={mergeSuperset}
      />

      {/* 标签编辑器：点动作名下面的标签打开，改完点确定 */}
      {variantEditItem ? (
        <View className={styles.variantMask} onClick={() => setVariantEditKey(null)}>
          <View className={styles.variantSheet} onClick={(event) => event.stopPropagation()}>
            <ScrollView scrollY className={styles.variantScroll}>
            <View className={styles.variantHead}>
              <View className={styles.variantHeadMain}>
                <Text className={styles.variantTitle}>{variantEditName}</Text>
                {supportsEquipmentName(variantEditName) ? (
                  <Input
                    className={styles.variantHeadInput}
                    value={equipmentDraft}
                    maxlength={12}
                    placeholder={equipmentNamePlaceholder(variantEditName)}
                    placeholderStyle="color:#4a4a55"
                    adjustPosition={false}
                    onInput={(event) => setEquipmentDraft(event.detail.value)}
                  />
                ) : null}
              </View>
              <View className={styles.variantClose} onClick={() => setVariantEditKey(null)}>
                <Text className={styles.variantCloseText}>✕</Text>
              </View>
            </View>

            <View className={styles.variantBody}>
              {variantEditGroups.map((group) => (
              <View key={group.key} className={styles.variantRow}>
                <Text className={styles.variantLabel}>{group.label}</Text>
                <View className={styles.variantOptions}>
                  {variantOptionsOf(variantEditName, group.key, variantDraft).map((option) => {
                    const active = variantDraft[group.key] === option.key;
                    return (
                      <View
                        key={option.key}
                        className={classnames(
                          styles.variantChip,
                          active && styles.variantChipActive
                        )}
                        onClick={() =>
                          setVariantDraft((prev) =>
                            reconcileVariants(variantEditName, {
                              ...prev,
                              [group.key]: option.key
                            })
                          )
                        }
                      >
                        <Text
                          className={classnames(
                            styles.variantChipText,
                            active && styles.variantChipTextActive
                          )}
                        >
                          {option.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}

            {/* 写死的变式：灰着显示，只是让用户看 */}
            {lockedVariantsOf(variantEditName, variantDraft).map((locked) => (
              <View key={locked.groupKey} className={styles.variantRow}>
                <Text className={styles.variantLabel}>{locked.groupLabel}</Text>
                <View className={styles.variantOptions}>
                  <View className={classnames(styles.variantChip, styles.variantChipLocked)}>
                    <Text
                      className={classnames(
                        styles.variantChipText,
                        styles.variantChipTextLocked
                      )}
                    >
                      {locked.optionLabel}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
            {/* 备注：所有动作都能写，练的时候直接带进训练 */}
            <View className={styles.variantRow}>
              <Text className={styles.variantLabel}>备注（选填）</Text>
              <Textarea
                className={styles.noteInput}
                value={noteDraft}
                maxlength={60}
                autoHeight
                adjustPosition={false}
                placeholder="记一句自己的感受，例如：握窄一点更稳"
                placeholderStyle="color:#4a4a55"
                onInput={(event) => setNoteDraft(event.detail.value)}
              />
            </View>
            </View>

            {/* 底部固定行：确定在最右边 */}
            <View className={styles.variantActions}>
              <View className={styles.variantConfirm} onClick={saveVariantEditor}>
                <Text className={styles.variantConfirmText}>确定</Text>
              </View>
            </View>
            </ScrollView>
          </View>
        </View>
      ) : null}

      <ExercisePicker
        visible={pickerVisible}
        single
        singleHint="点一下即可添加，一次加一个"
        singleConfirmText="添加"
        title={primaryMuscle ? `添加动作 · ${MUSCLE_LABELS[primaryMuscle]}` : '添加动作'}
        confirmText="添加"
        defaultMuscle={primaryMuscle}
        onClose={() => setPickerVisible(false)}
        onConfirm={addExercises}
      />

      {/* 替换动作：默认同部位 + 相近动作排前面，点一下即替换 */}
      <ExercisePicker
        visible={!!replaceKey}
        single
        title="替换动作"
        defaultMuscle={replaceInfo?.muscle ?? null}
        similarToId={replaceTarget?.exerciseId}
        onClose={() => setReplaceKey(null)}
        onConfirm={(items) => {
          const picked = items[0];
          if (replaceKey && picked) replaceItem(replaceKey, picked);
          setReplaceKey(null);
        }}
      />
    </View>
  );
};

export default PlanEditPage;
