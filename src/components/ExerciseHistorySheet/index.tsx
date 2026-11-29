import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from '@tarojs/components';
import classnames from 'classnames';
import dayjs from 'dayjs';
import type { Session, SessionExercise } from '@/types';
import { getExerciseById } from '@/store/useExerciseStore';
import { variantBadges } from '@/data/exerciseVariants';
import { exerciseVolume, isTimedExercise, setLabels } from '@/utils/workout';
import { formatSetWeight, formatVolume, weekdayLabel } from '@/utils/format';
import styles from './index.module.scss';

export interface ExerciseHistoryRecord {
  session: Session;
  exercise: SessionExercise;
}

interface ExerciseHistorySheetProps {
  visible: boolean;
  exerciseId: string;
  sessions: Session[];
  currentSetCount: number;
  onClose: () => void;
  onConfirm: (record: ExerciseHistoryRecord) => void;
}

const recordKey = (record: ExerciseHistoryRecord) =>
  `${record.session.id}-${record.exercise.key}`;

/** 动作卡只在确有历史组次时显示复制入口 */
export function hasExerciseHistory(sessions: Session[], exerciseId: string): boolean {
  return sessions.some((session) =>
    session.exercises.some((exercise) => exercise.exerciseId === exerciseId && exercise.sets.length > 0)
  );
}

/** 单动作历史安排：选一天、预览完整组次，确认后交给页面回填 */
const ExerciseHistorySheet: React.FC<ExerciseHistorySheetProps> = ({
  visible,
  exerciseId,
  sessions,
  currentSetCount,
  onClose,
  onConfirm
}) => {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const info = getExerciseById(exerciseId);
  const exerciseName = info?.name ?? '该动作';

  const records = useMemo(() => {
    const result: ExerciseHistoryRecord[] = [];
    [...sessions]
      .sort((a, b) => b.startedAt - a.startedAt)
      .forEach((session) => {
        session.exercises.forEach((exercise) => {
          if (exercise.exerciseId === exerciseId && exercise.sets.length) {
            result.push({ session, exercise });
          }
        });
      });
    return result;
  }, [sessions, exerciseId]);

  /** 每次打开都默认选最近一次，避免沿用上次浏览的旧日期 */
  useEffect(() => {
    if (visible) setSelectedKey(records[0] ? recordKey(records[0]) : null);
  }, [visible, records]);

  if (!visible) return null;

  const selected = records.find((record) => recordKey(record) === selectedKey) ?? null;
  const selectedDate = selected ? dayjs(selected.session.startedAt).format('M月D日') : '';
  const selectedLabels = selected ? setLabels(selected.exercise.sets) : [];
  const selectedVolume = selected ? exerciseVolume(selected.exercise) : 0;
  const selectedBadges = selected ? variantBadges(exerciseName, selected.exercise.variants) : [];

  return (
    <View className={styles.mask} onClick={onClose}>
      <View className={styles.sheet} onClick={(event) => event.stopPropagation()}>
        <View className={styles.grab} />
        <Text className={styles.title}>沿用「{exerciseName}」的历史安排</Text>
        <Text className={styles.subtitle}>
          只复制这个动作的组次、重量、次数、变式与组间休息，其他动作保持不变
        </Text>

        <ScrollView scrollY className={styles.scroll}>
          {records.map((record) => {
            const key = recordKey(record);
            const active = key === selectedKey;
            const volume = exerciseVolume(record.exercise);
            const timed = isTimedExercise(record.exercise.exerciseId);
            return (
              <View
                key={key}
                className={classnames(styles.dayCard, active && styles.dayCardActive)}
                onClick={() => setSelectedKey(key)}
              >
                <View className={styles.dayHead}>
                  <View className={classnames(styles.radio, active && styles.radioActive)}>
                    {active ? <View className={styles.radioDot} /> : null}
                  </View>
                  <Text className={styles.dayDate}>
                    {dayjs(record.session.startedAt).format('M月D日')}
                  </Text>
                  <Text className={styles.dayWeek}>{weekdayLabel(record.session.startedAt)}</Text>
                  <Text className={styles.daySummary}>
                    {record.exercise.sets.length} 组 · {timed ? '计时' : `${formatVolume(volume)}kg`}
                  </Text>
                </View>

                {active ? (
                  <View className={styles.preview}>
                    {selectedBadges.length || selected?.exercise.equipmentName ? (
                      <View className={styles.previewTags}>
                        {selectedBadges.map((badge) => (
                          <Text
                            key={badge.label}
                            className={badge.locked ? styles.previewTagLocked : styles.previewTag}
                          >
                            {badge.label}
                          </Text>
                        ))}
                        {selected?.exercise.equipmentName ? (
                          <Text className={styles.previewTagLocked}>
                            {selected.exercise.equipmentName}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View className={styles.setTable}>
                      {selected?.exercise.sets.map((set, index) => (
                        <View key={set.id} className={styles.setRow}>
                          <Text
                            className={classnames(styles.setIndex, set.drop && styles.setIndexDrop)}
                          >
                            {selectedLabels[index]?.includes('递减')
                              ? selectedLabels[index]
                              : `第 ${selectedLabels[index]} 组`}
                          </Text>
                          <Text className={styles.setValue}>
                            {formatSetWeight(set)}kg × {set.reps}
                            {isTimedExercise(record.exercise.exerciseId) ? '秒' : ''}
                          </Text>
                          <Text className={styles.setRest}>休息 {record.exercise.restSeconds}s</Text>
                        </View>
                      ))}
                    </View>
                    <View className={styles.previewFoot}>
                      <Text className={styles.previewFootText}>
                        {isTimedExercise(record.exercise.exerciseId)
                          ? '计时动作'
                          : `当次总容量 ${formatVolume(selectedVolume)}kg`}
                      </Text>
                      <Text className={styles.previewFootText}>
                        共 {record.exercise.sets.length} 组 · 含{' '}
                        {record.exercise.sets.filter((set) => set.drop).length} 组递减
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>

        <View className={styles.warning}>
          <Text className={styles.warningMark}>!</Text>
          <Text className={styles.warningText}>
            {currentSetCount
              ? `确认后会覆盖当前「${exerciseName}」已填的 ${currentSetCount} 组安排，仅影响这一个动作。`
              : `确认后会回填「${exerciseName}」的历史安排，仅影响这一个动作。`}
          </Text>
        </View>

        <View className={styles.footer}>
          <View className={styles.cancel} onClick={onClose}>
            <Text className={styles.cancelText}>取消</Text>
          </View>
          <View
            className={classnames(styles.confirm, !selected && styles.confirmDisabled)}
            onClick={() => {
              if (selected) onConfirm(selected);
            }}
          >
            <Text className={styles.confirmText}>
              {selected ? `沿用 ${selectedDate} 的安排` : '暂无历史安排'}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
};

export default ExerciseHistorySheet;
