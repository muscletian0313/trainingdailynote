import React from 'react';
import { View, Text } from '@tarojs/components';
import classnames from 'classnames';
import { SET_EFFORT_OPTIONS, SET_ISSUE_OPTIONS } from '@/constants';
import type { WorkoutSet } from '@/types';
import { withAlpha } from '@/utils/format';
import styles from './index.module.scss';

interface SetFeedbackSummaryProps {
  set: WorkoutSet;
  compact?: boolean;
}

/** 训练中和训练复盘共用：状态、问题、备注保持同一套展示 */
const SetFeedbackSummary: React.FC<SetFeedbackSummaryProps> = ({ set, compact = false }) => {
  const effort = SET_EFFORT_OPTIONS.find((option) => option.value === set.effort);
  const issues = (set.issues ?? [])
    .map((issue) => SET_ISSUE_OPTIONS.find((option) => option.value === issue))
    .filter((option): option is (typeof SET_ISSUE_OPTIONS)[number] => Boolean(option));
  const note = set.note?.trim();

  if (!effort && !issues.length && !note) return null;

  return (
    <View className={classnames(styles.wrap, compact && styles.wrapCompact)}>
      {effort ? (
        <View
          className={styles.status}
          style={{ backgroundColor: withAlpha(effort.color ?? '#94a3b8', 0.16) }}
        >
          <View
            className={styles.statusDot}
            style={{ backgroundColor: effort.color }}
          />
          <Text className={styles.statusText} style={{ color: effort.color }}>
            本组 {effort.label}
          </Text>
        </View>
      ) : null}
      {issues.map((issue) => (
        <Text key={issue.value} className={styles.issue}>
          问题：{issue.label}
        </Text>
      ))}
      {note ? <Text className={styles.note}>备注：{note}</Text> : null}
    </View>
  );
};

export default SetFeedbackSummary;
