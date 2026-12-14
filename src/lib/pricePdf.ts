import type { Product } from '../db/types';
import { formatDate, formatPrice } from './format';
import { A4_H, A4_W, C, canvasesToPdf, drawLogo, font, loadFonts, loadImage, MARGIN, newPage, text, wrapText } from './pdfCanvas';

/**
 * Price list as a real PDF (A4 pages). Columns with no data are left out, so a
 * list of items without strength or pack size doesn't fill up with dashes.
 * Purchase prices are never drawn.
 */

export { buildImagePdf } from './pdfCanvas';

export interface PriceListGroup {
  name: string;
  items: Product[];
}

export interface PriceListPdfOptions {
  title: string; // business name
  groups: PriceListGroup[];
  meta: string; // "بتاريخ … • 20 صنف • …"
  hasDemo: boolean;
  logoUrl?: string;
  signature?: string;
}

const W = A4_W;
const H = A4_H;
const M = MARGIN;
const CW = W - M * 2;

const ROW_H = 84;
const CAT_H = 52;
const THEAD_H = 52;
const FOOTER_H = 70;

type ColKey = 'code' | 'name' | 'str' | 'pack' | 'co' | 'whole' | 'retail';
interface Col {
  key: ColKey;
  label: string;
  w: number;
}

/** Picks the columns this list needs, from right to left. */
export function priceListColumns(products: Product[]): { cols: Col[]; sharedMaker: string | null } {
  const has = (f: (p: Product) => unknown) => products.some((p) => !!f(p));
  const makers = new Set(products.map((p) => p.manufacturer.trim()));
  const sharedMaker = makers.size === 1 && [...makers][0] ? [...makers][0] : null;
  const hasRetail = has((p) => p.retailPrice != null);
  const cols: Col[] = [];
  if (has((p) => p.barcode)) cols.push({ key: 'code', label: 'الكود', w: 150 });
  cols.push({ key: 'name', label: 'الصنف', w: 0 });
  if (has((p) => p.strength)) cols.push({ key: 'str', label: 'التركيز', w: 140 });
  if (has((p) => p.packSize || p.dosageForm)) cols.push({ key: 'pack', label: 'العبوة', w: 170 });
  if (!sharedMaker && has((p) => p.manufacturer)) cols.push({ key: 'co', label: 'الشركة', w: 170 });
  cols.push({ key: 'whole', label: hasRetail ? 'سعر الجملة' : 'السعر', w: 190 });
  if (hasRetail) cols.push({ key: 'retail', label: 'سعر القطاعي', w: 180 });
  const name = cols.find((c) => c.key === 'name')!;
  name.w = CW - cols.reduce((s, c) => s + c.w, 0);
  return { cols, sharedMaker };
}

type Line = { kind: 'cat'; name: string; count: number } | { kind: 'item'; p: Product; zebra: boolean };

function paginate(groups: PriceListGroup[], firstTop: number, otherTop: number): Line[][] {
  const pages: Line[][] = [[]];
  let y = firstTop + THEAD_H;
  const limit = H - M - FOOTER_H;
  for (const g of groups) {
    // Keep a category title together with at least its first item.
    if (y + CAT_H + ROW_H > limit) {
      pages.push([]);
      y = otherTop + THEAD_H;
    }
    pages[pages.length - 1].push({ kind: 'cat', name: g.name, count: g.items.length });
    y += CAT_H;
    g.items.forEach((p, i) => {
      if (y + ROW_H > limit) {
        pages.push([]);
        y = otherTop + THEAD_H;
      }
      pages[pages.length - 1].push({ kind: 'item', p, zebra: i % 2 === 1 });
      y += ROW_H;
    });
  }
  return pages;
}

function drawTableHead(ctx: CanvasRenderingContext2D, cols: Col[], y: number) {
  ctx.fillStyle = C.headBg;
  ctx.fillRect(M, y, CW, THEAD_H);
  let x = W - M;
  for (const col of cols) {
    text(ctx, col.label, x - 16, y + THEAD_H / 2, { weight: 800, size: 21, color: C.primaryDark, maxW: col.w - 20 });
    x -= col.w;
  }
  ctx.fillStyle = C.primary;
  ctx.fillRect(M, y + THEAD_H - 3, CW, 3);
}

