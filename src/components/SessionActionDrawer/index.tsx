import React, { useEffect, useRef, useState } from 'react';
import { Text, Textarea, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import classnames from 'classnames';
import { SET_ISSUE_OPTIONS_BY_EFFORT } from '@/constants';
import type { SetEffort, SetIssueTag, WorkoutSet } from '@/types';
import { formatTimer } from '@/utils/format';
import styles from './index.module.scss';

const SET_OPTIONS: {
  value: SetEffort;
  label: string;
  color: string;
}[] = [
  { value: 'easy', label: '轻松', color: '#4ade80' },
  { value: 'good', label: '适中', color: '#facc15' },
  { value: 'hard', label: '力竭', color: '#f87171' },
  { value: 'incomplete', label: '未完成', color: '#94a3b8' }
];

interface SessionActionDrawerProps {
  pageContainer?: boolean;
  exerciseName?: string;
  set?: WorkoutSet;
  isLastSet?: boolean;
  restActive: boolean;
  restEnabled: boolean;
  feedbackEnabled: boolean;
  restRemaining: number;
  restTotal: number;
  restEndAt: number;
  onPatchSet: (patch: Partial<WorkoutSet>) => void;
  onConfirmFeedback: () => void;
  onAdjustRest: (delta: number) => void;
  onToggleRestEnabled: () => void;
  onToggleFeedbackEnabled: () => void;
  onMinimize: () => void;
  onSwipeMinimize?: () => void;
}

const SessionActionDrawer: React.FC<SessionActionDrawerProps> = ({
  pageContainer = false,
  exerciseName,
  set,
  isLastSet = false,
  restActive,
  restEnabled,
  feedbackEnabled,
  restRemaining,
  restTotal,
  restEndAt,
  onPatchSet,
  onConfirmFeedback,
  onAdjustRest,
  onToggleRestEnabled,
  onToggleFeedbackEnabled,
  onMinimize,
  onSwipeMinimize
}) => {
  const activeEffort = set?.effort ?? 'good';
  const activeEffortLabel =
    SET_OPTIONS.find((option) => option.value === activeEffort)?.label ?? '适中';
  const issueOptions = SET_ISSUE_OPTIONS_BY_EFFORT[activeEffort];
  const issues = (set?.issues ?? []).filter((issue) =>
    issueOptions.some((option) => option.value === issue)
  );
  const hasRecord = issues.length > 0 || Boolean(set?.note?.trim());
  const pageSwipeRef = useRef<{
    x: number;
    y: number;
  } | null>(null);
  const swipeWidthRef = useRef(375);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [closing, setClosing] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const [swipeDragging, setSwipeDragging] = useState(false);
  const swipeFrameRef = useRef<any>(null);
  const pendingSwipeXRef = useRef(0);
  const [ringNow, setRingNow] = useState(Date.now());

  useEffect(
    () => () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (swipeFrameRef.current !== null) {
        if (typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(swipeFrameRef.current);
        } else {
          clearTimeout(swipeFrameRef.current);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (set && !set.effort) {
      onPatchSet({ effort: 'good' });
    }
  }, [onPatchSet, set]);

  useEffect(() => {
    if (!restActive || !restEndAt || swipeDragging) return;
    setRingNow(Date.now());
    const timer = setInterval(() => setRingNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [restActive, restEndAt, swipeDragging]);

  const toggleIssue = (value: SetIssueTag) => {
    const next = issues.includes(value)
      ? issues.filter((item) => item !== value)
      : [...issues, value];
    onPatchSet({ issues: next.length ? next : undefined });
  };

  const ringRemaining =
    restActive && restEndAt > 0
      ? Math.max(0, (restEndAt - ringNow) / 1000)
      : restRemaining;
  const progressAngle =
    restTotal > 0 ? Math.min(360, (ringRemaining / restTotal) * 360) : 0;
  const isWarning = restActive && restRemaining > 0 && restRemaining <= 10;
  const isReady = !restActive && !isLastSet && restEnabled;
  const arcColor = isWarning ? '#f87171' : '#ff6b2c';
  const plateStyle = {
    background: `conic-gradient(${arcColor} 0 ${progressAngle}deg, rgba(255,255,255,0.065) ${progressAngle}deg 360deg)`
  };

  const requestMinimize = () => {
    if (closing || closeTimerRef.current) return;
    if (pageContainer) {
      onMinimize();
      return;
    }
    setClosing(true);
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      onMinimize();
    }, 140);
  };

  const applySwipeX = (next: number) => {
    pendingSwipeXRef.current = next;
    if (swipeFrameRef.current !== null) return;
    const flush = () => {
      swipeFrameRef.current = null;
      setSwipeX(pendingSwipeXRef.current);
    };
    swipeFrameRef.current =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(flush)
        : setTimeout(flush, 16);
  };

  const flushSwipeX = (next: number) => {
    if (swipeFrameRef.current !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(swipeFrameRef.current);
      } else {
        clearTimeout(swipeFrameRef.current);
      }
      swipeFrameRef.current = null;
    }
    pendingSwipeXRef.current = next;
    setSwipeX(next);
  };

  const beginPageSwipe = (event: any) => {
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!touch) return;
    swipeWidthRef.current = Taro.getSystemInfoSync().windowWidth || 375;
    pageSwipeRef.current = { x: touch.clientX, y: touch.clientY };
    setSwipeDragging(false);
    flushSwipeX(0);
  };

  const movePageSwipe = (event: any) => {
    const start = pageSwipeRef.current;
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const deltaX = Math.abs(dx);
    const deltaY = Math.abs(touch.clientY - start.y);
    if (deltaX > deltaY) {
      event.stopPropagation?.();
      event.preventDefault?.();
      const width = swipeWidthRef.current;
      setSwipeDragging(true);
      applySwipeX(Math.min(width, Math.max(-width, dx)));
    }
  };

  const endPageSwipe = (event: any) => {
    const start = pageSwipeRef.current;
    if (!start) return;
    const touch = event.changedTouches?.[0] ?? event.touches?.[0];
    if (!touch) {
      pageSwipeRef.current = null;
      setSwipeDragging(false);
      flushSwipeX(0);
      return;
    }
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    pageSwipeRef.current = null;
    setSwipeDragging(false);
    if (
      Math.abs(deltaX) >= 60 &&
      Math.abs(deltaY) <= 45 &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.2
    ) {
      const width = swipeWidthRef.current;
      flushSwipeX(deltaX < 0 ? -width : width);
      setClosing(true);
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        (onSwipeMinimize ?? onMinimize)();
      }, 180);
      return;
    }
    flushSwipeX(0);
  };

  const renderPlateDial = () => {
    const visibleSeconds = restActive ? restRemaining : 0;
    return (
      <View className={styles.plateStage}>
        <View
          className={classnames(
            styles.countdownRing,
            isWarning && styles.countdownRingWarning,
            isReady && styles.countdownRingReady
          )}
          style={plateStyle}
        />
        <View className={styles.plateShadow} />
        <View
          id="set-rest-ring"
          className={classnames(
            styles.plate,
            isWarning && styles.plateWarning,
            isReady && styles.plateReady
          )}
        >
          <View className={styles.plateFace} />
        </View>
        <View className={styles.plateHoles}>
          <View className={styles.plateHole} />
          <View className={styles.plateHole} />
          <View className={styles.plateHole} />
          <View className={styles.plateHole} />
        </View>
        <View className={styles.plateHub}>
          <Text className={styles.hubKicker}>
            {isWarning ? '' : isReady ? 'READY' : 'REST'}
          </Text>
          <Text className={styles.plateTime}>{formatTimer(visibleSeconds)}</Text>
          <Text
            className={classnames(
              styles.hubLabel,
              isWarning && styles.hubLabelWarning,
              isReady && styles.hubLabelReady
            )}
          >
            {isWarning ? '即将结束' : isReady ? '准备起组' : '剩余'}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View
      id="action-feedback-drawer"
      className={classnames(
        styles.mask,
        pageContainer && styles.maskEmbedded,
        closing && styles.maskClosing
      )}
    >
      <View
        id="feedback-sheet"
        catchMove
        className={classnames(styles.sheet, closing && styles.sheetClosing)}
        style={{
          transform: swipeX ? `translate3d(${swipeX}px, 0, 0)` : undefined,
          transition: swipeDragging
            ? 'none'
            : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          boxShadow: swipeX ? '-20rpx 0 40rpx rgba(0, 0, 0, 0.32)' : undefined
        }}
        onTouchStart={beginPageSwipe}
        onTouchMove={movePageSwipe}
        onTouchEnd={endPageSwipe}
        onTouchCancel={() => {
          pageSwipeRef.current = null;
          setSwipeDragging(false);
          flushSwipeX(0);
        }}
      >
        <View className={styles.handle} />
        <View className={styles.topline}>
          <View className={styles.liveLabel}>
            <View className={styles.liveDot} />
            <Text>ACTION CHECK · LIVE</Text>
          </View>
        </View>

        <View className={styles.head}>
          <Text className={styles.title}>{exerciseName ?? '动作'}</Text>
          {restActive ? (
            <View
              id="feedback-minimize"
              className={styles.minimizeBtn}
              onClick={requestMinimize}
            >
              <Text className={styles.minimizeBtnText}>最小化</Text>
            </View>
          ) : null}
        </View>

        <View className={styles.content}>
          <View
            className={classnames(styles.restHero, !restEnabled && styles.restHeroOff)}
          >
            <View className={styles.timerHead}>
              <Text className={styles.timerTitle}>组间歇</Text>
              <View className={styles.timerControls}>
                {isReady ? (
                  <Text
                    className={classnames(
                      styles.plateDelta,
                      styles.plateDeltaReady
                    )}
                  >
                    READY
                  </Text>
                ) : null}
                <View
                  className={classnames(styles.capsule, restEnabled && styles.capsuleOn)}
                  onClick={onToggleRestEnabled}
                >
                  <View
                    className={classnames(
                      styles.capsuleThumb,
                      restEnabled && styles.capsuleThumbOn
                    )}
                  />
                </View>
              </View>
            </View>

            {!restEnabled ? (
              <View className={styles.restOff}>
                <Text className={styles.restOffText}>组间歇已关闭</Text>
              </View>
            ) : restActive ? (
              <>
                <View className={styles.timerMain}>
                  <View
                    className={styles.restAdjustBtn}
                    onClick={() => onAdjustRest(-30)}
                  >
                    <Text className={styles.restAdjustValue}>−30s</Text>
                  </View>
                  {renderPlateDial()}
                  <View
                    className={classnames(
                      styles.restAdjustBtn,
                      styles.restAdjustBtnPlus
                    )}
                    onClick={() => onAdjustRest(30)}
                  >
                    <Text className={styles.restAdjustValue}>+30s</Text>
                  </View>
                </View>
              </>
            ) : !isLastSet ? (
              <>
                {renderPlateDial()}
                <Text className={classnames(styles.plateHint, styles.plateHintReady)}>
                  计时结束 · 准备起组
                </Text>
              </>
            ) : (
              <View className={styles.restPlaceholder}>
                <View className={styles.restPlaceholderMark}>
                  <Text>{isLastSet ? '✓' : '—'}</Text>
                </View>
                <Text className={styles.restPlaceholderTitle}>
                  {isLastSet
                    ? '本动作已完成'
                    : restEnabled
                      ? '组间歇已结束'
                      : '组间歇已关闭'}
                </Text>
                <Text className={styles.restPlaceholderHint}>
                  {isLastSet ? '确认后直接进入下一组' : '点击跳过后继续训练'}
                </Text>
              </View>
            )}
          </View>

          <View className={styles.feedback}>
            <View className={styles.sectionLabel}>
              <Text>这组练得怎么样？</Text>
              <View
                className={classnames(
                  styles.capsule,
                  feedbackEnabled && styles.capsuleOn
                )}
                onClick={onToggleFeedbackEnabled}
              >
                <View
                  className={classnames(
                    styles.capsuleThumb,
                    feedbackEnabled && styles.capsuleThumbOn
                  )}
                />
              </View>
            </View>
            {feedbackEnabled ? (
              <View className={styles.effortList}>
                {SET_OPTIONS.map((option) => {
                  const active = activeEffort === option.value;
                  return (
                    <View
                      key={option.value}
                      className={classnames(styles.effort, active && styles.effortActive)}
                      style={
                        active
                          ? {
                              borderColor: option.color,
                              backgroundColor: `${option.color}17`
                            }
                          : undefined
                      }
                      onClick={() => {
                        if (!active) {
                          onPatchSet({ effort: option.value, issues: undefined });
                        }
                      }}
                    >
                      <View
                        className={styles.effortAccent}
                        style={{ backgroundColor: option.color }}
                      />
                      <Text
                        className={styles.effortLabel}
                        style={active ? { color: option.color } : undefined}
                      >
                        {option.label}
                      </Text>
                      <View
                        className={classnames(
                          styles.effortCheck,
                          active && styles.effortCheckActive
                        )}
                        style={
                          active
                            ? { borderColor: option.color, backgroundColor: option.color }
                            : undefined
                        }
                      >
                        <Text>✓</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>

          <View className={styles.notes}>
            <View className={classnames(styles.sectionLabel, styles.notesHead)}>
              <Text className={styles.notesTitle}>问题与备注</Text>
              <Text className={styles.notesState}>
                {activeEffortLabel} · {hasRecord ? '已记录' : '6 项'}
              </Text>
            </View>
            <View className={styles.issueTagRow}>
              {issueOptions.map((option) => {
                const active = issues.includes(option.value);
                return (
                  <View
                    key={option.value}
                    className={classnames(
                      styles.issueTag,
                      active && styles.issueTagActive
                    )}
                    onClick={() => toggleIssue(option.value)}
                  >
                    <View className={styles.issueTagDot} />
                    <Text className={styles.issueTagLabel}>{option.label}</Text>
                  </View>
                );
              })}
            </View>
            <View className={styles.noteComposer}>
              <Textarea
                className={styles.note}
                value={set?.note ?? ''}
                maxlength={100}
                onInput={(event) => onPatchSet({ note: event.detail.value })}
              />
            </View>
          </View>
        </View>

        <View className={styles.footer}>
          <View className={styles.footerCopy}>
            <Text className={styles.footerTitle}>
              {restActive ? '边休息，边记录' : '本组记录已完成'}
            </Text>
            <Text className={styles.footerHint}>
              {restActive
                ? '提前结束会立即进入下一组'
                : isLastSet
                  ? '确认后直接进入下一组'
                  : '跳过可直接继续训练'}
            </Text>
          </View>
          <View
            id="feedback-confirm"
            className={classnames(styles.primaryBtn, restActive && styles.primaryBtnWide)}
            onClick={onConfirmFeedback}
          >
            <Text className={styles.primaryBtnText}>
              {isLastSet ? '进入下一组' : restActive ? '提前结束，进入下一组' : '跳过'}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
};

export default SessionActionDrawer;
