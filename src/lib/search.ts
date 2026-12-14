import type { Product } from '../db/types';

/**
 * Normalises text for matching: lower-cases Latin, unifies common Arabic
 * letter variants, strips diacritics/tatweel, converts Arabic-Indic digits
 * and collapses whitespace.
 */
export function normalize(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '') // tashkeel + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

const cache = new WeakMap<Product, string>();

/** Concatenated searchable fields of a product (memoised per object). */
export function haystack(p: Product): string {
  let h = cache.get(p);
  if (h === undefined) {
    h = normalize(
      [p.name, p.scientificName, p.strength, p.manufacturer, p.barcode ?? '', p.dosageForm, p.packSize].join(' | '),
    );
    cache.set(p, h);
  }
  return h;
}

/**
 * Every whitespace-separated token in the query must appear somewhere in the
 * product's fields, so "pan 500" finds "Panadol 500mg".
 */
export function matches(p: Product, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  const h = haystack(p);
  return q.split(' ').every((t) => h.includes(t));
}

/** Higher is better: exact barcode, then name prefix, then name contains. */
export function score(p: Product, query: string): number {
  const q = normalize(query);
  if (!q) return 0;
  if (p.barcode && normalize(p.barcode) === q) return 100;
  const name = normalize(p.name);
  if (name === q) return 90;
  if (name.startsWith(q)) return 80;
  if (name.includes(q)) return 60;
  if (normalize(p.scientificName).includes(q)) return 40;
  return 10;
}

export function searchProducts(products: Product[], query: string): Product[] {
  const q = query.trim();
  if (!q) return products;
  return products
    .filter((p) => matches(p, q))
    .map((p) => ({ p, s: score(p, q) }))
    .sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name, 'ar'))
    .map((x) => x.p);
}

export type SortKey = 'name' | 'price-asc' | 'price-desc' | 'updated' | 'added';

export function sortProducts(list: Product[], key: SortKey): Product[] {
  const arr = [...list];
  const priceOf = (p: Product, missing: number) => (p.sellingPrice ?? missing);
  switch (key) {
    case 'name':
      return arr.sort((a, b) => a.name.localeCompare(b.name, 'ar', { sensitivity: 'base' }));
    case 'price-asc':
      return arr.sort((a, b) => priceOf(a, Infinity) - priceOf(b, Infinity));
    case 'price-desc':
      return arr.sort((a, b) => priceOf(b, -Infinity) - priceOf(a, -Infinity));
    case 'added':
      return arr.sort((a, b) => (b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0));
    case 'updated':
      return arr.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0));
  }
}
