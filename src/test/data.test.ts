import { buildImagePdf } from '../lib/pdfCanvas';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ValidationError } from '../db/db';
import { createBackup, parseBackup, restoreBackup } from '../data/backup';
import { createCategory, deleteCategory, ensureDefaultCategories, getCategories } from '../data/categories';
import { toggleFavorite } from '../data/favorites';
import { analyzeRows, autoMap, runImport, type Sheet } from '../data/importExport';
import { applyPriceChanges, computeNewPrice, getPriceHistory, previewBulk } from '../data/prices';
import {
  createProduct,
  emptyProductInput,
  getActiveProducts,
  purgeProduct,
  restoreProduct,
  trashProduct,
  updateProduct,
  productToInput,
  normalizeDate,
} from '../data/products';
import { CATALOG, CATALOG_COUNT, installCatalogOnce, loadCatalog } from '../data/catalog';
import { invoiceMoney } from '../lib/invoicePdf';
import { invoiceNo, invoiceTotals, productPrice, saveInvoice, deleteInvoice, nextInvoiceNumber, recentReps } from '../data/invoices';
import { __sha256ForTests, checkPin, setPin } from '../lib/admin';
import { formatPrice, parseNumber } from '../lib/format';
import { normalize, searchProducts, sortProducts } from '../lib/search';
import { resetSettingsForTests } from '../lib/settings';

async function catId() {
  await ensureDefaultCategories();
  return (await getCategories())[0].id;
}

beforeEach(async () => {
  resetSettingsForTests();
  await Promise.all([db.products, db.categories, db.priceHistory, db.favorites, db.images, db.invoices].map((t) => t.clear()));
});

