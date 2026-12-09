import React, { useMemo, useState } from 'react';
import { View, Text, Image } from '@tarojs/components';
import dayjs from 'dayjs';
import classnames from 'classnames';
import { MEAL_KEYS, MEAL_LABELS, SNACK_KEYS } from '@/constants';
import type { MealKey } from '@/types';
import { useSessionStore } from '@/store/useSessionStore';
import { useDietStore } from '@/store/useDietStore';
import { useProfileStore } from '@/store/useProfileStore';
import { findFood, foodIcon, foodPhotoThumb } from '@/data/foods';
import {
  DEFAULT_DAILY_ACTIVITY,
  baseExpenseOf,
  dayTotals,
  energyBalanceOf,
  mealTotals,
  resolveDietTarget
} from '@/utils/diet';
import { sessionEffectiveCalories } from '@/utils/workout';
import { navigateTo } from '@/utils/taro';
import styles from './index.module.scss';

/** 今日饮食完整板块：日历饮食页与底部饮食页共用 */
const TodayDietPanel: React.FC = () => {
  const sessions = useSessionStore((state) => state.sessions);
  const dietDays = useDietStore((state) => state.days);
  const customFoods = useDietStore((state) => state.customFoods);
  const customTarget = useDietStore((state) => state.target);
  const profile = useProfileStore((state) => state.profile);
  const [snackOpen, setSnackOpen] = useState(false);

  const dietTarget = useMemo(
    () => resolveDietTarget(profile, customTarget),
    [profile, customTarget]
  );
  const baseExpense = useMemo(
    () => baseExpenseOf(profile, customTarget?.dailyActivity ?? DEFAULT_DAILY_ACTIVITY),
    [profile, customTarget?.dailyActivity]
  );
  const todayKey = dayjs().format('YYYY-MM-DD');
  const todayBurn = useMemo(
    () =>
      sessions.reduce((sum, session) => {
        if (dayjs(session.startedAt).format('YYYY-MM-DD') !== todayKey) return sum;
        return (
          sum + sessionEffectiveCalories(session, profile.weight ?? 0, profile.gender)
        );
      }, 0),
    [sessions, todayKey, profile.weight, profile.gender]
  );
  const todayDiet = dietDays[todayKey];
  const todayTotals = useMemo(() => dayTotals(todayDiet), [todayDiet]);
  const energyBalance = energyBalanceOf(todayTotals.kcal, todayBurn, baseExpense);
  const energySurplus = energyBalance > 0;
  const energyColor = energySurplus ? '#f87171' : '#34d399';
  const energyAbs = Math.abs(energyBalance);
  const energyText = energyBalance > 0 ? `+${energyBalance}` : String(energyBalance);
  const ringPercent =
    baseExpense > 0 ? Math.min(100, (energyAbs / baseExpense) * 100) : 0;
  const ringRightDeg = 180 - (Math.min(ringPercent, 50) / 50) * 180;
  const ringLeftDeg = 180 - (Math.max(0, ringPercent - 50) / 50) * 180;
  const macroItems = [
    {
      key: 'carb',
      label: '碳水化合物',
      value: todayTotals.carb,
      target: dietTarget.carb,
      color: '#3ddc97',
      unit: '克'
    },
    {
      key: 'protein',
      label: '蛋白质',
      value: todayTotals.protein,
      target: dietTarget.protein,
      color: '#ff6b6b',
      unit: '克'
    },
    {
      key: 'fat',
      label: '脂肪',
      value: todayTotals.fat,
      target: dietTarget.fat,
      color: '#f5b942',
      unit: '克'
    },
    {
      key: 'fiber',
      label: '膳食纤维',
      value: todayTotals.fiber,
      target: dietTarget.fiber,
      color: '#60a5fa',
      unit: '克'
    },
    {
      key: 'sodium',
      label: '钠',
      value: todayTotals.sodium,
      target: dietTarget.sodium,
      color: '#a78bfa',
      unit: 'mg'
    }
  ] as const;

  const openDietPicker = (date: string, meal: MealKey) => {
    navigateTo({ url: `/subpackages/diet/meal/index?date=${date}&meal=${meal}` });
  };

  return (
    <View className={styles.section}>
      <View className={styles.sectionHeader}>
        <Text className={styles.sectionTitle}>今天吃了什么</Text>
        <Text
          className={styles.sectionLink}
          onClick={() => navigateTo({ url: '/subpackages/diet/diet-target/index' })}
        >
          设目标 ›
        </Text>
      </View>
      <View className={styles.dietCard}>
        <View className={styles.dietTop}>
          <View className={styles.dietSide}>
            <Text className={styles.dietSideLabel}>运动消耗</Text>
            <Text className={styles.dietSideValue}>{Math.round(todayBurn)}</Text>
            <Text className={styles.dietSideUnit}>kcal</Text>
          </View>

          <View className={styles.ring}>
            <View className={classnames(styles.ringHalf, styles.ringHalfRight)}>
              <View
                className={styles.ringFillRight}
                style={{
                  transform: `rotate(${ringRightDeg}deg)`,
                  backgroundColor: energyColor
                }}
              />
            </View>
            <View className={classnames(styles.ringHalf, styles.ringHalfLeft)}>
              <View
                className={styles.ringFillLeft}
                style={{
                  transform: `rotate(${ringLeftDeg}deg)`,
                  backgroundColor: energyColor
                }}
              />
            </View>
            <View className={styles.ringHole}>
              <Text className={styles.ringLabel} style={{ color: energyColor }}>
                {energySurplus ? '热量盈余' : '热量亏空'}
              </Text>
              <Text className={styles.ringValue} style={{ color: energyColor }}>
                {energyText}
              </Text>
              <Text className={styles.ringSub}>基础消耗 {baseExpense} kcal</Text>
            </View>
          </View>

          <View className={styles.dietSide}>
            <Text className={styles.dietSideLabel}>饮食摄入</Text>
            <Text className={styles.dietSideValue}>{Math.round(todayTotals.kcal)}</Text>
            <Text className={styles.dietSideUnit}>kcal</Text>
          </View>
        </View>

        <View className={styles.macroRow}>
          {macroItems.map((item) => {
            const percent = item.target > 0 ? (item.value / item.target) * 100 : 0;
            return (
              <View key={item.key} className={styles.macroCol}>
                <Text className={styles.macroLabel}>{item.label}</Text>
                <View className={styles.macroTrack}>
                  <View
                    className={styles.macroFill}
                    style={{
                      width: `${Math.min(100, Math.round(percent))}%`,
                      backgroundColor: item.color
                    }}
                  />
                </View>
                <Text className={styles.macroValue}>
                  {Math.round(item.value)}
                  <Text className={styles.macroTarget}> / {item.target}</Text>
                  <Text className={styles.macroUnit}> {item.unit}</Text>
                </Text>
              </View>
            );
          })}
        </View>

        <View className={styles.mealList}>
          {MEAL_KEYS.map((meal) => {
            const entries = todayDiet?.meals?.[meal] ?? [];
            const sum = mealTotals(entries);
            return (
              <View key={meal} className={styles.mealBlock}>
                <View
                  className={styles.mealBlockHead}
                  onClick={() => openDietPicker(todayKey, meal)}
                >
                  <Text className={styles.mealBlockName}>{MEAL_LABELS[meal]}</Text>
                  <View className={styles.mealBlockRight}>
                    {entries.length ? (
                      <Text className={styles.mealBlockKcal}>
                        {Math.round(sum.kcal)} 千卡
                      </Text>
                    ) : null}
                    <Text className={styles.mealBlockArrow}>›</Text>
                  </View>
                </View>

                {entries.map((entry) => {
                  const food = findFood(entry.foodId ?? '', customFoods);
                  const photo = food ? food.image || foodPhotoThumb(food) : null;
                  return (
                    <View
                      key={entry.id}
                      className={styles.mealFoodRow}
                      onClick={() =>
                        navigateTo({
                          url: `/subpackages/diet/food-picker/index?date=${todayKey}&meal=${meal}&entryId=${entry.id}&foodId=${entry.foodId ?? ''}&grams=${entry.grams}`
                        })
                      }
                    >
                      {photo ? (
                        <Image className={styles.mealFoodImg} src={photo} mode="aspectFill" />
                      ) : food ? (
                        <View className={styles.mealFoodIcon}>
                          <Image
                            className={styles.mealFoodIconImg}
                            src={foodIcon(food)}
                            mode="aspectFit"
                          />
                        </View>
                      ) : null}
                      <View className={styles.mealFoodMain}>
                        <Text className={styles.mealFoodName}>{entry.name}</Text>
                        <Text className={styles.mealFoodGrams}>{entry.grams} 克</Text>
                      </View>
                      <Text className={styles.mealFoodKcal}>
                        {Math.round(entry.kcal)} 千卡
                      </Text>
                      <Text className={styles.mealFoodArrow}>›</Text>
                    </View>
                  );
                })}
              </View>
            );
          })}

          <View className={styles.snackBlock}>
            <View
              className={styles.mealBlockHead}
              onClick={() => setSnackOpen((value) => !value)}
            >
              <Text className={styles.mealBlockName}>加餐</Text>
              <View className={styles.mealBlockRight}>
                {SNACK_KEYS.some((key) => (todayDiet?.meals?.[key] ?? []).length > 0) ? (
                  <Text className={styles.mealBlockKcal}>
                    {Math.round(
                      SNACK_KEYS.reduce(
                        (sum, key) =>
                          sum + mealTotals(todayDiet?.meals?.[key] ?? []).kcal,
                        0
                      )
                    )}{' '}
                    千卡
                  </Text>
                ) : null}
                <Text
                  className={classnames(
                    styles.mealBlockArrow,
                    snackOpen && styles.mealBlockArrowOpen
                  )}
                >
                  ›
                </Text>
              </View>
            </View>

            {snackOpen
              ? SNACK_KEYS.map((meal) => {
                  const entries = todayDiet?.meals?.[meal] ?? [];
                  const sum = mealTotals(entries);
                  return (
                    <View key={meal} className={styles.snackItem}>
                      <View
                        className={styles.snackItemHead}
                        onClick={() => openDietPicker(todayKey, meal)}
                      >
                        <Text className={styles.snackItemName}>
                          {MEAL_LABELS[meal]}
                        </Text>
                        <View className={styles.snackItemRight}>
                          {entries.length ? (
                            <Text className={styles.snackItemKcal}>
                              {Math.round(sum.kcal)} 千卡
                            </Text>
                          ) : null}
                          <Text className={styles.snackItemArrow}>›</Text>
                        </View>
                      </View>
                      {entries.map((entry) => {
                        const food = findFood(entry.foodId ?? '', customFoods);
                        const photo = food
                          ? food.image || foodPhotoThumb(food)
                          : null;
                        return (
                          <View
                            key={entry.id}
                            className={styles.snackFoodRow}
                            onClick={() =>
                              navigateTo({
                                url: `/subpackages/diet/food-picker/index?date=${todayKey}&meal=${meal}&entryId=${entry.id}&foodId=${entry.foodId ?? ''}&grams=${entry.grams}`
                              })
                            }
                          >
                            {photo ? (
                              <Image
                                className={styles.snackFoodImg}
                                src={photo}
                                mode="aspectFill"
                              />
                            ) : food ? (
                              <View className={styles.snackFoodIcon}>
                                <Image
                                  className={styles.snackFoodIconImg}
                                  src={foodIcon(food)}
                                  mode="aspectFit"
                                />
                              </View>
                            ) : null}
                            <View className={styles.snackFoodMain}>
                              <Text className={styles.snackFoodName}>{entry.name}</Text>
                              <Text className={styles.snackFoodGrams}>
                                {entry.grams} 克
                              </Text>
                            </View>
                            <Text className={styles.snackFoodKcal}>
                              {Math.round(entry.kcal)} 千卡
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  );
                })
              : null}
          </View>
        </View>
      </View>
    </View>
  );
};

export default TodayDietPanel;
