import type { CardioIntensity, MuscleGroup } from '@/types';
import type {
  TemplateExercise,
  TemplateLevel,
  WorkoutTemplate
} from '@/data/workoutTemplates';

export interface WorkoutProgram {
  id: string;
  name: string;
  tagline: string;
  level: TemplateLevel;
  splitLabel: string;
  audience: string;
  guide: string[];
  source: string;
  /** 首页封面取这套计划的第一个训练日 */
  leadId: string;
  dayIds: string[];
}

interface DaySeed {
  id: string;
  name: string;
  tagline: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles?: MuscleGroup[];
  level: TemplateLevel;
  durationMin: number;
  notes: string[];
  restAfter?: boolean;
  exercises: TemplateExercise[];
}

const set = (weight: number, reps: number) => ({ weight, reps });

const ex = (
  exerciseId: string,
  pairs: Array<[number, number]>,
  restSeconds = 90
): TemplateExercise => ({
  exerciseId,
  restSeconds,
  sets: pairs.map(([weight, reps]) => set(weight, reps))
});

const same = (
  exerciseId: string,
  weight: number,
  count: number,
  reps: number,
  restSeconds = 90
): TemplateExercise =>
  ex(
    exerciseId,
    Array.from({ length: count }, () => [weight, reps] as [number, number]),
    restSeconds
  );

const cardio = (
  exerciseId: string,
  minutes: number,
  intensity: CardioIntensity = 'moderate'
): TemplateExercise => ({
  exerciseId,
  sets: [],
  targetDurationMin: minutes,
  targetIntensity: intensity,
  restSeconds: 0
});

function buildDays(programId: string, seeds: DaySeed[]): WorkoutTemplate[] {
  return seeds.map((day) => ({
    id: day.id,
    programId,
    name: day.name,
    tagline: day.tagline,
    primaryMuscle: day.primaryMuscle,
    secondaryMuscles: day.secondaryMuscles,
    level: day.level,
    durationMin: day.durationMin,
    exercises: day.exercises,
    notes: day.notes,
    restAfter: day.restAfter
  }));
}

/**
 * 居家跟练里用到的自重动作统一使用本体动作库 ID。
 * 不贴博主照片，也不暗示这是博主官方授权课程。
 */
const HOME_CARDIO = 'ex-069';
const BODY_SQUAT = 'ex-070';
const GLUTE_BRIDGE = 'ex-071';
const KNEEL_PUSHUP = 'ex-072';
const BIRD_DOG = 'ex-073';
const DEAD_BUG = 'ex-074';
const SIDE_LUNGE = 'ex-075';
const REVERSE_CRUNCH = 'ex-076';

const liuGenghongDays = buildDays('program-douyin-liu-genghong', [
  {
    id: 'liu-joy-cardio',
    name: 'DAY 1 · 活力有氧',
    tagline: '音乐跟练先把心率拉起来，再补臀腿和核心',
    primaryMuscle: 'cardio',
    secondaryMuscles: ['legs', 'core'],
    level: 'beginner',
    durationMin: 45,
    notes: [
      '先做 5 分钟关节活动和原地快走，再进入正式跟练',
      '有氧段以能说短句、但不能连续聊天为适中强度',
      '膝关节不舒服时把跳跃改成原地踏步或侧点步'
    ],
    exercises: [
      cardio(HOME_CARDIO, 30, 'moderate'),
      same(BODY_SQUAT, 0, 3, 15, 45),
      same(GLUTE_BRIDGE, 0, 3, 20, 45),
      same(SIDE_LUNGE, 0, 3, 12, 45),
      same('ex-053', 0, 3, 40, 45)
    ]
  },
  {
    id: 'liu-joy-lower',
    name: 'DAY 2 · 臀腿燃动',
    tagline: '低冲击下肢循环，跟上节奏也要稳住膝盖',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core', 'cardio'],
    level: 'beginner',
    durationMin: 40,
    notes: [
      '徒手深蹲下到大腿接近平行即可，起身时脚掌均匀发力',
      '侧弓步左右各做一次算一组，身体保持竖直',
      '完成下肢后做 10 分钟舒缓有氧，不要立刻停下'
    ],
    exercises: [
      same(BODY_SQUAT, 0, 4, 18, 45),
      same(SIDE_LUNGE, 0, 4, 12, 45),
      same(GLUTE_BRIDGE, 0, 4, 20, 45),
      same('ex-030', 0, 3, 20, 40),
      cardio(HOME_CARDIO, 10, 'easy')
    ]
  },
  {
    id: 'liu-joy-core',
    name: 'DAY 3 · 核心收尾',
    tagline: '短时高效核心，练完用慢走把呼吸降下来',
    primaryMuscle: 'core',
    secondaryMuscles: ['fullbody', 'cardio'],
    level: 'beginner',
    durationMin: 38,
    restAfter: true,
    notes: [
      '核心动作保持呼气发力，腰部不要离地或过度塌陷',
      '平板支撑撑不住时先跪姿，保持身体一条直线',
      '最后 15 分钟有氧用于燃脂和恢复，不必追求速度'
    ],
    exercises: [
      cardio(HOME_CARDIO, 15, 'moderate'),
      same(DEAD_BUG, 0, 3, 12, 40),
      same(BIRD_DOG, 0, 3, 10, 40),
      same(REVERSE_CRUNCH, 0, 3, 15, 40),
      same('ex-053', 0, 3, 45, 40),
      same('ex-054', 0, 2, 30, 30)
    ]
  }
]);