describe('products', () => {
  it('creates, updates, trashes, restores and purges', async () => {
    const c = await catId();
    const p = await createProduct({ ...emptyProductInput(c), name: '  Panadol   Extra ', sellingPrice: 5000 });
    expect(p.name).toBe('Panadol Extra');
    expect(p.priceUpdatedAt).not.toBeNull();

    const u = await updateProduct(p.id, { ...productToInput(p), sellingPrice: 5500 });
    expect(u.sellingPrice).toBe(5500);
    const hist = await getPriceHistory(p.id);
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ oldPrice: 5000, newPrice: 5500 });

    await trashProduct(p.id);
    expect(await getActiveProducts()).toHaveLength(0);
    await restoreProduct(p.id);
    expect(await getActiveProducts()).toHaveLength(1);
    await purgeProduct(p.id);
    expect(await db.products.count()).toBe(0);
    expect(await db.priceHistory.count()).toBe(0);
  });

  it('validates required fields', async () => {
    const c = await catId();
    await expect(createProduct({ ...emptyProductInput(c), sellingPrice: 1 })).rejects.toMatchObject({ field: 'name' });
    await expect(createProduct({ ...emptyProductInput(c), name: 'x' })).rejects.toMatchObject({ field: 'sellingPrice' });
    await expect(createProduct({ ...emptyProductInput(c), name: 'x', sellingPrice: -1 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(createProduct({ ...emptyProductInput(''), name: 'x', sellingPrice: 1 })).rejects.toMatchObject({
      field: 'categoryId',
    });
  });

  it('rejects duplicate barcodes, including trashed ones', async () => {
    const c = await catId();
    const a = await createProduct({ ...emptyProductInput(c), name: 'A', sellingPrice: 1, barcode: ' 123 ' });
    expect(a.barcode).toBe('123');
    await expect(
      createProduct({ ...emptyProductInput(c), name: 'B', sellingPrice: 1, barcode: '123' }),
    ).rejects.toMatchObject({ field: 'barcode' });
    await trashProduct(a.id);
    await expect(
      createProduct({ ...emptyProductInput(c), name: 'B', sellingPrice: 1, barcode: '123' }),
    ).rejects.toThrow(/سلة المحذوفات/);
    // Products without barcode never clash.
    await createProduct({ ...emptyProductInput(c), name: 'C', sellingPrice: 1 });
    await createProduct({ ...emptyProductInput(c), name: 'D', sellingPrice: 1 });
  });
});

describe('search', () => {
  it('normalises Arabic and matches multiple fields', async () => {
    expect(normalize('  أمُوكسِيـسيلين  ')).toBe('اموكسيسيلين');
    const c = await catId();
    await createProduct({ ...emptyProductInput(c), name: 'Panadol Extra', scientificName: 'Paracetamol', strength: '500mg', sellingPrice: 5 });
    await createProduct({ ...emptyProductInput(c), name: 'فيتامين سي', barcode: '6221234', sellingPrice: 9 });
    const all = await getActiveProducts();
    expect(searchProducts(all, 'PANA').map((p) => p.name)).toEqual(['Panadol Extra']);
    expect(searchProducts(all, 'paracetamol 500')).toHaveLength(1);
    expect(searchProducts(all, 'فيتامين')).toHaveLength(1);
    expect(searchProducts(all, '٦٢٢١')).toHaveLength(1); // Arabic-Indic digits
    expect(searchProducts(all, 'xyz')).toHaveLength(0);
    expect(sortProducts(all, 'price-desc')[0].name).toBe('فيتامين سي');
  });
});

describe('favorites and categories', () => {
  it('toggles favorites', async () => {
    const c = await catId();
    const p = await createProduct({ ...emptyProductInput(c), name: 'A', sellingPrice: 1 });
    expect(await toggleFavorite(p.id)).toBe(true);
    expect(await toggleFavorite(p.id)).toBe(false);
    expect(await db.favorites.count()).toBe(0);
  });

  it('moves products when deleting a used category', async () => {
    const c = await catId();
    const other = await createCategory({ name: 'جديد', icon: 'pill', color: '#fff' });
    const p = await createProduct({ ...emptyProductInput(c), name: 'A', sellingPrice: 1 });
    await expect(deleteCategory(c)).rejects.toBeInstanceOf(ValidationError);
    await deleteCategory(c, other.id);
    expect((await db.products.get(p.id))!.categoryId).toBe(other.id);
  });
});

describe('bulk prices', () => {
  it('computes and applies changes with history', async () => {
    expect(computeNewPrice(1000, { mode: 'percent', direction: 'increase', value: 10, rounding: 'none' })).toBe(1100);
    expect(computeNewPrice(1000, { mode: 'fixed', direction: 'decrease', value: 2000, rounding: 'none' })).toBe(0);
    expect(computeNewPrice(1234, { mode: 'percent', direction: 'increase', value: 0, rounding: '100' })).toBe(1200);
    expect(computeNewPrice(null, { mode: 'percent', direction: 'increase', value: 5, rounding: 'none' })).toBeNull();

    const c = await catId();
    const a = await createProduct({ ...emptyProductInput(c), name: 'A', sellingPrice: 100 });
    const b = await createProduct({ ...emptyProductInput(c), name: 'B', sellingPrice: 200 });
    const rows = previewBulk([a, b], { mode: 'percent', direction: 'increase', value: 50, rounding: 'none' });
    expect(rows.map((r) => r.newPrice)).toEqual([150, 300]);
    const n = await applyPriceChanges(rows.map((r) => ({ productId: r.product.id, newPrice: r.newPrice })));
    expect(n).toBe(2);
    expect((await db.products.get(a.id))!.sellingPrice).toBe(150);
    expect(await db.priceHistory.count()).toBe(2);
  });
});

describe('import', () => {
  it('maps columns, flags errors and imports', async () => {
    const c = await catId();
    await createProduct({ ...emptyProductInput(c), name: 'Existing', sellingPrice: 10, barcode: '111' });
    const sheet: Sheet = {
      headers: ['الاسم التجاري', 'Barcode', 'السعر', 'التصنيف', 'الشركة'],
      rows: [
        ['New One', '222', '1,500', 'أدوية', 'X'],
        ['Existing renamed', '111', '20', '', ''],
        ['', '333', '5', 'أدوية', ''],
        ['Dup', '222', '5', 'أدوية', ''],
        ['Bad price', '', 'abc', 'أدوية', ''],
        ['New cat', '', '٧٥', 'تصنيف جديد', ''],
      ],
    };
    const mapping = autoMap(sheet.headers);
    expect(mapping.name).toBe(0);
    expect(mapping.barcode).toBe(1);
    expect(mapping.sellingPrice).toBe(2);
    expect(mapping.category).toBe(3);
    expect(mapping.manufacturer).toBe(4);

    const opts = { mode: 'upsert' as const, defaultCategoryId: '', createMissingCategories: true };
    const rows = analyzeRows(sheet, mapping, opts, await db.products.toArray(), await getCategories());
    expect(rows.map((r) => r.status)).toEqual(['new', 'update', 'error', 'error', 'error', 'new']);

    const report = await runImport(rows, opts);
    expect(report).toMatchObject({ added: 2, updated: 1, skipped: 0 });
    expect(report.errors.map((e) => e.rowNumber)).toEqual([4, 5, 6]);
    const all = await getActiveProducts();
    expect(all.find((p) => p.barcode === '111')!.name).toBe('Existing renamed');
    expect(all.find((p) => p.barcode === '111')!.sellingPrice).toBe(20);
    expect(all.find((p) => p.name === 'New cat')!.sellingPrice).toBe(75);
    expect((await getCategories()).some((x) => x.name === 'تصنيف جديد')).toBe(true);

    const addOnly = analyzeRows(sheet, mapping, { ...opts, mode: 'add-only' }, await db.products.toArray(), await getCategories());
    expect(addOnly[1].status).toBe('skip');
  });
});

describe('backup', () => {
  it('round-trips data and refuses foreign files', async () => {
    await loadCatalog();
    const p = (await getActiveProducts())[0];
    await toggleFavorite(p.id);
    await saveInvoice({ date: '2026-12-14', customer: 'صيدلية', priceType: 'wholesale', lang: 'ar', notes: '', lines: [{ productId: p.id, code: '', name: p.name, qty: 2, price: 100 }] });
    setPin('1234');
    const backup = await createBackup();
    expect(JSON.stringify(backup)).not.toContain('pinHash');
    const text = JSON.stringify(backup);

    await Promise.all([db.products.clear(), db.favorites.clear(), db.invoices.clear()]);

    const { backup: parsed, summary } = parseBackup(text);
    expect(summary.products).toBe(CATALOG_COUNT);
    expect(summary.favorites).toBe(1);
    expect(summary.invoices).toBe(1);
    await restoreBackup(parsed, 'replace');
    expect(await db.products.count()).toBe(CATALOG_COUNT);
    expect(await db.favorites.count()).toBe(1);
    expect(await db.invoices.count()).toBe(1);
    expect(checkPin('1234')).toBe(true); // PIN untouched by restore

    // Old backups (no invoices) still restore.
    const old = JSON.parse(text);
    delete old.data.invoices;
    await restoreBackup(parseBackup(JSON.stringify(old)).backup, 'merge');
    expect(await db.invoices.count()).toBe(1);

    expect(() => parseBackup('{}')).toThrow();
    expect(() => parseBackup('not json')).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...backup, formatVersion: 99 }))).toThrow(/أحدث/);
  });
});

