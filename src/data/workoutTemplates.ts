import type {
  CardioFieldKey,
  CardioIntensity,
  ExerciseVariants,
  MuscleGroup,
  Plan,
  PlanExercise,
  PlanSet
} from '@/types';
import { DEFAULT_REST } from '@/constants';
import { uid } from '@/utils/id';
import { cloudFile } from '@/utils/cloudAsset';
import { muscleImageOf } from '@/utils/muscleImage';
import { FEATURED_DAY_TEMPLATES, FEATURED_PROGRAMS } from '@/data/featuredPrograms';

/**
 * 单组目标：重量 kg × 次数。
 * 计时动作（平板支撑这类）的次数位填「秒数」，渲染时由 workout.ts 自动换成秒。
 */
interface TemplateSet {
  weight: number;
  reps: number;
}

export interface TemplateExercise {
  exerciseId: string;
  /** 变式（上斜 / 对握 / 单手这类），不填就走动作默认值 */
  variants?: ExerciseVariants;
  sets: TemplateSet[];
  restSeconds?: number;
  /** 有氧目标时长；有值时训练页会按一条有氧记录预填 */
  targetDurationMin?: number;
  /** 有氧目标强度 */
  targetIntensity?: CardioIntensity;
  /** 跑步机速度 / 坡度、跳绳个数等器械目标 */
  cardioTarget?: Partial<Record<CardioFieldKey, number | string>>;
  /** 动作级提示，导入计划后会在训练页保留 */
  note?: string;
}

/** 热身激活里的一项：泡沫轴放松 / 动态拉伸 / 激活动作 */
export interface WarmupItem {
  name: string;
  /** 组次/时长描述，如「总计30-60秒 · 1组」 */
  desc: string;
  /** 缩略图文件名（位于主包 assets/warmup/），不含目录 */
  image: string;
}

/** 模版的热身激活区块 */
export interface TemplateWarmup {
  /** 目标部位，如「肩+手臂」 */
  region: string;
  /** 区块说明，如「每项先做1组，按顺序进行」 */
  intro: string;
  /** 底部提示，如「先泡沫轴，再动态热身；滚轴可按需跳过」 */
  footer: string;
  items: WarmupItem[];
}

/** 难度档位：首页卡片上用色块区分，新手也能一眼挑到合适的 */
export type TemplateLevel = 'beginner' | 'intermediate' | 'advanced';

export interface WorkoutTemplate {
  id: string;
  /** 同一套多日计划共用 programId，避免不同 3/4/5 分化互相混在一起 */
  programId?: string;
  name: string;
  /** 一句话卖点，放卡片副标题，比名字更抓人 */
  tagline: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles?: MuscleGroup[];
  exercises: TemplateExercise[];
  level: TemplateLevel;
  /** 预计时长（分钟），卡片上展示用 */
  durationMin: number;
  /** 分化类型：3 / 4 / 5。云端没填时按名字推断 */
  split?: 3 | 4 | 5;
  /** 详情页的热身激活区块 */
  warmup?: TemplateWarmup;
  /** 详情页的训练说明：递进逻辑、力竭规则这类不进数据结构的话 */
  notes?: string[];
  /** 本训练日结束后额外休息一天，用于 PHAT / 上下肢等不完全连续排期 */
  restAfter?: boolean;
}

/**
 * 模版所属的分化分组：
 * 三分化的推 / 拉 / 腿要显示在同一页，四分化、五分化各自成组，
 * 认不出来的自定义模版只跟自己做一组，避免把别的分化混进来。
 */
export function templateFamilyOf(template: WorkoutTemplate): string {
  if (template.programId) return `program:${template.programId}`;
  if (template.split) return `split-${template.split}`;
  if (['tpl-push-day', 'tpl-pull-day', 'tpl-leg-day'].includes(template.id)) {
    return 'split-3';
  }
  if (template.name.includes('四分化')) return 'split-4';
  if (template.name.includes('五分化')) return 'split-5';
  return `id:${template.id}`;
}

/**
 * 首批模版：凯圣王 × 谭成义 2026 版三分化。
 * 推 / 拉 / 腿各一套，新老派结合，核心是 RPE8 留余量、大重量不力竭、下肢重单侧。
 * 组次照原文，重量是「普通健身者」参考值，用户套用后可以自己改。
 */
