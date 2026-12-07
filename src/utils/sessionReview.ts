import {
  DISCOMFORT_OPTIONS,
  MUSCLE_FEEL_OPTIONS,
  NEXT_ADJUSTMENT_OPTIONS,
  SET_ISSUE_OPTIONS,
  STABILITY_OPTIONS,
  hasSetIssue
} from '@/constants';
import { getExerciseById } from '@/store/useExerciseStore';
import type { Session } from '@/types';
import { exerciseReports } from '@/utils/workout';

export type ReviewTone = 'good' | 'warn' | 'bad' | 'neutral';
export type ExerciseReviewStatus = 'improving' | 'stable' | 'drop' | 'attention';

export interface SetReviewSignal {
  label: string;
  tone: ReviewTone;
}

export interface ExerciseReviewInsight {
  status: ExerciseReviewStatus;
  statusLabel: string;
  summary: string;
  suggestion: string;
  setSignals: Record<string, SetReviewSignal>;
  userPoints: string[];
}

export interface SessionReviewInsight {
  headline: string;
  strengths: string[];
  issues: string[];
  exercises: Record<string, ExerciseReviewInsight>;
}

function labelOf<T extends string>(
  options: { value: T; label: string }[],
  value?: T
): string | null {
  return value ? options.find((item) => item.value === value)?.label ?? null : null;
}

/**
 * 第一版训练分析：只使用本次记录和历次同动作数据，结论可追溯到具体组。
 * 后续接大模型时，可以把这个结果作为事实层，不直接让模型猜测原始数据。
 */
