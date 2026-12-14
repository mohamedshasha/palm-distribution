import { db, nowIso, uuid, ValidationError } from '../db/db';
import type { PriceHistory, Product } from '../db/types';

export type BulkMode = 'percent' | 'fixed' | 'set';
export type BulkDirection = 'increase' | 'decrease';
export type Rounding = 'none' | '1' | '10' | '50' | '100' | '500' | '1000';

export interface BulkRule {
  mode: BulkMode;
  direction: BulkDirection;
  value: number;
  rounding: Rounding;
}

export interface BulkPreviewRow {
  product: Product;
  oldPrice: number | null;
  newPrice: number;
}

export function roundPrice(v: number, r: Rounding): number {
  if (r === 'none') return Math.round(v * 100) / 100;
  const step = Number(r);
  return Math.round(v / step) * step;
}

export function computeNewPrice(old: number | null, rule: BulkRule): number | null {
  if (rule.mode === 'set') return roundPrice(rule.value, rule.rounding);
  if (old === null) return null; // cannot adjust a missing price
  const sign = rule.direction === 'increase' ? 1 : -1;
  const raw = rule.mode === 'percent' ? old * (1 + (sign * rule.value) / 100) : old + sign * rule.value;
  return Math.max(0, roundPrice(raw, rule.rounding));
}

export function validateRule(rule: BulkRule) {
  if (!Number.isFinite(rule.value) || rule.value < 0) throw new ValidationError('أدخل قيمة صحيحة غير سالبة', 'value');
  if (rule.mode === 'percent' && rule.direction === 'decrease' && rule.value > 100) {
    throw new ValidationError('نسبة التخفيض لا يمكن أن تتجاوز 100%', 'value');
  }
}

/** Builds the review list. Products whose price would not change are excluded. */
export function previewBulk(products: Product[], rule: BulkRule): BulkPreviewRow[] {
  validateRule(rule);
  const rows: BulkPreviewRow[] = [];
  for (const p of products) {
    const np = computeNewPrice(p.sellingPrice, rule);
    if (np === null || np === p.sellingPrice) continue;
    rows.push({ product: p, oldPrice: p.sellingPrice, newPrice: np });
  }
  return rows;
}

/** Applies a reviewed list atomically, logging history. Returns affected count. */
export async function applyPriceChanges(
  rows: { productId: string; newPrice: number }[],
  source = 'bulk',
): Promise<number> {
  const now = nowIso();
  let affected = 0;
  await db.transaction('rw', db.products, db.priceHistory, async () => {
    for (const r of rows) {
      const p = await db.products.get(r.productId);
      if (!p || p.sellingPrice === r.newPrice) continue;
      await db.products.update(p.id, { sellingPrice: r.newPrice, priceUpdatedAt: now, updatedAt: now });
      await db.priceHistory.add({
        id: uuid(),
        productId: p.id,
        oldPrice: p.sellingPrice,
        newPrice: r.newPrice,
        currency: p.currency,
        changedAt: now,
        source,
      });
      affected++;
    }
  });
  return affected;
}

export async function setSinglePrice(productId: string, newPrice: number) {
  if (!Number.isFinite(newPrice) || newPrice < 0) throw new ValidationError('أدخل سعراً صحيحاً غير سالب');
  return applyPriceChanges([{ productId, newPrice }], 'edit');
}

export function getPriceHistory(productId: string): Promise<PriceHistory[]> {
  return db.priceHistory.where('productId').equals(productId).reverse().sortBy('changedAt');
}
