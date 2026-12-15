import { db, nowIso, uuid, ValidationError } from '../db/db';
import type { Invoice, InvoiceLang, InvoiceLine, PriceType, Product } from '../db/types';
import { getSettings } from '../lib/settings';

/** 1 → "0001". */
export const invoiceNo = (n: number) => String(n).padStart(4, '0');

export const PRICE_TYPE_LABEL: Record<PriceType, string> = { wholesale: 'جملة', retail: 'قطاعي' };
export const PRICE_TYPE_LABEL_EN: Record<PriceType, string> = { wholesale: 'Wholesale', retail: 'Retail' };
export const INVOICE_LANG_LABEL: Record<InvoiceLang, string> = { ar: 'العربية', en: 'English' };

/** The catalogue price for the chosen invoice type (retail falls back to wholesale). */
export function productPrice(p: Product, type: PriceType): number | null {
  if (type === 'retail') return p.retailPrice ?? p.sellingPrice;
  return p.sellingPrice;
}

/** Money is rounded to 2 decimals to avoid floating-point noise (0.1 + 0.2). */
const round2 = (n: number) => Math.round(n * 100) / 100;

export const lineTotal = (l: Pick<InvoiceLine, 'qty' | 'price'>) => round2((l.qty || 0) * (l.price || 0));

export function invoiceTotals(lines: Pick<InvoiceLine, 'qty' | 'price'>[]) {
  let total = 0;
  let qty = 0;
  for (const l of lines) {
    total += lineTotal(l);
    qty += l.qty || 0;
  }
  return { count: lines.length, qty: round2(qty), total: round2(total) };
}

/** A line counts once it has a name (empty trailing rows are ignored). */
export const isFilled = (l: Pick<InvoiceLine, 'name'>) => l.name.trim().length > 0;

export interface InvoiceDraft {
  date: string;
  customer: string;
  /** Sales representative; optional so older callers keep working. */
  rep?: string;
  priceType: PriceType;
  lang: InvoiceLang;
  lines: InvoiceLine[];
  notes: string;
}

export async function nextInvoiceNumber(): Promise<number> {
  const last = await db.invoices.orderBy('number').last();
  return (last?.number ?? 0) + 1;
}

function clean(draft: InvoiceDraft): InvoiceDraft {
  const lines = draft.lines
    .filter(isFilled)
    .map((l) => ({
      productId: l.productId,
      code: l.code.trim(),
      name: l.name.trim().replace(/\s+/g, ' '),
      qty: Number(l.qty) || 0,
      price: Number(l.price) || 0,
    }));
  if (!lines.length) throw new ValidationError('أضف صنفاً واحداً على الأقل', 'lines');
  lines.forEach((l, i) => {
    if (!(l.qty > 0)) throw new ValidationError(`الكمية في السطر ${i + 1} يجب أن تكون أكبر من صفر`, 'lines');
    if (l.price < 0) throw new ValidationError(`السعر في السطر ${i + 1} لا يمكن أن يكون سالباً`, 'lines');
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) throw new ValidationError('التاريخ غير صالح', 'date');
  return {
    ...draft,
    customer: draft.customer.trim().replace(/\s+/g, ' '),
    rep: (draft.rep ?? '').trim().replace(/\s+/g, ' ').slice(0, 80),
    notes: draft.notes.trim().slice(0, 500),
    lines,
  };
}

/** Creates a new invoice (with the next number) or updates an existing one. */
export async function saveInvoice(draft: InvoiceDraft, id?: string): Promise<Invoice> {
  const d = clean(draft);
  const total = invoiceTotals(d.lines).total;
  return db.transaction('rw', db.invoices, async () => {
    const now = nowIso();
    if (id) {
      const ex = await db.invoices.get(id);
      if (!ex) throw new ValidationError('الفاتورة غير موجودة');
      const next: Invoice = { ...ex, ...d, total, updatedAt: now };
      await db.invoices.put(next);
      return next;
    }
    const inv: Invoice = {
      id: uuid(),
      number: await nextInvoiceNumber(),
      ...d,
      total,
      currency: getSettings().currency,
      createdAt: now,
      updatedAt: now,
    };
    await db.invoices.add(inv);
    return inv;
  });
}

export const deleteInvoice = (id: string) => db.invoices.delete(id);

/** Previous customer names, most used first, for quick picking. */
export async function recentCustomers(limit = 30): Promise<string[]> {
  const counts = new Map<string, number>();
  for (const inv of await db.invoices.orderBy('createdAt').reverse().limit(500).toArray()) {
    if (inv.customer) counts.set(inv.customer, (counts.get(inv.customer) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([n]) => n);
}

/** Previous sales rep names, most used first. */
export async function recentReps(limit = 20): Promise<string[]> {
  const counts = new Map<string, number>();
  for (const inv of await db.invoices.orderBy('createdAt').reverse().limit(500).toArray()) {
    if (inv.rep) counts.set(inv.rep, (counts.get(inv.rep) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([n]) => n);
}

export const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
