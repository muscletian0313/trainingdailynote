import React, { useMemo } from 'react';
import { View, Text } from '@tarojs/components';
import dayjs from 'dayjs';
import classnames from 'classnames';
import { useDietStore } from '@/store/useDietStore';
import { useProfileStore } from '@/store/useProfileStore';
import { useSessionStore } from '@/store/useSessionStore';
import {
  dayTotals,
  energyBalanceOf,
  resolveDietTarget
} from '@/utils/diet';
import { sessionEffectiveCalories } from '@/utils/workout';
import styles from './index.module.scss';

interface RecentDietPanelProps {
  baseExpense: number;
  onOpenDay: (date: string) => void;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 日历饮食：最近 7 天成果和每天训练/热量概览 */
const RecentDietPanel: React.FC<RecentDietPanelProps> = ({
  baseExpense,
  onOpenDay
}) => {
  const dietDays = useDietStore((state) => state.days);
  const customTarget = useDietStore((state) => state.target);
  const profile = useProfileStore((state) => state.profile);
  const sessions = useSessionStore((state) => state.sessions);
  const dietTarget = useMemo(
    () => resolveDietTarget(profile, customTarget),
    [profile, customTarget]
  );

  const records = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = dayjs().subtract(index, 'day');
        const key = date.format('YYYY-MM-DD');
        const diet = dietDays[key];
        const totals = dayTotals(diet);
        const daySessions = sessions.filter(
          (session) => dayjs(session.startedAt).format('YYYY-MM-DD') === key
        );
        const burn = daySessions.reduce(
          (sum, session) =>
            sum +
            sessionEffectiveCalories(
              session,
              profile.weight ?? 0,
              profile.gender
            ),
          0
        );
        const hasDiet = Boolean(diet && Object.values(diet.meals).some((meals) => meals.length));
        return {
          key,
          date,
          totals,
          hasDiet,
          daySessions,
          burn,
          balance: hasDiet
            ? energyBalanceOf(totals.kcal, burn, baseExpense)
            : null
        };
      }),
    [dietDays, sessions, profile.weight, profile.gender, baseExpense]
  );

  const dietRecords = records.filter((record) => record.hasDiet);
  const visibleRecords = records.filter(
    (record) => record.hasDiet || record.daySessions.length > 0
  );
  const averageBalance = dietRecords.length
    ? Math.round(
        dietRecords.reduce((sum, record) => sum + (record.balance ?? 0), 0) /
          dietRecords.length
      )
    : 0;
  const averageIntake = dietRecords.length
    ? Math.round(
        dietRecords.reduce((sum, record) => sum + record.totals.kcal, 0) /
          dietRecords.length
      )
    : 0;
  const proteinDays = dietRecords.filter(
    (record) => record.totals.protein >= dietTarget.protein
  ).length;
  const deficitDays = dietRecords.filter((record) => (record.balance ?? 0) < 0).length;
  const maxBalance = Math.max(
    ...records.map((record) => Math.abs(record.balance ?? 0)),
    1
  );
  const chronological = [...records].reverse();

  return (
    <>
      <View className={styles.section}>
        <View className={styles.sectionHead}>
          <Text className={styles.sectionTitle}>最近饮食成果</Text>
          <Text className={styles.sectionLink}>近 7 天</Text>
        </View>

        <View className={styles.achievementGrid}>
          <View className={styles.achievementMain}>
            <Text className={styles.achievementLabel}>近 7 天平均热量</Text>
            <Text
              className={classnames(
                styles.achievementValue,
                averageBalance > 0 ? styles.surplus : styles.deficit
              )}
            >
              {averageBalance > 0 ? '+' : ''}
              {averageBalance}
              <Text className={styles.achievementUnit}>kcal / 天</Text>
            </Text>
            <Text className={styles.achievementMeta}>
              记录 {dietRecords.length} / 7 天 · {deficitDays} 天亏空
            </Text>
            <View className={styles.miniBars}>
              {chronological.map((record) => {
                const height =
                  record.balance === null
                    ? 8
                    : Math.max(14, (Math.abs(record.balance) / maxBalance) * 100);
                return (
                  <View
                    key={record.key}
                    className={classnames(
                      styles.miniBar,
                      record.balance === null
                        ? styles.miniBarOff
                        : record.balance > 0
                          ? styles.miniBarSurplus
                          : styles.miniBarDeficit
                    )}
                    style={{ height: `${height}%` }}
                  />
                );
              })}
            </View>
          </View>

          <View className={styles.achievementSide}>
            <Text className={styles.achievementLabel}>蛋白质达标</Text>
            <Text className={styles.achievementValue}>
              {proteinDays}
              <Text className={styles.achievementUnit}> / 7 天</Text>
            </Text>
            <Text className={styles.achievementMeta}>目标 {dietTarget.protein}g</Text>
            <Text className={styles.achievementLabel} style={{ marginTop: '16rpx' }}>
              平均摄入
            </Text>
            <Text className={styles.achievementValue}>
              {averageIntake}
              <Text className={styles.achievementUnit}> kcal</Text>
            </Text>
          </View>
        </View>
      </View>

      <View className={styles.section}>
        <View className={styles.sectionHead}>
          <Text className={styles.sectionTitle}>最近记录</Text>
          <Text className={styles.sectionLink}>点日期看详情 ›</Text>
        </View>
        {visibleRecords.length ? (
          <View className={styles.recordList}>
            {visibleRecords.map((record) => {
              const trainingName = record.daySessions.length
                ? record.daySessions.map((session) => session.name).join('、')
                : '未训练';
              const actionCount = record.daySessions.reduce(
                (sum, session) => sum + session.exercises.length,
                0
              );
              const balanceText =
                record.balance === null
                  ? '未记饮食'
                  : `${record.balance > 0 ? '+' : ''}${record.balance}`;
              return (
                <View
                  key={record.key}
                  className={styles.record}
                  onClick={() => onOpenDay(record.key)}
                >
                  <View className={styles.recordDate}>
                    <Text className={styles.recordDateDay}>{record.date.format('D')}</Text>
                    <Text className={styles.recordDateMonth}>
                      {record.date.format('M月')}
                    </Text>
                  </View>
                  <View className={styles.recordMain}>
                    <Text className={styles.recordTitle}>
                      {record.daySessions.length
                        ? `练了：${trainingName}`
                        : '今天没有训练记录'}
                    </Text>
                    <Text className={styles.recordSub}>
                      {record.daySessions.length ? `${actionCount} 个动作 · ` : ''}
                      {record.hasDiet
                        ? `饮食 ${Math.round(record.totals.kcal)} kcal · 蛋白 ${Math.round(
                            record.totals.protein
                          )}g`
                        : '饮食未记录'}
                    </Text>
                  </View>
                  <Text
                    className={classnames(
                      styles.energyBadge,
                      record.balance === null
                        ? styles.energyEmpty
                        : record.balance > 0
                          ? styles.energySurplus
                          : styles.energyDeficit
                    )}
                  >
                    {balanceText}
                  </Text>
                  <Text className={styles.recordArrow}>›</Text>
                </View>
              );
            })}
          </View>
        ) : (
          <View className={styles.empty}>
            <Text className={styles.emptyTitle}>最近还没有饮食记录</Text>
            <Text className={styles.emptyText}>
              记录一餐后，这里会展示每天练了什么和热量盈亏。
            </Text>
          </View>
        )}
      </View>
    </>
  );
};

export default RecentDietPanel;
