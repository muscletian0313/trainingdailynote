import React, { useRef, useState } from 'react';
import { View, Text, Input, ScrollView, Textarea } from '@tarojs/components';
import classnames from 'classnames';
import type { ExerciseVariants, MuscleGroup } from '@/types';
import {
  MUSCLE_COLORS,
  equipmentNamePlaceholder,
  supportsEquipmentName
} from '@/constants';
import {
  lockedVariantsOf,
  reconcileVariants,
  variantGroupsOf,
  variantOptionsOf
} from '@/data/exerciseVariants';
import MuscleTag from '@/components/MuscleTag';
import { withAlpha } from '@/utils/format';
import styles from './index.module.scss';

interface ExerciseActionConfigProps {
  exerciseName: string;
  muscle: MuscleGroup;
  equipment?: string;
  variants: ExerciseVariants;
  equipmentName: string;
  note?: string;
  showNote?: boolean;
  statusText?: string;
  confirmText?: string;
  removeText?: string;
  onVariantsChange: (variants: ExerciseVariants) => void;
  onEquipmentNameChange: (value: string) => void;
  onNoteChange?: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  onRemove?: () => void;
}

const ExerciseActionConfig: React.FC<ExerciseActionConfigProps> = ({
  exerciseName,
  muscle,
  equipment,
  variants,
  equipmentName,
  note = '',
  showNote = false,
  statusText,
  confirmText = '确定',
  removeText,
  onVariantsChange,
  onEquipmentNameChange,
  onNoteChange,
  onClose,
  onConfirm,
  onRemove
}) => {
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartY = useRef<number | null>(null);
  const dragOffsetRef = useRef(0);
  const groups = variantGroupsOf(exerciseName, variants);
  const locked = lockedVariantsOf(exerciseName, variants);
  const color = MUSCLE_COLORS[muscle];
  const displayName = equipmentName.trim()
    ? `${exerciseName} · ${equipmentName.trim()}`
    : exerciseName;

  const startDrag = (event: any) => {
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!touch) return;
    dragStartY.current = touch.clientY;
    setDragging(true);
  };

  const moveDrag = (event: any) => {
    if (dragStartY.current === null) return;
    const touch = event.touches?.[0] ?? event.changedTouches?.[0];
    if (!touch) return;
    const next = Math.min(180, Math.max(0, touch.clientY - dragStartY.current));
    dragOffsetRef.current = next;
    setDragOffset(next);
  };

  const endDrag = () => {
    if (dragStartY.current === null) return;
    dragStartY.current = null;
    setDragging(false);
    if (dragOffsetRef.current >= 72) {
      onClose();
      return;
    }
    dragOffsetRef.current = 0;
    setDragOffset(0);
  };

  return (
    <View className={styles.mask} onClick={onClose}>
      <View
        className={styles.sheet}
        style={{
          transform: dragOffset ? `translateY(${dragOffset}px)` : undefined,
          transition: dragging ? 'none' : 'transform 0.18s ease-out'
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <View
          className={styles.dragArea}
          onTouchStart={startDrag}
          onTouchMove={moveDrag}
          onTouchEnd={endDrag}
          onTouchCancel={endDrag}
        >
          <View className={styles.handle} />
        </View>

        <View
          className={styles.head}
          onTouchStart={startDrag}
          onTouchMove={moveDrag}
          onTouchEnd={endDrag}
          onTouchCancel={endDrag}
        >
          <View>
            <Text className={styles.kicker}>ACTION CONFIG</Text>
            <Text className={styles.title}>配置练法</Text>
          </View>
          <View className={styles.close} onClick={onClose}>
            <Text className={styles.closeText}>✕</Text>
          </View>
        </View>

        <View className={styles.exercise}>
          <View
            className={styles.exerciseIcon}
            style={{
              borderColor: withAlpha(color, 0.36),
              backgroundColor: withAlpha(color, 0.13)
            }}
          >
            <Text className={styles.exerciseIconText} style={{ color }}>
              {exerciseName.slice(0, 1)}
            </Text>
          </View>
          <View className={styles.exerciseMain}>
            <Text className={styles.exerciseName} numberOfLines={1}>
              {displayName}
            </Text>
            <View className={styles.exerciseMeta}>
              <MuscleTag muscle={muscle} />
              {equipment ? (
                <Text className={styles.equipment}>{equipment}</Text>
              ) : null}
            </View>
          </View>
          {statusText ? (
            <Text className={styles.status}>{statusText}</Text>
          ) : null}
        </View>

        <ScrollView scrollY className={styles.scroll}>
          {supportsEquipmentName(exerciseName) ? (
            <View className={styles.inputBlock}>
              <Text className={styles.inputLabel}>器械名称 · 选填</Text>
              <Input
                className={styles.input}
                value={equipmentName}
                maxlength={12}
                placeholder={equipmentNamePlaceholder(exerciseName)}
                placeholderStyle="color:#5f5f6c"
                adjustPosition={false}
                onInput={(event) => onEquipmentNameChange(event.detail.value)}
              />
            </View>
          ) : null}

          {groups.map((group) => (
            <View key={group.key} className={styles.group}>
              <View className={styles.groupHead}>
                <Text className={styles.label}>{group.label}</Text>
                <Text className={styles.hint}>选择后自动记住</Text>
              </View>
              <View className={styles.options}>
                {variantOptionsOf(exerciseName, group.key, variants).map((option) => {
                  const active = variants[group.key] === option.key;
                  return (
                    <View
                      key={option.key}
                      className={classnames(
                        styles.option,
                        active && styles.optionActive
                      )}
                      onClick={() =>
                        onVariantsChange(
                          reconcileVariants(exerciseName, {
                            ...variants,
                            [group.key]: option.key
                          })
                        )
                      }
                    >
                      {active ? <Text className={styles.check}>✓</Text> : null}
                      <Text
                        className={classnames(
                          styles.optionText,
                          active && styles.optionTextActive
                        )}
                      >
                        {option.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}

          {locked.map((item) => (
            <View key={item.groupKey} className={styles.group}>
              <View className={styles.groupHead}>
                <Text className={styles.label}>{item.groupLabel}</Text>
                <Text className={styles.hint}>固定选项</Text>
              </View>
              <View className={styles.options}>
                <View className={classnames(styles.option, styles.optionLocked)}>
                  <Text
                    className={classnames(
                      styles.optionText,
                      styles.optionTextLocked
                    )}
                  >
                    {item.optionLabel}
                  </Text>
                </View>
              </View>
            </View>
          ))}

          {showNote ? (
            <View className={styles.noteBlock}>
              <Text className={styles.inputLabel}>备注 · 选填</Text>
              <Textarea
                className={styles.note}
                value={note}
                maxlength={60}
                autoHeight
                adjustPosition={false}
                placeholder="记一句自己的感受，例如：握窄一点更稳"
                placeholderStyle="color:#5f5f6c"
                onInput={(event) => onNoteChange?.(event.detail.value)}
              />
            </View>
          ) : null}

          <View className={styles.rememberTip}>
            下次再选这个动作时，会自动带出当前练法和器械名称，不用重复配置。
          </View>
        </ScrollView>

        <View className={styles.actions}>
          {removeText && onRemove ? (
            <Text className={styles.remove} onClick={onRemove}>
              {removeText}
            </Text>
          ) : (
            <View />
          )}
          <View className={styles.confirm} onClick={onConfirm}>
            <Text className={styles.confirmText}>{confirmText}</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

export default ExerciseActionConfig;
