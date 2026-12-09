import React from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import dayjs from 'dayjs';
import classnames from 'classnames';
import TodayDietPanel from '@/components/TodayDietPanel';
import { usePageTheme } from '@/hooks/usePageTheme';
import { navigateTo } from '@/utils/taro';
import styles from './index.module.scss';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const DietPage: React.FC = () => {
  const themeClass = usePageTheme();
  const today = dayjs();

  const openHistory = () => {
    Taro.setStorageSync('fitlog.openDietCalendar', true);
    Taro.switchTab({ url: '/pages/stats/index' }).catch(() => undefined);
  };

  const openTodayRecord = () => {
    navigateTo({
      url: `/subpackages/diet/meal/index?date=${today.format('YYYY-MM-DD')}&mode=day`
    });
  };

  return (
    <View className={classnames(styles.page, themeClass)}>
      <View className={styles.pageHead}>
        <View>
          <Text className={styles.eyebrow}>Today</Text>
          <Text className={styles.pageTitle}>今日饮食</Text>
        </View>
        <View className={styles.headSide}>
          <Text className={styles.dateText}>
            {today.format('M月D日')} · {WEEKDAYS[today.day()]}
          </Text>
          <Text className={styles.historyLink} onClick={openHistory}>
            历史 ›
          </Text>
        </View>
      </View>
      <TodayDietPanel />
      <View className={styles.recordButton} onClick={openTodayRecord}>
        <Text className={styles.recordPlus}>＋</Text>
        <Text className={styles.recordText}>记一餐</Text>
      </View>
    </View>
  );
};

export default DietPage;
