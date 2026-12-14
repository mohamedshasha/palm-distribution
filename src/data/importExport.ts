import * as XLSX from 'xlsx';
import { db, nowIso, uuid } from '../db/db';
import type { Category, Product } from '../db/types';
import { parseNumber } from '../lib/format';
import { normalize } from '../lib/search';
import { getSettings } from '../lib/settings';
import { findOrCreateCategory } from './categories';
import { normalizeBarcode, normalizeDate } from './products';

// ---------------------------------------------------------------------------
// Field definitions shared by import, export and the template.

export type FieldKey =
  | 'id'
  | 'name'
  | 'scientificName'
  | 'strength'
  | 'dosageForm'
  | 'manufacturer'
  | 'packSize'
  | 'barcode'
  | 'category'
  | 'purchasePrice'
  | 'sellingPrice'
  | 'retailPrice'
  | 'currency'
  | 'notes'
  | 'expiryDate';

export interface FieldDef {
  key: FieldKey;
  label: string;
  required?: boolean;
  internal?: boolean;
  aliases: string[];
}

export const FIELDS: FieldDef[] = [
  { key: 'id', label: 'المعرف', internal: true, aliases: ['id', 'uuid', 'معرف', 'المعرف'] },
  { key: 'name', label: 'الاسم التجاري', required: true, aliases: ['name', 'trade name', 'brand', 'product', 'description', 'item', 'item name', 'البيان', 'الوصف', 'الاسم', 'اسم الصنف', 'الصنف', 'اسم الدواء'] },
  { key: 'scientificName', label: 'الاسم العلمي', aliases: ['scientific name', 'generic', 'active ingredient', 'المادة الفعالة', 'الاسم العلمي/المادة الفعالة'] },
  { key: 'strength', label: 'التركيز', aliases: ['strength', 'dose', 'concentration', 'التركيز'] },
  { key: 'dosageForm', label: 'الشكل الدوائي', aliases: ['dosage form', 'form', 'الشكل', 'الشكل الدوائي'] },
  { key: 'manufacturer', label: 'الشركة المصنعة', aliases: ['manufacturer', 'company', 'الشركة', 'الشركة المصنعة'] },
  { key: 'packSize', label: 'حجم العبوة', aliases: ['pack size', 'pack', 'package', 'العبوة', 'حجم العبوة'] },
  { key: 'barcode', label: 'الكود / الباركود', aliases: ['barcode', 'ean', 'gtin', 'code', 'item no', 'item no.', 'item code', 'sku', 'الباركود', 'الكود', 'رقم الصنف', 'كود الصنف'] },
  { key: 'category', label: 'التصنيف', aliases: ['category', 'التصنيف', 'الفئة', 'القسم'] },
  { key: 'purchasePrice', label: 'سعر الشراء', internal: true, aliases: ['purchase price', 'cost', 'سعر الشراء', 'التكلفة'] },
  { key: 'sellingPrice', label: 'سعر الجملة', required: true, aliases: ['selling price', 'price', 'whole', 'wholesale', 'wholesale price', 'سعر الجملة', 'الجملة', 'جملة', 'سعر البيع', 'السعر', 'سعر العرض'] },
  { key: 'retailPrice', label: 'سعر القطاعي', aliases: ['retail', 'retail price', 'consumer price', 'سعر القطاعي', 'القطاعي', 'قطاعي', 'سعر المستهلك', 'سعر التجزئة'] },
  { key: 'currency', label: 'العملة', aliases: ['currency', 'العملة'] },
  { key: 'expiryDate', label: 'تاريخ الانتهاء', aliases: ['expiry', 'expiry date', 'exp', 'exp date', 'الانتهاء', 'تاريخ الصلاحية', 'الصلاحية'] },
  { key: 'notes', label: 'ملاحظات', internal: true, aliases: ['notes', 'note', 'ملاحظات', 'ملاحظة'] },
];

export type Mapping = Record<FieldKey, number>; // column index or -1

// ---------------------------------------------------------------------------
// Reading files

export interface Sheet {
  headers: string[];
  rows: string[][];
}

