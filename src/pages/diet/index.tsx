import React from 'react';
import { View } from '@tarojs/components';
import classnames from 'classnames';
import TodayDietPanel from '@/components/TodayDietPanel';
import { usePageTheme } from '@/hooks/usePageTheme';
import styles from './index.module.scss';

const DietPage: React.FC = () => {
  const themeClass = usePageTheme();

  return (
    <View className={classnames(styles.page, themeClass)}>
      <TodayDietPanel />
    </View>
  );
};

export default DietPage;
