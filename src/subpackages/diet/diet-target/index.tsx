import React from 'react';
import { View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import classnames from 'classnames';
import DietTargetSheet from '@/components/DietTargetSheet';
import { useDietStore } from '@/store/useDietStore';
import { useProfileStore } from '@/store/useProfileStore';
import { usePageTheme } from '@/hooks/usePageTheme';
import { DEFAULT_DAILY_ACTIVITY, resolveDietTarget } from '@/utils/diet';
import styles from './index.module.scss';

/** 独立营养目标页：保存或右滑都返回进入前的日历页 */
const DietTargetPage: React.FC = () => {
  const themeClass = usePageTheme();
  const profile = useProfileStore((state) => state.profile);
  const customTarget = useDietStore((state) => state.target);
  const target = resolveDietTarget(profile, customTarget);

  const close = () => {
    Taro.navigateBack();
  };

  return (
    <View className={classnames(styles.page, themeClass)}>
      <DietTargetSheet
        visible
        carb={target.carb}
        protein={target.protein}
        fat={target.fat}
        dailyActivity={customTarget?.dailyActivity ?? DEFAULT_DAILY_ACTIVITY}
        onClose={close}
      />
    </View>
  );
};

export default DietTargetPage;