const BASE_WORKOUT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl-push-day',
    name: '推日 · 胸肩三头',
    tagline: '卧推打底，RPE8 留两次余量',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders', 'triceps'],
    level: 'intermediate',
    durationMin: 65,
    warmup: {
      region: '肩+手臂',
      intro: '每项先做1组，按顺序进行',
      footer: '先泡沫轴，再动态热身；滚轴可按需跳过',
      items: [
        { name: '中上背滚动', desc: '总计30-60秒 · 1组', image: 'foam-roll-upper-back.jpg' },
        { name: '肱三头肌滚动', desc: '每侧30-60秒 · 1组', image: 'foam-roll-triceps.jpg' },
        { name: '弹力带水平拉开', desc: '10-15次 · 1组', image: 'band-pull-apart.jpg' },
        { name: '弹力带前后绕环', desc: '8-12次 · 1组', image: 'band-dislocate.jpg' },
        { name: '凳上跪姿肘屈伸', desc: '6-10次 · 1组', image: 'kneeling-triceps-extension.jpg' },
        { name: '俯卧Y字抬臂', desc: '8-12次 · 1组', image: 'prone-y-raise.jpg' }
      ]
    },
    notes: [
      '主项卧推按 12 / 10 / 8 次起步，全程 RPE8，留 2 次余量，不力竭',
      '卧推递进：先把 10 次那组降到 8 次，再把 12 次降到 8 次，凑满 3 个 8 次后加到 4 个 8 次',
      '之后再降次数加重量：2×6 → 3×6 → 4×6 → 2×5 → 3×5 → 4×5，始终 RPE8',
      '双杠做不动先用凳子跪撑的退阶版本；侧平举末组可以力竭'
    ],
    exercises: [
      // 主项：12 / 10 / 8 次，全程 RPE8，不做到力竭
      {
        exerciseId: 'ex-001',
        variants: { angle: 'flat' },
        sets: [
          { weight: 30, reps: 12 },
          { weight: 30, reps: 10 },
          { weight: 30, reps: 8 }
        ],
        restSeconds: 120
      },
      {
        exerciseId: 'ex-004',
        variants: { angle: 'incline' },
        sets: [
          { weight: 10, reps: 12 },
          { weight: 10, reps: 12 },
          { weight: 10, reps: 12 },
          { weight: 10, reps: 12 }
        ],
        restSeconds: 90
      },
      {
        exerciseId: 'ex-006',
        variants: { load: 'body' },
        sets: [
          { weight: 0, reps: 12 },
          { weight: 0, reps: 12 },
          { weight: 0, reps: 12 },
          { weight: 0, reps: 12 }
        ],
        restSeconds: 90
      },
      {
        exerciseId: 'ex-047',
        variants: { barType: 'ez' },
        sets: [
          { weight: 10, reps: 15 },
          { weight: 10, reps: 15 },
          { weight: 10, reps: 15 },
          { weight: 10, reps: 15 }
        ],
        restSeconds: 75
      },
      // 原文是「10 次 - 间歇 5 秒 - 10 次」，记成一组 20 次
      {
        exerciseId: 'ex-036',
        sets: [
          { weight: 4, reps: 20 },
          { weight: 4, reps: 20 },
          { weight: 4, reps: 20 }
        ],
        restSeconds: 45
      }
    ]
  },
  {
    id: 'tpl-pull-day',
    name: '拉日 · 背和二头',
    tagline: '单手拉划，把背阔撑开',
    primaryMuscle: 'back',
    secondaryMuscles: ['biceps', 'shoulders'],
    level: 'intermediate',
    durationMin: 65,
    warmup: {
      region: '背+二头',
      intro: '每项先做1组，按顺序进行',
      footer: '先泡沫轴，再动态热身；滚轴可按需跳过',
      items: [
        { name: '中上背滚动', desc: '总计30-60秒 · 1组', image: 'foam-roll-upper-back.jpg' },
        { name: '背阔肌滚动', desc: '每侧30-60秒 · 1组', image: 'foam-roll-lats.jpg' },
        { name: '弹力带水平拉开', desc: '10-15次 · 1组', image: 'band-pull-apart.jpg' },
        { name: '猫驼式', desc: '8-12次 · 1组', image: 'cat-cow.jpg' },
        { name: '直臂下压', desc: '10-12次 · 1组', image: 'straight-arm-pulldown.jpg' },
        { name: '俯卧Y字抬臂', desc: '8-12次 · 1组', image: 'prone-y-raise.jpg' }
      ]
    },
    notes: [
      '前三个动作：前几组不做力竭，最后一组力竭后再补 5 次',
      '动作质量优先，质量稳了再加重量，别甩腰借力',
      '开肘划船拉到上腹，专练中下斜方，改善肩胛后缩和肩不适'
    ],
    exercises: [
      // 前三组 12 次非力竭，末组 10 次力竭再补 5 次
      {
        exerciseId: 'ex-012',
        variants: { armMode: 'single' },
        sets: [
          { weight: 30, reps: 12 },
          { weight: 30, reps: 12 },
          { weight: 30, reps: 12 },
          { weight: 30, reps: 15 }
        ],
        restSeconds: 90
      },
      {
        exerciseId: 'ex-011',
        variants: { grip: 'neutral' },
        sets: [
          { weight: 40, reps: 12 },
          { weight: 40, reps: 12 },
          { weight: 40, reps: 10 },
          { weight: 40, reps: 8 }
        ],
        restSeconds: 90
      },
      {
        exerciseId: 'ex-013',
        variants: { armMode: 'single' },
        sets: [
          { weight: 40, reps: 10 },
          { weight: 40, reps: 10 },
          { weight: 40, reps: 10 },
          { weight: 40, reps: 15 }
        ],
        restSeconds: 90
      },
      // 坐姿开肘划船：拉到上腹，练中下斜方，不甩腰
      {
        exerciseId: 'ex-014',
        variants: { pullHeight: 'high' },
        sets: [
          { weight: 35, reps: 12 },
          { weight: 35, reps: 12 },
          { weight: 35, reps: 12 }
        ],
        restSeconds: 75
      },
      {
        exerciseId: 'ex-042',
        variants: { stance: 'seated', gripCurl: 'under' },
        sets: [
          { weight: 15, reps: 12 },
          { weight: 15, reps: 12 },
          { weight: 15, reps: 12 }
        ],
        restSeconds: 60
      }
    ]
  },
  {
    id: 'tpl-leg-day',
    name: '腿日 · 后侧链',
    tagline: '单腿练髋，几乎不力竭',
    primaryMuscle: 'legs',
    level: 'beginner',
    durationMin: 55,
    warmup: {
      region: '臀腿',
      intro: '每项先做1组，按顺序进行',
      footer: '先泡沫轴，再动态热身；滚轴可按需跳过',
      items: [
        { name: '股四头肌滚动', desc: '每侧30-60秒 · 1组', image: 'foam-roll-quads.jpg' },
        { name: '腘绳肌滚动', desc: '每侧30-60秒 · 1组', image: 'foam-roll-hamstrings.jpg' },
        { name: '臀桥', desc: '12-15次 · 1组', image: 'glute-bridge.jpg' },
        { name: '徒手深蹲', desc: '10-12次 · 1组', image: 'squat-start.jpg' },
        { name: '弓步走', desc: '每侧8-10次 · 1组', image: 'db-lunge-start.jpg' },
        { name: '小腿提踵', desc: '15-20次 · 1组', image: 'standing-calf-raise-start.jpg' }
      ]
    },
    notes: [
      '这一整天几乎不做力竭，强度偏低，重点是髋关节稳定和骨盆刚性',
      '动作幅度和稳定优先，宁可减重量也不塌腰、不弓背',
      '单腿动作先扶住固定物找平衡，稳了再徒手做'
    ],
    exercises: [
      {
        exerciseId: 'ex-066',
        sets: [
          { weight: 8, reps: 10 },
          { weight: 8, reps: 10 },
          { weight: 8, reps: 10 }
        ],
        restSeconds: 75
      },
      {
        exerciseId: 'ex-023',
        variants: { equip: 'dumbbell', leanSimple: 'neutral' },
        sets: [
          { weight: 8, reps: 10 },
          { weight: 8, reps: 10 },
          { weight: 8, reps: 10 }
        ],
        restSeconds: 90
      },
      {
        exerciseId: 'ex-067',
        sets: [
          { weight: 30, reps: 8 },
          { weight: 30, reps: 8 },
          { weight: 30, reps: 8 }
        ],
        restSeconds: 120
      },
      {
        exerciseId: 'ex-029',
        sets: [
          { weight: 40, reps: 10 },
          { weight: 40, reps: 10 },
          { weight: 40, reps: 10 }
        ],
        restSeconds: 120
      },
      {
        exerciseId: 'ex-068',
        sets: [
          { weight: 0, reps: 15 },
          { weight: 0, reps: 15 },
          { weight: 0, reps: 15 }
        ],
        restSeconds: 60
      }
    ]
  },
  {
    id: 'tpl-shoulder-day',
    name: '四分化 · 肩日',
    tagline: '推举打底，三角肌三束全练到',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['triceps'],
    level: 'intermediate',
    durationMin: 55,
    warmup: {
      region: '肩+上背',
      intro: '每项先做1组，按顺序进行',
      footer: '先泡沫轴，再动态热身；滚轴可按需跳过',
      items: [
        { name: '中上背滚动', desc: '总计30-60秒 · 1组', image: 'foam-roll-upper-back.jpg' },
        { name: '弹力带水平拉开', desc: '10-15次 · 1组', image: 'band-pull-apart.jpg' },
        { name: '弹力带前后绕环', desc: '8-12次 · 1组', image: 'band-dislocate.jpg' },
        { name: '猫驼式', desc: '8-12次 · 1组', image: 'cat-cow.jpg' },
        { name: '直臂下压', desc: '10-12次 · 1组', image: 'straight-arm-pulldown.jpg' },
        { name: '俯卧Y字抬臂', desc: '8-12次 · 1组', image: 'prone-y-raise.jpg' }
      ]
    },
    notes: [
      '推举类按 RPE8 留 2 次余量，不借力顶腰，核心收紧',
      '侧平举和俯身飞鸟用中小重量，末组可以力竭，追求收缩感',
      '面拉拉到鼻尖，肩胛后缩，重点是后束和中下斜方',
      '推肩手腕保持中立，杠铃下落至下巴上方即可，别砸锁骨'
    ],
    exercises: [
      {
        exerciseId: 'ex-031',
        sets: [
          { weight: 30, reps: 12 },
          { weight: 30, reps: 10 },
          { weight: 30, reps: 8 }
        ],
        restSeconds: 120
      },
      {
        exerciseId: 'ex-033',
        sets: [
          { weight: 10, reps: 12 },
          { weight: 10, reps: 12 },
          { weight: 10, reps: 12 },
          { weight: 10, reps: 12 }
        ],
        restSeconds: 90
      },
      {
        exerciseId: 'ex-036',
        sets: [
          { weight: 6, reps: 15 },
          { weight: 6, reps: 15 },
          { weight: 6, reps: 15 },
          { weight: 6, reps: 15 }
        ],
        restSeconds: 60
      },
      {
        exerciseId: 'ex-039',
        sets: [
          { weight: 15, reps: 15 },
          { weight: 15, reps: 15 },
          { weight: 15, reps: 15 }
        ],
        restSeconds: 60
      },
      {
        exerciseId: 'ex-037',
        sets: [
          { weight: 4, reps: 15 },
          { weight: 4, reps: 15 },
          { weight: 4, reps: 15 }
        ],
        restSeconds: 45
      }
    ]
  }
];

