import { db, nowIso } from '../db/db';
import type { Category, Favorite, Invoice, PriceHistory, Product, ProductImage } from '../db/types';
import { getSettings, SENSITIVE_SETTING_KEYS, updateSettings, type Settings } from '../lib/settings';

export const BACKUP_FORMAT = 'pharma-list-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  createdAt: string;
  data: {
    products: Product[];
    categories: Category[];
    priceHistory: PriceHistory[];
    favorites: Favorite[];
    images?: ProductImage[];
    /** Added in app v2; older backups have none. */
    invoices?: Invoice[];
  };
  settings: Partial<Settings>;
}

export interface BackupSummary {
  createdAt: string;
  appVersion: string;
  products: number;
  activeProducts: number;
  categories: number;
  priceHistory: number;
  favorites: number;
  images: number;
  invoices: number;
}

const appVersion = () => (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev');

export async function createBackup(includeImages = true): Promise<BackupFile> {
  const [products, categories, priceHistory, favorites, images, invoices] = await Promise.all([
    db.products.toArray(),
    db.categories.toArray(),
    db.priceHistory.toArray(),
    db.favorites.toArray(),
    includeImages ? db.images.toArray() : Promise.resolve(undefined),
    db.invoices.toArray(),
  ]);
  const settings: Partial<Settings> = { ...getSettings() };
  for (const k of SENSITIVE_SETTING_KEYS) delete settings[k];
  delete settings.lastBackupAt;
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: appVersion(),
    createdAt: nowIso(),
    data: { products, categories, priceHistory, favorites, invoices, ...(images ? { images } : {}) },
    settings,
  };
}

export function backupFileName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `pharma-list-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Parses and validates a backup. Throws an Arabic error message on failure. */
export function parseBackup(text: string): { backup: BackupFile; summary: BackupSummary } {
  let obj: BackupFile;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('الملف ليس ملف JSON صالحاً.');
  }
  if (!obj || obj.format !== BACKUP_FORMAT) throw new Error('هذا الملف ليس نسخة احتياطية من فارما ليست.');
  if (typeof obj.formatVersion !== 'number') throw new Error('إصدار تنسيق النسخة غير معروف.');
  if (obj.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error('هذه النسخة أُنشئت بإصدار أحدث من التطبيق. حدّث التطبيق ثم أعد المحاولة.');
  }
  const d = obj.data;
  if (!d || !Array.isArray(d.products) || !Array.isArray(d.categories)) {
    throw new Error('بيانات النسخة ناقصة أو تالفة.');
  }
  d.priceHistory = Array.isArray(d.priceHistory) ? d.priceHistory : [];
  d.favorites = Array.isArray(d.favorites) ? d.favorites : [];
  d.invoices = Array.isArray(d.invoices) ? d.invoices : [];
  for (const p of d.products) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') throw new Error('يوجد صنف تالف في النسخة.');
  }
  for (const c of d.categories) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') throw new Error('يوجد تصنيف تالف في النسخة.');
  }
  return {
    backup: obj,
    summary: {
      createdAt: obj.createdAt,
      appVersion: obj.appVersion,
      products: d.products.length,
      activeProducts: d.products.filter((p) => p.isActive !== false).length,
      categories: d.categories.length,
      priceHistory: d.priceHistory.length,
      favorites: d.favorites.length,
      images: d.images?.length ?? 0,
      invoices: d.invoices.length,
    },
  };
}

/**
 * Restores a backup.
 * - replace: wipes current data first.
 * - merge: adds/overwrites records by id and keeps everything else.
 */
export async function restoreBackup(backup: BackupFile, mode: 'replace' | 'merge'): Promise<void> {
  const d = backup.data;
  const tables = [db.products, db.categories, db.priceHistory, db.favorites, db.images, db.invoices];
  await db.transaction('rw', tables, async () => {
    if (mode === 'replace') await Promise.all(tables.map((t) => t.clear()));
    await db.categories.bulkPut(d.categories);
    // Fill fields added in later versions so older backups stay valid.
    await db.products.bulkPut(
      d.products.map((p) => ({
        ...p,
        isActive: p.isActive !== false,
        hasImage: !!p.hasImage && !!d.images?.some((i) => i.id === p.id),
        barcode: p.barcode || null,
      })),
    );
    await db.priceHistory.bulkPut(d.priceHistory);
    if (mode === 'merge') {
      // favorites has a unique productId index: skip duplicates.
      const existing = new Set((await db.favorites.toArray()).map((f) => f.productId));
      await db.favorites.bulkPut(d.favorites.filter((f) => !existing.has(f.productId)));
    } else {
      await db.favorites.bulkPut(d.favorites);
    }
    if (d.images) await db.images.bulkPut(d.images);
    const invoices = d.invoices ?? [];
    if (mode === 'merge') {
      // Invoice numbers are unique: keep the local invoice when numbers clash.
      const taken = new Map((await db.invoices.toArray()).map((i) => [i.number, i.id]));
      await db.invoices.bulkPut(invoices.filter((i) => !taken.has(i.number) || taken.get(i.number) === i.id));
    } else {
      await db.invoices.bulkPut(invoices);
    }
  });
  if (backup.settings) {
    const safe: Partial<Settings> = { ...backup.settings };
    for (const k of SENSITIVE_SETTING_KEYS) delete safe[k];
    delete safe.lastBackupAt;
    updateSettings(safe);
  }
}

/** Erases every record. Used by the "delete all data" setting. */
export async function wipeAllData() {
  const tables = [db.products, db.categories, db.priceHistory, db.favorites, db.images, db.invoices];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()));
  });
}
