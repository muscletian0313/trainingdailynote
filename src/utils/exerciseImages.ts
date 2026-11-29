/**
 * 动作示范图：随 misc 分包发布，直接读包内路径，不依赖网络。
 */
import Taro from '@tarojs/taro';
import type { ExerciseVariants } from '@/types';
import { getExerciseDemo } from '@/data/exerciseDemos';

const DEMO_DIR = '/subpackages/misc/assets/exercise-demo/';
const THUMB_DIR = '/subpackages/template/assets/exercise-thumb/';
const LEGACY_CACHE_KEY = 'fitlog_demo_img_cache_v1';

/** 取示范图地址；空文件名返回空串 */
export function resolveDemoImage(name?: string): Promise<string> {
  if (!name) return Promise.resolve('');
  return Promise.resolve(DEMO_DIR + name);
}

/**
 * 没有 RepDB 示范的动作，单独出图放在 template 分包 assets/exercise-thumb，
 * 按动作名命中；其余走 getExerciseDemo 的分包示范。
 */
const THUMB_OVERRIDE: Record<string, string> = {
  单腿硬拉: 'single-leg-rdl-start.jpg',
  颈前深蹲: 'front-squat-start.jpg',
  山羊挺身: 'back-extension-start.jpg'
};

/**
 * 模板详情页动作清单的缩略图：从 template 分包的 assets/exercise-thumb 取，
 * 该分包页面不依赖其它分包资源，离线也能显示。找不到示范就返回空串，
 * 由组件回落到首字占位。
 */
export function resolveExerciseThumb(
  name?: string,
  variants?: ExerciseVariants
): string {
  if (!name) return '';
  const override = THUMB_OVERRIDE[name];
  if (override) return THUMB_DIR + override;
  const demo = getExerciseDemo(name, variants);
  if (!demo?.start) return '';
  return THUMB_DIR + demo.start;
}

/** 清理旧版本通过 downloadFile + saveFile 留下的本机缓存 */
export function clearDemoImageCache() {
  let cache: Record<string, string> = {};
  try {
    cache = (Taro.getStorageSync(LEGACY_CACHE_KEY) as Record<string, string>) || {};
  } catch (error) {
    return;
  }
  const fs = Taro.getFileSystemManager();
  Object.keys(cache).forEach((name) => {
    try {
      fs.unlinkSync(cache[name]);
    } catch (error) {
      // 文件可能已经不在了
    }
  });
  try {
    Taro.removeStorageSync(LEGACY_CACHE_KEY);
  } catch (error) {
    // ignore
  }
}