export function buildSessionReview(session: Session, history: Session[]): SessionReviewInsight {
  const reports = new Map(exerciseReports(session, history).map((item) => [item.key, item]));
  const strengths: string[] = [];
  const issues: string[] = [];
  const exercises: Record<string, ExerciseReviewInsight> = {};

  session.exercises.forEach((exercise) => {
    const info = getExerciseById(exercise.exerciseId);
    const name = info?.name ?? '已下架动作';
    const doneSets = exercise.sets.filter((set) => set.done);
    const completion = `${doneSets.length}/${exercise.sets.length}`;
    const hardSets = doneSets.filter((set) => set.effort === 'hard').length;
    const easySets = doneSets.filter((set) => set.effort === 'easy').length;
    const formIssues = doneSets.filter((set) => hasSetIssue(set.issues, 'stability')).length;
    const painIssues = doneSets.filter((set) => hasSetIssue(set.issues, 'pain')).length;
    const report = reports.get(exercise.key);
    const reps = doneSets.filter((set) => set.reps > 0).map((set) => set.reps);
    const repsDrop =
      reps.length >= 2 && reps[0] > 0 && reps[reps.length - 1] <= reps[0] * 0.8;
    const hasPain = painIssues > 0 || exercise.discomfort === 'mild' || exercise.discomfort === 'clear';
    const unstable = formIssues > 0 || exercise.stability === 'bad';
    const hasPr = Boolean(report?.isPr);

    const setSignals: Record<string, SetReviewSignal> = {};
    exercise.sets.forEach((set) => {
      if (!set.done) {
        setSignals[set.id] = { label: '未完成', tone: 'bad' };
        return;
      }
      if (hasSetIssue(set.issues, 'pain')) {
        setSignals[set.id] = { label: '关节不适', tone: 'bad' };
        return;
      }
      if (set.effort === 'incomplete') {
        setSignals[set.id] = { label: '未完成', tone: 'bad' };
        return;
      }
      if (hasSetIssue(set.issues, 'stability')) {
        setSignals[set.id] = { label: '动作不稳', tone: 'warn' };
        return;
      }
      if (hasSetIssue(set.issues, 'fatigue') || set.effort === 'hard') {
        setSignals[set.id] = { label: '接近极限', tone: 'warn' };
        return;
      }
      if (set.effort === 'easy' || hasSetIssue(set.issues, 'light')) {
        setSignals[set.id] = { label: '仍有余力', tone: 'good' };
        return;
      }
      setSignals[set.id] = { label: '完成稳定', tone: 'neutral' };
    });

    let status: ExerciseReviewStatus = 'stable';
    let statusLabel = '表现稳定';
    let summary = `完成 ${completion} 组，动作表现稳定。`;
    let suggestion = '保持当前重量和节奏，继续积累训练量。';

    if (hasPr) {
      status = 'improving';
      statusLabel = '刷新 PR';
      summary = `完成 ${completion} 组，并刷新了同动作的历史最好表现。`;
      suggestion = '下次先保持新重量，确认能稳定完成全部目标组。';
      strengths.push(`${name}刷新 PR，强度与完成度兼顾`);
    }

    if (repsDrop || doneSets.length < exercise.sets.length) {
      status = 'drop';
      statusLabel = '后程下滑';
      summary = `完成 ${completion} 组，后半程次数或完成度出现下降。`;
      suggestion = '下次优先保证前半程节奏，若连续下滑可降低约 5% 重量。';
      issues.push(`${name}完成 ${completion} 组，后程出现掉速或未完成`);
    }

    if (unstable || hasPain) {
      status = 'attention';
      statusLabel = hasPain ? '需要关注' : '稳定性待改善';
      summary = hasPain
        ? `完成 ${completion} 组，但记录到身体不适。`
        : `完成 ${completion} 组，动作稳定性出现下降。`;
      suggestion = hasPain
        ? '优先降低负荷并检查动作；若不适持续，暂停该动作。'
        : '下次降低约 5% 重量，先把动作轨迹和节奏做稳定。';
      issues.push(
        hasPain ? `${name}记录到不适，需要优先确认安全性` : `${name}动作稳定性不足`
      );
    }

    if (
      !hasPr &&
      doneSets.length === exercise.sets.length &&
      doneSets.length > 0 &&
      !repsDrop &&
      !unstable &&
      !hasPain
    ) {
      strengths.push(`${name}完成 ${completion} 组，没有明显完成度问题`);
    }

    if (easySets === doneSets.length && doneSets.length > 0 && !hasPain) {
      suggestion = '全部组仍有余力，下次可以尝试小幅加重。';
    } else if (hardSets >= Math.max(1, Math.ceil(doneSets.length / 2)) && !hasPain) {
      suggestion = '多数组接近力竭，下次优先保持重量并补足次数。';
    }

    const userPoints = [
      labelOf(MUSCLE_FEEL_OPTIONS, exercise.muscleFeel),
      labelOf(STABILITY_OPTIONS, exercise.stability),
      labelOf(DISCOMFORT_OPTIONS, exercise.discomfort),
      labelOf(NEXT_ADJUSTMENT_OPTIONS, exercise.nextAdjustment)
    ].filter((item): item is string => Boolean(item));

    const issueLabels = Array.from(
      new Set(
        doneSets.flatMap((set) =>
          (set.issues ?? []).map((value) => labelOf(SET_ISSUE_OPTIONS, value))
        )
      )
    ).filter((item): item is string => Boolean(item));
    if (issueLabels.length) summary += ` 记录到：${issueLabels.join('、')}。`;

    exercises[exercise.key] = {
      status,
      statusLabel,
      summary,
      suggestion,
      setSignals,
      userPoints
    };
  });

  const uniqueStrengths = Array.from(new Set(strengths)).slice(0, 2);
  const uniqueIssues = Array.from(new Set(issues)).slice(0, 2);
  const headline = uniqueIssues.length
    ? '整体完成度可以，但仍有需要优先调整的动作'
    : uniqueStrengths.length
      ? '本次训练完成稳定，并出现了值得保留的积极表现'
      : '训练已完成，当前数据还不足以判断明显趋势';

  return {
    headline,
    strengths: uniqueStrengths.length ? uniqueStrengths : ['完成本次训练，形成了新的记录'],
    issues: uniqueIssues.length ? uniqueIssues : ['暂未发现明显异常，继续积累数据'],
    exercises
  };
}
