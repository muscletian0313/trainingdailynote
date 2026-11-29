/**
 * 一次性脚本：为「训练计划」模版详情页准备缩略图。
 *
 * 1. 动作清单卡片：从分包示范图里挑出模板用到的，压缩后拷到
 *    subpackages/template/assets/exercise-thumb（随模板详情分包发布）
 * 2. 热身激活：把 AI 生成的 .tmp-warmup/*.jpg 压缩进
 *    subpackages/template/assets/warmup，
 *    腿部热身里「徒手深蹲 / 弓步走 / 小腿提踵」直接复用示范图。
 *
 * 用法：npx ts-node scripts/prepare-template-assets.ts
 */
import * as path from 'path';
import * as fs from 'fs';

/**
 * 项目 tsconfig 的 baseUrl 是空串，tsconfig-paths 默认会跳过，
 * 这里显式注册 @/ 别名，指向项目根的 src。
 */
require('tsconfig-paths').register({
  baseUrl: path.resolve(__dirname, '..'),
  paths: { '@/*': ['src/*'] }
});

const { WORKOUT_TEMPLATES } = require('@/data/workoutTemplates');
const { PRESET_EXERCISES } = require('@/data/exercises');
const { getExerciseDemo } = require('@/data/exerciseDemos');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Jimp = require('jimp');

const ROOT = path.resolve(__dirname, '..');
const DEMO_DIR = path.join(ROOT, 'src/assets/exercise-demo');
const TPL_ASSET_DIR = path.join(ROOT, 'src/subpackages/template/assets');
const WARMUP_OUT = path.join(TPL_ASSET_DIR, 'warmup');
const THUMB_OUT = path.join(TPL_ASSET_DIR, 'exercise-thumb');
const GEN_DIR = path.join(ROOT, '.tmp-warmup');

const nameById = new Map(PRESET_EXERCISES.map((e) => [e.id, e.name]));

/** 模板里用到的动作 → 示范 start 文件名 */
const thumbFiles = new Set<string>();
for (const tpl of WORKOUT_TEMPLATES) {
  for (const item of tpl.exercises) {
    const name = nameById.get(item.exerciseId);
    const demo = getExerciseDemo(name, item.variants);
    if (demo?.start) thumbFiles.add(demo.start);
  }
}
// eslint-disable-next-line no-console
console.log('thumb files needed:', [...thumbFiles]);

/** 腿部热身直接复用示范图的几张 */
const warmupFromDemo = [
  'squat-start.jpg',
  'db-lunge-start.jpg',
  'standing-calf-raise-start.jpg'
];

/** 没有 RepDB 示范、单独出图的动作缩略图，压缩进主包 exercise-thumb */
const overrideThumbs = [
  'single-leg-rdl-start',
  'front-squat-start',
  'back-extension-start'
];

/** AI 生成的热身图（.tmp-warmup 里，GenerateImage 会存成 .jpg） */
const generatedNames = [
  'foam-roll-upper-back',
  'foam-roll-triceps',
  'foam-roll-lats',
  'band-pull-apart',
  'band-dislocate',
  'kneeling-triceps-extension',
  'prone-y-raise',
  'cat-cow',
  'straight-arm-pulldown',
  'foam-roll-quads',
  'foam-roll-hamstrings',
  'glute-bridge'
];

async function compress(srcFile: string, outFile: string, maxW: number, quality: number) {
  if (!fs.existsSync(srcFile)) {
    // eslint-disable-next-line no-console
    console.warn('  missing source:', srcFile);
    return;
  }
  const img = await Jimp.read(srcFile);
  if (img.bitmap.width > maxW) img.resize(maxW, Jimp.AUTO);
  img.quality(quality);
  await img.writeAsync(outFile);
  const sz = fs.statSync(outFile).size;
  // eslint-disable-next-line no-console
  console.log(
    `  ${path.basename(outFile)} -> ${Math.round(sz / 1024)}KB (${img.bitmap.width}px)`
  );
}

(async () => {
  fs.mkdirSync(WARMUP_OUT, { recursive: true });
  fs.mkdirSync(THUMB_OUT, { recursive: true });

  // eslint-disable-next-line no-console
  console.log('--- exercise thumbs ---');
  for (const f of thumbFiles) {
    await compress(path.join(DEMO_DIR, f), path.join(THUMB_OUT, f), 200, 44);
  }

  // eslint-disable-next-line no-console
  console.log('--- warmup from demo ---');
  for (const f of warmupFromDemo) {
    await compress(path.join(DEMO_DIR, f), path.join(WARMUP_OUT, f), 160, 44);
  }

  // eslint-disable-next-line no-console
  console.log('--- warmup generated ---');
  for (const n of generatedNames) {
    await compress(
      path.join(GEN_DIR, `${n}.jpg`),
      path.join(WARMUP_OUT, `${n}.jpg`),
      160,
      44
    );
  }

  // eslint-disable-next-line no-console
  console.log('--- override exercise thumbs ---');
  for (const n of overrideThumbs) {
    await compress(
      path.join(GEN_DIR, `${n}.jpg`),
      path.join(THUMB_OUT, `${n}.jpg`),
      200,
      44
    );
  }

  const dirSum = (dir: string) =>
    fs
      .readdirSync(dir)
      .reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0);
  // eslint-disable-next-line no-console
  console.log(
    `warmup total: ${Math.round(dirSum(WARMUP_OUT) / 1024)}KB, ` +
      `thumb total: ${Math.round(dirSum(THUMB_OUT) / 1024)}KB, ` +
      `warmup files: ${fs.readdirSync(WARMUP_OUT).length}, thumb files: ${fs.readdirSync(THUMB_OUT).length}`
  );
})().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
