import { db, nowIso, uuid } from '../db/db';
import type { Category, Product } from '../db/types';
import { getSettings } from '../lib/settings';
import { DEFAULT_CATEGORIES } from './categories';
import { removeDemoData } from './seed';

/**
 * The client's real catalogue: Baby Park price list, November 2026.
 * whole = wholesale price (سعر الجملة), retail = consumer price (سعر القطاعي).
 * A price of 0 in the source list means "not priced yet" and is stored as null.
 */
export const CATALOG_SOURCE = 'Baby Park price list NOV 2026';
export const CATALOG_BRAND = 'Baby Park';

export const CATALOG_CATEGORIES = DEFAULT_CATEGORIES;

type Item = { code: string; name: string; cat: string; whole: number; retail: number };

const B = 'بزازات';
const N = 'حلمات';
const S = 'سكاتات وعضاضات';
const F = 'أدوات الطعام';
const C = 'العناية بالطفل';
const M = 'مستلزمات الأم';

export const CATALOG: Item[] = [
  { code: 'BPA269', name: 'بزازة فايبر مع ماسكة يد 300ml', cat: B, whole: 16800, retail: 20160 },
  { code: 'BPA185', name: 'بزازة فايبر مع ماسكة يد 240ml', cat: B, whole: 15900, retail: 19080 },
  { code: 'BPA240', name: 'بزازة فايبر مع ماسكة يد 180ml', cat: B, whole: 15500, retail: 18600 },
  { code: 'BPA271', name: 'بزازة فايبر مع ماسكة يد 150ml', cat: B, whole: 15000, retail: 18000 },
  { code: 'BPA182', name: 'بزازة فايبر مع ماسكة يد 120ml', cat: B, whole: 13900, retail: 16680 },
  { code: 'BPA046', name: 'بزازة رضعة فايبر 60ml', cat: B, whole: 11900, retail: 14280 },
  { code: 'SA006', name: 'بزازة رضعة زجاج 60ml', cat: B, whole: 11900, retail: 14280 },
  { code: 'SA024', name: 'بزازة زجاجية كبيرة 250ml', cat: B, whole: 17800, retail: 21360 },
  { code: 'SA025', name: 'بزازة زجاجية صغيرة 125ml', cat: B, whole: 16800, retail: 20160 },
  { code: 'SA028', name: 'بزازة فايبر رضاعة طبيعية 240ml NEW', cat: B, whole: 28000, retail: 33600 },
  { code: 'SA033', name: 'بزازة فايبر عريضة العنق مع ماسكة يد 240ml', cat: B, whole: 24000, retail: 28800 },
  { code: 'SA034', name: 'بزازة فايبر عريضة العنق مع ماسكة يد 180ml', cat: B, whole: 22500, retail: 27000 },
  { code: 'SA008', name: 'كوب تعليمي', cat: F, whole: 24000, retail: 28800 },
  { code: 'SA009', name: 'كوب تعليمي', cat: F, whole: 24000, retail: 28800 },
  { code: 'SA010', name: 'كوب بأنبوبة ماصة', cat: F, whole: 24500, retail: 29400 },
  { code: 'SA011L', name: 'حلمة سيليكون 48 قطعة', cat: N, whole: 0, retail: 0 },
  { code: 'SA012S', name: 'سكاتة سيليكون 0-3 شهور', cat: S, whole: 10500, retail: 12600 },
  { code: 'SA012M', name: 'سكاتة سيليكون 3-6 شهور', cat: S, whole: 10500, retail: 12600 },
  { code: 'SA012L', name: 'سكاتة سيليكون +6 شهور', cat: S, whole: 10500, retail: 12600 },
  { code: 'SA013', name: 'عضاضة سيليكون', cat: S, whole: 11200, retail: 13440 },
  { code: 'SA014', name: 'عضاضة مائية', cat: S, whole: 10500, retail: 12600 },
  { code: 'SA015', name: 'طقم مشط وفرشة ومقص وضفارة ومبرد', cat: C, whole: 31500, retail: 37800 },
  { code: 'SA016', name: 'شفاط أنف', cat: C, whole: 11900, retail: 14280 },
  { code: 'SA017', name: 'طقم أكل', cat: F, whole: 18000, retail: 21600 },
  { code: 'SA018', name: 'مريلة قطنية ملونة', cat: F, whole: 11500, retail: 13800 },
  { code: 'SA019', name: 'فرشة غسيل للبزازة', cat: C, whole: 17800, retail: 21360 },
  { code: 'SA020', name: 'حافظة قطنية للثدي 12 قطعة', cat: M, whole: 14200, retail: 17040 },
  { code: 'SA022', name: 'شفاط للثدي', cat: M, whole: 11600, retail: 13920 },
  { code: 'SA030L', name: 'حلمة بزازة رضاعة طبيعية 2 قطعة NEW', cat: N, whole: 15900, retail: 19080 },
  { code: 'SA031', name: 'شفاط للثدي مع بزازة', cat: M, whole: 46200, retail: 55440 },
  { code: 'SA032', name: 'ضفارة أطفال مع ماسكة يد', cat: C, whole: 11200, retail: 13440 },
  { code: 'SA036M', name: 'حلمة سيليكون عريضة 2 قطعة 3-6 شهور NEW', cat: N, whole: 9900, retail: 11880 },
  { code: 'SA036L', name: 'حلمة سيليكون عريضة 2 قطعة +6 شهور NEW', cat: N, whole: 9900, retail: 11880 },
  { code: 'SA037', name: 'مصاصة طعام للأطفال EASY FOOD FEEDER', cat: F, whole: 21000, retail: 25200 },
  { code: 'BPC033', name: 'سكاتة سيليكون مع سلسلة', cat: S, whole: 12100, retail: 14520 },
  { code: 'SA007S', name: 'حلمة سيليكون عادية 2 قطعة 0-3 شهور NEW', cat: N, whole: 6200, retail: 7440 },
  { code: 'SA007M', name: 'حلمة سيليكون عادية 2 قطعة 3-6 شهور NEW', cat: N, whole: 6200, retail: 7440 },
  { code: 'SA007L', name: 'حلمة سيليكون عادية 2 قطعة +6 شهور NEW', cat: N, whole: 6200, retail: 7440 },
  { code: 'BPB030M', name: 'حلمة سيليكون عادية في صندوق 3-6 شهور 50 قطعة', cat: N, whole: 165900, retail: 199080 },
  { code: 'BPB030L', name: 'حلمة سيليكون عادية في صندوق +6 شهور 50 قطعة', cat: N, whole: 165900, retail: 199080 },
];

