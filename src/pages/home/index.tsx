import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Image } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { navigateTo, redirectTo, showModal, showToast } from '@/utils/taro';
import dayjs from 'dayjs';
import classnames from 'classnames';
import type { MealKey, Plan } from '@/types';
import { useSessionStore } from '@/store/useSessionStore';
import { usePlanStore } from '@/store/usePlanStore';
import { useProfileStore } from '@/store/useProfileStore';
import { useDietStore } from '@/store/useDietStore';
import {
  displayPlanName,
  sessionDisplayCalories,
  sessionEffectiveCalories,
  isCardioPlan,
  isExerciseFinished,
  isPlanFinished,
  isSessionPaused,
  isTimedExercise,
  planCardioTargetMin,
  planMuscleTags,
  sessionCardioDistanceKm,
  sessionCardioMin,
  sessionDoneSets,
  sessionDurationSec,
  sessionTotalSets,
  sessionTotalWeight,
  sessionVolume
} from '@/utils/workout';
import { motivationOfDay, MEAL_KEYS, MEAL_LABELS, SNACK_KEYS } from '@/constants';
import MuscleTag from '@/components/MuscleTag';
import { formatClock, formatTimer, formatVolume, isDateToday, weekdayLabel } from '@/utils/format';
import { dayTotals, mealTotals, resolveDietTarget } from '@/utils/diet';
import { muscleImageOf } from '@/utils/muscleImage';
import { cloudFile } from '@/utils/cloudAsset';
import { usePageTheme } from '@/hooks/usePageTheme';
import { WORKOUT_TEMPLATES, templateArtOf, type WorkoutTemplate } from '@/data/workoutTemplates';
import { loadWorkoutTemplates } from '@/utils/templateLibrary';
import styles from './index.module.scss';

/** 「没有计划」空卡片的背景壁画 */
const EMPTY_BG = cloudFile('muscle/mural.jpg');

/**
 * 热门饮食：先内置两条，和热门计划一样后续再走云端。
 * 目前没有饮食计划详情页，点卡片先落到「今天的饮食记录」。
 */
const HOT_DIETS = [
  { id: 'diet-muscle', name: '增肌饮食', kcal: 3000, note: '高蛋白 · 三餐' },
  { id: 'diet-cut', name: '减脂饮食', kcal: 1600, note: '低碳 · 三餐' }
];

