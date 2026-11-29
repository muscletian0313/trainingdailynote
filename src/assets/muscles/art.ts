/**
 * 各肌群插图（压缩 jpg，随主包 assets/muscle-art 发布）。
 *
 * 早期版本内联 base64，会全部塞进 common.js 导致主包超 2MB；
 * 现在改成字符串路径，图片由 config copy 拷进产物。
 */
import type { MuscleGroup } from '@/types';

/** 手臂插图（肱二头肌 / 肱三头肌暂共用） */
const ARMS_ART = '/assets/muscle-art/arms.jpg';

/** 通用全身剪影（其它 / 全身共用） */
const BODY_ART = '/assets/muscle-art/body.jpg';

export const MUSCLE_ART: Record<MuscleGroup, string> = {
  chest: '/assets/muscle-art/chest.jpg',
  back: '/assets/muscle-art/back.jpg',
  legs: '/assets/muscle-art/legs.jpg',
  shoulders: '/assets/muscle-art/shoulders.jpg',
  biceps: ARMS_ART,
  triceps: ARMS_ART,
  core: '/assets/muscle-art/core.jpg',
  cardio: '/assets/muscle-art/cardio.jpg',
  other: BODY_ART,
  fullbody: BODY_ART
};