const pamelaDays = buildDays('program-douyin-pamela', [
  {
    id: 'pamela-full-body',
    name: 'DAY 1 · 新手全身',
    tagline: '深蹲、俯卧撑和臀桥打底，不追速度',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['legs', 'chest', 'core'],
    level: 'beginner',
    durationMin: 42,
    notes: [
      '动作间只做短暂调整，每个动作保留约 2 次余力',
      '跪姿俯卧撑先保证肩胛稳定，再逐步增加次数',
      '整套完成后再补 8 分钟低强度有氧作为收尾'
    ],
    exercises: [
      same(BODY_SQUAT, 0, 4, 15, 45),
      same(KNEEL_PUSHUP, 0, 4, 8, 60),
      same(SIDE_LUNGE, 0, 3, 12, 45),
      same(GLUTE_BRIDGE, 0, 4, 20, 45),
      same('ex-053', 0, 3, 40, 40),
      cardio(HOME_CARDIO, 8, 'easy')
    ]
  },
  {
    id: 'pamela-core',
    name: 'DAY 2 · 腹部核心',
    tagline: '死虫、反向卷腹和侧平板，重点练控制',
    primaryMuscle: 'core',
    secondaryMuscles: ['fullbody'],
    level: 'beginner',
    durationMin: 32,
    notes: [
      '每个动作慢下慢起，腹部持续收紧，不要憋气',
      '死虫式对侧手脚伸直时，腰部保持贴地',
      '侧平板左右各完成一组，弱侧先做并记录次数'
    ],
    exercises: [
      same(DEAD_BUG, 0, 4, 12, 40),
      same(REVERSE_CRUNCH, 0, 4, 15, 40),
      same(BIRD_DOG, 0, 3, 10, 40),
      same('ex-053', 0, 3, 45, 40),
      same('ex-054', 0, 2, 30, 30)
    ]
  },
  {
    id: 'pamela-glutes',
    name: 'DAY 3 · 臀腿塑形',
    tagline: '臀桥、侧弓步和轻哑铃箭步，练臀腿线条',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'beginner',
    durationMin: 40,
    notes: [
      '臀桥在顶点夹臀停一秒，避免用腰代偿',
      '箭步蹲使用轻哑铃或徒手，前脚跟发力站起',
      '左右腿次数保持一致，弱侧不额外加跳'
    ],
    exercises: [
      same(GLUTE_BRIDGE, 0, 4, 22, 45),
      same(BODY_SQUAT, 0, 4, 16, 45),
      ex('ex-022', [[4, 10], [4, 10], [4, 10]], 60),
      same(SIDE_LUNGE, 0, 3, 14, 45),
      same('ex-030', 0, 3, 20, 40)
    ]
  },
  {
    id: 'pamela-upper-cardio',
    name: 'DAY 4 · 上肢 + 有氧',
    tagline: '轻哑铃上肢加稳态有氧，完成一周闭环',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['chest', 'back', 'cardio'],
    level: 'beginner',
    durationMin: 45,
    restAfter: true,
    notes: [
      '推举和划船使用可控重量，肩颈始终保持放松',
      '上肢结束后做 20 分钟快走或低冲击跟练',
      '如果当天状态差，有氧减到 12 分钟也算完成'
    ],
    exercises: [
      ex('ex-004', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-033', [[4, 10], [4, 10], [4, 10]], 60),
      ex('ex-016', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-041', [[4, 12], [4, 12], [4, 12]], 45),
      cardio(HOME_CARDIO, 20, 'moderate')
    ]
  }
]);

const zoeyDays = buildDays('program-douyin-zoey', [
  {
    id: 'zoey-posture-back',
    name: 'DAY 1 · 肩背体态',
    tagline: '打开胸椎、激活后束，改善圆肩和含胸',
    primaryMuscle: 'back',
    secondaryMuscles: ['shoulders', 'core'],
    level: 'beginner',
    durationMin: 36,
    notes: [
      '面拉和下拉先做轻重量，动作末端停一秒',
      '鸟狗式伸展时骨盆保持水平，不要为了抬高而扭转',
      '肩颈酸痛时减少耸肩和大幅后仰'
    ],
    exercises: [
      same('ex-039', 8, 3, 15, 45),
      same('ex-011', 15, 3, 12, 60),
      same(BIRD_DOG, 0, 3, 10, 40),
      same('ex-037', 3, 3, 15, 45),
      same(DEAD_BUG, 0, 3, 12, 40)
    ]
  },
  {
    id: 'zoey-core',
    name: 'DAY 2 · 核心稳定',
    tagline: '腹部和骨盆控制，照顾久坐后的腰腹',
    primaryMuscle: 'core',
    secondaryMuscles: ['fullbody'],
    level: 'beginner',
    durationMin: 30,
    notes: [
      '先做猫牛式和死虫式找呼吸，再开始正式组',
      '反向卷腹用腹部卷起骨盆，不要甩腿',
      '平板支撑宁短勿塌腰，每组结束重新调整'
    ],
    exercises: [
      same(DEAD_BUG, 0, 4, 12, 40),
      same(REVERSE_CRUNCH, 0, 4, 15, 40),
      same(BIRD_DOG, 0, 3, 10, 40),
      same('ex-053', 0, 3, 40, 40),
      same('ex-054', 0, 2, 30, 30)
    ]
  },
  {
    id: 'zoey-glutes',
    name: 'DAY 3 · 臀腿唤醒',
    tagline: '臀桥、侧弓步和轻器械，照顾臀中肌',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'beginner',
    durationMin: 38,
    notes: [
      '臀桥在顶端夹臀，放下时不要让腰先塌',
      '侧弓步时膝盖跟脚尖同向，身体可略前倾',
      '髋外展器械用轻重量，感受臀侧发力'
    ],
    exercises: [
      same(GLUTE_BRIDGE, 0, 4, 20, 45),
      same(SIDE_LUNGE, 0, 4, 12, 45),
      same(BODY_SQUAT, 0, 4, 15, 45),
      same('ex-026', 15, 3, 15, 40),
      same('ex-030', 0, 3, 20, 35)
    ]
  },
  {
    id: 'zoey-full-body',
    name: 'DAY 4 · 全身燃脂',
    tagline: '低冲击全身循环，腿和心肺一起完成',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['legs', 'core', 'cardio'],
    level: 'beginner',
    durationMin: 42,
    restAfter: true,
    notes: [
      '每个力量动作间休息 45 秒，循环三轮后休息 2 分钟',
      '有氧段以鼻吸口呼、还能保持动作质量为标准',
      '最后 5 分钟做小腿和髋部放松，第二天不硬撑'
    ],
    exercises: [
      same(BODY_SQUAT, 0, 3, 15, 40),
      same(KNEEL_PUSHUP, 0, 3, 8, 45),
      same(GLUTE_BRIDGE, 0, 3, 18, 40),
      same(DEAD_BUG, 0, 3, 10, 40),
      cardio(HOME_CARDIO, 15, 'moderate')
    ]
  }
]);

const hanDays = buildDays('program-douyin-han-xiaosi', [
  {
    id: 'han-standing-cardio',
    name: 'DAY 1 · 站立有氧',
    tagline: '无跑跳、无深蹲，先把心率稳稳拉起来',
    primaryMuscle: 'cardio',
    secondaryMuscles: ['core', 'legs'],
    level: 'beginner',
    durationMin: 36,
    notes: [
      '全程保持站立，膝盖不舒服时把侧点步改小',
      '手臂动作要跟随呼吸，不要耸肩憋气',
      '先做 3 分钟原地踏步热身，再进入正式跟练'
    ],
    exercises: [
      cardio(HOME_CARDIO, 30, 'moderate'),
      same(SIDE_LUNGE, 0, 3, 12, 40),
      same(BIRD_DOG, 0, 3, 10, 40),
      same('ex-053', 0, 2, 30, 35)
    ]
  },
  {
    id: 'han-waist-core',
    name: 'DAY 2 · 瘦腰腹核心',
    tagline: '用死虫、反向卷腹和侧平板练腹部控制',
    primaryMuscle: 'core',
    secondaryMuscles: ['fullbody'],
    level: 'beginner',
    durationMin: 28,
    notes: [
      '动作幅度不必追求大，先保证腰部不代偿',
      '侧平板左右各做一组，弱侧可减少 5 秒',
      '腹部训练结束后站立走动 2 分钟再坐下'
    ],
    exercises: [
      same(DEAD_BUG, 0, 4, 12, 35),
      same(REVERSE_CRUNCH, 0, 4, 15, 35),
      same('ex-053', 0, 3, 40, 35),
      same('ex-054', 0, 2, 20, 30)
    ]
  },
  {
    id: 'han-low-impact-lower',
    name: 'DAY 3 · 低冲击臀腿',
    tagline: '站立小腿、侧弓步和臀桥，减少膝腰压力',
    primaryMuscle: 'legs',
    secondaryMuscles: ['cardio', 'core'],
    level: 'beginner',
    durationMin: 34,
    notes: [
      '徒手深蹲幅度以脚跟不离地为限，起身不要弹震',
      '侧弓步左右交替，先把重心坐稳再推回',
      '小腿酸胀时用前脚掌轻踩台阶做提踵'
    ],
    exercises: [
      same(SIDE_LUNGE, 0, 4, 12, 40),
      same(BODY_SQUAT, 0, 4, 15, 40),
      same(GLUTE_BRIDGE, 0, 4, 18, 40),
      same('ex-030', 0, 3, 18, 30),
      cardio(HOME_CARDIO, 8, 'easy')
    ]
  },
  {
    id: 'han-standing-full',
    name: 'DAY 4 · 站立全身',
    tagline: '站姿有氧 + 轻哑铃，完成四天循环',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['cardio', 'shoulders', 'core'],
    level: 'beginner',
    durationMin: 40,
    restAfter: true,
    notes: [
      '轻哑铃动作保持核心收紧，腰不要随重量摆动',
      '有氧时以动作稳定为先，累了就原地踏步恢复',
      '训练后补水，站立拉伸大腿前侧和小腿'
    ],
    exercises: [
      cardio(HOME_CARDIO, 20, 'moderate'),
      ex('ex-033', [[3, 12], [3, 12], [3, 12]], 45),
      ex('ex-016', [[4, 12], [4, 12], [4, 12]], 45),
      same(SIDE_LUNGE, 0, 3, 12, 40),
      same(DEAD_BUG, 0, 3, 10, 35)
    ]
  }
]);

const chenNuanyangDays = buildDays('program-douyin-chen-nuanyang', [
  {
    id: 'chen-glutes-hamstrings',
    name: 'DAY 1 · 臀腿线条',
    tagline: '臀桥、腘绳肌和髋外展，兼顾饱满与稳定',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'beginner',
    durationMin: 48,
    notes: [
      '罗马尼亚硬拉先学屈髋，不要为了重量弓背',
      '髋外展在末端停一秒，回放速度保持可控',
      '两侧动作先做弱侧，次数保持一致'
    ],
    exercises: [
      same(GLUTE_BRIDGE, 0, 4, 20, 45),
      same('ex-029', 20, 4, 10, 75),
      same('ex-026', 15, 4, 15, 45),
      same('ex-023', 4, 3, 10, 60),
      same('ex-030', 12, 4, 18, 40)
    ]
  },
  {
    id: 'chen-shoulder-back',
    name: 'DAY 2 · 肩背塑形',
    tagline: '下拉、面拉和侧平举，改善上半身线条',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['back', 'triceps'],
    level: 'beginner',
    durationMin: 45,
    notes: [
      '下拉时肘部向下向后走，不要把胸口抬得过高',
      '侧平举用轻重量，小指略高，不耸肩',
      '面拉末端让手肘高于手腕，感受肩后束'
    ],
    exercises: [
      same('ex-011', 20, 4, 12, 60),
      same('ex-039', 5, 3, 15, 45),
      same('ex-036', 3, 4, 15, 40),
      same('ex-033', 5, 3, 10, 55),
      same('ex-044', 8, 3, 12, 45)
    ]
  },
  {
    id: 'chen-core-cardio',
    name: 'DAY 3 · 核心有氧',
    tagline: '低冲击有氧配合核心，练完不累垮',
    primaryMuscle: 'core',
    secondaryMuscles: ['cardio', 'fullbody'],
    level: 'beginner',
    durationMin: 36,
    notes: [
      '先做 5 分钟热身，再进入 20 分钟稳态有氧',
      '核心动作保持连续呼吸，平板支撑不追求极限',
      '有氧后不要再加高强度跳跃，给下肢恢复'
    ],
    exercises: [
      cardio(HOME_CARDIO, 20, 'moderate'),
      same(DEAD_BUG, 0, 3, 12, 40),
      same(REVERSE_CRUNCH, 0, 3, 15, 40),
      same('ex-053', 0, 3, 40, 35),
      same('ex-054', 0, 2, 25, 30)
    ]
  },
  {
    id: 'chen-full-body',
    name: 'DAY 4 · 女性全身力量',
    tagline: '轻哑铃推拉蹲，建立稳定发力和训练节奏',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['legs', 'chest', 'back'],
    level: 'beginner',
    durationMin: 48,
    restAfter: true,
    notes: [
      '每个复合动作保留 2 次余力，动作质量优先',
      '哑铃重量以最后一组仍能稳定完成为标准',
      '整套结束后步行 5 分钟，再做髋屈肌拉伸'
    ],
    exercises: [
      ex('ex-022', [[4, 10], [4, 10], [4, 10]], 60),
      ex('ex-004', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-016', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-033', [[4, 10], [4, 10], [4, 10]], 50),
      same(GLUTE_BRIDGE, 0, 3, 20, 40)
    ]
  }
]);

const jiuDays = buildDays('program-douyin-jiu-ge', [
  {
    id: 'jiu-dumbbell-lower',
    name: 'DAY 1 · 哑铃下肢',
    tagline: '一对哑铃练腿和臀，先站稳再加重量',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'beginner',
    durationMin: 45,
    notes: [
      '哑铃深蹲先用 4–8kg，膝盖顺脚尖方向',
      '保加利亚蹲可先扶墙，左右各做 8–10 次',
      '罗马尼亚硬拉保持背部平直，感到腿后侧拉伸即可'
    ],
    exercises: [
      ex('ex-018', [[8, 10], [8, 10], [8, 10], [8, 10]], 75),
      ex('ex-023', [[4, 8], [4, 8], [4, 8]], 60),
      ex('ex-029', [[8, 10], [8, 10], [8, 10]], 75),
      same(GLUTE_BRIDGE, 0, 3, 18, 40),
      ex('ex-030', [[8, 15], [8, 15], [8, 15]], 40)
    ]
  },
  {
    id: 'jiu-dumbbell-push',
    name: 'DAY 2 · 哑铃推日',
    tagline: '胸肩三头一次练完，家里也能做完整推日',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders', 'triceps'],
    level: 'beginner',
    durationMin: 42,
    notes: [
      '哑铃卧推先在地面完成，肘部不要低于身体太多',
      '推举时肋骨不要向前翻，核心保持收紧',
      '侧平举只抬到肩高，避免耸肩借力'
    ],
    exercises: [
      ex('ex-004', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-033', [[4, 10], [4, 10], [4, 10]], 55),
      ex('ex-036', [[3, 15], [3, 15], [3, 15]], 40),
      ex('ex-045', [[4, 12], [4, 12], [4, 12]], 45),
      same(KNEEL_PUSHUP, 0, 3, 10, 45)
    ]
  },
  {
    id: 'jiu-dumbbell-pull',
    name: 'DAY 3 · 哑铃拉日',
    tagline: '单臂划船、弯举和反向飞鸟，补全背部',
    primaryMuscle: 'back',
    secondaryMuscles: ['biceps', 'shoulders'],
    level: 'beginner',
    durationMin: 42,
    notes: [
      '单臂划船一手撑凳，背保持水平',
      '哑铃拉到腰侧，不要转头或扭腰借力',
      '反向飞鸟用轻重量，肩胛骨向后收'
    ],
    exercises: [
      ex('ex-016', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-037', [[3, 15], [3, 15], [3, 15]], 40),
      ex('ex-041', [[4, 12], [4, 12], [4, 12]], 45),
      ex('ex-042', [[4, 12], [4, 12], [4, 12]], 45),
      same(DEAD_BUG, 0, 3, 10, 35)
    ]
  },
  {
    id: 'jiu-dumbbell-full',
    name: 'DAY 4 · 哑铃全身',
    tagline: '五个复合动作循环，时间紧也练得完整',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['legs', 'chest', 'back'],
    level: 'beginner',
    durationMin: 45,
    restAfter: true,
    notes: [
      '五个动作按顺序完成 3 轮，动作间调整 30–45 秒',
      '重量以第 2 轮仍能保持稳定为标准，第 3 轮可略降',
      '没有凳时可把保加利亚蹲改成箭步蹲或徒手深蹲'
    ],
    exercises: [
      ex('ex-018', [[8, 10], [8, 10], [8, 10]], 60),
      ex('ex-004', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-016', [[6, 10], [6, 10], [6, 10]], 60),
      ex('ex-033', [[4, 10], [4, 10], [4, 10]], 50),
      same(GLUTE_BRIDGE, 0, 3, 20, 40)
    ]
  }
]);

const jingjingDays = buildDays('program-douyin-jingjing', [
  {
    id: 'jingjing-shoulder-back',
    name: 'DAY 1 · 肩背力量',
    tagline: '肩背组合练出挺拔感，先稳定再追重量',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['back', 'biceps', 'triceps'],
    level: 'intermediate',
    durationMin: 50,
    notes: [
      '推举和下拉保持躯干稳定，不要用腰甩重量',
      '侧平举与面拉放在中后段，重量宁轻勿重',
      '肩关节不适时取消过顶推举，改为器械推肩'
    ],
    exercises: [
      same('ex-033', 6, 4, 10, 60),
      same('ex-011', 22, 4, 10, 60),
      same('ex-036', 4, 4, 15, 40),
      same('ex-039', 8, 3, 15, 45),
      same('ex-041', 5, 3, 12, 45)
    ]
  },
  {
    id: 'jingjing-glutes-legs',
    name: 'DAY 2 · 臀腿塑形',
    tagline: '器械腿、髋外展和臀桥，雕出臀腿线条',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'intermediate',
    durationMin: 50,
    notes: [
      '器械深蹲先保留 2 次余力，膝盖不内扣',
      '腘绳肌和臀桥动作把重心放在脚跟和臀部',
      '单侧动作先练弱侧，左右组数保持一致'
    ],
    exercises: [
      same('ex-024', 30, 4, 10, 75),
      same('ex-025', 20, 4, 12, 60),
      same('ex-026', 16, 4, 15, 45),
      same(GLUTE_BRIDGE, 0, 3, 20, 40),
      same('ex-030', 15, 4, 18, 40)
    ]
  },
  {
    id: 'jingjing-full-body',
    name: 'DAY 3 · 全身循环',
    tagline: '推、拉、蹲、核心各做一个，效率优先',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['legs', 'chest', 'back', 'core'],
    level: 'intermediate',
    durationMin: 50,
    notes: [
      '每个动作做 3 组，动作间休息 60 秒',
      '先完成复合动作，再补手臂和核心',
      '训练后记录每组重量，下一次从上次完成值开始'
    ],
    exercises: [
      same('ex-024', 28, 3, 10, 65),
      same('ex-003', 20, 3, 10, 60),
      same('ex-013', 22, 3, 10, 60),
      same('ex-033', 6, 3, 10, 50),
      same(REVERSE_CRUNCH, 0, 3, 15, 35)
    ]
  },
  {
    id: 'jingjing-core-cardio',
    name: 'DAY 4 · 核心 + 有氧',
    tagline: '力量训练后用稳态有氧收尾，不堆极限次数',
    primaryMuscle: 'core',
    secondaryMuscles: ['cardio', 'fullbody'],
    level: 'intermediate',
    durationMin: 45,
    restAfter: true,
    notes: [
      '核心动作保持呼吸，不要为了次数弯腰甩腿',
      '有氧强度保持适中，能稳定完成 25 分钟',
      '结束后补水，第二天从肩背日开始下一轮'
    ],
    exercises: [
      same('ex-050', 10, 3, 15, 45),
      same(DEAD_BUG, 0, 3, 12, 40),
      same('ex-051', 0, 3, 15, 40),
      same('ex-053', 0, 3, 45, 35),
      cardio(HOME_CARDIO, 25, 'moderate')
    ]
  }
]);

const luChenhuiDays = buildDays('program-douyin-lu-chenhui', [
  {
    id: 'lu-chest',
    name: 'DAY 1 · 胸 + 三头',
    tagline: '卧推打底，上斜和夹胸补充分布',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'shoulders'],
    level: 'advanced',
    durationMin: 70,
    notes: [
      '卧推保留 1–2 次余力，肩胛后收下沉',
      '上斜动作控制下放，不要砸胸反弹',
      '三头动作放在最后，前两组不要提前力竭'
    ],
    exercises: [
      same('ex-001', 40, 4, 8, 120),
      same('ex-004', 14, 4, 10, 90),
      same('ex-007', 25, 4, 12, 60),
      same('ex-006', 0, 3, 8, 75),
      same('ex-044', 15, 4, 12, 60),
      same('ex-047', 10, 3, 10, 60)
    ]
  },
  {
    id: 'lu-back',
    name: 'DAY 2 · 背 + 二头',
    tagline: '划船和下拉双线，先把背阔拉开',
    primaryMuscle: 'back',
    secondaryMuscles: ['biceps', 'shoulders'],
    level: 'advanced',
    durationMin: 70,
    notes: [
      '每次下拉先让肩胛下沉，再屈肘拉向胸口',
      '划船保持胸部挺起，回放时让肩胛充分前伸',
      '二头动作控制离心，不要用身体甩起'
    ],
    exercises: [
      same('ex-009', 0, 4, 8, 120),
      same('ex-011', 40, 4, 10, 75),
      same('ex-015', 40, 4, 8, 90),
      same('ex-013', 35, 3, 10, 75),
      same('ex-039', 12, 3, 15, 45),
      same('ex-041', 10, 4, 12, 45)
    ]
  },
  {
    id: 'lu-legs',
    name: 'DAY 3 · 腿',
    tagline: '深蹲领衔，补齐腿屈伸和腘绳肌',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'advanced',
    durationMin: 75,
    restAfter: true,
    notes: [
      '深蹲以动作稳定为先，膝盖跟随脚尖方向',
      '腿屈伸和腘绳肌动作控制回放，不要砸配重',
      '练腿后至少休息一天再安排下肢高强度'
    ],
    exercises: [
      same('ex-018', 50, 4, 6, 150),
      same('ex-024', 50, 3, 10, 90),
      same('ex-021', 25, 4, 12, 60),
      same('ex-025', 30, 4, 12, 60),
      same('ex-030', 30, 4, 15, 45)
    ]
  },
  {
    id: 'lu-shoulders',
    name: 'DAY 4 · 肩',
    tagline: '推举、侧平举和后束各司其职',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['triceps', 'back'],
    level: 'advanced',
    durationMin: 55,
    notes: [
      '推举全程核心收紧，避免腰部过伸',
      '侧平举小重量多次数，顶峰不要耸肩',
      '后束动作用控制感替代大重量'
    ],
    exercises: [
      same('ex-031', 25, 4, 8, 90),
      same('ex-036', 6, 4, 15, 45),
      same('ex-037', 5, 4, 15, 45),
      same('ex-039', 10, 4, 15, 45),
      same('ex-044', 15, 3, 12, 45)
    ]
  },
  {
    id: 'lu-arms',
    name: 'DAY 5 · 手臂',
    tagline: '二头三头交替，补足手臂细节',
    primaryMuscle: 'biceps',
    secondaryMuscles: ['triceps'],
    level: 'advanced',
    durationMin: 50,
    restAfter: true,
    notes: [
      '每个手臂动作保持肘部稳定，不借腰发力',
      '二头和三头可交替完成，组间休息 45 秒',
      '最后一组可接近力竭，但不做甩动重复'
    ],
    exercises: [
      same('ex-041', 10, 4, 12, 45),
      same('ex-044', 15, 4, 12, 45),
      same('ex-042', 10, 3, 12, 45),
      same('ex-045', 10, 3, 12, 45),
      same('ex-040', 15, 3, 10, 45)
    ]
  }
]);

const chenKangDays = buildDays('program-douyin-chen-kang', [
  {
    id: 'chenkang-chest',
    name: 'DAY 1 · 古典胸肩',
    tagline: '上中下胸分布，兼顾推力和形态',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders', 'triceps'],
    level: 'advanced',
    durationMin: 72,
    notes: [
      '卧推和上斜推按 8–10 次为主，保留 1–2 次余力',
      '夹胸动作控制回放，避免肩前束抢力',
      '肩推放在胸后，减少三角肌前束提前疲劳'
    ],
    exercises: [
      ex('ex-001', [[45, 10], [45, 8], [45, 8], [45, 8]], 120),
      ex('ex-004', [[16, 10], [16, 10], [16, 10]], 75),
      same('ex-008', 15, 3, 12, 60),
      same('ex-033', 10, 3, 10, 60),
      same('ex-044', 18, 3, 12, 50)
    ]
  },
  {
    id: 'chenkang-back',
    name: 'DAY 2 · 古典背',
    tagline: '宽度和厚度一起练，打造倒三角轮廓',
    primaryMuscle: 'back',
    secondaryMuscles: ['biceps', 'shoulders'],
    level: 'advanced',
    durationMin: 72,
    notes: [
      '引体做不了时可使用辅助引体，保持肩胛控制',
      '划船和下拉分别追求厚度与宽度',
      '二头只做 3 组，给第二天胸肩留恢复'
    ],
    exercises: [
      same('ex-009', 0, 4, 8, 100),
      same('ex-011', 45, 4, 10, 75),
      same('ex-015', 45, 4, 8, 90),
      same('ex-014', 35, 3, 10, 70),
      same('ex-039', 12, 3, 15, 45),
      same('ex-041', 12, 3, 10, 45)
    ]
  },
  {
    id: 'chenkang-legs',
    name: 'DAY 3 · 古典腿',
    tagline: '深蹲和硬拉分开刺激，保持腰背稳定',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core', 'fullbody'],
    level: 'advanced',
    durationMin: 78,
    restAfter: true,
    notes: [
      '深蹲和罗马尼亚硬拉都不要连续冲极限',
      '动作质量下降时先减重量，不硬凑次数',
      '腿后至少休息一天再做高强度下肢'
    ],
    exercises: [
      same('ex-018', 55, 4, 8, 150),
      same('ex-029', 50, 4, 8, 120),
      same('ex-024', 60, 3, 10, 90),
      same('ex-025', 35, 4, 12, 60),
      same('ex-030', 35, 4, 15, 45)
    ]
  },
  {
    id: 'chenkang-shoulders-arms',
    name: 'DAY 4 · 肩 + 手臂',
    tagline: '肩宽和手臂细节一起补，控制离心',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['biceps', 'triceps'],
    level: 'advanced',
    durationMin: 65,
    notes: [
      '推举以稳定为先，侧平举保持小重量',
      '二头和三头交替完成，保持训练节奏',
      '肘关节不适时减少仰卧臂屈伸'
    ],
    exercises: [
      same('ex-031', 30, 4, 8, 90),
      same('ex-036', 7, 4, 15, 40),
      same('ex-037', 6, 3, 15, 40),
      same('ex-041', 12, 4, 10, 45),
      same('ex-044', 18, 4, 12, 45),
      same('ex-047', 12, 3, 10, 45)
    ]
  },
  {
    id: 'chenkang-weak-points',
    name: 'DAY 5 · 弱项全身',
    tagline: '用小重量补细节，按体态和目标调整',
    primaryMuscle: 'fullbody',
    secondaryMuscles: ['core', 'legs', 'back'],
    level: 'advanced',
    durationMin: 58,
    restAfter: true,
    notes: [
      '把最近两周最没感觉的部位放在前面',
      '每个动作只做 3 组，避免第五天堆过多容量',
      '训练结束后记录恢复情况，下一轮再调整重量'
    ],
    exercises: [
      same('ex-024', 40, 3, 12, 75),
      same('ex-003', 30, 3, 12, 60),
      same('ex-013', 30, 3, 12, 60),
      same('ex-036', 6, 3, 15, 40),
      same('ex-050', 15, 3, 15, 40),
      same('ex-030', 25, 4, 15, 40)
    ]
  }
]);

const liWeigangDays = buildDays('program-douyin-li-weigang', [
  {
    id: 'li-push',
    name: 'DAY 1 · 推力',
    tagline: '卧推、推肩和三头，先把基础复合动作练稳',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders', 'triceps'],
    level: 'intermediate',
    durationMin: 62,
    notes: [
      '卧推从可控重量开始，肩胛后收，保留 2 次余力',
      '推肩不要为了重量顶腰，核心和臀部收紧',
      '三头动作放在最后，保持肘部位置稳定'
    ],
    exercises: [
      same('ex-001', 35, 4, 8, 120),
      same('ex-004', 12, 3, 10, 75),
      same('ex-033', 8, 3, 10, 60),
      same('ex-036', 4, 3, 15, 40),
      same('ex-044', 12, 3, 12, 45)
    ]
  },
  {
    id: 'li-pull',
    name: 'DAY 2 · 拉力',
    tagline: '下拉、划船和二头，练出完整背部',
    primaryMuscle: 'back',
    secondaryMuscles: ['biceps', 'shoulders'],
    level: 'intermediate',
    durationMin: 60,
    notes: [
      '下拉先沉肩，再拉肘；回放时让背阔肌充分伸展',
      '划船不要甩腰，末端肩胛骨收紧',
      '二头弯举控制下放，手肘不向前跑'
    ],
    exercises: [
      same('ex-011', 30, 4, 10, 75),
      same('ex-013', 30, 4, 10, 70),
      same('ex-015', 30, 3, 8, 80),
      same('ex-039', 8, 3, 15, 40),
      same('ex-041', 8, 3, 12, 45)
    ]
  },
  {
    id: 'li-legs',
    name: 'DAY 3 · 腿',
    tagline: '深蹲、髋铰链和腿屈伸，打好下肢基础',
    primaryMuscle: 'legs',
    secondaryMuscles: ['core'],
    level: 'intermediate',
    durationMin: 65,
    restAfter: true,
    notes: [
      '深蹲先保证全脚掌着地，再逐步增加重量',
      '罗马尼亚硬拉保持背部平直，感受腿后侧拉伸',
      '训练后步行几分钟，再做髋部和小腿放松'
    ],
    exercises: [
      same('ex-018', 40, 4, 8, 120),
      same('ex-029', 35, 3, 10, 90),
      same('ex-021', 20, 3, 12, 55),
      same('ex-025', 25, 3, 12, 55),
      same('ex-030', 25, 4, 15, 40)
    ]
  }
]);

export const FEATURED_DAY_TEMPLATES: WorkoutTemplate[] = [
  ...liuGenghongDays,
  ...pamelaDays,
  ...zoeyDays,
  ...hanDays,
  ...chenNuanyangDays,
  ...jiuDays,
  ...jingjingDays,
  ...luChenhuiDays,
  ...chenKangDays,
  ...liWeigangDays
];

const dayIdsOf = (days: WorkoutTemplate[]) => days.map((item) => item.id);

export const FEATURED_PROGRAMS: WorkoutProgram[] = [
  {
    id: 'program-douyin-liu-genghong',
    name: '刘畊宏 · 本草纲目全身燃脂',
    tagline: '音乐跟练 + 自重核心，在家也能痛快出汗',
    level: 'beginner',
    splitLabel: '3日 · 全身有氧',
    audience: '适合想在家跟练、喜欢节奏感、刚开始规律运动的人',
    guide: [
      '每次先热身 5 分钟，再按当天主题完成有氧和自重动作',
      '有氧以能说短句、动作不变形为适中强度',
      '完成 3 天训练后安排 1 天休息，再循环下一轮'
    ],
    source: '根据刘畊宏抖音公开的《本草纲目》等居家跟练内容与训练方向整理',
    leadId: liuGenghongDays[0].id,
    dayIds: dayIdsOf(liuGenghongDays)
  },
  {
    id: 'program-douyin-pamela',
    name: '帕梅拉 · 新手全身塑形',
    tagline: '全身、核心、臀腿、上肢四天轮换，低门槛好坚持',
    level: 'beginner',
    splitLabel: '4日 · 全身塑形',
    audience: '适合刚接触居家训练、想改善线条和核心稳定的人',
    guide: [
      '按全身 → 核心 → 臀腿 → 上肢有氧的顺序训练',
      '每个动作保留约 2 次余力，不追求第一天就力竭',
      '连续完成 4 天训练后休息 1 天，再开始下一轮'
    ],
    source: '根据帕梅拉公开的居家训练内容和新手全身塑形方向整理',
    leadId: pamelaDays[0].id,
    dayIds: dayIdsOf(pamelaDays)
  },
  {
    id: 'program-douyin-zoey',
    name: '周六野 · 居家体态燃脂',
    tagline: '肩背体态、核心、臀腿和全身燃脂四天闭环',
    level: 'beginner',
    splitLabel: '4日 · 体态燃脂',
    audience: '适合久坐、圆肩、想在家改善体态和基础体能的人',
    guide: [
      '先练肩背和核心，再做臀腿与全身有氧',
      '面拉、下拉和侧平举都用可控重量，感受目标部位',
      '完成 4 天后休息 1 天，优先保证睡眠和日常活动'
    ],
    source: '根据周六野 Zoey 抖音公开的居家训练、体态与燃脂内容整理',
    leadId: zoeyDays[0].id,
    dayIds: dayIdsOf(zoeyDays)
  },
  {
    id: 'program-douyin-han-xiaosi',
    name: '韩小四 · 无跑跳瘦腰腹',
    tagline: '站立低冲击 + 腰腹核心，照顾新手和关节',
    level: 'beginner',
    splitLabel: '4日 · 站立低冲击',
    audience: '适合在家空间小、怕跑跳、想重点练腰腹的人',
    guide: [
      '先做站立有氧，再进入核心和臀腿，避免一开始就趴地',
      '腰腹动作以腰部不代偿为标准，次数可以逐周增加',
      '四天训练后休息一天，膝腰不适时改成原地踏步'
    ],
    source: '根据韩小四 AprilHan 抖音公开的站立无跑跳和腰腹训练内容整理',
    leadId: hanDays[0].id,
    dayIds: dayIdsOf(hanDays)
  },
  {
    id: 'program-douyin-chen-nuanyang',
    name: '陈暖央 · 女性力量线条',
    tagline: '臀腿、肩背、核心有氧和全身力量四天轮换',
    level: 'beginner',
    splitLabel: '4日 · 女性塑形',
    audience: '适合想练线条、建立力量基础、不想只做有氧的女生',
    guide: [
      '先练臀腿和肩背，把大肌群放在状态最好的前半周',
      '哑铃从 3–8kg 起，优先保证动作路径稳定',
      '完成四天后休息一天，下一轮根据记录微调重量'
    ],
    source: '根据陈暖央抖音公开的女性力量、臀腿与肩背塑形内容整理',
    leadId: chenNuanyangDays[0].id,
    dayIds: dayIdsOf(chenNuanyangDays)
  },
  {
    id: 'program-douyin-jiu-ge',
    name: '九哥爱健身 · 一对哑铃一周',
    tagline: '下肢、推、拉、全身四练，家里一对哑铃就够',
    level: 'beginner',
    splitLabel: '4日 · 哑铃居家',
    audience: '适合只有一对哑铃、想在家完成系统力量训练的人',
    guide: [
      '按下肢 → 推 → 拉 → 全身的顺序完成一周',
      '每个动作从可控重量开始，最后一组保留 2 次余力',
      '四练后休息一天，下次优先沿用上次做稳的重量'
    ],
    source: '根据九哥爱健身抖音公开的哑铃居家和新手一周力量训练内容整理',
    leadId: jiuDays[0].id,
    dayIds: dayIdsOf(jiuDays)
  },
  {
    id: 'program-douyin-jingjing',
    name: '晶晶健身运动 · 肩背臀腿塑形',
    tagline: '肩背、臀腿、全身和核心有氧，力量塑形四练',
    level: 'intermediate',
    splitLabel: '4日 · 力量塑形',
    audience: '适合已有基础动作经验、想去健身房做力量塑形的人',
    guide: [
      '先肩背后臀腿，把大肌群训练放在精力充沛时',
      '复合动作保留 2 次余力，孤立动作再追求泵感',
      '训练后记录每组重量，按下次是否进步调整强度'
    ],
    source: '根据晶晶健身运动抖音公开的肩背、臀腿和全身力量训练内容整理',
    leadId: jingjingDays[0].id,
    dayIds: dayIdsOf(jingjingDays)
  },
  {
    id: 'program-douyin-lu-chenhui',
    name: '鹿晨辉 · 经典健美五分化',
    tagline: '胸、背、腿、肩、手臂五天分化，适合进阶增肌',
    level: 'advanced',
    splitLabel: '5日 · 经典五分化',
    audience: '适合有稳定训练基础、每周能练 5 次、以增肌为目标的人',
    guide: [
      '每天只练一个主区域，复合动作放在最前面',
      '大重量动作保留 1–2 次余力，孤立动作控制离心',
      '五练后至少休息一天，睡眠不足时减少最后一组'
    ],
    source: '根据鹿晨辉抖音公开训练内容与经典健美五分化方向整理',
    leadId: luChenhuiDays[0].id,
    dayIds: dayIdsOf(luChenhuiDays)
  },
  {
    id: 'program-douyin-chen-kang',
    name: '陈康 IFBB Pro · 古典比例',
    tagline: '胸背腿肩臂 + 弱项日，兼顾围度和整体比例',
    level: 'advanced',
    splitLabel: '5日 · 古典健美',
    audience: '适合进阶训练者、想参考职业健美训练结构的人',
    guide: [
      '胸背腿肩臂依次训练，第五天只补最近两周的弱项',
      '所有复合动作保留 1–2 次余力，动作质量优先',
      '腿部训练后至少休息一天，出现关节不适立即降重'
    ],
    source: '根据陈康 IFBB Pro 抖音公开训练内容与古典健美训练方向整理',
    leadId: chenKangDays[0].id,
    dayIds: dayIdsOf(chenKangDays)
  },
  {
    id: 'program-douyin-li-weigang',
    name: '李维刚 · 健美基础三分化',
    tagline: '推 / 拉 / 腿三天循环，新手也能照着练',
    level: 'intermediate',
    splitLabel: '3日 · 推拉腿',
    audience: '适合想建立力量基础、每周练 3 次、偏好健身房训练的人',
    guide: [
      '按推、拉、腿循环，每次优先完成前面的复合动作',
      '每个动作不低于 8 次，最后一组保留 2 次余力',
      '三天循环后休息一天，重量按连续两周的完成度递增'
    ],
    source: '根据李维刚抖音公开健身教学与健美基础三分化方向整理',
    leadId: liWeigangDays[0].id,
    dayIds: dayIdsOf(liWeigangDays)
  }
];
