import React from 'react';
import { View, Text } from '@tarojs/components';
import type { SessionReviewInsight } from '@/utils/sessionReview';
import styles from './index.module.scss';

interface TrainingReviewSummaryProps {
  review: SessionReviewInsight;
}

const TrainingReviewSummary: React.FC<TrainingReviewSummaryProps> = ({ review }) => (
  <View className={styles.card}>
    <Text className={styles.eyebrow}>本次训练分析</Text>
    <Text className={styles.headline}>{review.headline}</Text>
    <View className={styles.grid}>
      <View className={styles.panelGood}>
        <Text className={styles.panelTitle}>做得好的</Text>
        {review.strengths.map((item) => (
          <Text key={item} className={styles.item}>
            · {item}
          </Text>
        ))}
      </View>
      <View className={styles.panelWarn}>
        <Text className={styles.panelTitle}>优先改进</Text>
        {review.issues.map((item) => (
          <Text key={item} className={styles.item}>
            · {item}
          </Text>
        ))}
      </View>
    </View>
  </View>
);

export default TrainingReviewSummary;
