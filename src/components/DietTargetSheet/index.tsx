import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Input, ScrollView } from '@tarojs/components';
import { useDietStore } from '@/store/useDietStore';
import { useProfileStore } from '@/store/useProfileStore';
import {
  DEFAULT_DAILY_ACTIVITY,
  FIBER_TARGET,
  SODIUM_TARGET,
  baseExpenseOf,
  basalMetabolismOf,
  macrosKcal,
  type DietMacros
} from '@/utils/diet';
import { showToast } from '@/utils/taro';
import CloseButton from '@/components/CloseButton';
import styles from './index.module.scss';

interface DietTargetSheetProps {
  visible: boolean;
  /** 当前目标，打开时回填到输入框 */
  carb: number;
  protein: number;
  fat: number;
  dailyActivity: number;
  onClose: () => void;
}

type MacroKey = 'carb' | 'protein' | 'fat';

const FIELDS: { key: MacroKey; label: string; unit: string }[] = [
  { key: 'carb', label: '碳水', unit: 'g' },
  { key: 'protein', label: '蛋白质', unit: 'g' },
  { key: 'fat', label: '脂肪', unit: 'g' }
];

/** 设置每日营养目标：全屏页，只填三大宏量，热量自动按 4/4/9 算 */
const DietTargetSheet: React.FC<DietTargetSheetProps> = ({
  visible,
  carb,
  protein,
  fat,
  dailyActivity,
  onClose
}) => {
  const setTarget = useDietStore((state) => state.setTarget);
  const profile = useProfileStore((state) => state.profile);
  const updateProfile = useProfileStore((state) => state.updateProfile);

  const [form, setForm] = useState({
    carb: carb > 0 ? String(carb) : '',
    protein: protein > 0 ? String(protein) : '',
    fat: fat > 0 ? String(fat) : ''
  });
  const [bodyForm, setBodyForm] = useState({
    height: String(profile.height ?? 170),
    dailyActivity: String(dailyActivity || DEFAULT_DAILY_ACTIVITY)
  });

  /** 每次打开用当前目标回填 */
  useEffect(() => {
    if (!visible) return;
    setForm({
      carb: carb > 0 ? String(carb) : '',
      protein: protein > 0 ? String(protein) : '',
      fat: fat > 0 ? String(fat) : ''
    });
    setBodyForm({
      height: String(profile.height ?? 170),
      dailyActivity: String(dailyActivity || DEFAULT_DAILY_ACTIVITY)
    });
  }, [visible, carb, protein, fat, dailyActivity, profile.height]);

  /** 右滑返回手势的起点（Hook 必须在 early return 之前） */
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  if (!visible) return null;

  const macros: DietMacros = {
    carb: Number(form.carb) || 0,
    protein: Number(form.protein) || 0,
    fat: Number(form.fat) || 0
  };
  const kcal = macrosKcal(macros);
  const previewProfile = {
    ...profile,
    height: Number(bodyForm.height) || profile.height || 170
  };
  const basalMetabolism = basalMetabolismOf(previewProfile);
  const baseExpense = baseExpenseOf(previewProfile, Number(bodyForm.dailyActivity));

  /** 右滑返回：横向位移 >80 且纵向偏移 <120 视为返回手势 */
  const onTouchStart = (e: any) => {
    const t = e.touches?.[0];
    if (t) touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: any) => {
    const s = touchStart.current;
    touchStart.current = null;
    if (!s) return;
    const t = e.changedTouches?.[0];
    if (!t) return;
    if (t.clientX - s.x > 80 && Math.abs(t.clientY - s.y) < 120) onClose();
  };

  const handleSave = () => {
    if (macros.carb <= 0 && macros.protein <= 0 && macros.fat <= 0) {
      showToast({ title: '至少填一项', icon: 'none' });
      return;
    }
    const height = Number(bodyForm.height);
    const activity = Number(bodyForm.dailyActivity);
    if (!Number.isFinite(height) || height < 100 || height > 240) {
      showToast({ title: '身高请填 100~240cm', icon: 'none' });
      return;
    }
    if (!Number.isFinite(activity) || activity < 100 || activity > 300) {
      showToast({ title: '日常消耗建议填 100~300kcal', icon: 'none' });
      return;
    }
    updateProfile({ height });
    setTarget({ ...macros, dailyActivity: Math.round(activity) });
    onClose();
  };

  return (
    <View className={styles.overlay} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <View className={styles.head}>
        <Text className={styles.title}>每日营养目标</Text>
        <CloseButton onClick={onClose} />
      </View>
      <ScrollView scrollY className={styles.scrollBody}>
        <Text className={styles.hint}>资料用于计算基础代谢，营养目标按 4 / 4 / 9 自动算</Text>

        <View className={styles.metaCard}>
          <View className={styles.metaGrid}>
            <View className={styles.metaField}>
              <Text className={styles.metaLabel}>身高</Text>
              <View className={styles.metaBox}>
                <Input
                  className={styles.metaInput}
                  type="number"
                  value={bodyForm.height}
                  placeholder="170"
                  placeholderStyle="color:#4a4a55"
                  adjustPosition={false}
                  onInput={(event) =>
                    setBodyForm((prev) => ({ ...prev, height: event.detail.value }))
                  }
                />
                <Text className={styles.metaUnit}>cm</Text>
              </View>
            </View>
            <View className={styles.metaField}>
              <Text className={styles.metaLabel}>日常消耗</Text>
              <View className={styles.metaBox}>
                <Input
                  className={styles.metaInput}
                  type="number"
                  value={bodyForm.dailyActivity}
                  placeholder={String(DEFAULT_DAILY_ACTIVITY)}
                  placeholderStyle="color:#4a4a55"
                  adjustPosition={false}
                  onInput={(event) =>
                    setBodyForm((prev) => ({ ...prev, dailyActivity: event.detail.value }))
                  }
                />
                <Text className={styles.metaUnit}>kcal</Text>
              </View>
            </View>
          </View>
          <Text className={styles.profileLine}>
            {profile.gender === 'female' ? '女' : '男'} · {profile.age ?? 25} 岁 ·{' '}
            {profile.weight ?? 70} kg
          </Text>
          <Text className={styles.activityHint}>
            日常消耗为走路、通勤、家务等非训练活动，建议预估 100~300 kcal。
          </Text>
        </View>

        <View className={styles.fields}>
          {FIELDS.map((field) => (
            <View key={field.key} className={styles.field}>
              <Text className={styles.fieldLabel}>{field.label}</Text>
              <View className={styles.fieldBox}>
                <Input
                  className={styles.fieldInput}
                  type="digit"
                  value={form[field.key]}
                  placeholder="0"
                  placeholderStyle="color:#4a4a55"
                  adjustPosition={false}
                  onInput={(event) =>
                    setForm((prev) => ({ ...prev, [field.key]: event.detail.value }))
                  }
                />
                <Text className={styles.fieldUnit}>{field.unit}</Text>
              </View>
            </View>
          ))}
        </View>

      <View className={styles.summary}>
        <Text className={styles.summaryLabel}>基础消耗</Text>
        <Text className={styles.summaryValue}>
          {baseExpense}
          <Text className={styles.summaryUnit}> kcal</Text>
        </Text>
      </View>

        <View className={styles.formulaCard}>
          <Text className={styles.formulaTitle}>基础消耗计算</Text>
          <Text className={styles.formulaText}>
            基础代谢 {basalMetabolism} kcal + 日常消耗 {Number(bodyForm.dailyActivity) || 0} kcal
          </Text>
          <Text className={styles.formulaText}>
            基础代谢 = 10 × 体重 + 6.25 × 身高 − 5 × 年龄 + 性别修正
          </Text>
          <Text className={styles.formulaText}>
            当前营养目标折算 {kcal} kcal
          </Text>
        </View>

        <Text className={styles.fixedTip}>
          膳食纤维 {FIBER_TARGET}g、钠 {SODIUM_TARGET}mg 为固定目标，不可修改
        </Text>
      </ScrollView>

      <View className={styles.actions}>
        <Text className={styles.cancel} onClick={onClose}>
          取消
        </Text>
        <View className={styles.save} onClick={handleSave}>
          <Text className={styles.saveText}>保存目标</Text>
        </View>
      </View>
    </View>
  );
};

export default DietTargetSheet;
