import Taro from '@tarojs/taro';
import type { FoodCategory, FoodItem } from '@/types';
import { loadJSON, saveJSON, STORAGE_KEYS } from '@/utils/storage';

/**
 * 条码 → 食物信息。
 *
 * 数据源只有 Open Food Facts（免费、公开、无需 key，且是唯一带营养成分的开放库）。
 * 查询顺序：自定义食物（含之前补录过的） → 本地缓存 → OFF。
 * 命中后写缓存，同一个码第二次扫是秒出，不再走网络。
 */

const API = 'https://world.openfoodfacts.org/api/v2/product';

/** 只取需要的字段，减少返回体积 */
const FIELDS = [
  'code',
  'product_name',
  'product_name_zh',
  'product_name_en',
  'brands',
  'categories_tags',
  'image_front_url',
  'image_url',
  'nutriments'
].join(',');

/** OFF 分类标签（英文）→ 我们的 FoodCategory */
const CATEGORY_MAP: Record<string, FoodCategory> = {
  'en:dairies': 'dairy',
  'en:milks': 'dairy',
  'en:cheeses': 'dairy',
  'en:yogurts': 'dairy',
  'en:meats': 'meat',
  'en:poultry': 'meat',
  'en:beef': 'meat',
  'en:pork': 'meat',
  'en:seafood': 'meat',
  'en:fishes': 'meat',
  'en:fruits': 'fruit',
  'en:vegetables': 'veg',
  'en:legumes': 'veg',
  'en:cereals-and-potatoes': 'staple',
  'en:breads': 'staple',
  'en:pastas': 'staple',
  'en:rices': 'staple',
  'en:nuts': 'nut',
  'en:seeds': 'nut',
  'en:beverages': 'drink',
  'en:waters': 'drink',
  'en:fruit-juices': 'drink',
  'en:sodas': 'drink',
  'en:teas': 'drink',
  'en:coffees': 'drink',
  'en:dietary-supplements': 'supplement'
};

/** OFF 的 nutriments 是个扁平脏字典，这里只挑我们用到的 key */
type OffNutriments = Record<string, number | string | undefined>;

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_zh?: string;
  product_name_en?: string;
  brands?: string;
  categories_tags?: string[];
  image_front_url?: string;
  image_url?: string;
  nutriments?: OffNutriments;
}

interface OffResponse {
  status?: number;
  code?: string;
  product?: OffProduct;
}

/** 缓存：条码 → 食物（存本地，避免重复走网络） */
export type BarcodeCache = Record<string, FoodItem>;

function num(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function mapCategory(tags?: string[]): FoodCategory {
  if (!tags?.length) return 'other';
  for (const tag of tags) {
    const hit = CATEGORY_MAP[tag];
    if (hit) return hit;
  }
  return 'other';
}

/** 每 100g 热量：优先 kcal，其次用 kJ 换算（1 kcal = 4.184 kJ） */
function kcalOf(nut: OffNutriments): number {
  const kcal = num(nut['energy-kcal_100g'], NaN);
  if (Number.isFinite(kcal)) return Math.round(kcal);
  const kj = num(nut['energy-kj_100g'], NaN);
  if (Number.isFinite(kj)) return Math.round(kj / 4.184);
  const energy = num(nut['energy_100g'], NaN); // OFF 的 energy_100g 单位是 kJ
  if (Number.isFinite(energy)) return Math.round(energy / 4.184);
  return 0;
}

/** 钠：OFF 给的是 g，转 mg；没有钠就用盐换算（钠 ≈ 盐 / 2.5） */
function sodiumOf(nut: OffNutriments): number {
  const sodium = num(nut['sodium_100g'], NaN);
  if (Number.isFinite(sodium)) return Math.round(sodium * 1000);
  const salt = num(nut['salt_100g'], NaN);
  if (Number.isFinite(salt)) return Math.round((salt / 2.5) * 1000);
  return 0;
}

export function readBarcodeCache(): BarcodeCache {
  return loadJSON<BarcodeCache>(STORAGE_KEYS.barcodeFoods, {});
}

/** 把扫到的食物写进缓存（按条码索引） */
export function saveBarcodeFood(barcode: string, food: FoodItem): void {
  if (!barcode) return;
  const cache = readBarcodeCache();
  cache[barcode] = { ...food, barcode };
  saveJSON(STORAGE_KEYS.barcodeFoods, cache);
}

/**
 * 调起微信原生扫码（一维条码 + 二维码都支持）。
 * 用户取消返回 null；H5 端不支持，也返回 null。
 */
export async function scanBarcode(): Promise<string | null> {
  if (process.env.TARO_ENV !== 'weapp') return null;
  try {
    const res = await Taro.scanCode({
      scanType: ['barCode', 'qrCode'],
      onlyFromCamera: false
    });
    const code = (res.result || '').trim();
    return code || null;
  } catch (error) {
    // 用户主动取消也会走 reject，这里不打错误日志
    console.info('[Barcode] 未扫码', error);
    return null;
  }
}

/** 把 OFF 的 product 归一化成 App 内的 FoodItem；数据太少返回 null */
function toFoodItem(barcode: string, product: OffProduct): FoodItem | null {
  const nut = product.nutriments || {};
  const name =
    (product.product_name_zh || '').trim() ||
    (product.product_name || '').trim() ||
    (product.product_name_en || '').trim();
  const brand = (product.brands || '').split(',')[0]?.trim() || '';

  // 名字都没有，或者一条营养字段都没有 → 当没查到
  const hasNutrition = [
    'energy-kcal_100g',
    'energy-kj_100g',
    'energy_100g',
    'proteins_100g',
    'carbohydrates_100g',
    'fat_100g'
  ].some((key) => key in nut);
  if (!name || !hasNutrition) return null;

  return {
    id: `barcode-${barcode}`,
    name: brand && !name.includes(brand) ? `${name}（${brand}）` : name,
    category: mapCategory(product.categories_tags),
    kcal: kcalOf(nut),
    protein: round1(num(nut['proteins_100g'])),
    carb: round1(num(nut['carbohydrates_100g'])),
    fat: round1(num(nut['fat_100g'])),
    fiber: round1(num(nut['fiber_100g'])),
    sodium: sodiumOf(nut),
    serving: 100,
    image: product.image_front_url || product.image_url || undefined,
    barcode,
    isCustom: true
  };
}

/**
 * 用条码查食物信息。
 * @returns 查到返回 FoodItem，查不到或网络失败返回 null
 */
export async function fetchFoodByBarcode(barcode: string): Promise<FoodItem | null> {
  try {
    const res = await Taro.request<OffResponse>({
      url: `${API}/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`,
      method: 'GET',
      timeout: 8000
    });

    if (res.statusCode !== 200 || !res.data?.product) return null;

    const food = toFoodItem(barcode, res.data.product);
    if (food) saveBarcodeFood(barcode, food);
    return food;
  } catch (error) {
    console.error('[Barcode] 查询失败', error);
    return null;
  }
}
