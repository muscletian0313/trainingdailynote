import Taro from '@tarojs/taro';
import type { MuscleGroup } from '@/types';
import {
  WORKOUT_TEMPLATES,
  type TemplateLevel,
  type WorkoutTemplate
} from '@/data/workoutTemplates';

/**
 * 模版库：优先读云端，失败读本地缓存，再失败用内置的 3 套三分化。
 *
 * 云端集合 workout_templates 的权限是「所有用户可读，仅创建者可写」，
 * 加模版 / 下架模版只要改集合里的记录，不用发版。
 */
const COLLECTION = 'workout_templates';
const CACHE_KEY = 'fitlog.workoutTemplates';
const CACHE_AT_KEY = 'fitlog.workoutTemplatesAt';
/** 缓存 24 小时，避免每次进首页都拉一次 */
const TTL = 24 * 60 * 60 * 1000;

interface CloudTemplateRow {
  templateId?: string;
  programId?: string;
  name?: string;
  tagline?: string;
  primaryMuscle?: MuscleGroup;
  secondaryMuscles?: MuscleGroup[];
  level?: TemplateLevel;
  durationMin?: number;
  split?: 3 | 4 | 5;
  sort?: number;
  enabled?: boolean;
  exercises?: WorkoutTemplate['exercises'];
  notes?: string[];
  restAfter?: boolean;
}

/** 云端记录 → 首页用的模版结构，字段不全的记录直接丢掉 */
function fromCloudRow(row: CloudTemplateRow): WorkoutTemplate | null {
  if (!row.templateId || !row.name || !row.primaryMuscle) return null;
  if (!Array.isArray(row.exercises) || !row.exercises.length) return null;
  return {
    id: row.templateId,
    programId: row.programId,
    name: row.name,
    tagline: row.tagline ?? '',
    primaryMuscle: row.primaryMuscle,
    secondaryMuscles: row.secondaryMuscles ?? [],
    level: row.level ?? 'intermediate',
    durationMin: row.durationMin ?? 60,
    split: row.split,
    exercises: row.exercises,
    notes: row.notes,
    restAfter: row.restAfter
  };
}

function readCache(): { list: WorkoutTemplate[]; at: number } | null {
  try {
    const raw = Taro.getStorageSync(CACHE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as WorkoutTemplate[];
    if (!Array.isArray(list) || !list.length) return null;
    return { list, at: Number(Taro.getStorageSync(CACHE_AT_KEY)) || 0 };
  } catch {
    return null;
  }
}

function writeCache(list: WorkoutTemplate[]): void {
  try {
    Taro.setStorageSync(CACHE_KEY, JSON.stringify(list));
    Taro.setStorageSync(CACHE_AT_KEY, String(Date.now()));
  } catch {
    // 缓存写失败不影响本次展示
  }
}

/**
 * 把打包内置的模板补齐到列表里：
 * - 云端同 id 的记录优先（云端可随时改文案 / 组次，不用发版）
 * - 云端没有的内置模板自动补上，保证「四分化」这类新卡不靠云端也能展示
 * - 已有记录的顺序不变，补齐的追加在末尾
 */
function mergeWithBuiltin(list: WorkoutTemplate[]): WorkoutTemplate[] {
  const seen = new Set(list.map((item) => item.id));
  const extras = WORKOUT_TEMPLATES.filter((item) => !seen.has(item.id));
  return extras.length ? [...list, ...extras] : list;
}

export async function loadWorkoutTemplates(force = false): Promise<WorkoutTemplate[]> {
  const cache = readCache();
  if (!force && cache && Date.now() - cache.at < TTL) {
    return mergeWithBuiltin(cache.list);
  }

  if (process.env.TARO_ENV === 'weapp' && Taro.cloud) {
    try {
      const res = await Taro.cloud
        .database()
        .collection(COLLECTION)
        .where({ enabled: true })
        .orderBy('sort', 'asc')
        .limit(20)
        .get();
      const list = (res.data as CloudTemplateRow[])
        .map(fromCloudRow)
        .filter((item): item is WorkoutTemplate => !!item);
      // 集合刚建、还没导入数据时不算成功，继续用缓存 / 内置
      if (list.length) {
        const merged = mergeWithBuiltin(list);
        writeCache(merged);
        return merged;
      }
    } catch (error) {
      console.warn('[templates] 云端拉取失败', error);
    }
  }

  return mergeWithBuiltin(cache?.list ?? WORKOUT_TEMPLATES);
}
