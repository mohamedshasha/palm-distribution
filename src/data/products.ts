import { db, nowIso, uuid, ValidationError } from '../db/db';
import type { Product, ProductInput } from '../db/types';
import { getSettings } from '../lib/settings';

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function normalizeBarcode(b: string | null | undefined): string | null {
  const v = clean(b).replace(/\s/g, '');
  return v ? v : null;
}

/**
 * Accepts YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY or MM/YYYY (end of month) and
 * returns YYYY-MM-DD, or null when empty/invalid.
 */
export function normalizeDate(input: string | null | undefined): string | null {
  const s = clean(input).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (!s) return null;
  let y: number, m: number, d: number;
  let r: RegExpMatchArray | null;
  if ((r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [d, m, y] = [+r[1], +r[2], +r[3]];
  else if ((r = s.match(/^(\d{1,2})[-/.](\d{4})$/))) {
    [m, y] = [+r[1], +r[2]];
    d = new Date(y, m, 0).getDate();
  } else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Validates and normalises form input. Throws ValidationError with the field name. */
export function validateProductInput(input: ProductInput): ProductInput {
  const name = clean(input.name);
  if (!name) throw new ValidationError('الاسم التجاري مطلوب', 'name');
  if (name.length > 150) throw new ValidationError('الاسم التجاري طويل جداً', 'name');
  if (!input.categoryId) throw new ValidationError('اختر التصنيف', 'categoryId');
  if (input.sellingPrice === null || input.sellingPrice === undefined || Number.isNaN(input.sellingPrice)) {
    throw new ValidationError('سعر الجملة مطلوب', 'sellingPrice');
  }
  if (input.sellingPrice < 0) throw new ValidationError('السعر لا يمكن أن يكون سالباً', 'sellingPrice');
  if (input.retailPrice !== null && input.retailPrice !== undefined) {
    if (Number.isNaN(input.retailPrice)) throw new ValidationError('سعر القطاعي غير صالح', 'retailPrice');
    if (input.retailPrice < 0) throw new ValidationError('السعر لا يمكن أن يكون سالباً', 'retailPrice');
  }
  if (input.purchasePrice !== null && input.purchasePrice !== undefined) {
    if (Number.isNaN(input.purchasePrice)) throw new ValidationError('سعر الشراء غير صالح', 'purchasePrice');
    if (input.purchasePrice < 0) throw new ValidationError('السعر لا يمكن أن يكون سالباً', 'purchasePrice');
  }
  if (!clean(input.currency)) throw new ValidationError('اختر العملة', 'currency');
  const expiryDate = normalizeDate(input.expiryDate);
  if (clean(input.expiryDate) && !expiryDate) throw new ValidationError('تاريخ غير صالح', 'expiryDate');
  return {
    expiryDate,
    ...input,
    name,
    scientificName: clean(input.scientificName),
    strength: clean(input.strength),
    dosageForm: clean(input.dosageForm),
    manufacturer: clean(input.manufacturer),
    packSize: clean(input.packSize),
    barcode: normalizeBarcode(input.barcode),
    notes: (input.notes ?? '').trim().slice(0, 500),
    purchasePrice: input.purchasePrice ?? null,
    retailPrice: input.retailPrice ?? null,
    currency: clean(input.currency),
  };
}

/** Returns the product (active or in trash) already using this barcode, if any. */
export async function findByBarcode(barcode: string, exceptId?: string): Promise<Product | undefined> {
  const list = await db.products.where('barcode').equals(barcode).toArray();
  return list.find((p) => p.id !== exceptId);
}

async function assertBarcodeFree(barcode: string | null, exceptId?: string) {
  if (!barcode) return;
  const other = await findByBarcode(barcode, exceptId);
  if (other) {
    const where = other.isActive ? `«${other.name}»` : `«${other.name}» (في سلة المحذوفات)`;
    throw new ValidationError(`هذا الباركود مستخدم مسبقاً للصنف ${where}`, 'barcode');
  }
}

export async function createProduct(
  raw: ProductInput,
  opts: { image?: string | null } = {},
): Promise<Product> {
  const input = validateProductInput(raw);
  const now = nowIso();
  const product: Product = {
    ...input,
    id: uuid(),
    hasImage: !!opts.image,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    priceUpdatedAt: input.sellingPrice !== null ? now : null,
    deletedAt: null,
  };
  await db.transaction('rw', db.products, db.images, async () => {
    await assertBarcodeFree(product.barcode);
    await db.products.add(product);
    if (opts.image) await db.images.put({ id: product.id, dataUrl: opts.image });
  });
  return product;
}

/**
 * Updates a product. A change of selling price is recorded in price history.
 * `image`: undefined = leave as is, null = remove, string = replace.
 */
export async function updateProduct(
  id: string,
  raw: ProductInput,
  opts: { image?: string | null; source?: string } = {},
): Promise<Product> {
  const input = validateProductInput(raw);
  return db.transaction('rw', db.products, db.images, db.priceHistory, async () => {
    const existing = await db.products.get(id);
    if (!existing) throw new ValidationError('الصنف غير موجود');
    await assertBarcodeFree(input.barcode, id);
    const now = nowIso();
    const priceChanged = existing.sellingPrice !== input.sellingPrice;
    const next: Product = {
      ...existing,
      ...input,
      isActive: existing.isActive,
      updatedAt: now,
      priceUpdatedAt: priceChanged ? now : existing.priceUpdatedAt,
    };
    if (opts.image !== undefined) {
      if (opts.image) await db.images.put({ id, dataUrl: opts.image });
      else await db.images.delete(id);
      next.hasImage = !!opts.image;
    }
    await db.products.put(next);
    if (priceChanged) {
      await db.priceHistory.add({
        id: uuid(),
        productId: id,
        oldPrice: existing.sellingPrice,
        newPrice: input.sellingPrice,
        currency: input.currency,
        changedAt: now,
        source: opts.source ?? 'edit',
      });
    }
    return next;
  });
}

/** Moves a product to the trash (soft delete). */
export async function trashProduct(id: string): Promise<void> {
  const now = nowIso();
  await db.products.update(id, { isActive: false, deletedAt: now, updatedAt: now });
}

export async function restoreProduct(id: string): Promise<void> {
  await db.products.update(id, { isActive: true, deletedAt: null, updatedAt: nowIso() });
}

/** Permanently removes a product and everything attached to it. */
export async function purgeProduct(id: string): Promise<void> {
  await db.transaction('rw', [db.products, db.images, db.favorites, db.priceHistory], async () => {
    await db.products.delete(id);
    await db.images.delete(id);
    await db.favorites.where('productId').equals(id).delete();
    await db.priceHistory.where('productId').equals(id).delete();
  });
}

export async function emptyTrash(): Promise<number> {
  const trashed = await db.products.filter((p) => !p.isActive).primaryKeys();
  for (const id of trashed) await purgeProduct(id);
  return trashed.length;
}

export const getActiveProducts = () => db.products.filter((p) => p.isActive).toArray();
export const getTrashedProducts = () => db.products.filter((p) => !p.isActive).toArray();

export function emptyProductInput(categoryId = ''): ProductInput {
  return {
    name: '',
    scientificName: '',
    strength: '',
    dosageForm: '',
    manufacturer: '',
    packSize: '',
    barcode: null,
    categoryId,
    purchasePrice: null,
    sellingPrice: null,
    retailPrice: null,
    currency: getSettings().currency,
    notes: '',
    expiryDate: null,
  };
}

export function productToInput(p: Product): ProductInput {
  return {
    name: p.name,
    scientificName: p.scientificName,
    strength: p.strength,
    dosageForm: p.dosageForm,
    manufacturer: p.manufacturer,
    packSize: p.packSize,
    barcode: p.barcode,
    categoryId: p.categoryId,
    purchasePrice: p.purchasePrice,
    sellingPrice: p.sellingPrice,
    retailPrice: p.retailPrice ?? null,
    currency: p.currency,
    notes: p.notes,
    expiryDate: p.expiryDate ?? null,
    isDemo: p.isDemo,
  };
}

/** Common dosage forms offered as suggestions in the form. */
export const DOSAGE_FORMS = [
  'أقراص',
  'كبسولات',
  'شراب',
  'معلق',
  'حقن',
  'قطرة',
  'مرهم',
  'كريم',
  'جل',
  'بخاخ',
  'تحاميل',
  'فوار',
  'محلول',
  'أكياس',
  'مستلزم طبي',
];
