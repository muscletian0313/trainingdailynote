import React, { useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Image } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import dayjs from 'dayjs';
import classnames from 'classnames';
import type { DietEntry, FoodItem, MealKey } from '@/types';
import { MEAL_KEYS, MEAL_LABELS, SNACK_KEYS } from '@/constants';
import { findFood, foodIcon, foodPhotoThumb } from '@/data/foods';
import { useDietStore } from '@/store/useDietStore';
import { dayTotals, mealTotals } from '@/utils/diet';
import { navigateTo, showToast } from '@/utils/taro';
import { usePageTheme } from '@/hooks/usePageTheme';
import CloseButton from '@/components/CloseButton';
import styles from './index.module.scss';

/** 展示图：自定义拍照 > 预置实拍图；都没有就走图标 */
function photoOf(food: FoodItem): string {
  return food.image || foodPhotoThumb(food) || '';
}

const FOOD_SWIPE_WIDTH = 136;
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

interface DietEntryRowProps {
  entry: DietEntry;
  food?: FoodItem;
  swipeOpen: boolean;
  dragging: boolean;
  offsetPx: number;
  onOpen: () => void;
  onRemove: () => void;
  onSwipeStart: (entryId: string, event: any) => void;
  onSwipeMove: (event: any) => void;
  onSwipeEnd: () => void;
}

