import React from 'react';
import { View, Text } from '@tarojs/components';
import classnames from 'classnames';
import {
  DISCOMFORT_OPTIONS,
  MUSCLE_FEEL_OPTIONS,
  NEXT_ADJUSTMENT_OPTIONS,
  SET_EFFORT_OPTIONS,
  SET_ISSUE_OPTIONS,
  STABILITY_OPTIONS,
  getFeelOption
} from '@/constants';
import { exerciseMuscleTag, getExerciseById } from '@/store/useExerciseStore';
import MuscleTag from '@/components/MuscleTag';
import { useProfileStore } from '@/store/useProfileStore';
import { variantBadges } from '@/data/exerciseVariants';
import { formatSetWeight, withAlpha } from '@/utils/format';
import { isTimedExercise, setLabels } from '@/utils/workout';
import type { ExerciseReviewInsight } from '@/utils/sessionReview';
import type { Session } from '@/types';
import styles from './index.module.scss';

interface SessionExerciseReviewProps {
  session: Session;
  /** 动作右上角的额外徽标（如 PR +5kg），按 exercise.key 取 */
  badges?: Record<string, string>;
  /** 本次训练的动作级分析 */
  insights?: Record<string, ExerciseReviewInsight>;
}

/**
 * 动作复盘：按计划详情的排布，把这次实际练的每一组原样列出来
 *（重量 × 次数 + 完成状态 + 动作状态），避免汇总成一行造成误读。
 */