export async function readSpreadsheet(file: File): Promise<Sheet> {
  const isCsv = /\.(csv|txt)$/i.test(file.name) || file.type === 'text/csv';
  let wb: XLSX.WorkBook;
  try {
    if (isCsv) {
      // Read as UTF-8 text so Arabic is decoded correctly.
      const text = (await file.text()).replace(/^﻿/, '');
      wb = XLSX.read(text, { type: 'string', raw: true });
    } else {
      wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    }
  } catch {
    throw new Error('تعذّرت قراءة الملف. تأكد أنه ملف Excel أو CSV صالح.');
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('الملف لا يحتوي على أي ورقة بيانات.');
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: false, blankrows: false });
  if (aoa.length === 0) throw new Error('الملف فارغ.');
  const headers = aoa[0].map((h) => String(h ?? '').trim());
  const rows = aoa
    .slice(1)
    .map((r) => headers.map((_, i) => String(r[i] ?? '').trim()))
    .filter((r) => r.some((c) => c !== ''));
  if (rows.length === 0) throw new Error('لا توجد صفوف بيانات تحت صف العناوين.');
  return { headers, rows };
}

/** Guesses which column holds which field from the header names. */
export function autoMap(headers: string[]): Mapping {
  const norm = headers.map((h) => normalize(h));
  const used = new Set<number>();
  const mapping = {} as Mapping;
  for (const f of FIELDS) {
    const candidates = [f.label, ...f.aliases].map(normalize);
    let idx = norm.findIndex((h, i) => !used.has(i) && candidates.includes(h));
    if (idx < 0) idx = norm.findIndex((h, i) => !used.has(i) && h && candidates.some((c) => h.includes(c)));
    mapping[f.key] = idx;
    if (idx >= 0) used.add(idx);
  }
  return mapping;
}

// ---------------------------------------------------------------------------
// Validation

export interface ImportOptions {
  mode: 'add-only' | 'upsert';
  /** Used for rows whose category cell is empty. '' = treat as an error. */
  defaultCategoryId: string;
  createMissingCategories: boolean;
}

export type RowStatus = 'new' | 'update' | 'skip' | 'error';

export interface ImportRow {
  rowNumber: number; // spreadsheet row number (header = 1)
  status: RowStatus;
  reason: string;
  values: Partial<Record<FieldKey, string>>;
  price: number | null;
  retailPrice: number | null;
  purchasePrice: number | null;
  existing?: Product;
}

export function analyzeRows(
  sheet: Sheet,
  mapping: Mapping,
  opts: ImportOptions,
  existing: Product[],
  categories: Category[],
): ImportRow[] {
  const byBarcode = new Map<string, Product>();
  const byId = new Map<string, Product>();
  for (const p of existing) {
    if (p.barcode) byBarcode.set(p.barcode, p);
    byId.set(p.id, p);
  }
  const catNames = new Set(categories.map((c) => c.name.trim().toLowerCase()));
  const seenBarcodes = new Map<string, number>();

  return sheet.rows.map((cells, i) => {
    const rowNumber = i + 2;
    const values: Partial<Record<FieldKey, string>> = {};
    for (const f of FIELDS) {
      const col = mapping[f.key];
      if (col >= 0) values[f.key] = (cells[col] ?? '').trim();
    }
    const errors: string[] = [];
    const barcode = normalizeBarcode(values.barcode);
    const id = values.id?.trim();
    const match = (id && byId.get(id)) || (barcode ? byBarcode.get(barcode) : undefined);

    const priceRaw = values.sellingPrice ?? '';
    const price = parseNumber(priceRaw);
    const ppRaw = values.purchasePrice ?? '';
    const purchasePrice = parseNumber(ppRaw);
    const rpRaw = values.retailPrice ?? '';
    const retailPrice = parseNumber(rpRaw);

    if (priceRaw && price === null) errors.push('سعر الجملة ليس رقماً');
    else if (price !== null && price < 0) errors.push('سعر الجملة سالب');
    if (rpRaw && retailPrice === null) errors.push('سعر القطاعي ليس رقماً');
    else if (retailPrice !== null && retailPrice < 0) errors.push('سعر القطاعي سالب');
    if (ppRaw && purchasePrice === null) errors.push('سعر الشراء ليس رقماً');
    else if (purchasePrice !== null && purchasePrice < 0) errors.push('سعر الشراء سالب');

    if (values.expiryDate && !normalizeDate(values.expiryDate)) errors.push('تاريخ الانتهاء غير صالح');

    if (barcode) {
      const prev = seenBarcodes.get(barcode);
      if (prev) errors.push(`الباركود مكرر في الملف (الصف ${prev})`);
      else seenBarcodes.set(barcode, rowNumber);
    }

    if (match && opts.mode === 'add-only' && !errors.length) {
      return {
        rowNumber,
        status: 'skip' as RowStatus,
        reason: `موجود مسبقاً («${match.name}»)`,
        values,
        price,
        retailPrice,
        purchasePrice,
        existing: match,
      };
    }

    if (!match) {
      if (!values.name) errors.push('الاسم التجاري فارغ');
      if (price === null && !priceRaw) errors.push('سعر الجملة فارغ');
      const cat = values.category?.trim();
      if (!cat && !opts.defaultCategoryId) errors.push('التصنيف فارغ');
      if (cat && !opts.createMissingCategories && !catNames.has(cat.toLowerCase())) {
        errors.push(`التصنيف «${cat}» غير موجود`);
      }
    } else if (values.category && !opts.createMissingCategories && !catNames.has(values.category.toLowerCase())) {
      errors.push(`التصنيف «${values.category}» غير موجود`);
    }

    // Barcode belongs to a different product than the id column points to.
    if (id && barcode && byId.get(id) && byBarcode.get(barcode) && byId.get(id) !== byBarcode.get(barcode)) {
      errors.push('الباركود مستخدم لصنف آخر');
    }

    let status: RowStatus;
    let reason = '';
    if (errors.length) {
      status = 'error';
      reason = errors.join('، ');
    } else if (match && opts.mode === 'add-only') {
      status = 'skip';
      reason = `موجود مسبقاً («${match.name}»)`;
    } else if (match) {
      status = 'update';
      reason = `تحديث «${match.name}»`;
    } else {
      status = 'new';
    }
    return { rowNumber, status, reason, values, price, retailPrice, purchasePrice, existing: match };
  });
}

