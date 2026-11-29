import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Image, Input, Picker } from '@tarojs/components';
import { useRouter } from '@tarojs/taro';
import dayjs from 'dayjs';
import classnames from 'classnames';
import { usePageTheme } from '@/hooks/usePageTheme';
import {
  exerciseMuscleTag,
  useAllExercises
} from '@/store/useExerciseStore';
import { usePlanStore } from '@/store/usePlanStore';
import { navigateBack, navigateTo, showActionSheet, showModal, showToast, switchTab } from '@/utils/taro';
import { DEFAULT_REST, REST_OPTIONS, getCardioIntensityLabel } from '@/constants';
import type { CardioFieldKey, CardioIntensity, ExerciseVariants } from '@/types';
import { variantBadges } from '@/data/exerciseVariants';
import MuscleTag from '@/components/MuscleTag';
import ActionSheet from '@/components/ActionSheet';
import ExercisePicker, { type PickedExercise } from '@/components/ExercisePicker';
import { uid } from '@/utils/id';
import {
  WORKOUT_TEMPLATES,
  TEMPLATE_LEVEL_LABELS,
  templateArtOf,
  templateFamilyOf,
  templateToPlan,
  type WorkoutTemplate
} from '@/data/workoutTemplates';
import { FEATURED_PROGRAMS, type WorkoutProgram } from '@/data/featuredPrograms';
import { loadWorkoutTemplates } from '@/utils/templateLibrary';
import styles from './index.module.scss';

/** 模板里的一组：展开后可直接改重量 / 次数 */
interface DraftSet {
  id: string;
  weight: number;
  reps: number;
}

/** 可编辑的动作草稿：替换、排序、改组都在这上面做 */
interface DraftExercise {
  key: string;
  exerciseId: string;
  variants?: ExerciseVariants;
  sets: DraftSet[];
  restSeconds: number;
  targetDurationMin?: number;
  targetIntensity?: CardioIntensity;
  cardioTarget?: Partial<Record<CardioFieldKey, number | string>>;
}

/** 组行：和编辑计划页同一套框体（组号 + 重量框 + × + 次数框 + 删除） */
const TemplateSetRow: React.FC<{
  label: string;
  set: DraftSet;
  onPatch: (patch: Partial<Pick<DraftSet, 'weight' | 'reps'>>) => void;
  onRemove: () => void;
}> = ({ label, set, onPatch, onRemove }) => {
  // 输入框单独存一份文本，允许先清空再输入
  const [weightText, setWeightText] = useState(set.weight ? String(set.weight) : '');
  const [repsText, setRepsText] = useState(set.reps ? String(set.reps) : '');

  useEffect(() => {
    setWeightText(set.weight ? String(set.weight) : '');
    setRepsText(set.reps ? String(set.reps) : '');
    // 只在切换到另一组时重填输入框
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set.id]);

  return (
    <View className={styles.setRow}>
      <Text className={styles.setIndex}>{label}</Text>

      <View className={styles.setWeightField}>
        <Input
          className={styles.setInput}
          type='digit'
          value={weightText}
          placeholder='0'
          placeholderStyle='color:#4a4a55'
          onInput={(event) => {
            setWeightText(event.detail.value);
            const next = parseFloat(event.detail.value) || 0;
            if (next === set.weight) return;
            onPatch({ weight: next });
          }}
        />
        <Text className={styles.setUnit}>kg</Text>
      </View>

      <Text className={styles.setTimes}>×</Text>

      <View className={styles.setRepsField}>
        <Input
          className={styles.setInput}
          type='number'
          value={repsText}
          placeholder='0'
          placeholderStyle='color:#4a4a55'
          onInput={(event) => {
            setRepsText(event.detail.value);
            const next = parseInt(event.detail.value, 10) || 0;
            if (next === set.reps) return;
            onPatch({ reps: next });
          }}
        />
      </View>

      <View
        className={styles.setRemove}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
      >
        <Text className={styles.setRemoveText}>✕</Text>
      </View>
    </View>
  );
};