describe('client catalogue', () => {
  it('replaces the old demo medicines once and keeps user products', async () => {
    localStorage.removeItem('pharma-list:catalog-babypark-v1');
    // A device from the previous version: medicine categories, demo items, one real item.
    const old = await createCategory({ name: 'مسكنات', icon: 'tablets', color: '#fff' });
    const kept = await createCategory({ name: 'أدوية', icon: 'pill', color: '#fff' });
    const demo = await createProduct({ ...emptyProductInput(old.id), name: 'Panadol', sellingPrice: 1 });
    await db.products.update(demo.id, { isDemo: true });
    await createProduct({ ...emptyProductInput(kept.id), name: 'Real item', sellingPrice: 10 });

    expect(await installCatalogOnce()).toBe(CATALOG_COUNT);
    const names = (await getCategories()).map((c) => c.name);
    expect(names).not.toContain('مسكنات'); // emptied old category removed
    expect(names).toContain('أدوية'); // still holds the user's product
    expect(names).toEqual(expect.arrayContaining(['بزازات', 'حلمات', 'سكاتات وعضاضات', 'أدوات الطعام', 'العناية بالطفل', 'مستلزمات الأم']));
    expect(await db.products.get(demo.id)).toBeUndefined();
    expect(await db.products.count()).toBe(CATALOG_COUNT + 1);

    // Once only, and loading again never duplicates by item code.
    expect(await installCatalogOnce()).toBe(0);
    expect(await loadCatalog()).toBe(0);
  });

  it('stores wholesale and retail prices; 0 means not priced', async () => {
    await loadCatalog();
    const bottle = (await db.products.where('barcode').equals('BPA269').first())!;
    expect(bottle.sellingPrice).toBe(16800);
    expect(bottle.retailPrice).toBe(20160);
    expect(productPrice(bottle, 'wholesale')).toBe(16800);
    expect(productPrice(bottle, 'retail')).toBe(20160);
    const unpriced = (await db.products.where('barcode').equals('SA011L').first())!;
    expect(unpriced.sellingPrice).toBeNull();
    expect(new Set(CATALOG.map((i) => i.code)).size).toBe(CATALOG.length); // codes unique
  });
});

