﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿import React, { useMemo, useState } from 'react';
import { View, Text, Image, Button } from '@tarojs/components';
import { Input, Picker } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
import dayjs from 'dayjs';
import {
  DEFAULT_CARDIO_MIN,
  cardioFieldsOf,
  getCardioIntensityLabel,
  getFeelOption,
  treadmillDistanceKm
} from '@/constants';
import { formatSetWeight, isDateToday, withAlpha } from '@/utils/format';
import { navigateBack, navigateTo, showToast, switchTab } from '@/utils/taro';
import { saveJSON, STORAGE_KEYS } from '@/utils/storage';
import classnames from 'classnames';
import { usePlanStore } from '@/store/usePlanStore';
import { useSessionStore } from '@/store/useSessionStore';
import { useProfileStore } from '@/store/useProfileStore';
import { exerciseMuscleTag, getExerciseById } from '@/store/useExerciseStore';
import { variantBadges } from '@/data/exerciseVariants';
import { decodePlan, encodePlan, shareExercisesOf, toLocalPlan } from '@/utils/planShare';
import MuscleTag from '@/components/MuscleTag';
import EmptyState from '@/components/EmptyState';
import SessionExerciseReview from '@/components/SessionExerciseReview';
import {
  displayPlanName,
  exerciseReports,
  feelMessage,
  feelScoreOutOf100,
  formatVolume,
  isCardioPlan,
  isTimedExercise,
  planCardioTargetMin,
  planMuscleTags,
  sessionCardioDistanceKm,
  sessionCardioMin,
  sessionComparison,
  sessionDisplayCalories,
  sessionTotalSets,
  sessionTotalWeight,
  setLabels,
  supersetLetters
} from '@/utils/workout';
import { muscleImageOf } from '@/utils/muscleImage';
import type { PlanExercise, SessionExercise } from '@/types';
import { usePageTheme } from '@/hooks/usePageTheme';
import homeStyles from '../home/index.module.scss';
import styles from './index.module.scss';

/**
 * 有氧动作的时长：
 * 计划模板读 targetDurationMin；已完成的计划读那一次训练记录里填的实际时长。
 */
function cardioMinutesOf(
  item: PlanExercise | SessionExercise,
  fallback?: number
): number {
  const target = (item as { targetDurationMin?: number }).targetDurationMin;
  if (typeof target === 'number') return target;
  const hit = item.sets.find(
    (set) => typeof (set as { durationMin?: number }).durationMin === 'number'
  );
  const actual = (hit as { durationMin?: number } | undefined)?.durationMin;
  return actual ?? fallback ?? DEFAULT_CARDIO_MIN;
}

/**
 * 有氧的器械参数（速度 / 坡度 / 距离 / 档位 / 个数）：
 * 计划模板读 cardioTarget，训练记录读那一组，老数据里的手填字段也兜底展示。
 */
function cardioDetailTags(item: PlanExercise | SessionExercise): string[] {
  const name = getExerciseById(item.exerciseId)?.name ?? '';
  if (!name) return [];
  const isPlan = 'cardioTarget' in item;
  const raw = (isPlan
    ? item.cardioTarget
    : (item as SessionExercise).sets?.[0]) as
    | Record<string, string | number | undefined>
    | undefined;
  if (!raw) return [];

  const tags: string[] = [];
  cardioFieldsOf(name)
    .filter((field) => field.key !== 'durationMin')
    .forEach((field) => {
      const value = raw[field.key];
      if (value === undefined || value === '' || value === 0) return;
      if (field.kind === 'segment') {
        const hit = field.options?.find((option) => option.value === value);
        if (hit) tags.push(hit.label);
        return;
      }
      tags.push(`${value}${field.unit}`);
    });

  // 跑步机：按速度 × 时长补上距离（新记录已存，老记录没有）
  if (name === '跑步机') {
    const minutes =
      (item as PlanExercise).targetDurationMin ??
      (item as SessionExercise).sets?.[0]?.durationMin;
    const distance = treadmillDistanceKm(minutes, Number(raw.speedKmh) || undefined);
    if (distance) tags.push(`${distance} 公里`);
  }

  // 老数据：手写的配速 / 坡度 / 阻力
  (['pace', 'incline', 'resistance'] as const).forEach((key) => {
    const value = raw[key];
    if (typeof value === 'string' && value.trim()) tags.push(value.trim());
  });

  return tags;
}