export interface ImportReport {
  added: number;
  updated: number;
  skipped: number;
  errors: { rowNumber: number; reason: string }[];
}

/** Writes the analysed rows to the database. */
export async function runImport(rows: ImportRow[], opts: ImportOptions): Promise<ImportReport> {
  const report: ImportReport = { added: 0, updated: 0, skipped: 0, errors: [] };
  const settings = getSettings();
  const catCache = new Map<string, string>();
  const resolveCategory = async (name: string | undefined): Promise<string | null> => {
    const n = name?.trim();
    if (!n) return opts.defaultCategoryId || null;
    if (catCache.has(n)) return catCache.get(n)!;
    let id: string | null = null;
    if (opts.createMissingCategories) id = (await findOrCreateCategory(n)).id;
    else {
      const c = (await db.categories.toArray()).find((x) => x.name.trim().toLowerCase() === n.toLowerCase());
      id = c?.id ?? null;
    }
    if (id) catCache.set(n, id);
    return id;
  };

  // Create categories first (outside the product transaction).
  for (const r of rows) if (r.status === 'new' || r.status === 'update') await resolveCategory(r.values.category);

  await db.transaction('rw', db.products, db.priceHistory, db.categories, async () => {
    const now = nowIso();
    for (const r of rows) {
      if (r.status === 'error') {
        report.errors.push({ rowNumber: r.rowNumber, reason: r.reason });
        continue;
      }
      if (r.status === 'skip') {
        report.skipped++;
        continue;
      }
      const v = r.values;
      const barcode = normalizeBarcode(v.barcode);
      const categoryId = await resolveCategory(v.category);
      if (r.status === 'new') {
        if (barcode && (await db.products.where('barcode').equals(barcode).count()) > 0) {
          report.errors.push({ rowNumber: r.rowNumber, reason: 'الباركود مستخدم لصنف آخر' });
          continue;
        }
        const p: Product = {
          id: uuid(),
          name: v.name!.trim(),
          scientificName: v.scientificName ?? '',
          strength: v.strength ?? '',
          dosageForm: v.dosageForm ?? '',
          manufacturer: v.manufacturer ?? '',
          packSize: v.packSize ?? '',
          barcode,
          categoryId: categoryId!,
          purchasePrice: r.purchasePrice,
          sellingPrice: r.price,
          retailPrice: r.retailPrice,
          currency: v.currency || settings.currency,
          hasImage: false,
          notes: v.notes ?? '',
          expiryDate: normalizeDate(v.expiryDate),
          isActive: true,
          createdAt: now,
          updatedAt: now,
          priceUpdatedAt: r.price !== null ? now : null,
          deletedAt: null,
        };
        await db.products.add(p);
        report.added++;
      } else {
        const ex = await db.products.get(r.existing!.id);
        if (!ex) {
          report.errors.push({ rowNumber: r.rowNumber, reason: 'الصنف المراد تحديثه لم يعد موجوداً' });
          continue;
        }
        // Empty cells keep the existing value.
        const pick = (k: FieldKey, cur: string) => (v[k] !== undefined && v[k] !== '' ? v[k]! : cur);
        const next: Product = {
          ...ex,
          name: pick('name', ex.name),
          scientificName: pick('scientificName', ex.scientificName),
          strength: pick('strength', ex.strength),
          dosageForm: pick('dosageForm', ex.dosageForm),
          manufacturer: pick('manufacturer', ex.manufacturer),
          packSize: pick('packSize', ex.packSize),
          barcode: barcode ?? ex.barcode,
          categoryId: v.category ? (categoryId ?? ex.categoryId) : ex.categoryId,
          purchasePrice: r.purchasePrice ?? ex.purchasePrice,
          sellingPrice: r.price ?? ex.sellingPrice,
          retailPrice: r.retailPrice ?? ex.retailPrice ?? null,
          currency: pick('currency', ex.currency),
          notes: pick('notes', ex.notes),
          expiryDate: v.expiryDate ? normalizeDate(v.expiryDate) : (ex.expiryDate ?? null),
          isActive: true,
          deletedAt: null,
          updatedAt: now,
        };
        if (next.sellingPrice !== ex.sellingPrice) {
          next.priceUpdatedAt = now;
          await db.priceHistory.add({
            id: uuid(),
            productId: ex.id,
            oldPrice: ex.sellingPrice,
            newPrice: next.sellingPrice,
            currency: next.currency,
            changedAt: now,
            source: 'import',
          });
        }
        await db.products.put(next);
        report.updated++;
      }
    }
  });
  return report;
}

