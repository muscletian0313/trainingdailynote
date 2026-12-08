import React from 'react';
import { Text, View } from '@tarojs/components';
import classnames from 'classnames';
import styles from '@/pages/home/index.module.scss';

export interface DietDailyMetric {
  key: string;
  label: string;
  value: number;
  target: number;
  color: string;
  unit: 'g' | 'mg';
}

export interface DietDailyMeal {
  key: string;
  label: string;
  kcal: number;
  meal: string | null;
}

interface DietDailyCardProps {
  exerciseKcal: number;
  intakeKcal: number;
  baseExpense: number;
  energyText: string;
  energySurplus: boolean;
  energyColor: string;
  rightDeg: number;
  leftDeg: number;
  metrics: DietDailyMetric[];
  meals: DietDailyMeal[];
  onOpenRecord: () => void;
  onOpenMeal: (meal: string) => void;
}

const DietDailyCard: React.FC<DietDailyCardProps> = ({
  exerciseKcal,
  intakeKcal,
  baseExpense,
  energyText,
  energySurplus,
  energyColor,
  rightDeg,
  leftDeg,
  metrics,
  meals,
  onOpenRecord,
  onOpenMeal
}) => (
  <View className={styles.dietCard} onClick={onOpenRecord}>
    <View className={styles.dietTop}>
      <View className={styles.dietSide}>
        <Text className={styles.dietSideLabel}>运动消耗</Text>
        <Text className={styles.dietSideValue}>{Math.round(exerciseKcal)}</Text>
        <Text className={styles.dietSideUnit}>kcal</Text>
      </View>

      <View className={styles.dietRing}>
        <View className={classnames(styles.dietRingHalf, styles.dietRingHalfRight)}>
          <View
            className={styles.dietRingFillRight}
            style={{ transform: `rotate(${rightDeg}deg)`, backgroundColor: energyColor }}
          />
        </View>
        <View className={classnames(styles.dietRingHalf, styles.dietRingHalfLeft)}>
          <View
            className={styles.dietRingFillLeft}
            style={{ transform: `rotate(${leftDeg}deg)`, backgroundColor: energyColor }}
          />
        </View>
        <View className={styles.dietRingHole}>
          <Text className={styles.dietRingLabel} style={{ color: energyColor }}>
            {energySurplus ? '热量盈余' : '热量亏空'}
          </Text>
          <Text className={styles.dietRingValue} style={{ color: energyColor }}>
            {energyText}
          </Text>
          <Text className={styles.dietRingSub}>基础消耗 {baseExpense} kcal</Text>
        </View>
      </View>

      <View className={styles.dietSide}>
        <Text className={styles.dietSideLabel}>饮食摄入</Text>
        <Text className={styles.dietSideValue}>{Math.round(intakeKcal)}</Text>
        <Text className={styles.dietSideUnit}>kcal</Text>
      </View>
    </View>

    <View className={styles.dietMacros}>
      {metrics.map((item) => (
        <View key={item.key} className={styles.dietMacroRow}>
          <Text className={styles.dietMacroLabel}>{item.label}</Text>
          <View className={styles.dietMacroTrack}>
            <View
              className={styles.dietMacroFill}
              style={{
                width: `${Math.min(
                  100,
                  item.target > 0 ? Math.round((item.value / item.target) * 100) : 0
                )}%`,
                backgroundColor: item.color
              }}
            />
          </View>
          <Text className={styles.dietMacroValue}>
            {Math.round(item.value)}
            <Text className={styles.dietMacroTarget}>
              /{item.target}
              {item.unit}
            </Text>
          </Text>
        </View>
      ))}
    </View>

    <View
      className={styles.dietCta}
      onClick={(event) => {
        event.stopPropagation();
        onOpenRecord();
      }}
    >
      <Text className={styles.dietCtaText}>记一餐</Text>
    </View>

    <View className={styles.dietMeals}>
      {meals.map((item) => (
        <View
          key={item.key}
          className={classnames(styles.dietMeal, item.kcal > 0 && styles.dietMealOn)}
          onClick={(event) => {
            event.stopPropagation();
            item.meal ? onOpenMeal(item.meal) : onOpenRecord();
          }}
        >
          <Text className={styles.dietMealLabel}>{item.label}</Text>
          <Text className={styles.dietMealKcal}>{item.kcal > 0 ? item.kcal : '—'}</Text>
        </View>
      ))}
    </View>
  </View>
);

export default DietDailyCard;
