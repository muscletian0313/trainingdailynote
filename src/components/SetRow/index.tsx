import React, { useEffect, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import classnames from 'classnames';
import type { SetEffort, WorkoutSet } from '@/types';
import { useProfileStore } from '@/store/useProfileStore';
import styles from './index.module.scss';

const SET_CHECK_OPTIONS: {
  value: SetEffort;
  label: string;
  short: string;
  color: string;
}[] = [
  { value: 'easy', label: '轻松', short: '轻', color: '#4ade80' },
  { value: 'good', label: '适中', short: '中', color: '#facc15' },
  { value: 'hard', label: '力竭', short: '竭', color: '#f87171' },
  { value: 'incomplete', label: '未完成', short: '未', color: '#94a3b8' }
];

interface SetRowProps {
  label: string;
  set: WorkoutSet;
  assist?: boolean;
  addedMode?: boolean;
  timed?: boolean;
  onPatch: (patch: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
  onOpenFeedback: () => void;
  onEditEnd?: () => void;
}

const SetRow: React.FC<SetRowProps> = ({
  label,
  set,
  assist = false,
  addedMode = false,
  timed = false,
  onPatch,
  onToggle,
  onRemove,
  onOpenFeedback,
  onEditEnd
}) => {
  const bodyWeight = useProfileStore((state) => state.profile.weight ?? 0);
  const feedbackEnabled = useProfileStore(
    (state) => state.profile.feelNotePromptEnabled
  );

  const toText = (item: WorkoutSet) => {
    if (addedMode) return item.addedWeight ? String(item.addedWeight) : '';
    return item.weight ? String(Math.abs(item.weight)) : '';
  };

  const [weightText, setWeightText] = useState(() => toText(set));
  const [repsText, setRepsText] = useState(set.reps ? String(set.reps) : '');

  useEffect(() => {
    setWeightText(toText(set));
    setRepsText(set.reps ? String(set.reps) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set.id]);

  const handleWeight = (value: string) => {
    setWeightText(value);
    const num = parseFloat(value) || 0;
    if (addedMode) {
      onPatch({ addedWeight: num, weight: bodyWeight + num });
      return;
    }
    onPatch({ weight: assist ? -Math.abs(num) : num });
  };

  const handleReps = (value: string) => {
    setRepsText(value);
    onPatch({ reps: parseInt(value, 10) || 0 });
  };

  const selectedEffort = SET_CHECK_OPTIONS.find((option) => option.value === set.effort);
  const feedbackReady = set.done && feedbackEnabled && Boolean(selectedEffort);

  const handleDoneClick = () => {
    if (set.done && feedbackEnabled) {
      onOpenFeedback();
      return;
    }
    onToggle();
  };

  const handleSecondaryAction = () => {
    if (feedbackReady) {
      onOpenFeedback();
      return;
    }
    onRemove();
  };

  return (
    <View className={styles.wrap}>
      <View
        className={classnames(styles.row, set.done && styles.rowDone, set.drop && styles.rowDrop)}
      >
        <Text className={classnames(styles.index, set.drop && styles.indexDrop)}>{label}</Text>

        <View className={classnames(styles.weightField, assist && styles.weightFieldHasSign)}>
          {assist ? <Text className={styles.sign}>−</Text> : null}
          <Input
            className={styles.input}
            type="digit"
            value={weightText}
            placeholder="0"
            placeholderStyle="color:#4a4a55"
            onInput={(event) => handleWeight(event.detail.value)}
            onBlur={onEditEnd}
          />
          <Text className={styles.unit}>kg</Text>
        </View>

        <Text className={styles.times}>×</Text>

        <View className={styles.repsField}>
          <Input
            className={styles.input}
            type="number"
            value={repsText}
            placeholder={timed ? '60' : '0'}
            placeholderStyle="color:#4a4a55"
            onInput={(event) => handleReps(event.detail.value)}
            onBlur={onEditEnd}
          />
          {timed ? <Text className={styles.unit}>秒</Text> : null}
        </View>

        <View
          id={`set-done-${set.id}`}
          className={classnames(
            styles.done,
            set.done && styles.doneActive,
            set.done && selectedEffort && styles.doneStatus
          )}
          style={
            set.done && selectedEffort
              ? {
                  backgroundColor: selectedEffort.color,
                  borderColor: selectedEffort.color
                }
              : undefined
          }
          onClick={handleDoneClick}
        >
          <Text
            className={classnames(
              styles.doneText,
              set.done && selectedEffort && styles.doneStatusText
            )}
            style={
              set.done && selectedEffort
                ? { color: selectedEffort.value === 'hard' ? '#ffffff' : '#101014' }
                : undefined
            }
          >
            {set.done ? (selectedEffort ? selectedEffort.short : '✓') : ''}
          </Text>
        </View>

        <View
          className={classnames(styles.remove, feedbackReady && styles.noteEntry)}
          onClick={handleSecondaryAction}
        >
          <Text className={classnames(styles.removeText, feedbackReady && styles.noteEntryText)}>
            {feedbackReady ? '备' : '✕'}
          </Text>
        </View>
      </View>
    </View>
  );
};

export default SetRow;
