import React from 'react';
import { Text, View } from '@tarojs/components';
import classnames from 'classnames';
import styles from './index.module.scss';

interface CloseButtonProps {
  onClick: () => void;
  className?: string;
}

/** 统一所有弹层右上角的关闭叉号尺寸和样式。 */
const CloseButton: React.FC<CloseButtonProps> = ({ onClick, className }) => (
  <View className={classnames(styles.close, className)} onClick={onClick}>
    <Text className={styles.closeText}>✕</Text>
  </View>
);

export default CloseButton;
