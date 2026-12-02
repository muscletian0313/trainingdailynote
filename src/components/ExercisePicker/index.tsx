import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, ScrollView } from '@tarojs/components';
import dayjs from 'dayjs';
import classnames from 'classnames';
import type { Exercise, ExerciseVariants, MuscleGroup } from '@/types';
import {
  MUSCLE_COLORS,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  equipmentNamePlaceholder,
  supportsEquipmentName
} from '@/constants';
import { matchesMuscleFilter, sortBySimilarity, sortFullbodyLast, useAllExercises, variantDefaultsFor } from '@/store/useExerciseStore';
import { usePlanStore } from '@/store/usePlanStore';
import { useSessionStore } from '@/store/useSessionStore';
import { equipmentExercisesOf, isEquipmentExercise } from '@/utils/equipmentExercises';
import {
  defaultVariants,
  lockedVariantsOf,
  reconcileVariants,
  variantGroupsOf,
  variantOptionsOf
} from '@/data/exerciseVariants';
import MuscleTag from '@/components/MuscleTag';
import { withAlpha } from '@/utils/format';
import styles from './index.module.scss';

type MuscleFilter = 'all' | MuscleGroup;

function selectableGroupsOf(name: string, variants: ExerciseVariants) {
  return variantGroupsOf(name, variants);
}

/** 选中的动作：基础动作 +（可选）变式组合 +（可选）器械名称 */
export interface PickedExercise {
  exerciseId: string;
  variants?: ExerciseVariants;
  /** 器械名称（选填）：显示成「器械划船（鹦鹉螺）」 */
  equipmentName?: string;
}

interface RecentPick {
  exercise: Exercise;
  variants?: ExerciseVariants;
  equipmentName?: string;
  lastText: string;
}

/** 已选条目的唯一标识：同一动作可以并存「不填器械名」和「鹦鹉螺」两条 */
function pickKeyOf(exerciseId: string, equipmentName?: string): string {
  return `${exerciseId}::${(equipmentName ?? '').trim()}`;
}

/** 器械名动作（器械划船（鹦鹉螺））走变式 / 名称判断时用基础动作名 */
function variantNameOf(item: Exercise): string {
  return isEquipmentExercise(item) ? item.baseName : item.name;
}

function setUsageText(
  sets: Array<{ weight: number; reps: number; done?: boolean; durationMin?: number }>
): string {
  const usable = sets.filter((item) => item.done !== false);
  const last = usable[usable.length - 1];
  if (!last) return '';
  if ((last.durationMin ?? 0) > 0) return `上次 ${last.durationMin} 分钟`;
  if (last.weight > 0) return `上次 ${last.weight}kg × ${last.reps}`;
  return `上次 ${last.reps} 次`;
}

interface ExercisePickerProps {
  visible: boolean;
  title?: string;
  confirmText?: string;
  /** 打开时默认定位到的肌群（例如计划名称识别出的主训部位） */
  defaultMuscle?: MuscleGroup | null;
  /** 单选模式：点一下即选中并直接确认（用于替换动作 / 逐个添加动作） */
  single?: boolean;
  /** 单选模式下底部提示与变式弹层按钮的文案 */
  singleHint?: string;
  singleConfirmText?: string;
  /** 相似度参考的动作 id：把练法相近的动作排到最前面（替换动作时用） */
  similarToId?: string;
  onClose: () => void;
  onConfirm: (items: PickedExercise[]) => void;
}

