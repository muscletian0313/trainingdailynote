import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Input, Textarea } from '@tarojs/components';
import classnames from 'classnames';
import { SET_ISSUE_OPTIONS } from '@/constants';
import type { SetEffort, SetIssueTag, WorkoutSet } from '@/types';
import { useProfileStore } from '@/store/useProfileStore';
import styles from './index.module.scss';

const SET_CHECK_OPTIONS: {
  value: SetEffort;
  emoji: string;
  label: string;
  short: string;
  desc: string;
  color: string;
}[] = [
  {
    value: 'easy',
    emoji: '🟢',
    label: '轻松',
    short: '轻',
    desc: '还有余力，动作可控',
    color: '#4ade80'
  },
  {
    value: 'good',
    emoji: '🟡',
    label: '适中',
    short: '中',
    desc: '强度合适，刚刚好',
    color: '#facc15'
  },
  {
    value: 'hard',
    emoji: '🔴',
    label: '力竭',
    short: '竭',
    desc: '接近极限，完成吃力',
    color: '#f87171'
  }
];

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
  /** 页面级强制展开：动作重建后仍能恢复本组反馈 */
  forceOpen?: boolean;
  onPatch: (patch: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
  /** 确认本组状态并结束后，进入组间歇或下一组 */
  onConfirm: () => void;
  confirmText: string;
  /** 输入结束（失焦）：用于「键盘收起后再显示应用到后续组」 */
  onEditEnd?: () => void;
}

const SetRow: React.FC<SetRowProps> = ({
  label,
  set,
  assist = false,
  addedMode = false,
  timed = false,
  forceOpen = false,
  onPatch,
  onToggle,
  onRemove,
  onConfirm,
  confirmText,
  onEditEnd
}) => {
  const bodyWeight = useProfileStore((state) => state.profile.weight ?? 0);
  const feedbackEnabled = useProfileStore(
    (state) => state.profile.feelNotePromptEnabled
  );
  const updateProfile = useProfileStore((state) => state.updateProfile);
  const detailsDefaultOpen = useProfileStore(
    (state) => state.profile.setFeedbackDetailsOpen ?? true
  );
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
  const [detailOpen, setDetailOpen] = useState(detailsDefaultOpen);
  const [noteText, setNoteText] = useState(set.note ?? '');
  const [checkOpen, setCheckOpen] = useState(
    Boolean(forceOpen && set.done && feedbackEnabled)
  );
  const previousDoneRef = useRef(set.done);

  useEffect(() => {
    setWeightText(toText(set));
    setRepsText(set.reps ? String(set.reps) : '');
    setNoteText(set.note ?? '');
    setDetailOpen(detailsDefaultOpen);
    // 仅在切换不同的组时重置输入内容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailsDefaultOpen, set.id]);

  useEffect(() => {
    if (set.done && !previousDoneRef.current && feedbackEnabled) {
      setCheckOpen(true);
    }
    if (!set.done || !feedbackEnabled) {
      setCheckOpen(false);
    }
    previousDoneRef.current = set.done;
  }, [feedbackEnabled, set.done]);

  useEffect(() => {
    if (forceOpen && set.done && feedbackEnabled) {
      setCheckOpen(true);
    }
  }, [feedbackEnabled, forceOpen, set.done]);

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

  const toggleDetails = () => {
    const next = !detailOpen;
    setDetailOpen(next);
    if (!next) updateProfile({ setFeedbackDetailsOpen: false });
  };

  const selectedEffort = SET_CHECK_OPTIONS.find((option) => option.value === set.effort);
  const hasDetails = issueValues.length > 0 || Boolean(noteText.trim());
  const feedbackReady = set.done && feedbackEnabled && Boolean(selectedEffort);

  const handleDoneClick = () => {
    if (set.done && feedbackEnabled) {
      setCheckOpen(true);
      return;
    }
    // 小程序端不要依赖「done 变化后再由副作用展开」，点击时直接打开，
    // 避免最后一组完成后动作自动收起导致 ACTION CHECK 丢失。
    if (!set.done && feedbackEnabled) {
      setCheckOpen(true);
    }
    onToggle();
  };

  const handleSecondaryAction = () => {
    if (feedbackReady) {
      setDetailOpen(true);
      setCheckOpen(true);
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

        <View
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

      {set.done && feedbackEnabled && checkOpen ? (
        <View
          className={styles.checkMask}
          onClick={(event) => event.stopPropagation()}
        >
          <View className={styles.checkSheet}>
            <View className={styles.checkHead}>
              <View className={styles.checkTitleWrap}>
                <Text className={styles.checkKicker}>ACTION CHECK</Text>
                <Text className={styles.checkTitle}>这组练得怎么样？</Text>
              </View>
            </View>

            <Text className={styles.checkHint}>可选，确认后收起并继续下一组</Text>
            <View className={styles.checkFeelRow}>
              {SET_CHECK_OPTIONS.map((option) => {
                const active = set.effort === option.value;
                return (
                  <View
                    key={option.value}
                    className={classnames(
                      styles.checkFeelItem,
                      active && styles.checkFeelItemOn
                    )}
                    style={
                      active
                        ? {
                            borderColor: option.color,
                            backgroundColor: `${option.color}18`
                          }
                        : undefined
                    }
                    onClick={() => {
                      onPatch({ effort: active ? undefined : option.value });
                    }}
                  >
                    <Text className={styles.checkFeelEmoji}>{option.emoji}</Text>
                    <Text
                      className={styles.checkFeelLabel}
                      style={active ? { color: option.color } : undefined}
                    >
                      {option.label}
                    </Text>
                    <Text className={styles.checkFeelDesc}>{option.desc}</Text>
                  </View>
                );
              })}
            </View>

            <View className={styles.checkDetailsHead} onClick={toggleDetails}>
              <View className={styles.checkDetailsCopy}>
                <Text className={styles.checkDetailsTitle}>问题与备注</Text>
                <Text className={styles.checkDetailsHint}>
                  {hasDetails ? '本组已记录' : '选填，可记录问题和感受'}
                </Text>
              </View>
              <Text
                className={classnames(
                  styles.checkDetailsAction,
                  detailOpen && styles.checkDetailsActionOpen
                )}
              >
                {detailOpen ? '收起' : '展开'}
              </Text>
            </View>

            {detailOpen ? (
              <>
                <View className={styles.checkIssueRow}>
                  {SET_ISSUE_OPTIONS.map((option) => {
                    const active = issueValues.includes(option.value);
                    return (
                      <Text
                        key={option.value}
                        className={classnames(
                          styles.checkIssueChip,
                          active && styles.checkIssueChipActive
                        )}
                        onClick={() => toggleIssue(option.value)}
                      >
                        {option.label}
                      </Text>
                    );
                  })}
                </View>
                <Textarea
                  className={styles.checkNote}
                  value={noteText}
                  maxlength={100}
                  autoHeight
                  placeholder="这一组哪里做得好，或者哪里不舒服"
                  placeholderStyle="color:#6f6f7d"
                  onInput={(event) => setNoteText(event.detail.value)}
                  onBlur={() => onPatch({ note: noteText.trim() || undefined })}
                />
              </>
            ) : null}

            <View
              className={styles.checkConfirm}
              onClick={() => {
                setCheckOpen(false);
                onConfirm();
              }}
            >
              <Text className={styles.checkConfirmText}>{confirmText}</Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
};

export default SetRow;