export const CATALOG_COUNT = CATALOG.length;

/** Creates any missing catalogue categories (matched by name) and returns their ids. */
async function ensureCatalogCategories(): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  await db.transaction('rw', db.categories, async () => {
    const all = await db.categories.toArray();
    let next = Math.max(0, ...all.map((c) => c.sortOrder)) + 1;
    for (const def of CATALOG_CATEGORIES) {
      const found = all.find((c) => c.name.trim() === def.name);
      if (found) ids.set(def.name, found.id);
      else {
        const cat: Category = { ...def, id: uuid(), sortOrder: all.length ? next++ : def.sortOrder };
        await db.categories.add(cat);
        ids.set(def.name, cat.id);
      }
    }
  });
  return ids;
}

/** Adds catalogue items that are not in the app yet (matched by item code). */
export async function loadCatalog(): Promise<number> {
  const catIds = await ensureCatalogCategories();
  const existing = new Set((await db.products.toArray()).map((p) => p.barcode).filter(Boolean) as string[]);
  const currency = getSettings().currency;
  const now = nowIso();
  const products: Product[] = CATALOG.filter((i) => !existing.has(i.code)).map((i) => ({
    id: uuid(),
    name: i.name,
    scientificName: '',
    strength: '',
    dosageForm: '',
    manufacturer: CATALOG_BRAND,
    packSize: '',
    barcode: i.code,
    categoryId: catIds.get(i.cat)!,
    purchasePrice: null,
    sellingPrice: i.whole > 0 ? i.whole : null,
    retailPrice: i.retail > 0 ? i.retail : null,
    currency,
    hasImage: false,
    notes: '',
    expiryDate: null,
    isActive: true,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
    priceUpdatedAt: i.whole > 0 ? now : null,
    deletedAt: null,
  }));
  await db.products.bulkAdd(products);
  return products.length;
}

/** Category names used by the earlier medicine demo. */
const OLD_DEMO_CATEGORIES = ['مسكنات', 'مضادات حيوية', 'أدوية', 'مستحضرات تجميل', 'مستلزمات طبية', 'فيتامينات'];
const CATALOG_FLAG = 'pharma-list:catalog-babypark-v1';

/**
 * Runs once per device: replaces the earlier demo medicines with the client's
 * real catalogue. Products the user entered are never touched; old demo
 * categories are removed only when empty. Never runs again, so items the user
 * deletes later stay deleted.
 */
export async function installCatalogOnce(): Promise<number> {
  try {
    if (localStorage.getItem(CATALOG_FLAG)) return 0;
    localStorage.setItem(CATALOG_FLAG, nowIso());
  } catch {
    return 0; // storage blocked: do not risk installing on every launch
  }
  await removeDemoData();
  await db.transaction('rw', db.categories, db.products, async () => {
    for (const c of await db.categories.toArray()) {
      if (!OLD_DEMO_CATEGORIES.includes(c.name.trim())) continue;
      if ((await db.products.where('categoryId').equals(c.id).count()) === 0) await db.categories.delete(c.id);
    }
  });
  return loadCatalog();
}