function drawLine(ctx: CanvasRenderingContext2D, cols: Col[], line: Line, y: number) {
  if (line.kind === 'cat') {
    ctx.fillStyle = C.catBg;
    ctx.fillRect(M, y, CW, CAT_H);
    ctx.fillStyle = C.primary;
    ctx.fillRect(W - M - 6, y, 6, CAT_H);
    text(ctx, `${line.name} (${line.count})`, W - M - 22, y + CAT_H / 2, { weight: 800, size: 23, color: C.primaryDark });
    return;
  }
  const p = line.p;
  if (line.zebra) {
    ctx.fillStyle = C.zebra;
    ctx.fillRect(M, y, CW, ROW_H);
  }
  ctx.fillStyle = C.border;
  ctx.fillRect(M, y + ROW_H - 1, CW, 1);

  const mid = y + ROW_H / 2;
  let x = W - M;
  for (const col of cols) {
    const r = x - 16;
    const maxW = col.w - 26;
    switch (col.key) {
      case 'code':
        text(ctx, p.barcode ?? '', r, mid, { weight: 700, size: 19, color: C.muted, maxW });
        break;
      case 'name':
        if (p.scientificName) {
          text(ctx, p.name, r, mid - 14, { weight: 700, size: 24, maxW });
          text(ctx, p.scientificName, r, mid + 18, { size: 19, color: C.muted, maxW });
        } else {
          const lines = wrapText(ctx, p.name, maxW, font(700, 23), 2);
          if (lines.length === 1) text(ctx, lines[0], r, mid, { weight: 700, size: 23, maxW });
          else lines.forEach((l, i) => text(ctx, l, r, mid + (i ? 15 : -15), { weight: 700, size: 23, maxW }));
        }
        break;
      case 'str':
        text(ctx, p.strength || '—', r, mid, { size: 21, color: C.body, maxW });
        break;
      case 'pack':
        text(ctx, p.packSize || p.dosageForm || '—', r, mid, { size: 21, color: C.body, maxW });
        break;
      case 'co':
        text(ctx, p.manufacturer || '—', r, mid, { size: 21, color: C.body, maxW });
        break;
      case 'whole': {
        const priced = p.sellingPrice != null;
        text(ctx, formatPrice(p.sellingPrice, p.currency), r, mid - 12, { weight: 800, size: 24, color: priced ? C.primary : C.warn, maxW });
        text(ctx, formatDate(p.priceUpdatedAt ?? p.updatedAt), r, mid + 20, { size: 17, color: C.muted });
        break;
      }
      case 'retail':
        text(ctx, p.retailPrice != null ? formatPrice(p.retailPrice, p.currency) : '—', r, mid - 12, { weight: 700, size: 22, color: C.text, maxW });
        break;
    }
    x -= col.w;
  }
}

function drawFooter(ctx: CanvasRenderingContext2D, page: number, total: number, opts: PriceListPdfOptions) {
  const y = H - M - 20;
  ctx.fillStyle = C.border;
  ctx.fillRect(M, y - 30, CW, 2);
  text(ctx, `صفحة ${page} من ${total}`, W - M, y, { size: 19, color: C.muted });
  if (opts.signature) text(ctx, opts.signature, M, y, { size: 18, color: C.muted, align: 'left' });
}

/** Renders the pages; returns one canvas per A4 page. */
export async function renderPriceListPages(opts: PriceListPdfOptions): Promise<HTMLCanvasElement[]> {
  await loadFonts();
  const logo = opts.logoUrl ? await loadImage(opts.logoUrl) : null;
  const { cols, sharedMaker } = priceListColumns(opts.groups.flatMap((g) => g.items));
  const meta = sharedMaker ? `${opts.meta} • ${sharedMaker}` : opts.meta;

  const firstTop = M + 250 + (opts.hasDemo ? 34 : 0);
  const otherTop = M + 70;
  const pages = paginate(opts.groups, firstTop, otherTop);

  return pages.map((lines, i) => {
    const { canvas, ctx } = newPage(W, H);
    let y: number;
    if (i === 0) {
      if (logo) drawLogo(ctx, logo, M, M, 360, 130);
      text(ctx, 'قائمة أسعار', W - M, M + 34, { weight: 800, size: 50, color: C.primaryDark });
      text(ctx, opts.title, W - M, M + 100, { weight: 700, size: 34, color: C.primary, maxW: CW - 400 });
      text(ctx, meta, W - M, M + 152, { size: 22, color: C.muted, maxW: CW });
      text(ctx, 'الأسعار قابلة للتغيير. يظهر تاريخ آخر تحديث تحت كل سعر.', W - M, M + 188, { size: 20, color: C.muted });
      if (opts.hasDemo) {
        text(ctx, 'تتضمن القائمة بيانات توضيحية غير حقيقية.', W - M, M + 222, { weight: 700, size: 20, color: C.warn });
      }
      ctx.fillStyle = C.primary;
      ctx.fillRect(M, firstTop - 22, CW, 5);
      y = firstTop;
    } else {
      text(ctx, `قائمة أسعار — ${opts.title}`, W - M, M + 20, { weight: 700, size: 24, color: C.primaryDark, maxW: CW });
      ctx.fillStyle = C.primary;
      ctx.fillRect(M, otherTop - 22, CW, 3);
      y = otherTop;
    }

    const top = y;
    drawTableHead(ctx, cols, y);
    y += THEAD_H;
    for (const line of lines) {
      drawLine(ctx, cols, line, y);
      y += line.kind === 'cat' ? CAT_H : ROW_H;
    }
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(M, top, CW, y - top);

    drawFooter(ctx, i + 1, pages.length, opts);
    return canvas;
  });
}

export async function buildPriceListPdf(opts: PriceListPdfOptions): Promise<Blob> {
  return canvasesToPdf(await renderPriceListPages(opts));
}