const DietEntryRow: React.FC<DietEntryRowProps> = ({
  entry,
  food,
  swipeOpen,
  dragging,
  offsetPx,
  onOpen,
  onRemove,
  onSwipeStart,
  onSwipeMove,
  onSwipeEnd
}) => {
  const photo = food ? photoOf(food) : '';

  return (
    <View className={styles.foodSwipeItem}>
      <View
        className={classnames(
          styles.foodSwipeDelete,
          swipeOpen && styles.foodSwipeDeleteOpen
        )}
        onTouchStart={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
      >
        <View className={styles.foodSwipeDeleteIcon}>
          <View className={styles.foodSwipeDeleteLid} />
          <View className={styles.foodSwipeDeleteBin}>
            <View className={styles.foodSwipeDeleteLine} />
            <View className={styles.foodSwipeDeleteLine} />
          </View>
        </View>
        <Text className={styles.foodSwipeDeleteText}>删除</Text>
      </View>

      <View
        className={classnames(
          styles.dietRow,
          styles.foodSwipeContent,
          dragging && styles.foodSwipeContentDragging
        )}
        style={
          swipeOpen || Math.abs(offsetPx) > 0.01
            ? { transform: `translate3d(${offsetPx.toFixed(3)}px, 0, 0)` }
            : undefined
        }
        onTouchStart={(event) => {
          event.stopPropagation();
          onSwipeStart(entry.id, event);
        }}
        onTouchMove={onSwipeMove}
        onTouchEnd={onSwipeEnd}
        onTouchCancel={onSwipeEnd}
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
      >
        {food ? (
          <View className={styles.dietRowIcon}>
            <Image
              className={styles.dietRowIconImg}
              src={foodIcon(food)}
              mode="aspectFit"
            />
            {photo ? (
              <Image
                className={styles.dietRowThumb}
                src={photo}
                mode="aspectFill"
                lazyLoad
                fadeIn
              />
            ) : null}
          </View>
        ) : null}
        <View className={styles.dietRowMain}>
          <Text className={styles.dietRowName}>{entry.name}</Text>
          <Text className={styles.dietRowGrams}>{entry.grams} 克</Text>
        </View>
        <Text className={styles.dietRowKcal}>{Math.round(entry.kcal)} 千卡</Text>
      </View>
    </View>
  );
};

/** 单餐 / 单日 共用页：mode=meal 单餐详情（默认），mode=day 单日汇总 */
const MealPage: React.FC = () => {
  const themeClass = usePageTheme();
  const router = useRouter();
  const date = router.params?.date || dayjs().format('YYYY-MM-DD');
  const rawMode = router.params?.mode || 'meal';
  const isDayMode = rawMode === 'day';
  const rawMeal = (router.params?.meal || 'breakfast') as MealKey;
  const meal: MealKey = MEAL_LABELS[rawMeal] ? rawMeal : 'breakfast';

  const customFoods = useDietStore((state) => state.customFoods);
  const days = useDietStore((state) => state.days);
  const removeEntry = useDietStore((state) => state.removeEntry);
  const saveMealTemplate = useDietStore((state) => state.saveMealTemplate);
  const copyDay = useDietStore((state) => state.copyDay);

  const diet = days[date];
  const dateLabel = dayjs(date).format('M月D日');

  /** 单餐页数据 */
  const mealEntries = diet?.meals?.[meal] ?? [];
  const mealSum = mealTotals(mealEntries);

  /** 单日页数据 */
  const daySum = useMemo(() => dayTotals(diet), [diet]);
  const [snackOpen, setSnackOpen] = useState(true);
  const [copyOpen, setCopyOpen] = useState(false);
  const [swipeEntryId, setSwipeEntryId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [swipeDragging, setSwipeDragging] = useState(false);
  const [swipeViewportWidth] = useState(
    () => Taro.getSystemInfoSync().windowWidth || 375
  );
  const swipeTouch = useRef<{
    entryId: string;
    startX: number;
    startY: number;
    base: number;
    moved: boolean;
    lastOffset: number;
    axis: 'none' | 'x' | 'y';
    rpxPerPx: number;
  } | null>(null);
  const suppressTapUntilRef = useRef(0);
  const swipeOffsetPx = (swipeOffset * swipeViewportWidth) / 750;

  const targetEntryCount = useMemo(
    () =>
      diet
        ? Object.values(diet.meals).reduce((count, entries) => count + entries.length, 0)
        : 0,
    [diet]
  );
  const copySources = useMemo(
    () =>
      Object.values(days)
        .filter((item) => item.date !== date)
        .map((item) => ({
          day: item,
          entryCount: Object.values(item.meals).reduce(
            (count, entries) => count + entries.length,
            0
          ),
          kcal: dayTotals(item).kcal
        }))
        .filter((item) => item.entryCount > 0)
        .sort((a, b) => b.day.date.localeCompare(a.day.date)),
    [date, days]
  );

  /** 圆环：单餐/单日分别算 */
  const carbKcal = (isDayMode ? daySum.carb : mealSum.carb) * 4;
  const proteinKcal = (isDayMode ? daySum.protein : mealSum.protein) * 4;
  const fatKcal = (isDayMode ? daySum.fat : mealSum.fat) * 9;
  const macroKcal = carbKcal + proteinKcal + fatKcal;
  const carbDeg = macroKcal > 0 ? (carbKcal / macroKcal) * 360 : 0;
  const proteinDeg = macroKcal > 0 ? (proteinKcal / macroKcal) * 360 : 0;
  const ringBg =
    macroKcal > 0
      ? `conic-gradient(#34d399 0deg ${carbDeg}deg, #f8736a ${carbDeg}deg ${carbDeg +
          proteinDeg}deg, #fbbf24 ${carbDeg + proteinDeg}deg 360deg)`
      : '#2a2a33';

  const kcal = isDayMode ? Math.round(daySum.kcal) : Math.round(mealSum.kcal);

  const macroRows = [
    { key: 'carb', label: '碳水化合物', value: `${Math.round((isDayMode ? daySum.carb : mealSum.carb) * 10) / 10} 克` },
    { key: 'protein', label: '蛋白质', value: `${Math.round((isDayMode ? daySum.protein : mealSum.protein) * 10) / 10} 克` },
    { key: 'fat', label: '脂肪', value: `${Math.round((isDayMode ? daySum.fat : mealSum.fat) * 10) / 10} 克` },
    { key: 'fiber', label: '膳食纤维', value: `${Math.round((isDayMode ? daySum.fiber : mealSum.fiber) * 10) / 10} 克` },
    { key: 'sodium', label: '钠', value: `${Math.round(isDayMode ? daySum.sodium : mealSum.sodium)} mg` }
  ] as const;

  const dotOf = (key: string) =>
    key === 'carb'
      ? styles.dotCarb
      : key === 'protein'
        ? styles.dotProtein
        : key === 'fat'
          ? styles.dotFat
          : key === 'fiber'
            ? styles.dotFiber
            : styles.dotSodium;

  const openPicker = () => {
    navigateTo({ url: `/subpackages/diet/food-picker/index?date=${date}&meal=${meal}` });
  };

  const openMeal = (m: MealKey) => {
    if (swipeEntryId) {
      closeFoodSwipe();
      return;
    }
    navigateTo({ url: `/subpackages/diet/meal/index?date=${date}&meal=${m}` });
  };

  const closeFoodSwipe = () => {
    setSwipeEntryId(null);
    setSwipeOffset(0);
    setSwipeDragging(false);
  };

  const onFoodSwipeStart = (entryId: string, event: any) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    if (swipeEntryId && swipeEntryId !== entryId) closeFoodSwipe();
    swipeTouch.current = {
      entryId,
      startX: touch.clientX,
      startY: touch.clientY,
      base: swipeEntryId === entryId ? -FOOD_SWIPE_WIDTH : 0,
      moved: false,
      lastOffset: swipeEntryId === entryId ? -FOOD_SWIPE_WIDTH : 0,
      axis: 'none',
      rpxPerPx: 750 / swipeViewportWidth
    };
  };

  const onFoodSwipeMove = (event: any) => {
    const info = swipeTouch.current;
    const touch = event.touches?.[0];
    if (!info || !touch) return;
    const dx = touch.clientX - info.startX;
    const dy = touch.clientY - info.startY;
    if (info.axis === 'none') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      info.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
    }
    if (info.axis === 'y') return;
    info.moved = true;
    setSwipeDragging(true);
    event.stopPropagation?.();
    event.preventDefault?.();
    const next = Math.min(
      0,
      Math.max(-FOOD_SWIPE_WIDTH, info.base + dx * info.rpxPerPx)
    );
    info.lastOffset = next;
    setSwipeEntryId(info.entryId);
    setSwipeOffset(next);
  };

  const onFoodSwipeEnd = () => {
    const info = swipeTouch.current;
    swipeTouch.current = null;
    setSwipeDragging(false);
    if (!info || !info.moved || info.axis !== 'x') return;
    suppressTapUntilRef.current = Date.now() + 360;
    if (info.lastOffset <= -FOOD_SWIPE_WIDTH / 2) {
      setSwipeEntryId(info.entryId);
      setSwipeOffset(-FOOD_SWIPE_WIDTH);
    } else {
      closeFoodSwipe();
    }
  };

  const openFoodEntry = (action: () => void) => {
    if (Date.now() < suppressTapUntilRef.current) return;
    if (swipeEntryId) {
      closeFoodSwipe();
      return;
    }
    action();
  };

  const removeFoodEntry = (mealKey: MealKey, entryId: string) => {
    closeFoodSwipe();
    removeEntry(date, mealKey, entryId);
  };

  const saveCurrentMealAsTemplate = () => {
    if (!mealEntries.length) {
      showToast({ title: '先添加食物再存套餐', icon: 'none' });
      return;
    }
    const template = saveMealTemplate(
      `${MEAL_LABELS[meal]}套餐`,
      meal,
      mealEntries
    );
    if (template) showToast({ title: '已存为套餐', icon: 'none' });
  };

  const openCopySheet = () => {
    closeFoodSwipe();
    setCopyOpen(true);
  };

  const handleCopySource = (sourceDate: string) => {
    const source = days[sourceDate];
    if (!source) return;
    const entryCount = Object.values(source.meals).reduce(
      (count, entries) => count + entries.length,
      0
    );
    const finish = (mode: 'append' | 'replace') => {
      copyDay(sourceDate, date, mode);
      setCopyOpen(false);
      showToast({ title: `已复制 ${entryCount} 条记录`, icon: 'none' });
    };

    if (targetEntryCount === 0) {
      finish('append');
      return;
    }

    Taro.showModal({
      title: '当前日期已有记录',
      content: '选择“保留并追加”会保留现有食物；选择“清空复制”会用来源日期替换当前饮食。',
      confirmText: '清空复制',
      cancelText: '保留并追加',
      confirmColor: '#ff6b2c',
      cancelColor: '#8b8b95',
      success: (result) => {
        if (result.confirm) finish('replace');
        if (result.cancel) finish('append');
      }
    });
  };

  const title = isDayMode ? `${dateLabel}饮食` : `${dateLabel} ${MEAL_LABELS[meal]}`;

  return (
    <View
      className={classnames(styles.page, themeClass)}
      onTouchStart={() => {
        if (swipeEntryId) closeFoodSwipe();
      }}
      onClick={closeFoodSwipe}
    >
      <View className={styles.pageHead}>
        <Text className={styles.pageBack} onClick={() => Taro.navigateBack()}>
          ‹
        </Text>
        <Text className={styles.pageTitle}>{title}</Text>
        {isDayMode ? (
          <View className={styles.copyAction} onClick={openCopySheet}>
            <View className={styles.copyGlyph}>
              <View className={styles.copyGlyphBack} />
              <View className={styles.copyGlyphFront} />
            </View>
            <Text className={styles.copyActionText}>复制记录</Text>
          </View>
        ) : (
          <View className={styles.pageHeadSpace} />
        )}
      </View>

      <ScrollView scrollY className={styles.pageBody}>
        {/* 汇总卡：左五项营养素 + 右三色圆环 */}
        <View className={styles.summaryCard}>
          <View className={styles.summaryMain}>
            <View className={styles.summaryMacroCol}>
              {macroRows.map((item) => (
                <View key={item.key} className={styles.summaryMacroRow}>
                  <View className={classnames(styles.dot, dotOf(item.key))} />
                  <Text className={styles.summaryMacroLabel}>{item.label}</Text>
                  <Text className={styles.summaryMacroValue}>{item.value}</Text>
                </View>
              ))}
            </View>
            <View className={styles.summaryRing} style={{ background: ringBg }}>
              <View className={styles.summaryRingHole}>
                <Text className={styles.summaryRingValue}>{kcal}</Text>
                <Text className={styles.summaryRingUnit}>千卡</Text>
              </View>
            </View>
          </View>
        </View>

        {/* 单日模式：三餐 + 加餐折叠 */}
        {isDayMode ? (
          <>
            {MEAL_KEYS.map((m) => {
              const entries = diet?.meals?.[m] ?? [];
              const sum = mealTotals(entries);
              return (
                <View key={m} className={styles.foodCard} onClick={() => openMeal(m)}>
                  <View className={styles.foodCardHead}>
                    <Text className={styles.foodCardTitle}>{MEAL_LABELS[m]}</Text>
                    <View style={{ display: 'flex', alignItems: 'center', gap: '12rpx' }}>
                      {entries.length ? (
                        <Text className={styles.foodCardGrams}>{Math.round(sum.kcal)} 千卡</Text>
                      ) : null}
                      <Text style={{ color: '#777', fontSize: '32rpx' }}>›</Text>
                    </View>
                  </View>
                  {entries.length ? (
                    entries.map((entry) => {
                      const food = findFood(entry.foodId, customFoods);
                      return (
                        <DietEntryRow
                          key={entry.id}
                          entry={entry}
                          food={food}
                          swipeOpen={swipeEntryId === entry.id}
                          dragging={swipeEntryId === entry.id && swipeDragging}
                          offsetPx={swipeEntryId === entry.id ? swipeOffsetPx : 0}
                          onOpen={() => openFoodEntry(() => openMeal(m))}
                          onRemove={() => removeFoodEntry(m, entry.id)}
                          onSwipeStart={onFoodSwipeStart}
                          onSwipeMove={onFoodSwipeMove}
                          onSwipeEnd={onFoodSwipeEnd}
                        />
                      );
                    })
                  ) : (
                    <Text className={styles.foodCardEmpty}>还没有记录</Text>
                  )}
                </View>
              );
            })}

            {/* 加餐折叠块 */}
            <View className={styles.foodCard}>
              <View
                className={styles.foodCardHead}
                onClick={() => setSnackOpen(!snackOpen)}
                style={{ cursor: 'pointer' }}
              >
                <Text className={styles.foodCardTitle}>加餐</Text>
                <View style={{ display: 'flex', alignItems: 'center', gap: '12rpx' }}>
                  {(() => {
                    const total = SNACK_KEYS.reduce(
                      (s, m) => s + mealTotals(diet?.meals?.[m] ?? []).kcal,
                      0
                    );
                    return total > 0 ? (
                      <Text className={styles.foodCardGrams}>{Math.round(total)} 千卡</Text>
                    ) : null;
                  })()}
                  <Text
                    style={{
                      color: '#777',
                      fontSize: '32rpx',
                      transform: snackOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                      transition: 'transform 0.2s'
                    }}
                  >
                    ›
                  </Text>
                </View>
              </View>
              {snackOpen &&
                SNACK_KEYS.map((m) => {
                  const entries = diet?.meals?.[m] ?? [];
                  const sum = mealTotals(entries);
                  return (
                    <View key={m} className={styles.foodCard} onClick={() => openMeal(m)}>
                      <View className={styles.foodCardHead}>
                        <Text className={styles.foodCardTitle}>{MEAL_LABELS[m]}</Text>
                        <View style={{ display: 'flex', alignItems: 'center', gap: '12rpx' }}>
                          {entries.length ? (
                            <Text className={styles.foodCardGrams}>{Math.round(sum.kcal)} 千卡</Text>
                          ) : null}
                          <Text style={{ color: '#777', fontSize: '30rpx' }}>›</Text>
                        </View>
                      </View>
                      {entries.length
                        ? entries.map((entry) => {
                            const food = findFood(entry.foodId ?? '', customFoods);
                            return (
                              <DietEntryRow
                                key={entry.id}
                                entry={entry}
                                food={food}
                                swipeOpen={swipeEntryId === entry.id}
                                dragging={swipeEntryId === entry.id && swipeDragging}
                                offsetPx={swipeEntryId === entry.id ? swipeOffsetPx : 0}
                                onOpen={() => openFoodEntry(() => openMeal(m))}
                                onRemove={() => removeFoodEntry(m, entry.id)}
                                onSwipeStart={onFoodSwipeStart}
                                onSwipeMove={onFoodSwipeMove}
                                onSwipeEnd={onFoodSwipeEnd}
                              />
                            );
                          })
                        : null}
                    </View>
                  );
                })}
            </View>
          </>
        ) : (
          /* 单餐模式：食物卡 + 添加按钮 */
          <View className={styles.foodCard}>
            <View className={styles.foodCardHead}>
              <Text className={styles.foodCardTitle}>食物 {mealEntries.length} 个</Text>
              <Text className={styles.saveTemplate} onClick={saveCurrentMealAsTemplate}>
                存为套餐
              </Text>
            </View>

            {mealEntries.length ? (
              mealEntries.map((entry) => {
                const food = findFood(entry.foodId, customFoods);
                return (
                  <DietEntryRow
                    key={entry.id}
                    entry={entry}
                    food={food}
                    swipeOpen={swipeEntryId === entry.id}
                    dragging={swipeEntryId === entry.id && swipeDragging}
                    offsetPx={swipeEntryId === entry.id ? swipeOffsetPx : 0}
                    onOpen={() =>
                      openFoodEntry(() =>
                        navigateTo({
                          url: `/subpackages/diet/food-picker/index?date=${date}&meal=${meal}&entryId=${entry.id}&foodId=${entry.foodId ?? ''}&grams=${entry.grams}`
                        })
                      )
                    }
                    onRemove={() => removeFoodEntry(meal, entry.id)}
                    onSwipeStart={onFoodSwipeStart}
                    onSwipeMove={onFoodSwipeMove}
                    onSwipeEnd={onFoodSwipeEnd}
                  />
                );
              })
            ) : (
              <Text className={styles.foodCardEmpty}>还没有记录，点下方按钮添加食物</Text>
            )}
          </View>
        )}
      </ScrollView>

      {/* 底部固定按钮：单日模式不显示（没有"添加全天食物"这个概念） */}
      {!isDayMode && (
        <View className={styles.pageFooter}>
          <View className={styles.addFoodBtn} onClick={openPicker}>
            <Text className={styles.addFoodText}>添加食物</Text>
          </View>
        </View>
      )}

      {isDayMode && copyOpen ? (
        <View
          className={styles.copyOverlay}
          onTouchStart={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            setCopyOpen(false);
          }}
        >
          <View
            className={styles.copyDrawer}
            onTouchStart={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <View className={styles.copyHandle} />
            <View className={styles.copyHead}>
              <View className={styles.copyHeading}>
                <Text className={styles.copyTitle}>复制饮食记录</Text>
                <Text className={styles.copySubtitle}>选择一天，复制到 {dateLabel}</Text>
              </View>
              <CloseButton onClick={() => setCopyOpen(false)} />
            </View>
            <Text className={styles.copyNote}>
              复制会生成新的饮食记录，来源日期不会被修改。
            </Text>
            {copySources.length ? (
              <ScrollView scrollY className={styles.copyList}>
                {copySources.map((item) => {
                  const sourceDay = dayjs(item.day.date);
                  return (
                    <View
                      key={item.day.date}
                      className={styles.copySource}
                      onClick={() => handleCopySource(item.day.date)}
                    >
                      <View className={styles.copyDateBadge}>
                        <Text className={styles.copyDateDay}>{sourceDay.format('DD')}</Text>
                        <Text className={styles.copyDateMonth}>{sourceDay.format('M月')}</Text>
                      </View>
                      <View className={styles.copySourceMain}>
                        <Text className={styles.copySourceDate}>
                          {sourceDay.format('M月D日')} · {WEEKDAYS[sourceDay.day()]}
                        </Text>
                        <Text className={styles.copySourceMeta}>
                          {item.entryCount} 项 · {Math.round(item.kcal)} 千卡
                        </Text>
                      </View>
                      <View className={styles.copySourceAction}>
                        <Text className={styles.copySourceActionText}>复制</Text>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            ) : (
              <View className={styles.copyEmpty}>
                <Text className={styles.copyEmptyTitle}>还没有可复制的记录</Text>
                <Text className={styles.copyEmptyText}>
                  先在其他日期记录一餐，之后就能在这里整日复用。
                </Text>
              </View>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
};

export default MealPage;