const PlanDetailPage: React.FC = () => {
  const themeClass = usePageTheme();
  const router = useRouter();
  const planId = router.params?.id || '';
  /** 好友分享进来的计划：内容在链接里，不落库，用详情页原样展示 */
  const sharedRaw = router.params?.d;
  const shared = useMemo(() => (sharedRaw ? decodePlan(sharedRaw) : null), [sharedRaw]);
  const storePlan = usePlanStore((state) => state.plans.find((item) => item.id === planId));
  const addPlan = usePlanStore((state) => state.addPlan);
  const updatePlan = usePlanStore((state) => state.updatePlan);
  const plan = useMemo(
    () =>
      shared
        ? {
            id: '__shared__',
            name: shared.name,
            startDate: shared.startDate,
            primaryMuscle: shared.primaryMuscle,
            secondaryMuscles: shared.secondaryMuscles,
            exercises: shared.exercises,
            createdAt: 0,
            updatedAt: 0
          }
        : storePlan,
    [shared, storePlan]
  );
  const [sharedSaved, setSharedSaved] = useState(false);
  const active = useSessionStore((state) => state.active);
  const sessions = useSessionStore((state) => state.sessions);
  const profile = useProfileStore((state) => state.profile);

  /** 顶部 Tab：动作安排 / 训练复盘。用户点过之后以用户的选择为准 */
  const [tabPick, setTabPick] = useState<'exercises' | 'report' | null>(null);
  /** 计划名称就地编辑 */
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const nameCommitState = useMemo(() => ({ locked: false }), []);

  /** 主次训练部位包含多选，点击标签进入完整设置 */
  const openPlanSettings = () => {
    if (!plan) return;
    if (shared) {
      showToast({ title: '先保存到我的计划才能修改', icon: 'none' });
      return;
    }
    navigateTo({ url: `/pages/plan-edit/index?id=${plan.id}` });
  };

  const beginNameEdit = () => {
    if (!plan) return;
    if (shared) {
      showToast({ title: '先保存到我的计划才能修改', icon: 'none' });
      return;
    }
    nameCommitState.locked = false;
    setNameDraft(plan.name);
    setEditingName(true);
  };

  const commitName = (value = nameDraft) => {
    if (!plan || nameCommitState.locked) return;
    nameCommitState.locked = true;
    const trimmed = value.trim();
    setEditingName(false);
    if (!trimmed) {
      setNameDraft(plan.name);
      showToast({ title: '计划名称不能为空', icon: 'none' });
      return;
    }
    if (trimmed !== plan.name) {
      updatePlan({ ...plan, name: trimmed, updatedAt: Date.now() });
      showToast({ title: '计划名称已更新', icon: 'none' });
    }
  };

  const changeStartDate = (nextDate: string) => {
    if (!plan || nextDate === plan.startDate) return;
    updatePlan({ ...plan, startDate: nextDate, updatedAt: Date.now() });
    showToast({ title: '开始日期已更新', icon: 'none' });
  };

  /** 分享给好友：计划被打包进路径参数，对方点开即可在详情页查看并保存 */
  useShareAppMessage(() => {
    // 分享完成后回首页（计划列表已并入首页）
    saveJSON(STORAGE_KEYS.planResetExpand, true);
    setTimeout(() => switchTab({ url: '/pages/home/index' }), 600);

    // 从分享链接点进来的，原样再转给下一个好友
    if (sharedRaw) {
      return {
        title: shared ? `分享训练计划：${shared.name}` : '来日训记，一起记录每次训练',
        path: `/pages/plan-detail/index?d=${sharedRaw}`
      };
    }

    // 页面上显示什么就分享什么：
    // 已完成计划 → 打包这次实际练的动作和组；未开始 → 打包计划模板
    const record = plan ? sessions.find((item) => item.planId === plan.id) : undefined;
    const exercises = plan ? shareExercisesOf(plan, record) : [];
    return {
      title: plan ? `分享训练计划：${plan.name}` : '来日训记，一起记录每次训练',
      path:
        plan && exercises.length
          ? `/pages/plan-detail/index?d=${encodePlan({ ...plan, exercises })}`
          : '/pages/plans/index'
    };
  });

  /** 点动作行 → 进计划编辑页并定位到该动作（点击就是要改计划） */
  const openExerciseEdit = (key: string) => {
    if (!plan) return;
    if (shared) {
      showToast({ title: '先保存到我的计划才能修改', icon: 'none' });
      return;
    }
    const focus = plan.exercises.some((item) => item.key === key) ? `&focusKey=${key}` : '';
    navigateTo({ url: `/pages/plan-edit/index?id=${plan.id}${focus}` });
  };

  /** 分享进来的计划：存一份到自己名下，并直接进编辑页改 */
  const copyAndEditShared = () => {
    if (!shared || sharedSaved) return;
    const local = toLocalPlan(shared);
    addPlan(local);
    setSharedSaved(true);
    showToast({ title: '已保存到我的计划', icon: 'success' });
    setTimeout(() => {
      navigateTo({ url: `/pages/plan-edit/index?id=${local.id}` });
    }, 600);
  };

  /**
   * 复制并新建：带着原计划内容直接进编辑页（开始日期默认今天），
   * 不直接落库：退出保存成草稿，点「保存计划」后才成为待完成计划。
   */
  const copyPlan = () => {
    if (!plan) return;
    // 保存后回首页时展开顶部计划
    saveJSON(STORAGE_KEYS.planResetExpand, true);
    navigateTo({ url: `/pages/plan-edit/index?copyFrom=${plan.id}` });
  };

  if (!plan) {
    return (
      <View className={classnames(styles.page, themeClass)}>
        <View className={styles.emptyWrap}>
          <EmptyState
            glyph="🔍"
            title="计划不存在"
            desc="该计划可能已被删除"
            actionText="返回"
            onAction={() => navigateBack()}
          />
        </View>
      </View>
    );
  }

  /** 该计划是不是当前正在进行的那场训练 */
  const planRunning = active?.planId === plan.id;

  /** 该计划最新的那条训练记录：用于展示训练心得评分 */
  const planRecord = sessions.find((item) => item.planId === plan.id);
  /**
   * 已完成：列表按这次实际练的动作展示。
   * 训练时删掉的动作不会出现在记录里，就不会再显示（计划模板本身不变，复制计划仍是完整的）。
   */
  const listExercises = planRecord ? planRecord.exercises : plan.exercises;
  /** 超级组编号 → A/B/C… */
  const supersetMap = useMemo(
    () => supersetLetters(listExercises as { supersetId?: string }[]),
    [listExercises]
  );
  /**
   * 有氧模板时长：已完成计划展示实际记录，老记录里没存时长时用模板值兜底。
   */
  const cardioTemplateMinutes = new Map<string, number>();
  plan.exercises.forEach((entry) => {
    if (typeof entry.targetDurationMin === 'number') {
      cardioTemplateMinutes.set(entry.exerciseId, entry.targetDurationMin);
    }
  });
  const planFeelScore = planRecord ? feelScoreOutOf100(planRecord) : null;

  /** 要展示的系统评价分数 */
  const displayScore = planFeelScore;
  /** 训练复盘：有训练记录时在第二个 Tab 里展示 */
  const showReport = profile.noteEnabled && planRecord !== undefined;
  /** 当前 Tab：有报告时默认落在「训练复盘」，用户切过之后以用户为准 */
  const activeTab: 'exercises' | 'report' = showReport ? tabPick ?? 'report' : 'exercises';
  /** 切 Tab 后回到页面顶部，避免从长列表切过去时停在中间 */
  const pickTab = (next: 'exercises' | 'report') => {
    setTabPick(next);
    Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
  };
  /** 已经保存过的自我评价 */
  const savedNote = planRecord?.selfNote;

  /** 和上一次同类训练的对比（容量 / 组数 / 时长 / 评分） */
  const planComparison = planRecord ? sessionComparison(planRecord, sessions) : null;
  /** 动作复盘里要挂的 PR 徽标 */
  const prBadges: Record<string, string> = {};
  if (planRecord) {
    exerciseReports(planRecord, sessions).forEach((row) => {
      if (row.isPr && row.prGain) prBadges[row.key] = `PR +${row.prGain}kg`;
    });
  }

  /** 每个动作在最近一次训练里的红绿灯（按动作 id 取） */
  const feelByExercise = new Map<string, number>();
  planRecord?.exercises.forEach((item) => {
    if (typeof item.feel === 'number') feelByExercise.set(item.exerciseId, item.feel);
  });

  /** 展示用部位：主训在最前，其后是次训 */
  const muscleTags = planMuscleTags(plan, 99);
  const primary = muscleTags[0] ?? 'other';
  const isToday = isDateToday(plan.startDate);
  const isFuture = plan.startDate
    ? dayjs(plan.startDate).startOf('day').isAfter(dayjs().startOf('day'))
    : false;
  const headerBg = muscleImageOf(primary);
  const cardioOnly = isCardioPlan(plan.exercises);
  const headerCardioMin = planRecord
    ? sessionCardioMin(planRecord)
    : planCardioTargetMin(plan.exercises);
  const headerCardioKm = planRecord ? sessionCardioDistanceKm(planRecord) : null;
  const headerBurn = planRecord
    ? sessionDisplayCalories(planRecord, profile.weight ?? 0, profile.gender)
    : { value: null, estimated: true, estimate: null, actual: null };
  const statusText = planRecord ? '已完成' : planRunning ? '进行中' : '待完成';
  const statusClass = planRecord
    ? homeStyles.doneBadge
    : planRunning
      ? homeStyles.runningBadge
      : homeStyles.pendingBadge;

  return (
    <View className={classnames(styles.page, themeClass)}>
      <View className={styles.planHeaderWrap}>
        <View
          className={classnames(
            homeStyles.planCard,
            headerBg && homeStyles.planCardWithImage,
            isToday && homeStyles.planCardToday
          )}
        >
          {headerBg ? (
            <>
              <Image className={homeStyles.cardImage} src={headerBg} mode="aspectFill" />
              <View className={homeStyles.cardScrim} />
            </>
          ) : null}

          <View className={homeStyles.planCardBody}>
            <View className={homeStyles.planTop}>
              {plan.startDate && !shared ? (
                <Picker
                  mode="date"
                  value={plan.startDate}
                  start="2020-01-01"
                  end="2035-12-31"
                  onChange={(event) => changeStartDate(event.detail.value)}
                >
                  <Text className={homeStyles.planDate}>
                    {dayjs(plan.startDate).format('M月D日')}
                    {isToday ? '（今日）' : isFuture ? '（未来）' : ''}
                  </Text>
                </Picker>
              ) : (
                <Text className={homeStyles.planDate}>
                  {plan.startDate
                    ? `${dayjs(plan.startDate).format('M月D日')}${
                        isToday ? '（今日）' : isFuture ? '（未来）' : ''
                      }`
                    : '未设置日期'}
                </Text>
              )}
              <Text className={statusClass}>{statusText}</Text>
            </View>

            <View className={homeStyles.planNameRow}>
              {editingName ? (
                <Input
                  className={styles.planHeaderNameInput}
                  value={nameDraft}
                  autoFocus
                  maxlength={16}
                  confirmType="done"
                  onInput={(event) => setNameDraft(event.detail.value)}
                  onBlur={() => commitName()}
                  onConfirm={(event) => commitName(event.detail.value)}
                />
              ) : (
                <Text className={homeStyles.planCardName} onClick={beginNameEdit}>
                  {displayPlanName(plan)}
                </Text>
              )}
            </View>

            <View className={homeStyles.planCardTags} onClick={openPlanSettings}>
              {plan.exercises.length ? (
                muscleTags.map((muscle, index) => (
                  <MuscleTag
                    key={muscle}
                    muscle={muscle}
                    solid={index === 0}
                    className={homeStyles.planTag}
                  />
                ))
              ) : (
                <Text className={homeStyles.noMuscle}>还没有动作</Text>
              )}
            </View>

            <View className={homeStyles.statsRow}>
              <View className={homeStyles.statItem}>
                <Text className={homeStyles.statValue}>
                  {cardioOnly ? (
                    headerCardioMin ? (
                      <>
                        {headerCardioMin}
                        <Text className={homeStyles.statUnit}>min</Text>
                      </>
                    ) : (
                      '—'
                    )
                  ) : (
                    <>
                      {planRecord ? formatVolume(sessionTotalWeight(planRecord)) : '—'}
                      {planRecord ? <Text className={homeStyles.statUnit}>kg</Text> : null}
                    </>
                  )}
                </Text>
                <Text className={homeStyles.statLabel}>
                  {cardioOnly ? '总时长' : '总重量'}
                </Text>
              </View>
              <View className={homeStyles.statDivider} />
              <View className={homeStyles.statItem}>
                <Text className={homeStyles.statValue}>
                  {cardioOnly ? (
                    headerCardioKm !== null ? (
                      <>
                        {headerCardioKm}
                        <Text className={homeStyles.statUnit}>km</Text>
                      </>
                    ) : (
                      '—'
                    )
                  ) : (
                    <>
                      {planRecord ? sessionTotalSets(planRecord) : '—'}
                      {planRecord ? <Text className={homeStyles.statUnit}>组</Text> : null}
                    </>
                  )}
                </Text>
                <Text className={homeStyles.statLabel}>
                  {cardioOnly ? '总距离' : '总组数'}
                </Text>
              </View>
              <View className={homeStyles.statDivider} />
              <View className={homeStyles.statItem}>
                <Text className={homeStyles.statValue}>
                  {listExercises.length}
                  <Text className={homeStyles.statUnit}>个</Text>
                </Text>
                <Text className={homeStyles.statLabel}>动作数</Text>
              </View>
              <View className={homeStyles.statDivider} />
              <View className={homeStyles.statItem}>
                <Text className={homeStyles.statValue}>
                  {headerBurn.value !== null ? (
                    <>
                      {headerBurn.estimated ? (
                        <Text className={homeStyles.statEstimate}>≈</Text>
                      ) : null}
                      {headerBurn.value}
                      <Text className={homeStyles.statUnit}>kcal</Text>
                    </>
                  ) : (
                    '—'
                  )}
                </Text>
                <Text className={homeStyles.statLabel}>消耗</Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* 双 Tab：有训练记录时把「动作安排」和「训练复盘」分屏，报告不用再翻到底部 */}
      {showReport ? (
        <View className={styles.tabBar}>
          <View
            className={classnames(
              styles.tabItem,
              activeTab === 'exercises' && styles.tabItemOn
            )}
            onClick={() => pickTab('exercises')}
          >
            <Text
              className={classnames(
                styles.tabText,
                activeTab === 'exercises' && styles.tabTextOn
              )}
            >
              动作安排
            </Text>
          </View>
          <View
            className={classnames(styles.tabItem, activeTab === 'report' && styles.tabItemOn)}
            onClick={() => pickTab('report')}
          >
            <Text
              className={classnames(styles.tabText, activeTab === 'report' && styles.tabTextOn)}
            >
              训练复盘
            </Text>
          </View>
        </View>
      ) : null}

      {activeTab === 'exercises' ? (
        <>
          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>动作安排</Text>
          </View>

          {listExercises.length ? (
        <View className={styles.list}>
          {listExercises.map((item, index) => {
            const info = getExerciseById(item.exerciseId);
            const badges = variantBadges(info ? info.name : '已下架', item.variants);
            /** 有氧的器械参数：速度 / 坡度 / 距离 / 档位 / 个数 */
            const cardioTags = info?.muscle === 'cardio' ? cardioDetailTags(item) : [];
            /** 组编号：普通组 1、2；递减组 2-1 递减 / 2-2 递减 */
            const setLabelsOfItem = setLabels(item.sets);
            const timed = isTimedExercise(item.exerciseId);
            const feel = profile.noteEnabled
              ? getFeelOption(feelByExercise.get(item.exerciseId))
              : undefined;
            const superset = item.supersetId ? supersetMap[item.supersetId] : '';
            return (
              <View
                key={item.key}
                className={classnames(
                  styles.item,
                  index !== listExercises.length - 1 && styles.itemBorder
                )}
                onClick={() => openExerciseEdit(item.key)}
              >
                <View className={styles.itemHead}>
                  <View className={styles.orderBadge}>
                    <Text className={styles.orderBadgeText}>{index + 1}</Text>
                  </View>
                  <View className={styles.itemMain}>
                    <View className={styles.itemNameRow}>
                      <Text className={styles.itemName} numberOfLines={2}>
                        {info ? info.name : '已下架'}
                        {item.note ?? ''}
                        {item.equipmentName ? `（${item.equipmentName}）` : ''}
                      </Text>
                    </View>
                    <View className={styles.itemMeta}>
                      {badges.length ? (
                        <View className={styles.itemTags}>
                          {badges.map((badge) => (
                            <Text
                              key={badge.label}
                              className={badge.locked ? styles.itemTagLocked : styles.itemTag}
                            >
                              {badge.label}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                      {planRecord && info?.muscle !== 'cardio' ? (
                        <Text className={styles.itemMetaText}>
                          已完成 {item.sets.filter((set) => set.done).length}/
                          {item.sets.length} 组
                        </Text>
                      ) : null}
                      <Text className={styles.itemMetaText}>组间歇 {item.restSeconds}s</Text>
                    </View>
                  </View>
                  <View className={styles.itemSide}>
                    {superset ? (
                      <Text className={styles.itemSupersetTag}>超级组 {superset}</Text>
                    ) : null}
                    {info ? (
                      <MuscleTag
                        {...exerciseMuscleTag(info, item.variants)}
                        className={styles.itemSideTag}
                      />
                    ) : null}
                    {feel ? (
                      <View
                        className={styles.itemFeel}
                        style={{ backgroundColor: withAlpha(feel.color, 0.16) }}
                      >
                        <View
                          className={styles.itemFeelDot}
                          style={{ backgroundColor: feel.color }}
                        />
                        <Text className={styles.itemFeelText} style={{ color: feel.color }}>
                          {feel.label}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* 每组一个框，和「指定计划」页的组行保持一致的排布 */}
                <View className={styles.setList}>
                  {info?.muscle === 'cardio' ? (
                    <>
                      <View className={styles.setRow}>
                        <Text className={styles.setIndex}>1</Text>
                        <View className={styles.setWeightField}>
                          <Text className={styles.setValue}>
                            {cardioMinutesOf(item, cardioTemplateMinutes.get(item.exerciseId))}
                          </Text>
                          <Text className={styles.setUnit}>分钟</Text>
                        </View>
                        {item.targetIntensity ? (
                          <Text className={styles.setIntensity}>
                            {getCardioIntensityLabel(item.targetIntensity)}
                          </Text>
                        ) : null}
                      </View>
                      {cardioTags.length ? (
                        <View className={styles.cardioTagRow}>
                          {cardioTags.map((tag) => (
                            <Text key={tag} className={styles.setCardioTag}>
                              {tag}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : item.sets.length ? (
                    item.sets.map((set, setIndex) => (
                      <View
                        key={set.id}
                        className={classnames(
                          styles.setRow,
                          set.drop && styles.setRowDrop,
                          planRecord && !set.done && styles.setRowSkipped
                        )}
                      >
                        <Text
                          className={classnames(
                            styles.setIndex,
                            set.drop && styles.setIndexDrop
                          )}
                        >
                          {setLabelsOfItem[setIndex]}
                        </Text>
                        <View className={styles.setWeightField}>
                          <Text className={styles.setValue}>{formatSetWeight(set)}</Text>
                          <Text className={styles.setUnit}>kg</Text>
                        </View>
                        <Text className={styles.setTimes}>×</Text>
                        <View className={styles.setRepsField}>
                          <Text className={styles.setValue}>{set.reps || 0}</Text>
                          {timed ? <Text className={styles.setUnit}>秒</Text> : null}
                        </View>
                        {planRecord && !set.done ? (
                          <Text className={styles.skipTag}>未做</Text>
                        ) : null}
                      </View>
                    ))
                  ) : (
                    <Text className={styles.setEmpty}>未设置组</Text>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View className={styles.emptyWrap}>
          <EmptyState
            glyph="📋"
            title="该计划还没有动作"
            desc="先去编辑计划添加动作吧"
            actionText="编辑计划"
            onAction={() => navigateTo({ url: `/pages/plan-edit/index?id=${plan.id}` })}
          />
        </View>
      )}
        </>
      ) : null}

      {/* 训练复盘：有训练记录时在第二个 Tab 里展示 */}
      {activeTab === 'report' && showReport && planRecord ? (
        <>
          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>本次训练</Text>
            <Text className={styles.sectionExtra}>
              {dayjs(planRecord.startedAt).format('M月D日 HH:mm')}
            </Text>
          </View>
          <View className={styles.reportCard}>
            <View className={styles.reportScoreRow}>
              <Text className={styles.reportScore}>{displayScore ?? '—'}</Text>
              <Text className={styles.reportScoreUnit}>/ 100 分</Text>
            </View>
            <Text className={styles.reportMessage}>
              {displayScore !== null
                ? feelMessage(displayScore)
                : '训练完成，干得漂亮！保持这个节奏，继续加油 💪'}
            </Text>

            {planComparison?.prev ? (
              <View className={styles.reportGrid}>
                {[
                  { label: '总重量', text: formatVolume(planComparison.weight.now) },
                  { label: '完成组', text: `${planComparison.sets.now}` },
                  { label: '时长', text: `${planComparison.minutes.now}分` },
                  { label: '评分', text: `${planComparison.score.now}` }
                ].map((cell) => (
                  <View key={cell.label} className={styles.reportCell}>
                    <Text className={styles.reportCellLabel}>{cell.label}</Text>
                    <Text className={styles.reportCellValue}>{cell.text}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <SessionExerciseReview session={planRecord} badges={prBadges} />

            {savedNote ? (
              <>
                <Text className={classnames(styles.resultTitle, styles.selfTitle)}>
                  自我评价
                </Text>
                <Text className={styles.noteSelfText}>{savedNote}</Text>
              </>
            ) : null}
          </View>
        </>
      ) : null}

      <View className={styles.bottomBar}>
        {shared ? (
            <>
              <View
                className={classnames(styles.bottomBtn, styles.bottomBtnGhost)}
                onClick={copyAndEditShared}
              >
                <Text className={styles.bottomBtnTextGhost}>复制并编辑计划</Text>
              </View>
              <View
                className={classnames(styles.bottomBtn, styles.bottomBtnPrimary)}
                onClick={() => switchTab({ url: '/pages/home/index' })}
              >
                <Text className={styles.bottomBtnTextPrimary}>回到主页</Text>
              </View>
            </>
          ) : (
            <>
              {listExercises.length ? (
                <View
                  className={classnames(styles.bottomBtn, styles.bottomBtnGhost)}
                  onClick={copyPlan}
                >
                  <Text className={styles.bottomBtnTextGhost}>复制并新建</Text>
                </View>
              ) : null}
              {planRunning ? (
                <View
                  className={classnames(styles.bottomBtn, styles.bottomBtnPrimary)}
                  onClick={() => navigateTo({ url: '/pages/session/index?resume=1' })}
                >
                  <Text className={styles.bottomBtnTextPrimary}>继续训练</Text>
                </View>
              ) : (
                <Button
                  className={classnames(
                    styles.bottomBtn,
                    styles.bottomBtnPrimary,
                    styles.bottomShareBtn
                  )}
                  openType="share"
                >
                  <Text className={styles.bottomBtnTextPrimary}>分享</Text>
                </Button>
              )}
            </>
          )}
        </View>
    </View>
  );
};

export default PlanDetailPage;