const ExercisePicker: React.FC<ExercisePickerProps> = ({
  visible,
  title = '选择动作',
  confirmText = '添加',
  defaultMuscle = null,
  single = false,
  singleHint = '点一下即可替换',
  singleConfirmText = '替换',
  similarToId,
  onClose,
  onConfirm
}) => {
  const exercises = useAllExercises();
  const plans = usePlanStore((state) => state.plans);
  const sessions = useSessionStore((state) => state.sessions);
  const [keyword, setKeyword] = useState('');
  const [muscle, setMuscle] = useState<MuscleFilter>('all');
  /** 常规 / 自定义：默认常规，自定义只放改过名称的动作 */
  const [source, setSource] = useState<'regular' | 'custom'>('regular');
  const [picked, setPicked] = useState<PickedExercise[]>([]);
  /** 正在挑变式的动作；不为空时显示变式弹层 */
  const [variantTarget, setVariantTarget] = useState<Exercise | null>(null);
  /** 打开弹层时该条目在已选列表里的 key（用于判断是新增还是改已有的） */
  const [variantKey, setVariantKey] = useState('');
  const [variants, setVariants] = useState<ExerciseVariants>({});
  /** 器械名称（选填，只有支持的器械动作才显示输入框） */
  const [equipmentName, setEquipmentName] = useState('');
  /** 配置练法下拉关闭 */
  const [variantDragOffset, setVariantDragOffset] = useState(0);
  const [variantDragging, setVariantDragging] = useState(false);
  const variantDragStartY = useRef<number | null>(null);
  const variantDragOffsetRef = useRef(0);

  useEffect(() => {
    if (visible) {
      setKeyword('');
      setMuscle(defaultMuscle ?? 'all');
      setSource('regular');
      setPicked([]);
      setVariantTarget(null);
      setVariantKey('');
      setEquipmentName('');
    }
  }, [visible, defaultMuscle]);

  useEffect(() => {
    setVariantDragOffset(0);
    variantDragOffsetRef.current = 0;
    setVariantDragging(false);
    variantDragStartY.current = null;
  }, [variantTarget]);

  const startVariantDrag = (event: any) => {
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!touch) return;
    variantDragStartY.current = touch.clientY;
    setVariantDragging(true);
  };

  const moveVariantDrag = (event: any) => {
    if (variantDragStartY.current === null) return;
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!touch) return;
    const distance = Math.max(0, touch.clientY - variantDragStartY.current);
    const next = Math.min(180, distance);
    variantDragOffsetRef.current = next;
    setVariantDragOffset(next);
  };

  const endVariantDrag = () => {
    if (variantDragStartY.current === null) return;
    variantDragStartY.current = null;
    setVariantDragging(false);
    if (variantDragOffsetRef.current >= 72) {
      setVariantTarget(null);
      return;
    }
    variantDragOffsetRef.current = 0;
    setVariantDragOffset(0);
  };

  const pickMuscle = (next: MuscleFilter) => {
    setMuscle(next);
  };

  /** 用户填过器械名的组合：器械划船 + 鹦鹉螺 = 一个可以再次选择的动作 */
  const equipmentRows = useMemo(
    () => equipmentExercisesOf(plans, sessions, exercises),
    [plans, sessions, exercises]
  );

  /** 动作库原动作（常规） */
  const presetExercises = useMemo(() => exercises.filter((item) => !item.isCustom), [exercises]);
  /** 动作库里自己新建的动作（自定义） */
  const selfCustomExercises = useMemo(() => exercises.filter((item) => item.isCustom), [exercises]);

  /**
   * 每条「动作 + 器械名」组合上次用过的标签：再次选中时直接带回，不用重选。
   * 同名动作改了标签就以最近一次为准（覆盖），改了器械名则算另一条。
   */
  const lastVariants = useMemo(() => {
    const map = new Map<string, { variants: ExerciseVariants; at: number }>();
    const put = (
      exerciseId: string,
      equipmentName: string | undefined,
      variants: ExerciseVariants | undefined,
      at: number
    ) => {
      if (!variants || !Object.keys(variants).length) return;
      const key = pickKeyOf(exerciseId, equipmentName);
      const hit = map.get(key);
      if (hit && hit.at >= at) return;
      map.set(key, { variants, at });
    };
    sessions.forEach((session) => {
      const at = session.endedAt ?? session.startedAt;
      session.exercises.forEach((item) =>
        put(item.exerciseId, item.equipmentName, item.variants, at)
      );
    });
    plans.forEach((plan) => {
      plan.exercises.forEach((item) =>
        put(item.exerciseId, item.equipmentName, item.variants, plan.updatedAt)
      );
    });
    const result = new Map<string, ExerciseVariants>();
    map.forEach((entry, key) => result.set(key, entry.variants));
    return result;
  }, [plans, sessions]);

  /**
   * 最近使用按“动作 + 器械名称”去重。
   * 优先取训练记录里的真实完成组，其次取计划里的目标组，列表和快捷卡共用这份文案。
   */
  const { lastUsageByKey, recentPool } = useMemo(() => {
    const usage = new Map<string, string>();
    const recent: RecentPick[] = [];
    const seen = new Set<string>();
    const weekStart = dayjs().subtract(6, 'day').startOf('day').valueOf();
    const add = (
      exerciseId: string,
      equipmentName: string | undefined,
      variants: ExerciseVariants | undefined,
      lastText: string,
      includeRecent = true
    ) => {
      const equipmentRow = equipmentName
        ? equipmentRows.find(
            (item) =>
              item.baseId === exerciseId &&
              item.equipmentName.trim() === equipmentName.trim()
          )
        : undefined;
      const exercise = equipmentRow ?? exercises.find((item) => item.id === exerciseId);
      if (!exercise) return;
      const key = pickKeyOf(exerciseId, equipmentName);
      if (!usage.has(key)) usage.set(key, lastText);
      if (!includeRecent || seen.has(key)) return;
      seen.add(key);
      recent.push({ exercise, variants, equipmentName, lastText });
    };

    [...sessions]
      .sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt))
      .forEach((session) => {
        if (session.status === 'active') return;
        const includeRecent =
          (session.endedAt ?? session.startedAt) >= weekStart;
        session.exercises.forEach((item) => {
          const text = setUsageText(item.sets);
          if (!text) return;
          add(
            item.exerciseId,
            item.equipmentName,
            item.variants,
            text,
            includeRecent
          );
        });
      });

    [...plans]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .forEach((plan) => {
        plan.exercises.forEach((item) => {
          const text =
            setUsageText(item.sets) ||
            ((item.targetDurationMin ?? 0) > 0
              ? `计划 ${item.targetDurationMin} 分钟`
              : '计划中');
          add(item.exerciseId, item.equipmentName, item.variants, text, false);
        });
      });

    return { lastUsageByKey: usage, recentPool: recent };
  }, [equipmentRows, exercises, plans, sessions]);

  const list = useMemo(() => {
    const text = keyword.trim();
    const filter = (pool: Exercise[]) =>
      pool.filter((item) => {
        const matchMuscle = muscle === 'all' || matchesMuscleFilter(item, muscle);
        const matchText = !text || item.name.includes(text);
        return matchMuscle && matchText;
      });
    // 自定义：填过具体名称的组合 + 动作库里自己建的动作
    // 常规：只留动作库原动作
    const pool =
      source === 'custom' ? [...equipmentRows, ...selfCustomExercises] : presetExercises;
    const filtered = filter(pool);
    // 替换动作：把与原动作练法相近的排前面，方便快速找到平替
    const target = similarToId ? exercises.find((item) => item.id === similarToId) : undefined;
    return sortFullbodyLast(target ? sortBySimilarity(filtered, target) : filtered);
  }, [
    source,
    exercises,
    equipmentRows,
    presetExercises,
    selfCustomExercises,
    keyword,
    muscle,
    similarToId
  ]);

  const visibleRecent = useMemo(() => {
    const text = keyword.trim();
    return recentPool
      .filter((item) => {
        const matchMuscle =
          muscle === 'all' || matchesMuscleFilter(item.exercise, muscle);
        const matchText = !text || item.exercise.name.includes(text);
        return matchMuscle && matchText;
      });
  }, [keyword, muscle, recentPool]);

  /** 自定义那一栏的角标数字（跟着肌群筛选走，搜索不缩） */
  const customCount = useMemo(
    () =>
      [...equipmentRows, ...selfCustomExercises].filter(
        (item) => muscle === 'all' || matchesMuscleFilter(item, muscle)
      ).length,
    [equipmentRows, selfCustomExercises, muscle]
  );

  const removePicked = (item: Exercise) => {
    const equipmentRow = isEquipmentExercise(item);
    const baseId = equipmentRow ? item.baseId : item.id;
    const equipmentName = equipmentRow ? item.equipmentName : undefined;
    setPicked((prev) =>
      prev.filter(
        (entry) =>
          pickKeyOf(entry.exerciseId, entry.equipmentName) !==
          pickKeyOf(baseId, equipmentName)
      )
    );
  };

  const toggleSelect = (
    item: Exercise,
    preferred?: { variants?: ExerciseVariants; equipmentName?: string }
  ) => {
    const equipmentRow = isEquipmentExercise(item);
    /** 计划 / 记录里存的是基础动作 id，器械名单独存 */
    const baseId = equipmentRow ? item.baseId : item.id;
    const variantName = variantNameOf(item);
    const presetName =
      preferred?.equipmentName ?? (equipmentRow ? item.equipmentName : '');
    const existing = picked.find(
      (entry) => pickKeyOf(entry.exerciseId, entry.equipmentName) === pickKeyOf(baseId, presetName)
    );
    // 变式默认值先算好：按当前肌群分类的默认（如三头里的卧推＝平板窄握）优先，
    // 其次沿用上次用过的标签，最后才是动作本身的默认值
    const forced = variantDefaultsFor(variantName, muscle === 'all' ? undefined : muscle);
    // 上次用过的标签按「动作 + 器械名」取，同名的自动沿用
    const remembered = lastVariants.get(pickKeyOf(baseId, presetName));
    const entryVariants =
      existing?.variants ??
      (preferred?.variants
        ? reconcileVariants(variantName, {
            ...defaultVariants(variantName),
            ...preferred.variants
          })
        : forced
          ? reconcileVariants(variantName, { ...defaultVariants(variantName), ...forced })
          : remembered
            ? reconcileVariants(variantName, { ...defaultVariants(variantName), ...remembered })
            : defaultVariants(variantName));
    const groups = variantGroupsOf(variantName, entryVariants);
    // 还有要在这一步挑的变式（握法 / 角度等），或需要填器械名称：先弹一层
    if (
      selectableGroupsOf(variantName, entryVariants).length ||
      supportsEquipmentName(variantName)
    ) {
      setVariantTarget(item);
      setVariantKey(pickKeyOf(baseId, existing?.equipmentName ?? presetName));
      setVariants(entryVariants);
      setEquipmentName(existing?.equipmentName ?? presetName);
      return;
    }
    const entry: PickedExercise = {
      exerciseId: baseId,
      variants: groups.length ? entryVariants : undefined,
      equipmentName: presetName || undefined
    };
    // 单选模式：点一下直接确认（替换动作时少一步）
    if (single) {
      onConfirm([entry]);
      onClose();
      return;
    }
    setPicked((prev) =>
      existing
        ? prev.filter(
            (row) => pickKeyOf(row.exerciseId, row.equipmentName) !== pickKeyOf(baseId, presetName)
          )
        : [...prev, entry]
    );
  };

  const itemKeyOf = (item: Exercise) => {
    const equipmentRow = isEquipmentExercise(item);
    return pickKeyOf(
      equipmentRow ? item.baseId : item.id,
      equipmentRow ? item.equipmentName : ''
    );
  };

  const itemNeedsConfig = (item: Exercise, variants?: ExerciseVariants) => {
    const name = variantNameOf(item);
    return (
      variantGroupsOf(name, variants ?? defaultVariants(name)).length > 0 ||
      supportsEquipmentName(name)
    );
  };

  const handleItemPress = (item: Exercise) => {
    const selected = picked.some((entry) => pickKeyOf(entry.exerciseId, entry.equipmentName) === itemKeyOf(item));
    if (!selected) {
      toggleSelect(item);
      return;
    }
    const current = picked.find(
      (entry) => pickKeyOf(entry.exerciseId, entry.equipmentName) === itemKeyOf(item)
    );
    if (itemNeedsConfig(item, current?.variants)) {
      toggleSelect(item);
      return;
    }
    removePicked(item);
  };

  /** 变式弹层里点「确定」：进已选列表（已存在就更新），或直接替换 */
  const confirmVariant = () => {
    if (!variantTarget) return;
    const entry: PickedExercise = {
      exerciseId: isEquipmentExercise(variantTarget) ? variantTarget.baseId : variantTarget.id,
      variants,
      equipmentName: equipmentName.trim() || undefined
    };
    setVariantTarget(null);
    if (single) {
      onConfirm([entry]);
      onClose();
      return;
    }
    const entryKey = pickKeyOf(entry.exerciseId, entry.equipmentName);
    setPicked((prev) => {
      const hit = prev.findIndex(
        (row) => pickKeyOf(row.exerciseId, row.equipmentName) === variantKey
      );
      if (hit >= 0) {
        const next = [...prev];
        next[hit] = entry;
        return next;
      }
      if (prev.some((row) => pickKeyOf(row.exerciseId, row.equipmentName) === entryKey)) {
        return prev;
      }
      return [...prev, entry];
    });
  };

  /** 变式弹层里点「移除」：把已选里的这个动作去掉 */
  const removeVariantTarget = () => {
    setVariantTarget(null);
    if (!variantKey) return;
    setPicked((prev) =>
      prev.filter((entry) => pickKeyOf(entry.exerciseId, entry.equipmentName) !== variantKey)
    );
  };

  const handleConfirm = () => {
    if (!picked.length) {
      onClose();
      return;
    }
    console.info('[ExercisePicker] 选中动作', picked.length, '个');
    onConfirm(picked);
    onClose();
  };

  const editingPicked =
    !!variantTarget &&
    picked.some((entry) => pickKeyOf(entry.exerciseId, entry.equipmentName) === variantKey);
  /** 器械名动作按基础动作名取变式（器械划船（鹦鹉螺）→ 器械划船） */
  const variantSheetName = variantTarget ? variantNameOf(variantTarget) : '';
  const variantDisplayName = variantSheetName
    ? equipmentName.trim()
      ? `${variantSheetName} · ${equipmentName.trim()}`
      : variantSheetName
    : '';

  if (!visible) return null;

  return (
    <View className={styles.overlay}>
      <View className={styles.mask} onClick={onClose} />
      <View className={styles.panel}>
        <View className={styles.dragHandle} />
        <View className={styles.header}>
          <View className={styles.headerMain}>
            <Text className={styles.title}>{title}</Text>
            <Text className={styles.subtitle}>
              {defaultMuscle
                ? `${MUSCLE_LABELS[defaultMuscle]}日 · 先选动作，再配置组次`
                : '从动作库快速添加训练动作'}
            </Text>
          </View>
          <View className={styles.headerActions}>
            {!single && picked.length ? (
              <Text className={styles.pickedCount}>{picked.length} 已选</Text>
            ) : null}
            <View className={styles.close} onClick={onClose}>
              <Text className={styles.closeText}>✕</Text>
            </View>
          </View>
        </View>

        <View className={styles.searchWrap}>
          <View className={styles.searchBox}>
            <View className={styles.searchGlyph} />
            <Input
              className={styles.searchInput}
              value={keyword}
              placeholder="搜索动作、器械"
              placeholderStyle="color:#6f6f7d"
              confirmType="search"
              // 键盘弹起时不推动页面，避免把底层画布带着滚
              adjustPosition={false}
              onInput={(event) => setKeyword(event.detail.value)}
            />
            {keyword ? (
              <View className={styles.searchClear} onClick={() => setKeyword('')}>
                <Text className={styles.searchClearText}>✕</Text>
              </View>
            ) : null}
          </View>
        </View>

        <ScrollView scrollX className={styles.muscleScroll}>
          <View className={styles.chips}>
            <View
              className={classnames(styles.chip, muscle === 'all' && styles.chipActive)}
              onClick={() => pickMuscle('all')}
            >
              <Text
                className={classnames(styles.chipText, muscle === 'all' && styles.chipTextActive)}
              >
                全部
              </Text>
            </View>
            {MUSCLE_GROUPS.map((group) => (
              <View
                key={group}
                className={classnames(styles.chip, muscle === group && styles.chipActive)}
                onClick={() => pickMuscle(group)}
              >
                <Text
                  className={classnames(
                    styles.chipText,
                    muscle === group && styles.chipTextActive
                  )}
                >
                  {MUSCLE_LABELS[group]}
                </Text>
              </View>
            ))}
          </View>
        </ScrollView>

        {visibleRecent.length ? (
          <>
            <View className={styles.miniSectionHead}>
              <Text className={styles.miniSectionTitle}>最近使用</Text>
              <Text className={styles.miniSectionHint}>
                {`最近 7 天 · ${visibleRecent.length} 个 · 左右滑动`}
              </Text>
            </View>
            <ScrollView scrollX className={styles.recentScroll}>
              <View className={styles.recentRow}>
                {visibleRecent.map((recent) => (
                  <View
                    key={`${recent.exercise.id}-${recent.equipmentName ?? ''}`}
                    className={styles.recentCard}
                    onClick={() =>
                      toggleSelect(recent.exercise, {
                        variants: recent.variants,
                        equipmentName: recent.equipmentName
                      })
                    }
                  >
                    <View className={styles.recentTop}>
                      <Text className={styles.recentKicker}>
                        {MUSCLE_LABELS[recent.exercise.muscle]}
                      </Text>
                      <Text className={styles.recentArrow}>↗</Text>
                    </View>
                    <Text className={styles.recentName} numberOfLines={2}>
                      {recent.exercise.name}
                    </Text>
                    <Text className={styles.recentLast} numberOfLines={1}>
                      {recent.lastText}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          </>
        ) : null}

        <View className={styles.listToolbar}>
          <View className={styles.sourceSwitch}>
            <View
              className={classnames(
                styles.sourceItem,
                source === 'regular' && styles.sourceItemActive
              )}
              onClick={() => setSource('regular')}
            >
              <Text
                className={classnames(
                  styles.sourceText,
                  source === 'regular' && styles.sourceTextActive
                )}
              >
                全部动作
              </Text>
            </View>
            <View
              className={classnames(
                styles.sourceItem,
                source === 'custom' && styles.sourceItemActive
              )}
              onClick={() => setSource('custom')}
            >
              <Text
                className={classnames(
                  styles.sourceText,
                  source === 'custom' && styles.sourceTextActive
                )}
              >
                {`我的动作 ${customCount}`}
              </Text>
            </View>
          </View>
          <Text className={styles.resultCount}>{list.length} 个</Text>
        </View>

        <ScrollView scrollY className={styles.list}>
          <View className={styles.listInner}>
            {list.length ? (
              list.map((item) => {
                const equipmentRow = isEquipmentExercise(item);
                const rowKey = pickKeyOf(
                  equipmentRow ? item.baseId : item.id,
                  equipmentRow ? item.equipmentName : ''
                );
                const selected = picked.some(
                  (entry) => pickKeyOf(entry.exerciseId, entry.equipmentName) === rowKey
                );
                // 筛选状态下：全身动作仍标「全身」，其余按当前挑的部位标注
                // （窄握卧推出现在三头里时就标三头，不会看着别扭）
                const tagMuscle =
                  muscle === 'all' || item.muscle === 'fullbody' ? item.muscle : muscle;
                const color = MUSCLE_COLORS[tagMuscle];
                const lastText = lastUsageByKey.get(rowKey);
                return (
                  <View
                    key={item.id}
                    className={classnames(styles.item, selected && styles.itemActive)}
                    onClick={() => handleItemPress(item)}
                  >
                    <View
                      className={styles.exerciseIcon}
                      style={{
                        borderColor: withAlpha(color, 0.36),
                        backgroundColor: withAlpha(color, 0.13)
                      }}
                    >
                      <Text className={styles.exerciseIconText} style={{ color }}>
                        {item.name.slice(0, 1)}
                      </Text>
                    </View>
                    <View className={styles.itemMain}>
                      <View className={styles.itemNameRow}>
                        <Text className={styles.itemName}>{item.name}</Text>
                        {item.isCustom ? (
                          <Text className={styles.customTag}>
                            {equipmentRow ? '器械记录' : '自定义'}
                          </Text>
                        ) : null}
                        {itemNeedsConfig(item) ? (
                          <Text className={styles.configTag}>练法</Text>
                        ) : null}
                      </View>
                      <View className={styles.itemMeta}>
                        <MuscleTag muscle={tagMuscle} />
                        <Text className={styles.equipment}>{item.equipment}</Text>
                        <Text className={styles.lastUsed} numberOfLines={1}>
                          {lastText || '还没有训练记录'}
                        </Text>
                      </View>
                    </View>
                    <View
                      className={classnames(styles.check, selected && styles.checkActive)}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (selected) {
                          removePicked(item);
                        } else {
                          toggleSelect(item);
                        }
                      }}
                    >
                      <Text className={classnames(styles.checkText, selected && styles.checkTextActive)}>
                        {selected ? '✓' : '+'}
                      </Text>
                    </View>
                  </View>
                );
              })
            ) : (
              <View className={styles.emptyTip}>
                <View className={styles.emptyMark}>＋</View>
                <Text className={styles.emptyTitle}>没有找到匹配的动作</Text>
                <Text className={styles.emptyText}>
                  {source === 'custom' && !customCount
                    ? '添加动作时填写具体器械名称，或在动作页新建自定义动作'
                    : '换个关键词或部位再试一次'}
                </Text>
              </View>
            )}
          </View>
        </ScrollView>

        {!single && picked.length ? (
          <View className={styles.selectedTray}>
            <View className={styles.trayHead}>
              <Text className={styles.trayTitle}>已选 {picked.length} 个动作</Text>
              <Text className={styles.trayHint}>点标签移除</Text>
            </View>
            <ScrollView scrollX className={styles.trayScroll}>
              <View className={styles.trayChips}>
                {picked.map((entry) => {
                  const base = exercises.find((item) => item.id === entry.exerciseId);
                  const name = base?.name ?? '已下架';
                  return (
                    <View
                      key={pickKeyOf(entry.exerciseId, entry.equipmentName)}
                      className={styles.trayChip}
                      onClick={() =>
                        setPicked((prev) =>
                          prev.filter(
                            (row) =>
                              pickKeyOf(row.exerciseId, row.equipmentName) !==
                              pickKeyOf(entry.exerciseId, entry.equipmentName)
                          )
                        )
                      }
                    >
                      <Text className={styles.trayChipText}>
                        {entry.equipmentName
                          ? `${name}（${entry.equipmentName}） ×`
                          : `${name} ×`}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        ) : null}

        <View className={styles.footer}>
          {single ? (
            <Text className={styles.singleTip}>{singleHint}</Text>
          ) : (
            <>
              <View className={styles.footerSummary}>
                <Text className={styles.footerSummaryValue}>
                  {picked.length ? `${picked.length} 个动作` : '还未选择'}
                </Text>
                <Text className={styles.footerSummaryHint}>可继续多选</Text>
              </View>
              <View
                className={classnames(styles.confirm, !picked.length && styles.confirmDisabled)}
                onClick={handleConfirm}
              >
                <Text className={styles.confirmText}>
                  {picked.length ? `${confirmText} ${picked.length}` : '请选择动作'}
                </Text>
              </View>
            </>
          )}
        </View>

        {/* 变式弹层：握法 / 握距这类选择，选完确定才算选中这个动作 */}
        {variantTarget ? (
          <View className={styles.variantMask} onClick={() => setVariantTarget(null)}>
            <View
              className={styles.variantSheet}
              style={{
                transform: variantDragOffset ? `translateY(${variantDragOffset}px)` : undefined,
                transition: variantDragging ? 'none' : 'transform 0.18s ease-out'
              }}
              onClick={(event) => event.stopPropagation()}
            >
              <View
                className={styles.variantDragArea}
                onTouchStart={startVariantDrag}
                onTouchMove={moveVariantDrag}
                onTouchEnd={endVariantDrag}
                onTouchCancel={endVariantDrag}
              >
                <View className={styles.dragHandle} />
              </View>
              <View
                className={styles.variantHead}
                onTouchStart={startVariantDrag}
                onTouchMove={moveVariantDrag}
                onTouchEnd={endVariantDrag}
                onTouchCancel={endVariantDrag}
              >
                <View>
                  <Text className={styles.variantKicker}>ACTION CONFIG</Text>
                  <Text className={styles.variantTitle}>配置练法</Text>
                </View>
                <View className={styles.close} onClick={() => setVariantTarget(null)}>
                  <Text className={styles.closeText}>✕</Text>
                </View>
              </View>

              <View className={styles.variantExercise}>
                <View
                  className={styles.variantExerciseIcon}
                  style={{
                    borderColor: withAlpha(MUSCLE_COLORS[variantTarget.muscle], 0.36),
                    backgroundColor: withAlpha(MUSCLE_COLORS[variantTarget.muscle], 0.13)
                  }}
                >
                  <Text
                    className={styles.variantExerciseIconText}
                    style={{ color: MUSCLE_COLORS[variantTarget.muscle] }}
                  >
                    {variantTarget.name.slice(0, 1)}
                  </Text>
                </View>
                <View className={styles.variantExerciseMain}>
                  <Text className={styles.variantExerciseName} numberOfLines={1}>
                    {variantDisplayName}
                  </Text>
                  <View className={styles.variantExerciseMeta}>
                    <MuscleTag muscle={variantTarget.muscle} />
                    <Text className={styles.variantEquipment}>{variantTarget.equipment}</Text>
                  </View>
                </View>
                {editingPicked ? (
                  <Text className={styles.variantRemembered}>已加入</Text>
                ) : null}
              </View>

              <ScrollView scrollY className={styles.variantScroll}>
                {supportsEquipmentName(variantSheetName) ? (
                  <View className={styles.variantInputBlock}>
                    <Text className={styles.variantInputLabel}>器械名称 · 选填</Text>
                    <Input
                      className={styles.variantInput}
                      value={equipmentName}
                      maxlength={12}
                      placeholder={equipmentNamePlaceholder(variantSheetName)}
                      placeholderStyle="color:#5f5f6c"
                      adjustPosition={false}
                      onInput={(event) => setEquipmentName(event.detail.value)}
                    />
                  </View>
                ) : null}

                {selectableGroupsOf(variantSheetName, variants).map((group) => (
                  <View key={group.key} className={styles.variantGroup}>
                    <View className={styles.variantGroupHead}>
                      <Text className={styles.variantLabel}>{group.label}</Text>
                      <Text className={styles.variantHint}>选择后自动记住</Text>
                    </View>
                    <View className={styles.variantOptions}>
                      {variantOptionsOf(variantSheetName, group.key, variants).map((option) => {
                        const active = variants[group.key] === option.key;
                        return (
                          <View
                            key={option.key}
                            className={classnames(
                              styles.variantOption,
                              active && styles.variantOptionActive
                            )}
                            onClick={() =>
                              setVariants((prev) =>
                                reconcileVariants(variantSheetName, {
                                  ...prev,
                                  [group.key]: option.key
                                })
                              )
                            }
                          >
                            {active ? <Text className={styles.variantCheck}>✓</Text> : null}
                            <Text
                              className={classnames(
                                styles.variantOptionText,
                                active && styles.variantOptionTextActive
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

                {/* 写死的变式：灰着显示、点不动，只是让用户看 */}
                {lockedVariantsOf(variantSheetName, variants).map((item) => (
                  <View key={item.groupKey} className={styles.variantGroup}>
                    <View className={styles.variantGroupHead}>
                      <Text className={styles.variantLabel}>{item.groupLabel}</Text>
                      <Text className={styles.variantHint}>固定选项</Text>
                    </View>
                    <View className={styles.variantOptions}>
                      <View className={classnames(styles.variantOption, styles.variantOptionLocked)}>
                        <Text
                          className={classnames(
                            styles.variantOptionText,
                            styles.variantOptionTextLocked
                          )}
                        >
                          {item.optionLabel}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}

                <View className={styles.variantNote}>
                  下次再选这个动作时，会自动带出当前练法和器械名称，不用重复配置。
                </View>
              </ScrollView>

              <View className={styles.variantActions}>
                {editingPicked ? (
                  <Text className={styles.variantRemove} onClick={removeVariantTarget}>
                    移除
                  </Text>
                ) : (
                  <View />
                )}
                <View className={styles.variantConfirm} onClick={confirmVariant}>
                  <Text className={styles.variantConfirmText}>
                    {single ? singleConfirmText : '确定'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
};

export default ExercisePicker;