const HomePage: React.FC = () => {
  const themeClass = usePageTheme();
  const sessions = useSessionStore((state) => state.sessions);
  const active = useSessionStore((state) => state.active);
  const startSession = useSessionStore((state) => state.startSession);
  const discardActive = useSessionStore((state) => state.discardActive);
  const pauseActive = useSessionStore((state) => state.pauseActive);
  const resumeActive = useSessionStore((state) => state.resumeActive);
  const plans = usePlanStore((state) => state.plans);
  const removePlan = usePlanStore((state) => state.removePlan);
  const deleteSessionsByPlan = useSessionStore((state) => state.deleteSessionsByPlan);
  const profile = useProfileStore((state) => state.profile);

  /** 首页主区块：训练 / 饮食 两套内容，默认训练 */
  const [homeTab, setHomeTab] = useState<'training' | 'diet'>('training');

  /** 饮食：今天的三餐与营养目标，口径和日历饮食页保持一致 */
  const dietDays = useDietStore((state) => state.days);
  const dietCustomTarget = useDietStore((state) => state.target);
  const dietTarget = useMemo(
    () => resolveDietTarget(profile, dietCustomTarget),
    [profile, dietCustomTarget]
  );
  const todayKey = dayjs().format('YYYY-MM-DD');
  const todayDiet = dietDays[todayKey];
  const todayTotals = useMemo(() => dayTotals(todayDiet), [todayDiet]);
  /** 今天的运动消耗：填了实际值用它，没填用系统预估顶上 */
  const todayBurn = useMemo(
    () =>
      sessions.reduce((sum, session) => {
        if (dayjs(session.startedAt).format('YYYY-MM-DD') !== todayKey) return sum;
        return sum + sessionEffectiveCalories(session, profile.weight ?? 0, profile.gender);
      }, 0),
    [sessions, todayKey, profile.weight, profile.gender]
  );
  /** 热量额度 = 目标 + 运动消耗 */
  const kcalBudget = dietTarget.kcal + todayBurn;
  const remainKcal = Math.max(0, Math.round(kcalBudget - todayTotals.kcal));
  const dietPercent =
    kcalBudget > 0 ? Math.min(100, Math.max(0, (todayTotals.kcal / kcalBudget) * 100)) : 0;
  /** 圆环用左右两个半圆拼出来，和日历饮食卡同一套写法 */
  const dietRightDeg = 180 - (Math.min(dietPercent, 50) / 50) * 180;
  const dietLeftDeg = 180 - (Math.max(0, dietPercent - 50) / 50) * 180;
  const dietMacros = [
    { key: 'protein', label: '蛋白', value: todayTotals.protein, target: dietTarget.protein, color: '#ff6b2c' },
    { key: 'carb', label: '碳水', value: todayTotals.carb, target: dietTarget.carb, color: '#4d8dff' },
    { key: 'fat', label: '脂肪', value: todayTotals.fat, target: dietTarget.fat, color: '#fbbf24' }
  ];
  const dietMeals = [
    ...MEAL_KEYS.map((meal) => ({
      key: meal as string,
      label: MEAL_LABELS[meal],
      kcal: Math.round(mealTotals(todayDiet?.meals?.[meal] ?? []).kcal),
      meal
    })),
    {
      key: 'snack',
      label: '加餐',
      kcal: Math.round(
        SNACK_KEYS.reduce((sum, key) => sum + mealTotals(todayDiet?.meals?.[key] ?? []).kcal, 0)
      ),
      meal: null as MealKey | null
    }
  ];
  /** 点某一餐 → 进单餐记录页；点「记一餐」→ 今天的饮食汇总 */
  const openDietMeal = (meal: MealKey) => {
    navigateTo({ url: `/subpackages/diet/meal/index?date=${todayKey}&meal=${meal}` });
  };
  const openDietRecord = () => {
    navigateTo({ url: `/subpackages/diet/meal/index?date=${todayKey}&mode=day` });
  };

  /** 左滑删除：同时只允许一张卡打开 */
  const [swipePlanId, setSwipePlanId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const swipeTouch = useRef<{
    planId: string;
    startX: number;
    startY: number;
    base: number;
    moved: boolean;
  } | null>(null);
  /** 删除按钮宽度（rpx），和 SCSS 里的 .swipeDelete 保持一致 */
  const SWIPE_WIDTH = 300;

  const closeSwipe = () => {
    setSwipePlanId(null);
    setSwipeOffset(0);
  };

  const onSwipeStart = (planId: string, event: any) => {
    const touch = event.touches[0];
    swipeTouch.current = {
      planId,
      startX: touch.clientX,
      startY: touch.clientY,
      base: swipePlanId === planId ? -SWIPE_WIDTH : 0,
      moved: false
    };
  };

  const onSwipeMove = (event: any) => {
    const info = swipeTouch.current;
    if (!info) return;
    const touch = event.touches[0];
    const dx = touch.clientX - info.startX;
    const dy = touch.clientY - info.startY;
    // 纵向滑动交给页面滚动，不抢手势
    if (!info.moved && Math.abs(dx) < Math.abs(dy)) return;
    info.moved = true;
    const { windowWidth } = Taro.getSystemInfoSync();
    const rpxPerPx = 750 / (windowWidth || 375);
    const next = Math.min(0, Math.max(-SWIPE_WIDTH, info.base + dx * rpxPerPx));
    setSwipePlanId(info.planId);
    setSwipeOffset(next);
  };

  const onSwipeEnd = () => {
    const info = swipeTouch.current;
    swipeTouch.current = null;
    if (!info || !info.moved) return;
    // 滑过一半就吸附展开，否则弹回
    if (swipeOffset <= -SWIPE_WIDTH / 2) {
      setSwipePlanId(info.planId);
      setSwipeOffset(-SWIPE_WIDTH);
    } else {
      closeSwipe();
    }
  };

  const handleDeletePlan = (plan: Plan) => {
    const inProgress = active?.planId === plan.id;
    const recordCount = sessions.filter((session) => session.planId === plan.id).length;
    // 删计划 = 彻底抹掉：这条计划的训练记录也一起删
    const extra: string[] = [];
    if (recordCount) extra.push(`该计划的 ${recordCount} 条训练记录`);
    if (inProgress) extra.push('正在进行的训练');
    showModal({
      title: '删除计划',
      content: extra.length
        ? `确定删除「${plan.name}」吗？${extra.join('和')}也会一起删除，且不可恢复。`
        : `确定删除「${plan.name}」吗？`,
      confirmColor: '#f8736a',
      success: (res) => {
        if (!res.confirm) return;
        removePlan(plan.id);
        deleteSessionsByPlan(plan.id);
        if (inProgress) discardActive();
        closeSwipe();
        showToast({ title: '已删除', icon: 'none' });
      }
    });
  };

  /** 模版库：先用内置的撑住首屏，云端拉到了再替换 */
  const [templates, setTemplates] = useState<WorkoutTemplate[]>(WORKOUT_TEMPLATES);
  useEffect(() => {
    let alive = true;
    loadWorkoutTemplates()
      .then((list) => {
        if (alive) setTemplates(list);
      })
      .catch(() => {
        // 读取失败就用内置模版，不打扰用户
      });
    return () => {
      alive = false;
    };
  }, []);

  /** 有进行中的训练（空训练也算，可能是刚点开的自由训练） */
  const hasActive = !!active;
  const activePaused = isSessionPaused(active);

  /** 训练中卡片：计划预设按所有组算（含还没做的组），已完成只算做过的组 */
  const activeDoneSets = active ? sessionDoneSets(active) : 0;
  const activeTotalSets = active ? sessionTotalSets(active) : 0;
  const activeProgress = activeTotalSets
    ? Math.round((activeDoneSets / activeTotalSets) * 100)
    : 0;
  const activePlanWeight = active
    ? active.exercises.reduce(
        (sum, item) => sum + item.sets.reduce((acc, set) => acc + Math.abs(set.weight), 0),
        0
      )
    : 0;
  const activePlanVolume = active
    ? active.exercises.reduce(
        (sum, item) =>
          sum +
          (isTimedExercise(item.exerciseId)
            ? 0
            : item.sets.reduce((acc, set) => acc + Math.abs(set.weight) * set.reps, 0)),
        0
      )
    : 0;
  const activeDoneExercises = active
    ? active.exercises.filter(isExerciseFinished).length
    : 0;

  /** 「当天已完成 / 计划预设」：计划过千就换成 t，三格才放得下 */
  const pairOf = (done: number, plan: number) => {
    if (plan >= 1000) {
      const one = (value: number) => String(Math.round(value / 100) / 10);
      return { done: one(done), plan: one(plan), unit: 't' };
    }
    return { done: String(Math.round(done)), plan: String(Math.round(plan)), unit: 'kg' };
  };
  const activeWeightPair = pairOf(active ? sessionTotalWeight(active) : 0, activePlanWeight);
  const activeVolumePair = pairOf(active ? sessionVolume(active) : 0, activePlanVolume);

  // 秒级刷新，保证「已用时」实时跳动
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!hasActive) return undefined;
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [hasActive]);

  // 首次进入：没有任何引导记录、也没有计划与训练记录的新用户才自动进引导页。
  // 后面两个条件是兜底——万一本地那条引导标记写入丢失，老用户也不会第二天又被拉去答题。
  useEffect(() => {
    const isNewUser = !profile.onboardedAt && !plans.length && !sessions.length;
    if (isNewUser) {
      redirectTo({ url: '/subpackages/misc/onboarding/index' });
    }
    // 只在首次挂载时判断一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 每日一条激励文案：同一天保持不变，隔天自动换 */
  const quote = motivationOfDay(dayjs().format('YYYY-MM-DD'));

  const hour = dayjs().hour();
  const greeting =
    hour < 6 ? '凌晨好' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';

  /** 首页只展示「今日 + 待完成」：今日置顶，其余按日期从近到远 */
  const pendingPlans = useMemo(
    () =>
      plans
        .filter((plan) => !isPlanFinished(sessions, plan.id))
        .sort(
          (a, b) =>
            Number(isDateToday(b.startDate)) - Number(isDateToday(a.startDate)) ||
            dayjs(a.startDate).valueOf() - dayjs(b.startDate).valueOf() ||
            b.createdAt - a.createdAt
        ),
    [plans, sessions]
  );

  /** 今天已经练过的计划：跟随在待完成后面，让当天的训练有记录可回看 */
  const doneTodayPlans = useMemo(() => {
    const lastTimeByPlan = new Map<string, number>();
    sessions.forEach((session) => {
      if (!session.planId) return;
      if (!dayjs(session.startedAt).isSame(dayjs(), 'day')) return;
      const prev = lastTimeByPlan.get(session.planId) ?? 0;
      lastTimeByPlan.set(session.planId, Math.max(prev, dayjs(session.startedAt).valueOf()));
    });
    return plans
      .filter((plan) => lastTimeByPlan.has(plan.id))
      .sort((a, b) => (lastTimeByPlan.get(b.id) ?? 0) - (lastTimeByPlan.get(a.id) ?? 0));
  }, [plans, sessions]);

  /** 进入训练页；resume 表示继续已有训练，进去要定位到在做的那组 */
  const goSession = (resume = false) => {
    navigateTo({ url: resume ? '/pages/session/index?resume=1' : '/pages/session/index' });
  };

  /** 直接开始某个计划的训练（含「已有进行中训练」的冲突处理） */
  const startPlanNow = (plan: Plan) => {
    if (!plan.exercises.length) {
      showToast({ title: '请先为计划添加动作', icon: 'none' });
      return;
    }
    const go = () => {
      startSession({ plan });
      goSession();
    };
    if (active) {
      showModal({
        title: '提示',
        content: '当前有进行中的训练，是否放弃并开始新的训练？',
        confirmText: '确定放弃',
        success: (res) => {
          if (res.confirm) {
            discardActive();
            go();
          }
        }
      });
      return;
    }
    go();
  };

  /** 自由训练：不挑计划，直接开一场边练边记的训练 */
  const handleStart = () => {
    if (hasActive) {
      goSession(true);
      return;
    }
    startSession();
    goSession();
  };

  /** 进行中的计划点整卡直接回到训练，其他计划进详情 */
  const openPlan = (plan: Plan) => {
    if (active?.planId === plan.id) {
      goSession(true);
      return;
    }
    navigateTo({ url: `/pages/plan-detail/index?id=${plan.id}` });
  };

  const createPlan = () => {
    navigateTo({ url: '/pages/plan-edit/index' });
  };

  /** 点模版卡 → 先看详情，详情页里再决定用不用 */
  const openTemplate = (template: WorkoutTemplate) => {
    navigateTo({ url: `/subpackages/template/detail/index?id=${template.id}` });
  };

  /** 热门计划：首页先固定展示这两张（并排一行） */
  const HOT_TEMPLATE_TITLES = ['三分化', '五分化'];

  /** 热门计划卡：半宽竖版小图（上图下文），暗黑底 + 橙色，一行两张 */
  const renderTemplateCard = (template: WorkoutTemplate, index: number) => {
    const [headline, ...captionParts] = template.name.split('·');
    const caption = captionParts.join('·').trim() || template.tagline;
    /** 首页只占两位，标题先固定成「三分化 / 五分化」 */
    const title = HOT_TEMPLATE_TITLES[index] ?? headline.trim();

    return (
      <View
        key={template.id}
        className={styles.templateCard}
        onClick={() => openTemplate(template)}
      >
        <Image className={styles.templateArt} src={templateArtOf(template)} mode='aspectFill' />
        <View className={styles.templateBody}>
          <Text className={styles.templateName}>{title}</Text>
          <View className={styles.templateMeta}>
            <Text className={styles.templateSplit}>{caption}</Text>
            <View className={styles.templateArrow}>
              <Text className={styles.templateArrowIcon}>→</Text>
            </View>
          </View>
        </View>
      </View>
    );
  };

  /** 计划卡：与计划页一致的四指标，常驻展示（首页不做折叠） */
  const renderPlanCard = (plan: Plan) => {
    const isToday = isDateToday(plan.startDate);
    /** 开始日期在今天之后：还没到练的日子 */
    const isFuture = dayjs(plan.startDate).startOf('day').isAfter(dayjs().startOf('day'));
    const running = active?.planId === plan.id;
    /** 今天已经练过这个计划：徽标和开始按钮都据此切换 */
    const doneToday = sessions.some(
      (session) => session.planId === plan.id && dayjs(session.startedAt).isSame(dayjs(), 'day')
    );
    /** 最近一次训练：sessions 已是时间倒序，首次命中即为最近一次 */
    const last = sessions.find((item) => item.planId === plan.id);
    /** 消耗：写过实际值用实际，没写过用预估（≈ 标注） */
    const burn = last
      ? sessionDisplayCalories(last, profile.weight ?? 0, profile.gender)
      : { value: null, estimated: true, estimate: null, actual: null };
    const muscles = planMuscleTags(plan);
    /** 纯有氧计划：总重量 / 总容量没意义，换成总时长 / 总距离（排版位置不变） */
    const cardioOnly = isCardioPlan(plan.exercises);
    /** 总时长：练过按实际时长，没练过按计划目标时长；为 0 显示 — */
    const cardioMin = last ? sessionCardioMin(last) : planCardioTargetMin(plan.exercises);
    /** 总距离：只有练过且有距离数据（跑步机自动算 / 划船机手填）才显示 */
    const cardioKm = last ? sessionCardioDistanceKm(last) : null;
    /** 计划主肌群决定卡片背景器械图，没有对应图就保持纯色卡 */
    const bgImage = muscleImageOf(muscles[0]);

    return (
      <View
        key={plan.id}
        className={classnames(styles.swipeItem, isToday && styles.swipeItemToday)}
      >
        <View className={styles.swipeDelete} onClick={() => handleDeletePlan(plan)}>
          <Text className={styles.swipeDeleteText}>删除</Text>
        </View>

        <View
          className={styles.swipeContent}
          style={
            swipePlanId === plan.id ? { transform: `translateX(${swipeOffset}rpx)` } : undefined
          }
          onTouchStart={(event) => onSwipeStart(plan.id, event)}
          onTouchMove={onSwipeMove}
          onTouchEnd={onSwipeEnd}
          onTouchCancel={onSwipeEnd}
        >
        <View
          className={classnames(
            styles.planCard,
            isToday && styles.planCardToday,
            bgImage && styles.planCardWithImage
          )}
          onClick={() => {
            // 已经左滑打开时，点一下先收起，不跳转
            if (swipePlanId === plan.id) {
              closeSwipe();
              return;
            }
            openPlan(plan);
          }}
        >
        {bgImage ? (
          <>
            <Image className={styles.cardImage} src={bgImage} mode="aspectFill" />
            <View className={styles.cardScrim} />
          </>
        ) : null}

        <View className={styles.planCardBody}>
          <View className={styles.planTop}>
            <Text className={styles.planDate}>
              {dayjs(plan.startDate).format('M月D日')}
              {isToday ? '（今日）' : isFuture ? '（未来）' : ''}
            </Text>
            {running ? (
              <Text className={styles.runningBadge}>进行中</Text>
            ) : doneToday ? (
              <Text className={styles.doneBadge}>已完成</Text>
            ) : (
              <Text className={styles.pendingBadge}>待完成</Text>
            )}
          </View>

          <View className={styles.planNameRow}>
            <Text className={styles.planCardName}>{displayPlanName(plan)}</Text>
          </View>

          <View className={styles.planCardTags}>
            {plan.exercises.length ? (
              muscles.map((muscle, index) => (
                <MuscleTag
                  key={muscle}
                  muscle={muscle}
                  solid={index === 0}
                  className={styles.planTag}
                />
              ))
            ) : (
              <Text className={styles.noMuscle}>还没有动作</Text>
            )}
          </View>

        <View className={styles.statsRow}>
          <View className={styles.statItem}>
            <Text className={styles.statValue}>
              {cardioOnly ? (
                cardioMin ? (
                  <>
                    {cardioMin}
                    <Text className={styles.statUnit}>min</Text>
                  </>
                ) : (
                  '—'
                )
              ) : (
                <>
                  {last ? formatVolume(sessionTotalWeight(last)) : '—'}
                  {last ? <Text className={styles.statUnit}>kg</Text> : null}
                </>
              )}
            </Text>
            <Text className={styles.statLabel}>{cardioOnly ? '总时长' : '总重量'}</Text>
          </View>
          <View className={styles.statDivider} />
          <View className={styles.statItem}>
            <Text className={styles.statValue}>
              {cardioOnly ? (
                cardioKm !== null ? (
                  <>
                    {cardioKm}
                    <Text className={styles.statUnit}>km</Text>
                  </>
                ) : (
                  '—'
                )
              ) : (
                <>
                  {last ? sessionTotalSets(last) : '—'}
                  {last ? <Text className={styles.statUnit}>组</Text> : null}
                </>
              )}
            </Text>
            <Text className={styles.statLabel}>{cardioOnly ? '总距离' : '总组数'}</Text>
          </View>
          <View className={styles.statDivider} />
          <View className={styles.statItem}>
            <Text className={styles.statValue}>
              {/* 与详情页保持一致：有过训练记录时按那次实际练的动作数 */}
              {last ? last.exercises.length : plan.exercises.length}
              <Text className={styles.statUnit}>个</Text>
            </Text>
            <Text className={styles.statLabel}>动作数</Text>
          </View>
          <View className={styles.statDivider} />
          <View className={styles.statItem}>
            <Text className={styles.statValue}>
              {burn.value !== null ? (
                <>
                  {burn.estimated ? <Text className={styles.statEstimate}>≈</Text> : null}
                  {burn.value}
                  <Text className={styles.statUnit}>kcal</Text>
                </>
              ) : (
                '—'
              )}
            </Text>
            <Text className={styles.statLabel}>消耗</Text>
          </View>
        </View>

        {isToday && plan.exercises.length && !doneToday ? (
          <View
            className={styles.planStartBtn}
            onClick={(event) => {
              event.stopPropagation();
              if (running) {
                goSession(true);
                return;
              }
              startPlanNow(plan);
            }}
          >
            <Text className={styles.planStartBtnText}>{running ? '继续训练' : '开始训练'}</Text>
          </View>
        ) : null}
        </View>
        </View>
      </View>
      </View>
    );
  };

  return (
    <View className={classnames(styles.page, themeClass)}>
      <View className={styles.header}>
        <Text className={styles.greeting}>
          {greeting}，{profile.nickname}
        </Text>
        <Text className={styles.date}>
          {dayjs().format('M月D日')} {weekdayLabel(Date.now())}
        </Text>
      </View>

      {active ? (
        <View
          className={styles.activeCard}
          onClick={() => {
            // 点整卡回训练页，顺带把暂停的计时恢复
            resumeActive();
            goSession(true);
          }}
        >
          <View className={styles.activeTop}>
            <Text className={styles.activeName} numberOfLines={1}>
              {active.name}
            </Text>
            <View
              className={classnames(
                styles.activePauseBtn,
                activePaused && styles.activePauseBtnActive
              )}
              onClick={(event) => {
                event.stopPropagation();
                if (activePaused) {
                  resumeActive();
                  return;
                }
                pauseActive();
              }}
            >
              <Text className={styles.activePauseText}>{activePaused ? '继续' : '暂停'}</Text>
            </View>
          </View>
          <Text className={styles.activeMeta}>
            {formatClock(active.startedAt)} 开始 · 已用时 {formatTimer(sessionDurationSec(active))}
          </Text>
          <View className={styles.activeProgressTrack}>
            <View
              className={styles.activeProgressFill}
              style={{ width: `${activeProgress}%` }}
            />
          </View>
          <View className={styles.activeStats}>
            <View className={styles.activeStat}>
              <Text className={styles.activeStatLabel}>总重量</Text>
              <Text className={styles.activeStatValue}>
                {activeWeightPair.done}
                <Text className={styles.activeStatUnit}>
                  /{activeWeightPair.plan}
                  {activeWeightPair.unit}
                </Text>
              </Text>
            </View>
            <View className={styles.activeStat}>
              <Text className={styles.activeStatLabel}>总组数</Text>
              <Text className={styles.activeStatValue}>
                {activeDoneSets}
                <Text className={styles.activeStatUnit}>
                  /{activeTotalSets}
                  <Text className={styles.activeStatUnit}>组</Text>
                </Text>
              </Text>
            </View>
            <View className={styles.activeStat}>
              <Text className={styles.activeStatLabel}>总动作数</Text>
              <Text className={styles.activeStatValue}>
                {activeDoneExercises}
                <Text className={styles.activeStatUnit}>/{active.exercises.length}</Text>
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <>
          <View className={styles.quoteCard}>
            <Text className={styles.quoteText}>{quote}</Text>
          </View>

          <View className={styles.startBtn} onClick={handleStart}>
            <Text className={styles.startBtnText}>
              {doneTodayPlans.length ? '没练爽，继续干' : '边练边记'}
            </Text>
          </View>
        </>
      )}

      {/* 训练 / 饮食 两套内容：默认训练，切饮食只换下面这一整块 */}
      <View className={styles.homeTabs}>
        <View
          className={classnames(styles.homeTab, homeTab === 'training' && styles.homeTabOn)}
          onClick={() => setHomeTab('training')}
        >
          <Text
            className={classnames(
              styles.homeTabText,
              homeTab === 'training' && styles.homeTabTextOn
            )}
          >
            训练
          </Text>
        </View>
        <View
          className={classnames(styles.homeTab, homeTab === 'diet' && styles.homeTabOn)}
          onClick={() => setHomeTab('diet')}
        >
          <Text
            className={classnames(
              styles.homeTabText,
              homeTab === 'diet' && styles.homeTabTextOn
            )}
          >
            饮食
          </Text>
        </View>
      </View>

      {homeTab === 'training' ? (
        <>
          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>我的计划</Text>
            <View className={styles.createBtn} onClick={createPlan}>
              <Text className={styles.createBtnText}>+ 新建计划</Text>
            </View>
          </View>

          {pendingPlans.length || doneTodayPlans.length ? (
            <>
              {pendingPlans.map(renderPlanCard)}
              {doneTodayPlans.map(renderPlanCard)}
            </>
          ) : (
            <View className={classnames(styles.emptyWrap, styles.emptyCard)}>
              <Image className={styles.cardImage} src={EMPTY_BG} mode='aspectFill' />
              <View className={styles.emptyScrim} />
              <View className={styles.emptyBody}>
                <Text className={styles.emptyTitle}>制定一个计划，练得更有方向</Text>
                <Text className={styles.emptyDesc}>计划定好，进馆就干。</Text>
              </View>
            </View>
          )}

          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>热门计划</Text>
          </View>

          <View className={styles.templateSection}>
            {templates.slice(0, 2).map(renderTemplateCard)}
          </View>
        </>
      ) : (
        <>
          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>我的饮食计划</Text>
          </View>

          <View className={styles.dietCard}>
            <View className={styles.dietTop}>
              <View className={styles.dietSide}>
                <Text className={styles.dietSideLabel}>运动消耗</Text>
                <Text className={styles.dietSideValue}>{Math.round(todayBurn)}</Text>
                <Text className={styles.dietSideUnit}>kcal</Text>
              </View>

              <View className={styles.dietRing}>
                <View className={classnames(styles.dietRingHalf, styles.dietRingHalfRight)}>
                  <View
                    className={styles.dietRingFillRight}
                    style={{ transform: `rotate(${dietRightDeg}deg)` }}
                  />
                </View>
                <View className={classnames(styles.dietRingHalf, styles.dietRingHalfLeft)}>
                  <View
                    className={styles.dietRingFillLeft}
                    style={{ transform: `rotate(${dietLeftDeg}deg)` }}
                  />
                </View>
                <View className={styles.dietRingHole}>
                  <Text className={styles.dietRingLabel}>还可以吃</Text>
                  <Text className={styles.dietRingValue}>{remainKcal}</Text>
                  <Text className={styles.dietRingSub}>目标 {dietTarget.kcal} kcal</Text>
                </View>
              </View>

              <View className={styles.dietSide}>
                <Text className={styles.dietSideLabel}>饮食摄入</Text>
                <Text className={styles.dietSideValue}>{Math.round(todayTotals.kcal)}</Text>
                <Text className={styles.dietSideUnit}>kcal</Text>
              </View>
            </View>

            <View className={styles.dietMacros}>
              {dietMacros.map((item) => (
                <View key={item.key} className={styles.dietMacroRow}>
                  <Text className={styles.dietMacroLabel}>{item.label}</Text>
                  <View className={styles.dietMacroTrack}>
                    <View
                      className={styles.dietMacroFill}
                      style={{
                        width: `${Math.min(
                          100,
                          item.target > 0 ? Math.round((item.value / item.target) * 100) : 0
                        )}%`,
                        backgroundColor: item.color
                      }}
                    />
                  </View>
                  <Text className={styles.dietMacroValue}>
                    {Math.round(item.value)}
                    <Text className={styles.dietMacroTarget}>/{item.target}g</Text>
                  </Text>
                </View>
              ))}
            </View>

            <View className={styles.dietMeals}>
              {dietMeals.map((item) => (
                <View
                  key={item.key}
                  className={classnames(
                    styles.dietMeal,
                    item.kcal > 0 && styles.dietMealOn
                  )}
                  onClick={() => (item.meal ? openDietMeal(item.meal) : openDietRecord())}
                >
                  <Text className={styles.dietMealLabel}>{item.label}</Text>
                  <Text className={styles.dietMealKcal}>{item.kcal > 0 ? item.kcal : '—'}</Text>
                </View>
              ))}
            </View>

            <View className={styles.dietCta} onClick={openDietRecord}>
              <Text className={styles.dietCtaText}>记一餐</Text>
            </View>
          </View>

          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>热门饮食</Text>
          </View>

          <View className={styles.hotDietRow}>
            {HOT_DIETS.map((item) => (
              <View key={item.id} className={styles.hotDietCard} onClick={openDietRecord}>
                <Text className={styles.hotDietNote}>{item.note}</Text>
                <Text className={styles.hotDietKcal}>
                  {item.kcal}
                  <Text className={styles.hotDietUnit}> kcal</Text>
                </Text>
                <View className={styles.hotDietFoot}>
                  <Text className={styles.hotDietName}>{item.name}</Text>
                  <View className={styles.hotDietArrow}>
                    <Text className={styles.hotDietArrowIcon}>→</Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
};

export default HomePage;
