import React, { useEffect, useState } from 'react';
import { View, Text, Input, Switch } from '@tarojs/components';
import classnames from 'classnames';
import { SET_EFFORT_OPTIONS, SET_ISSUE_OPTIONS } from '@/constants';
import type { SetIssueTag, WorkoutSet } from '@/types';
import { useProfileStore } from '@/store/useProfileStore';
import styles from './index.module.scss';

interface SetRowProps {
  /** 组编号文案：普通组「2」，递减组「2-1 递减」 */
  label: string;
  set: WorkoutSet;
  /** 辅助类动作（器械辅助引体向上）：重量记负数，输入框前面加「−」 */
  assist?: boolean;
  /** 负重自重动作（选「负重」）：输入的是额外负重，总重 = 自重 + 负重 */
  addedMode?: boolean;
  /** 计时类动作（平板支撑）：这一格填的是秒数，不是次数 */
  timed?: boolean;
  onPatch: (patch: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
  /** 输入结束（失焦）：用于「键盘收起后再显示应用到后续组」 */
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
  onEditEnd
}) => {
  const bodyWeight = useProfileStore((state) => state.profile.weight ?? 0);
  const feedbackEnabled = useProfileStore(
    (state) => state.profile.feelNotePromptEnabled
  );
  const updateProfile = useProfileStore((state) => state.updateProfile);
  /** 只有辅助类的「−」放在输入框里（负号是数值的一部分）；
      负重档的体重统一写在列标题上，行内只留额外负重，避免每行都挤一段「70+」 */
  const hasSign = assist;

  /** 负重档填的是「额外负重」，其余填的是重量本身（辅助类是绝对值） */
  const toText = (item: WorkoutSet) => {
    if (addedMode) return item.addedWeight ? String(item.addedWeight) : '';
    return item.weight ? String(Math.abs(item.weight)) : '';
  };

  const [weightText, setWeightText] = useState(() => toText(set));
  const [repsText, setRepsText] = useState(set.reps ? String(set.reps) : '');
  const [detailOpen, setDetailOpen] = useState(false);
  const [noteText, setNoteText] = useState(set.note ?? '');

  useEffect(() => {
    setWeightText(toText(set));
    setRepsText(set.reps ? String(set.reps) : '');
    setNoteText(set.note ?? '');
    setDetailOpen(false);
    // 仅在切换不同的组时重置输入内容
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

  const issueValues = set.issues ?? [];
  const toggleIssue = (value: SetIssueTag) => {
    const issues = issueValues.includes(value)
      ? issueValues.filter((item) => item !== value)
      : [...issueValues, value];
    onPatch({ issues: issues.length ? issues : undefined });
  };

  return (
    <View className={styles.wrap}>
      <View
        className={classnames(styles.row, set.done && styles.rowDone, set.drop && styles.rowDrop)}
      >
        <Text className={classnames(styles.index, set.drop && styles.indexDrop)}>{label}</Text>

        <View
          className={classnames(styles.weightField, hasSign && styles.weightFieldHasSign)}
        >
          {hasSign ? <Text className={styles.sign}>−</Text> : null}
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

        <View className={classnames(styles.done, set.done && styles.doneActive)} onClick={onToggle}>
          <Text className={styles.doneText}>{set.done ? '✓' : ''}</Text>
        </View>

        <View className={styles.remove} onClick={onRemove}>
          <Text className={styles.removeText}>✕</Text>
        </View>
      </View>

      {set.done ? (
        <View className={classnames(styles.feedback, !feedbackEnabled && styles.feedbackOff)}>
          <View className={styles.feedbackHead}>
            <View className={styles.feedbackTitleWrap}>
              <Text className={styles.feedbackLabel}>
                {feedbackEnabled ? '这组感觉怎么样？' : '组后反馈已关闭'}
              </Text>
              <Text className={styles.feedbackHint}>
                {feedbackEnabled ? '可选，不影响继续训练' : '打开后可记录这组感觉'}
              </Text>
            </View>
            <View className={styles.feedbackTools}>
              {feedbackEnabled ? (
                <Text
                  className={classnames(styles.detailLink, detailOpen && styles.detailLinkOn)}
                  onClick={() => setDetailOpen((value) => !value)}
                >
                  {issueValues.length || noteText.trim() ? '已记录 · 细节' : '更多细节 +'}
                </Text>
              ) : null}
              <View className={styles.feedbackSwitch}>
                <Switch
                  checked={feedbackEnabled}
                  color="#ff6b2c"
                  onChange={(event) =>
                    updateProfile({ feelNotePromptEnabled: event.detail.value })
                  }
                />
              </View>
            </View>
          </View>
          {feedbackEnabled ? (
            <>
              <View className={styles.effortRow}>
                {SET_EFFORT_OPTIONS.map((option) => {
                  const active = set.effort === option.value;
                  return (
                    <View
                      key={option.value}
                      className={classnames(styles.effortChip, active && styles.effortChipActive)}
                      style={
                        active
                          ? {
                              borderColor: option.color,
                              backgroundColor: `${option.color}22`
                            }
                          : undefined
                      }
                      onClick={() => onPatch({ effort: active ? undefined : option.value })}
                    >
                      <Text
                        className={classnames(styles.effortText, active && styles.effortTextActive)}
                        style={active ? { color: option.color } : undefined}
                      >
                        {option.label}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {detailOpen ? (
                <View className={styles.issueRow}>
                  {SET_ISSUE_OPTIONS.map((option) => {
                    const active = issueValues.includes(option.value);
                    return (
                      <Text
                        key={option.value}
                        className={classnames(styles.issueChip, active && styles.issueChipActive)}
                        onClick={() => toggleIssue(option.value)}
                      >
                        {option.label}
                      </Text>
                    );
                  })}
                </View>
              ) : null}

              {detailOpen ? (
                <Input
                  className={styles.noteInput}
                  value={noteText}
                  maxlength={60}
                  placeholder="这一组哪里做得好或不舒服"
                  placeholderStyle="color:#6f6f7d"
                  onInput={(event) => setNoteText(event.detail.value)}
                  onBlur={() => onPatch({ note: noteText.trim() || undefined })}
                />
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

export default SetRow;