// ---------------------------------------------------------------------------
// Export and template

export interface ExportOptions {
  format: 'xlsx' | 'csv';
  includeInternal: boolean;
}

export function productsToRows(products: Product[], categories: Category[], includeInternal: boolean) {
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const fields = FIELDS.filter((f) => includeInternal || !f.internal);
  const header = [...fields.map((f) => f.label), 'آخر تحديث للسعر'];
  const body = products.map((p) => [
    ...fields.map((f) => {
      switch (f.key) {
        case 'category':
          return catName.get(p.categoryId) ?? '';
        case 'purchasePrice':
          return p.purchasePrice ?? '';
        case 'sellingPrice':
          return p.sellingPrice ?? '';
        case 'retailPrice':
          return p.retailPrice ?? '';
        case 'barcode':
          return p.barcode ?? '';
        case 'expiryDate':
          return p.expiryDate ?? '';
        default:
          return (p[f.key as keyof Product] as string) ?? '';
      }
    }),
    p.priceUpdatedAt ? p.priceUpdatedAt.slice(0, 10) : '',
  ]);
  return [header, ...body];
}

function rowsToBlob(aoa: (string | number)[][], format: 'xlsx' | 'csv'): Blob {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Keep barcodes as text so Excel does not turn them into 6.2E+12.
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  }
  ws['!cols'] = aoa[0].map((h) => ({ wch: Math.max(12, String(h).length + 4) }));
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'الأصناف');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function exportProducts(products: Product[], categories: Category[], opts: ExportOptions): Blob {
  const aoa = productsToRows(products, categories, opts.includeInternal);
  // Force barcode cells to strings.
  return rowsToBlob(aoa.map((r) => r.map((c) => (typeof c === 'number' ? c : String(c)))), opts.format);
}

export function templateBlob(format: 'xlsx' | 'csv'): Blob {
  const fields = FIELDS.filter((f) => f.key !== 'id');
  const header = fields.map((f) => f.label);
  const example: Record<string, string | number> = {
    name: 'صنف تجريبي',
    scientificName: 'Example',
    strength: '500mg',
    dosageForm: 'أقراص',
    manufacturer: 'شركة مثال',
    packSize: '20 قرص',
    barcode: '',
    category: 'بزازات',
    purchasePrice: '',
    sellingPrice: 1000,
    retailPrice: 1200,
    currency: getSettings().currency,
    notes: 'احذف هذا الصف قبل الاستيراد',
  };
  return rowsToBlob([header, fields.map((f) => example[f.key] ?? '')], format);
}