const TemplateDetailPage: React.FC = () => {
  const themeClass = usePageTheme();
  const router = useRouter();
  const addPlan = usePlanStore((state) => state.addPlan);

  const [allTemplates, setAllTemplates] = useState<WorkoutTemplate[]>(WORKOUT_TEMPLATES);
  const [currentId, setCurrentId] = useState<string>(router.params.id ?? '');
  /** 选中的是休息日（不是某个训练日） */
  const [restSelected, setRestSelected] = useState(false);
  /** 动作卡默认全部收起，点开一个才展开组次详情（同时只展开一个） */
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** 页面上可编辑的动作草稿：默认取模板，改过之后以这里为准 */
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([]);
  /** 正在打开「⋯」菜单 / 替换动作的动作 key */
  const [moreKey, setMoreKey] = useState<string | null>(null);
  const [replaceKey, setReplaceKey] = useState<string | null>(null);
  /** 导入计划：日期区间弹层 */
  const [importOpen, setImportOpen] = useState(false);
  const [importStart, setImportStart] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [importEnd, setImportEnd] = useState(() =>
    dayjs().add(27, 'day').format('YYYY-MM-DD')
  );

  /** 动作信息统一从动作库取（预置 + 自己加的动作），保证名字、部位、变式和动作页一致 */
  const library = useAllExercises();
  const exerciseMap = useMemo(
    () => new Map(library.map((item) => [item.id, item])),
    [library]
  );

  useEffect(() => {
    let alive = true;
    loadWorkoutTemplates()
      .then((list) => {
        if (!alive) return;
        if (list.length) setAllTemplates(list);
        if (!currentId || !list.find((t) => t.id === currentId)) {
          setCurrentId(list[0]?.id ?? '');
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [currentId]);

  const template = useMemo(
    () => allTemplates.find((t) => t.id === currentId) ?? allTemplates[0] ?? null,
    [allTemplates, currentId]
  );
  const program: WorkoutProgram | undefined = useMemo(
    () =>
      FEATURED_PROGRAMS.find(
        (item) =>
          item.id === template?.programId ||
          item.dayIds.includes(template?.id ?? '')
      ),
    [template?.id, template?.programId]
  );

  /** 换 Day 或云端模板刷新时，把草稿重置成模板初始值 */
  useEffect(() => {
    if (!template) {
      setDraftExercises([]);
      return;
    }
    setDraftExercises(
      template.exercises.map((item, index) => ({
        key: `te-${index}`,
        exerciseId: item.exerciseId,
        variants: item.variants,
        sets: item.sets.map((set, setIndex) => ({
          id: `te-${index}-${setIndex}`,
          weight: set.weight,
          reps: set.reps
        })),
        restSeconds: item.restSeconds ?? DEFAULT_REST,
        targetDurationMin: item.targetDurationMin,
        targetIntensity: item.targetIntensity,
        cardioTarget: item.cardioTarget
      }))
    );
    setOpenKey(null);
    setMoreKey(null);
    setReplaceKey(null);
    setRestSelected(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template?.id]);

  if (!template) {
    return (
      <View className={classnames(styles.page, themeClass)}>
        <View className={styles.empty}>
          <Text className={styles.emptyText}>这个模版已经下架了</Text>
          <View className={styles.emptyBtn} onClick={() => navigateBack()}>
            <Text className={styles.emptyBtnText}>返回</Text>
          </View>
        </View>
      </View>
    );
  }

  const totalSets = draftExercises.reduce((sum, item) => sum + item.sets.length, 0);

  /** 同一个分化里的训练日：三分化只有推 / 拉 / 腿，四分化、五分化各自成组 */
  const dayTemplates = allTemplates.filter(
    (item) => templateFamilyOf(item) === templateFamilyOf(template)
  );
  const programMuscles = Array.from(
    new Set(
      dayTemplates.flatMap((day) => [
        day.primaryMuscle,
        ...(day.secondaryMuscles ?? [])
      ])
    )
  );

  const updateDraft = (key: string, patch: Partial<DraftExercise>) => {
    setDraftExercises((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const patchSet = (
    key: string,
    setId: string,
    patch: Partial<Pick<DraftSet, 'weight' | 'reps'>>
  ) => {
    setDraftExercises((prev) =>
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

  const removeSet = (key: string, setId: string) => {
    setDraftExercises((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const next = item.sets.filter((set) => set.id !== setId);
        // 至少留一组，避免出现没有组的动作
        return next.length ? { ...item, sets: next } : item;
      })
    );
  };

  /** 添加递减组：沿用最后一组的重量 / 次数，追加一行 */
  const addDropSet = (key: string) => {
    setDraftExercises((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const last = item.sets[item.sets.length - 1];
        if (!last) return item;
        return {
          ...item,
          sets: [...item.sets, { id: uid('ps'), weight: last.weight, reps: last.reps }]
        };
      })
    );
  };

  const moveExercise = (key: string, direction: -1 | 1) => {
    setDraftExercises((prev) => {
      const index = prev.findIndex((item) => item.key === key);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const list = [...prev];
      [list[index], list[target]] = [list[target], list[index]];
      return list;
    });
  };

  const removeExercise = (key: string, name: string) => {
    showModal({
      title: '删除动作',
      content: `确定从计划中移除「${name}」吗？`,
      confirmColor: '#f8736a',
      success: (res) => {
        if (!res.confirm) return;
        setDraftExercises((prev) => prev.filter((item) => item.key !== key));
        if (openKey === key) setOpenKey(null);
      }
    });
  };

  /** 替换动作：保留原来的组次和组间休息，只换动作和变式 */
  const replaceExercise = (key: string, picked: PickedExercise) => {
    updateDraft(key, { exerciseId: picked.exerciseId, variants: picked.variants });
    showToast({ title: '已替换动作', icon: 'none' });
  };

  const selectRest = (key: string, current: number) => {
    const itemList = REST_OPTIONS.map((item) => `${item} 秒${item === current ? '（当前）' : ''}`);
    showActionSheet({
      itemList,
      success: (res) => {
        const next = REST_OPTIONS[res.tapIndex];
        if (next) updateDraft(key, { restSeconds: next });
      }
    });
  };

  /** Day 编号：只在本分化内排序，三分化就是 DAY 1-3 */
  const dayIndex = dayTemplates.findIndex((t) => t.id === template.id) + 1;

  /** 「⋯」菜单：和编辑计划页保持同一套选项 */
  const moreItem = draftExercises.find((item) => item.key === moreKey) ?? null;
  const moreIsCardio =
    !!moreItem &&
    exerciseMap.get(moreItem.exerciseId)?.muscle === 'cardio';
  const moreItems = moreItem
    ? [
        '查看动作',
        '替换动作',
        '上移',
        '下移',
        '设置组间休息',
        ...(moreIsCardio ? [] : ['添加递减组']),
        '删除动作'
      ]
    : [];

  const runItemMore = (action: string) => {
    if (!moreItem) return;
    const item = moreItem;
    const index = draftExercises.findIndex((entry) => entry.key === item.key);
    const exerciseName = exerciseMap.get(item.exerciseId)?.name ?? '已下架';
    if (action === '查看动作') {
      openExercise(item);
      return;
    }
    if (action === '替换动作') {
      setReplaceKey(item.key);
      return;
    }
    if (action === '上移') {
      if (index === 0) {
        showToast({ title: '已经是第一个动作', icon: 'none' });
        return;
      }
      moveExercise(item.key, -1);
      return;
    }
    if (action === '下移') {
      if (index === draftExercises.length - 1) {
        showToast({ title: '已经是最后一个动作', icon: 'none' });
        return;
      }
      moveExercise(item.key, 1);
      return;
    }
    if (action === '设置组间休息') {
      selectRest(item.key, item.restSeconds);
      return;
    }
    if (action === '添加递减组') {
      addDropSet(item.key);
      return;
    }
    removeExercise(item.key, exerciseName);
  };

  const replaceTarget = draftExercises.find((item) => item.key === replaceKey) ?? null;
  const replaceInfo = replaceTarget ? exerciseMap.get(replaceTarget.exerciseId) : undefined;

  /** 导入计划：整个分化按「N 练 1 休」循环排进日历 */
  const handleImport = () => {
    if (!draftExercises.length) {
      showToast({ title: '至少保留一个动作', icon: 'none' });
      return;
    }
    const start = dayjs(importStart);
    const end = dayjs(importEnd);
    if (!start.isValid() || !end.isValid()) {
      showToast({ title: '请选择开始和结束日期', icon: 'none' });
      return;
    }
    if (end.isBefore(start, 'day')) {
      showToast({ title: '结束日期不能早于开始日期', icon: 'none' });
      return;
    }

    // 每个训练日一个计划；restAfter 会在中间插入休息位，最后再统一留一天休息
    let cursor = 0;
    const scheduled = dayTemplates.map((tpl) => {
      const offset = cursor;
      cursor += 1 + (tpl.restAfter ? 1 : 0);
      return { tpl, offset };
    });
    // 最后一个训练日已经标了休息时，不再额外加一天，避免出现连续两天休息。
    const lastDay = dayTemplates[dayTemplates.length - 1];
    const cycleDays = cursor + (lastDay?.restAfter ? 0 : 1);
    scheduled.forEach(({ tpl, offset }) => {
      const plan = templateToPlan(tpl);
      plan.startDate = importStart;
      plan.endDate = importEnd;
      plan.cycle = { cycleDays, offset };
      // 当前这一天用页面上改过的草稿
      if (tpl.id === template.id) {
        plan.exercises = draftExercises.map((item) => ({
          key: uid('pe'),
          exerciseId: item.exerciseId,
          variants: item.variants,
          restSeconds: item.restSeconds,
          sets: item.sets.map((set) => ({
            id: uid('ps'),
            weight: set.weight,
            reps: set.reps
          })),
          targetDurationMin: item.targetDurationMin,
          targetIntensity: item.targetIntensity,
          cardioTarget: item.cardioTarget
        }));
      }
      addPlan(plan);
    });

    setImportOpen(false);
    showToast({ title: `已导入 ${dayTemplates.length} 个训练日`, icon: 'none' });
    setTimeout(() => switchTab({ url: '/pages/stats/index' }), 600);
  };

  /** 重置今天（回到模版清单、选 Day） */
  const resetToday = () => {
    showToast({ title: '已重置', icon: 'none' });
  };

  /** 点动作卡片 → 进动作详情 */
  const openExercise = (item: DraftExercise) => {
    const exercise = exerciseMap.get(item.exerciseId);
    if (!exercise) {
      showToast({ title: '动作已下架', icon: 'none' });
      return;
    }
    navigateTo({ url: `/subpackages/misc/exercise-detail/index?id=${item.exerciseId}` });
  };

  const hero = templateArtOf(template);

  return (
    <View className={classnames(styles.page, themeClass)}>
      {/* 顶部  DAY 1 · WORKOUT（休息日显示 DAY 4 · REST） */}
      <Text className={styles.dayLabel}>
        {restSelected
          ? `DAY ${dayTemplates.length + 1} · REST`
          : program
            ? program.splitLabel
            : `DAY ${dayIndex} · WORKOUT`}
      </Text>

      <View className={styles.nameRow}>
        <Text className={styles.name}>
          {restSelected ? '休息日' : program?.name ?? template.name}
        </Text>
      </View>
      {program && !restSelected ? (
        <Text className={styles.programDayName}>{template.name}</Text>
      ) : null}

      {program && !restSelected ? (
        <View className={styles.programOverview}>
          <View className={styles.programBadges}>
            <Text className={styles.programBadgeMain}>{program.splitLabel}</Text>
            <Text className={styles.programBadge}>{TEMPLATE_LEVEL_LABELS[program.level]}</Text>
            <Text className={styles.programBadge}>{program.dayIds.length} 个训练日</Text>
          </View>
          <Text className={styles.programAudience}>{program.audience}</Text>
          <Text className={styles.programSectionTitle}>怎么练</Text>
          <View className={styles.programGuide}>
            {program.guide.map((item, index) => (
              <View key={item} className={styles.programGuideRow}>
                <Text className={styles.programGuideIndex}>{index + 1}</Text>
                <Text className={styles.programGuideText}>{item}</Text>
              </View>
            ))}
          </View>
          <Text className={styles.programSectionTitle}>练哪里</Text>
          <View className={styles.programMuscles}>
            {programMuscles.map((muscle, index) => (
              <MuscleTag
                key={muscle}
                muscle={muscle}
                solid={index === 0}
                className={styles.programMuscleTag}
              />
            ))}
          </View>
          <Text className={styles.programSource}>
            {program.source} · 本计划为公开训练框架整理，非官方授权课程
          </Text>
        </View>
      ) : null}

      {/* 大图头图：休息日也保留框体，具体配图之后再定 */}
      {hero ? (
        <View className={styles.heroWrap}>
          <Image className={styles.heroImg} src={hero} mode='aspectFill' />
          <View className={styles.heroScrim} />
        </View>
      ) : null}

      {/* 今天练哪一部分？ */}
      <View className={styles.dayHeader}>
        <Text className={styles.dayHeaderTitle}>今天练哪一部分？</Text>
        <Text className={styles.dayHeaderHint}>点选训练日或休息日</Text>
      </View>

      <View className={styles.dayGrid}>
        {dayTemplates.map((tpl, index) => {
          const isCurrent = !restSelected && tpl.id === template.id;
          return (
            <View
              key={tpl.id}
              className={classnames(styles.dayCard, {
                [styles.dayCardOn]: isCurrent
              })}
              onClick={() => {
                setCurrentId(tpl.id);
                setRestSelected(false);
              }}
            >
              <Text className={classnames(styles.dayCardTitle, {
                [styles.dayCardTitleOn]: isCurrent
              })}>
                {tpl.name.split(' · ')[0]}
              </Text>
              <Text className={classnames(styles.dayLabelSmall, {
                [styles.dayLabelSmallOn]: isCurrent
              })}>
                DAY {index + 1}
              </Text>
              <Text className={classnames(styles.dayCardCount, {
                [styles.dayCardCountOn]: isCurrent
              })}>
                {tpl.exercises.length} 个动作{isCurrent ? ' · 已选中' : ''}
              </Text>
            </View>
          );
        })}

        {/* 休息日：和训练日一样可以选中，之后放松 / 拉伸动作会挂在这里 */}
        <View
          className={classnames(styles.dayCard, styles.dayCardRest, {
            [styles.dayCardRestOn]: restSelected
          })}
          onClick={() => setRestSelected(true)}
        >
          <Text
            className={classnames(styles.dayCardTitle, {
              [styles.dayCardTitleOn]: restSelected
            })}
          >
            休息
          </Text>
          <Text
            className={classnames(styles.dayLabelSmall, {
              [styles.dayLabelSmallOn]: restSelected
            })}
          >
            DAY {dayTemplates.length + 1}
          </Text>
          <Text
            className={classnames(styles.dayCardCount, {
              [styles.dayCardCountOn]: restSelected
            })}
          >
            不安排动作
          </Text>
          <Text
            className={classnames(styles.dayCardRestMark, {
              [styles.dayCardRestMarkOn]: restSelected
            })}
          >
            休
          </Text>
        </View>
      </View>

      {/* 动作安排：样式对齐制定计划页的动作卡片，信息全部取自动作库 */}
      <View className={styles.exSectionHead}>
        <Text className={styles.exSectionTitle}>动作安排</Text>
        <Text className={styles.exSectionMeta}>
          {restSelected ? '休息日 · 不安排动作' : `${draftExercises.length} 个动作 · ${totalSets} 组`}
        </Text>
      </View>

      {restSelected ? (
        <View className={styles.restEmpty}>
          <Text className={styles.restEmptyTitle}>今天好好休息</Text>
          <Text className={styles.restEmptyText}>之后放松和拉伸动作会放在这里</Text>
        </View>
      ) : (
      <View className={styles.exList}>
        {draftExercises.map((item) => {
          const key = item.key;
          const isOpen = openKey === key;
          const exercise = exerciseMap.get(item.exerciseId);
          const name = exercise?.name ?? '已下架';
          const muscleTag = exercise ? exerciseMuscleTag(exercise, item.variants) : undefined;
          const badges = exercise ? variantBadges(exercise.name, item.variants) : [];
          const sets = item.sets;
          const reps = sets.map((set) => set.reps).join('/');
          const isCardio = exercise?.muscle === 'cardio';
          const cardioLabel = getCardioIntensityLabel(item.targetIntensity) || '适中';
          return (
            <View
              key={key}
              className={styles.exCard}
              onClick={() => setOpenKey((prev) => (prev === key ? null : key))}
            >
              <View className={styles.exCardHead}>
                <Text className={styles.exCardName} numberOfLines={2}>
                  {name}
                </Text>
                <View className={styles.exSide}>
                  {muscleTag ? (
                    <MuscleTag
                      muscle={muscleTag.muscle}
                      label={muscleTag.label}
                      className={styles.exSideTag}
                    />
                  ) : null}
                  <View
                    className={styles.iconBtn}
                    onClick={(event) => {
                      event.stopPropagation();
                      setMoreKey(key);
                    }}
                  >
                    <Text className={styles.iconBtnText}>⋯</Text>
                  </View>
                </View>
              </View>

              {badges.length ? (
                <View className={styles.exTags}>
                  {badges.map((badge) => (
                    <Text
                      key={badge.label}
                      className={badge.locked ? styles.exTagLocked : styles.exTag}
                    >
                      {badge.label}
                    </Text>
                  ))}
                </View>
              ) : null}

              {/* 展开后：和编辑计划页一样的组次框体，重量 / 次数直接改 */}
              {isOpen ? (
                <View className={styles.setPanel} onClick={(event) => event.stopPropagation()}>
                  {isCardio ? (
                    <View className={styles.cardioPanel}>
                      <View>
                        <Text className={styles.cardioPanelLabel}>目标时长</Text>
                        <Text className={styles.cardioPanelValue}>
                          {item.targetDurationMin ?? 20}
                          <Text className={styles.cardioPanelUnit}> 分钟</Text>
                        </Text>
                      </View>
                      <View>
                        <Text className={styles.cardioPanelLabel}>建议强度</Text>
                        <Text className={styles.cardioPanelValue}>{cardioLabel}</Text>
                      </View>
                    </View>
                  ) : (
                    <>
                      <View className={styles.setHead}>
                        <Text className={styles.headIndex}>组</Text>
                        <Text className={styles.headWeight}>重量(kg)</Text>
                        <Text className={styles.headTimes} />
                        <Text className={styles.headReps}>次数</Text>
                        <Text className={styles.headRemove} />
                      </View>

                      {sets.map((set, setIndex) => (
                        <TemplateSetRow
                          key={set.id}
                          label={String(setIndex + 1)}
                          set={set}
                          onPatch={(patch) => patchSet(key, set.id, patch)}
                          onRemove={() => removeSet(key, set.id)}
                        />
                      ))}
                    </>
                  )}

                  <View className={styles.setRestRow}>
                    <Text className={styles.setRestLabel}>组间休息</Text>
                    <Text className={styles.setRestValue}>{item.restSeconds} 秒</Text>
                  </View>
                </View>
              ) : null}

              <View className={styles.exToggleRow}>
                <Text className={styles.exCardSets}>
                  {isCardio
                    ? `${item.targetDurationMin ?? 20} 分钟 · ${cardioLabel}`
                    : `${sets.length} 组 · ${reps} 次 · 间歇 ${item.restSeconds}s`}
                </Text>
                <Text className={styles.exToggleText}>{isOpen ? '收起 ∧' : '展开 ∨'}</Text>
              </View>
            </View>
          );
        })}
      </View>
      )}

      {/* 怎么练：休息日不显示训练说明 */}
      {!restSelected && template.notes?.length ? (
        <>
          <View className={styles.sectionHeader}>
            <Text className={styles.sectionTitle}>怎么练</Text>
          </View>
          <View className={styles.notesCard}>
            {template.notes.map((note, index) => (
              <View key={note} className={styles.noteRow}>
                <Text className={styles.noteIndex}>{index + 1}</Text>
                <Text className={styles.noteText}>{note}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {/* 占位，给底部按钮留空间 */}
      <View className={styles.bottomSpacer} />

      {/* 底部按钮：重置今天 + 开始训练 */}
      <View className={styles.bottomBar}>
        <View className={styles.resetBtn} onClick={resetToday}>
          <Text className={styles.resetBtnText}>重置今天</Text>
        </View>
        <View className={styles.startBtn} onClick={() => setImportOpen(true)}>
          <Text className={styles.startBtnText}>导入计划</Text>
          <Text className={styles.startBtnArrow}>→</Text>
        </View>
      </View>

      {/* 动作「⋯」菜单：和编辑计划页同一套选项 */}
      <ActionSheet
        visible={!!moreItem}
        items={moreItems}
        danger='删除动作'
        onClose={() => setMoreKey(null)}
        onSelect={(action) => {
          setMoreKey(null);
          runItemMore(action);
        }}
      />

      {/* 替换动作：默认同部位，相近动作排在前面 */}
      <ExercisePicker
        visible={!!replaceTarget}
        single
        title='替换动作'
        defaultMuscle={replaceInfo?.muscle ?? null}
        similarToId={replaceTarget?.exerciseId}
        onClose={() => setReplaceKey(null)}
        onConfirm={(items) => {
          const picked = items[0];
          if (replaceKey && picked) replaceExercise(replaceKey, picked);
          setReplaceKey(null);
        }}
      />

      {/* 导入计划：选开始 / 结束日期，整个分化按循环排进日历 */}
      {importOpen ? (
        <View className={styles.sheetMask} onClick={() => setImportOpen(false)}>
          <View className={styles.importSheet} onClick={(event) => event.stopPropagation()}>
            <Text className={styles.importTitle}>导入计划</Text>
            <Text className={styles.importHint}>
              {dayTemplates.length} 练 1 休 · 循环排到结束日期
            </Text>

            <Picker
              mode='date'
              value={importStart}
              onChange={(event) => setImportStart(String(event.detail.value))}
            >
              <View className={styles.importRow}>
                <Text className={styles.importLabel}>开始日期</Text>
                <Text className={styles.importValue}>{importStart}</Text>
              </View>
            </Picker>

            <Picker
              mode='date'
              value={importEnd}
              onChange={(event) => setImportEnd(String(event.detail.value))}
            >
              <View className={styles.importRow}>
                <Text className={styles.importLabel}>结束日期</Text>
                <Text className={styles.importValue}>{importEnd}</Text>
              </View>
            </Picker>

            <Text className={styles.importTip}>
              导入后，日历会自动按训练日显示动作部位，休息日显示「休」
            </Text>

            <View className={styles.importActions}>
              <View className={styles.importCancel} onClick={() => setImportOpen(false)}>
                <Text className={styles.importCancelText}>取消</Text>
              </View>
              <View className={styles.importConfirm} onClick={handleImport}>
                <Text className={styles.importConfirmText}>导入</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
};

export default TemplateDetailPage;