const SessionExerciseReview: React.FC<SessionExerciseReviewProps> = ({
  session,
  badges,
  insights
}) => {
  const noteEnabled = useProfileStore((state) => state.profile.noteEnabled);

  return (
    <View className={styles.list}>
      {session.exercises.map((item, index) => {
        const info = getExerciseById(item.exerciseId);
        const muscle = info?.muscle;
        const timed = isTimedExercise(item.exerciseId);
        const cardio = muscle === 'cardio';
        const feel = noteEnabled ? getFeelOption(item.feel) : undefined;
        const labels = setLabels(item.sets);
        const extra = badges?.[item.key];
        const variantTags = variantBadges(info ? info.name : '', item.variants);
        const cardioSet = item.sets[0];
        const doneCount = item.sets.filter((set) => set.done).length;
        const itemInsight = insights?.[item.key];
        const subjectiveParts = [
          item.muscleFeel
            ? `目标刺激 ${
                MUSCLE_FEEL_OPTIONS.find((option) => option.value === item.muscleFeel)?.label
              }`
            : '',
          item.stability
            ? `稳定性 ${
                STABILITY_OPTIONS.find((option) => option.value === item.stability)?.label
              }`
            : '',
          item.discomfort
            ? `不适 ${
                DISCOMFORT_OPTIONS.find((option) => option.value === item.discomfort)?.label
              }`
            : '',
          item.nextAdjustment
            ? NEXT_ADJUSTMENT_OPTIONS.find(
                (option) => option.value === item.nextAdjustment
              )?.label
            : ''
        ].filter((value): value is string => Boolean(value));

        return (
          <View key={item.key} className={styles.item}>
            <View className={styles.head}>
              <View className={styles.orderBadge}>
                <Text className={styles.orderBadgeText}>{index + 1}</Text>
              </View>
              <View className={styles.main}>
                <Text className={styles.name}>
                  {info ? info.name : '已下架'}
                  {item.equipmentName ? `（${item.equipmentName}）` : ''}
                </Text>
                {variantTags.length || extra ? (
                  <View className={styles.tags}>
                    {variantTags.map((badge) => (
                      <Text key={badge.label} className={styles.tag}>
                        {badge.label}
                      </Text>
                    ))}
                    {extra ? <Text className={styles.tagStrong}>{extra}</Text> : null}
                  </View>
                ) : null}
                {/* 完成度 x/x：所有动作统一展示 */}
                <Text className={styles.progress}>
                  完成 {doneCount}/{item.sets.length} 组
                </Text>
              </View>
              {info || feel || itemInsight ? (
                <View className={styles.side}>
                  {info ? (
                    <MuscleTag
                      {...exerciseMuscleTag(info, item.variants)}
                      className={styles.sideTag}
                    />
                  ) : null}
                  {feel ? (
                    <View
                      className={styles.feel}
                      style={{ backgroundColor: withAlpha(feel.color, 0.16) }}
                    >
                      <View
                        className={styles.feelDot}
                        style={{ backgroundColor: feel.color }}
                      />
                      <Text className={styles.feelText} style={{ color: feel.color }}>
                        {feel.label}
                      </Text>
                    </View>
                  ) : null}
                  {itemInsight ? (
                    <Text
                      className={classnames(
                        styles.status,
                        itemInsight.status === 'improving' && styles.statusGood,
                        itemInsight.status === 'drop' && styles.statusWarn,
                        itemInsight.status === 'attention' && styles.statusBad
                      )}
                    >
                      {itemInsight.statusLabel}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View className={styles.setList}>
              {cardio ? (
                <View className={styles.setRow}>
                  <Text className={styles.setIndex}>1</Text>
                  <View className={styles.setWeightField}>
                    <Text className={styles.setValue}>{cardioSet?.durationMin ?? 0}</Text>
                    <Text className={styles.setUnit}>分钟</Text>
                  </View>
                  {cardioSet?.distanceKm ? (
                    <Text className={styles.cardioExtra}>
                      {Math.round(cardioSet.distanceKm * 100) / 100} km
                    </Text>
                  ) : null}
                  {cardioSet && itemInsight?.setSignals[cardioSet.id] ? (
                    <Text
                      className={classnames(
                        styles.setSignal,
                        itemInsight.setSignals[cardioSet.id].tone === 'good' &&
                          styles.setSignalGood,
                        itemInsight.setSignals[cardioSet.id].tone === 'warn' &&
                          styles.setSignalWarn,
                        itemInsight.setSignals[cardioSet.id].tone === 'bad' &&
                          styles.setSignalBad
                      )}
                    >
                      {itemInsight.setSignals[cardioSet.id].label}
                    </Text>
                  ) : null}
                </View>
              ) : item.sets.length ? (
                item.sets.map((set, setIndex) => {
                  const effort = SET_EFFORT_OPTIONS.find(
                    (option) => option.value === set.effort
                  );
                  const issues = (set.issues ?? [])
                    .map(
                      (issue) =>
                        SET_ISSUE_OPTIONS.find((option) => option.value === issue)?.label
                    )
                    .filter((value): value is string => Boolean(value));
                  const hasFeedback = Boolean(effort || issues.length || set.note?.trim());
                  return (
                    <View key={`${item.key}-${setIndex}`} className={styles.setBlock}>
                      <View
                        className={classnames(
                          styles.setRow,
                          set.drop && styles.setRowDrop,
                          !set.done && styles.setRowSkipped
                        )}
                      >
                        <Text
                          className={classnames(
                            styles.setIndex,
                            set.drop && styles.setIndexDrop
                          )}
                        >
                          {labels[setIndex]}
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
                        {set.done ? null : <Text className={styles.skipTag}>未做</Text>}
                        {itemInsight?.setSignals[set.id] ? (
                          <Text
                            className={classnames(
                              styles.setSignal,
                              itemInsight.setSignals[set.id].tone === 'good' &&
                                styles.setSignalGood,
                              itemInsight.setSignals[set.id].tone === 'warn' &&
                                styles.setSignalWarn,
                              itemInsight.setSignals[set.id].tone === 'bad' &&
                                styles.setSignalBad
                            )}
                          >
                            {itemInsight.setSignals[set.id].label}
                          </Text>
                        ) : null}
                      </View>
                      {hasFeedback ? (
                        <View className={styles.setFeedback}>
                          {effort ? (
                            <Text
                              className={styles.setFeedbackStatus}
                              style={{ color: effort.color }}
                            >
                              本组 {effort.label}
                            </Text>
                          ) : null}
                          {issues.length ? (
                            <Text className={styles.setFeedbackIssues}>
                              问题：{issues.join(' · ')}
                            </Text>
                          ) : null}
                          {set.note?.trim() ? (
                            <Text className={styles.setFeedbackNote}>备注：{set.note}</Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              ) : (
                <Text className={styles.setEmpty}>没有记录</Text>
              )}
            </View>

            {itemInsight ? (
              <View className={styles.insightBox}>
                <Text className={styles.insightTitle}>本次分析</Text>
                <Text className={styles.insightText}>{itemInsight.summary}</Text>
                <Text className={styles.insightAction}>
                  下次建议：{itemInsight.suggestion}
                </Text>
              </View>
            ) : null}

            {subjectiveParts.length ? (
              <View className={styles.userSummary}>
                <Text className={styles.userSummaryTitle}>我的感受</Text>
                <Text className={styles.userSummaryText}>{subjectiveParts.join(' · ')}</Text>
              </View>
            ) : null}

            {item.feelNote ? (
              <View className={styles.noteCard}>
                <View className={styles.noteHead}>
                  <View className={styles.noteIcon}>
                    <Text className={styles.noteIconText}>✎</Text>
                  </View>
                  <Text className={styles.noteTitle}>动作备注</Text>
                  <Text className={styles.noteQuote}>“</Text>
                </View>
                <Text className={styles.noteText}>{item.feelNote}</Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

export default SessionExerciseReview;