export { FEATURED_PROGRAMS };

export const WORKOUT_TEMPLATES: WorkoutTemplate[] = [
  ...BASE_WORKOUT_TEMPLATES,
  ...FEATURED_DAY_TEMPLATES
];

/** 难度文案 */
export const TEMPLATE_LEVEL_LABELS: Record<TemplateLevel, string> = {
  beginner: '新手',
  intermediate: '进阶',
  advanced: '大神'
};

/** 难度对应的主题色（和肌群色区分开，用冷暖色表示强度） */
export const TEMPLATE_LEVEL_COLORS: Record<TemplateLevel, string> = {
  beginner: '#34d399',
  intermediate: '#fbbf24',
  advanced: '#f43f5e'
};

/** 模版 → 可保存的计划：重新生成所有 id，避免和用户已有计划撞 */
export function templateToPlan(template: WorkoutTemplate): Plan {
  const now = Date.now();
  const exercises: PlanExercise[] = template.exercises.map((item) => ({
    key: uid('pe'),
    exerciseId: item.exerciseId,
    variants: item.variants,
    restSeconds: item.restSeconds ?? DEFAULT_REST,
    targetDurationMin: item.targetDurationMin,
    targetIntensity: item.targetIntensity,
    cardioTarget: item.cardioTarget,
    note: item.note,
    sets: item.sets.map<PlanSet>((set) => ({
      id: uid('ps'),
      weight: set.weight,
      reps: set.reps
    }))
  }));

  return {
    id: uid('plan'),
    name: template.name,
    startDate: new Date().toISOString().slice(0, 10),
    primaryMuscle: template.primaryMuscle,
    secondaryMuscles: template.secondaryMuscles,
    exercises,
    createdAt: now,
    updatedAt: now
  };
}

/** 模版总组数（卡片上展示用） */
export function templateTotalSets(template: WorkoutTemplate): number {
  return template.exercises.reduce((sum, item) => sum + item.sets.length, 0);
}

/**
 * 模版头图：熔岩火光里的训练剪影，暗色画面方便压白色标题。
 * 按模版 id 取图；云端新增的模版没配图时，回落到主训部位的实拍图。
 */
const TEMPLATE_ART: Record<string, string> = {
  'tpl-push-day': cloudFile('muscle/tpl-push.jpg'),
  'tpl-pull-day': cloudFile('muscle/tpl-pull.jpg'),
  'tpl-leg-day': cloudFile('muscle/tpl-leg.jpg')
};

export function templateArtOf(template: WorkoutTemplate): string | undefined {
  return TEMPLATE_ART[template.id] ?? muscleImageOf(template.primaryMuscle);
}

/** 热身项缩略图：随 template 分包发布的本地资源，离线可用 */
export function warmupImageOf(file: string): string {
  return '/subpackages/template/assets/warmup/' + file;
}