describe('invoices', () => {
  it('computes totals, numbers sequentially and ignores empty lines', async () => {
    expect(invoiceTotals([{ qty: 3, price: 0.1 }, { qty: 2, price: 16800 }])).toEqual({ count: 2, qty: 5, total: 33600.3 });
    const base = { date: '2026-12-14', customer: '  صيدلية   النيل ', priceType: 'wholesale' as const, lang: 'ar' as const, notes: '' };
    const a = await saveInvoice({
      ...base,
      lines: [
        { productId: null, code: 'BPA269', name: 'بزازة', qty: 2, price: 16800 },
        { productId: null, code: '', name: '   ', qty: 0, price: 0 },
      ],
    });
    expect(a.number).toBe(1);
    expect(invoiceNo(a.number)).toBe('0001');
    expect(a.lines).toHaveLength(1);
    expect(a.total).toBe(33600);
    expect(a.customer).toBe('صيدلية النيل');
    expect(a.rep).toBe('');
    const withRep = await saveInvoice({ ...base, rep: '  أحمد   علي ', lines: [{ productId: null, code: '', name: 'x', qty: 1, price: 1 }] });
    expect(withRep.rep).toBe('أحمد علي');
    expect(await recentReps()).toEqual(['أحمد علي']);
    await deleteInvoice(withRep.id);
    const b = await saveInvoice({ ...base, lines: [{ productId: null, code: '', name: 'x', qty: 1, price: 5 }] });
    expect(b.number).toBe(2);

    const edited = await saveInvoice({ ...base, lines: [{ productId: null, code: '', name: 'x', qty: 4, price: 5 }] }, b.id);
    expect(edited.number).toBe(2);
    expect(edited.total).toBe(20);

    await expect(saveInvoice({ ...base, lines: [] })).rejects.toBeInstanceOf(ValidationError);
    await expect(saveInvoice({ ...base, lines: [{ productId: null, code: '', name: 'x', qty: 0, price: 5 }] })).rejects.toBeInstanceOf(ValidationError);

    await deleteInvoice(a.id);
    expect(await nextInvoiceNumber()).toBe(3);

    // English invoices keep their language; amounts use the currency code.
    const en = await saveInvoice({ ...base, lang: 'en', lines: [{ productId: null, code: '', name: 'x', qty: 2, price: 35700 }] });
    expect((await db.invoices.get(en.id))!.lang).toBe('en');
    expect(invoiceMoney(en.total, en)).toBe('71,400 SDG');
    expect(invoiceMoney(en.total, { ...en, lang: undefined })).toBe('71,400 جنيه'); // older invoices = Arabic
  });
});
describe('formatting and pin', () => {
  it('formats prices and parses numbers', () => {
    expect(formatPrice(5500, 'SDG')).toBe('5,500 جنيه');
    expect(formatPrice(null, 'SDG')).toBe('بلا سعر');
    expect(parseNumber('١٢٫٥')).toBe(12.5);
    expect(parseNumber('1,250')).toBe(1250);
    expect(parseNumber('12a')).toBeNull();
    expect(normalizeDate('31/12/2026')).toBe('2026-12-31');
    expect(normalizeDate('2026-12-31')).toBe('2026-12-31');
    expect(normalizeDate('02/2027')).toBe('2027-02-28');
    expect(normalizeDate('31/02/2026')).toBeNull();
    expect(normalizeDate('')).toBeNull();
  });
  it('hashes with a correct sha256', () => {
    expect(__sha256ForTests('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    setPin('2468');
    expect(checkPin('2468')).toBe(true);
    expect(checkPin('1111')).toBe(false);
  });
});

describe('price list PDF', () => {
  it('writes a valid PDF structure with one page per image', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const bytes = buildImagePdf([
      { jpeg, width: 10, height: 14 },
      { jpeg, width: 10, height: 14 },
    ]);
    const s = new TextDecoder('latin1').decode(bytes);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    // Every xref offset must point at the start of its object.
    const xrefAt = Number(s.match(/startxref\n(\d+)/)![1]);
    expect(s.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const offsets = [...s.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(8);
    offsets.forEach((o, i) => expect(s.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});