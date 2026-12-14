import Dexie, { type EntityTable } from 'dexie';
import type { Category, Favorite, Invoice, PriceHistory, Product, ProductImage } from './types';

export class PharmaDB extends Dexie {
  products!: EntityTable<Product, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  priceHistory!: EntityTable<PriceHistory, 'id'>;
  favorites!: EntityTable<Favorite, 'id'>;
  images!: EntityTable<ProductImage, 'id'>;
  invoices!: EntityTable<Invoice, 'id'>;

  constructor(name = 'pharma-list') {
    super(name);
    // Schema versions must only ever be added, never edited or removed, so
    // that app updates migrate existing data instead of wiping it.
    this.version(1).stores({
      products: 'id, name, barcode, categoryId, createdAt, updatedAt, priceUpdatedAt',
      categories: 'id, sortOrder, name',
      priceHistory: 'id, productId, changedAt',
      favorites: 'id, &productId, createdAt',
      images: 'id',
    });
    // v2: invoices.
    this.version(2).stores({
      invoices: 'id, &number, date, customer, createdAt',
    });
  }
}

export const db = new PharmaDB();

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Fallback for older WebViews.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export const nowIso = () => new Date().toISOString();

/** Turns low-level storage errors into a readable Arabic message. */
export function storageErrorMessage(err: unknown): string {
  const name = (err as { name?: string; inner?: { name?: string } })?.name ?? '';
  const inner = (err as { inner?: { name?: string } })?.inner?.name ?? '';
  if (name === 'QuotaExceededError' || inner === 'QuotaExceededError') {
    return 'مساحة التخزين على الجهاز ممتلئة. احذف بعض الصور أو البيانات ثم أعد المحاولة.';
  }
  if (err instanceof ValidationError) return err.message;
  return 'تعذّر الحفظ. أعد المحاولة.';
}

export class ValidationError extends Error {
  constructor(
    message: string,
    public field?: string,
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}
