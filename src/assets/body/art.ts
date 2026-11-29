import type { Gender } from '@/types';

/**
 * 体重 & 维度页的背景剪影（男女两套）。
 * 压缩 jpg 随主包 assets/body-art 发布，不再内联 base64。
 */
const MALE_ART = '/assets/body-art/male.jpg';
const FEMALE_ART = '/assets/body-art/female.jpg';

export const BODY_ART: Record<Gender, string> = {
  male: MALE_ART,
  female: FEMALE_ART
};
