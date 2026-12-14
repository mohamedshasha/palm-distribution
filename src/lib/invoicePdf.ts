import { invoiceNo, invoiceTotals, lineTotal, PRICE_TYPE_LABEL, PRICE_TYPE_LABEL_EN } from '../data/invoices';
import type { Invoice, InvoiceLang } from '../db/types';
import { formatDate, formatNumber, formatPrice } from './format';
import { A4_H, A4_W, C, canvasesToPdf, drawLogo, font, loadFonts, loadImage, MARGIN, newPage, text, wrapText } from './pdfCanvas';
import { CURRENCIES, getSettings, type Settings } from './settings';

/**
 * Draws an invoice, in Arabic (right to left) or English (left to right).
 * The table has exactly one row per item — no empty rows — and the page ends
 * right after the totals, so a short invoice gives a short page instead of a
 * mostly empty A4. Long invoices continue on more A4 pages; only the last one
 * is trimmed to its content. Item names are printed as stored.
 */

export interface InvoicePdfOptions {
  invoice: Invoice;
  title: string; // business name
  logoUrl?: string;
  /** Developer credit, per language. */
  signature?: { ar: string; en: string };
}

const W = A4_W;
const M = MARGIN;
const CW = W - M * 2;

const HEAD_FIRST = 300; // logo, title, info box
const HEAD_NEXT = 80; // "invoice 0001 (continued)"
const THEAD_H = 56;
const ROW_1 = 62; // one-line row
const ROW_2 = 88; // name on two lines
const FOOT_H = 64;

const LABELS = {
  ar: {
    invoice: 'فاتورة',
    number: 'رقم الفاتورة:',
    date: 'التاريخ:',
    customer: 'العميل:',
    priceType: 'نوع السعر:',
    idx: '#',
    code: 'الكود',
    item: 'الصنف',
    qty: 'الكمية',
    price: 'السعر',
    total: 'الإجمالي',
    count: 'عدد الأصناف',
    totalQty: 'إجمالي الكمية',
    grand: 'الإجمالي',
    notes: 'ملاحظات:',
    seller: 'توقيع البائع',
    receiver: 'توقيع المستلم',
    continued: (n: string) => `فاتورة رقم ${n} — تابع`,
    page: (i: number, n: number) => `صفحة ${i} من ${n}`,
  },
  en: {
    invoice: 'INVOICE',
    number: 'Invoice No.:',
    date: 'Date:',
    customer: 'Customer:',
    priceType: 'Price type:',
    idx: '#',
    code: 'Code',
    item: 'Item',
    qty: 'Qty',
    price: 'Unit price',
    total: 'Amount',
    count: 'Items',
    totalQty: 'Total quantity',
    grand: 'TOTAL',
    notes: 'Notes:',
    seller: 'Seller signature',
    receiver: 'Receiver signature',
    continued: (n: string) => `Invoice ${n} (continued)`,
    page: (i: number, n: number) => `Page ${i} of ${n}`,
  },
};

export const invoiceLang = (inv: Invoice): InvoiceLang => inv.lang ?? 'ar';

/** Amount with currency, in the invoice's language. English uses codes (71,400 SDG) or $ / €. */
export function invoiceMoney(value: number, inv: Invoice, s: Settings = getSettings()): string {
  if (invoiceLang(inv) === 'ar') return formatPrice(value, inv.currency, s);
  const n = formatNumber(value, { ...s, arabicDigits: false });
  const sym = CURRENCIES.find((c) => c.code === inv.currency)?.symbol;
  if (sym === '$' || sym === '€') return `${sym}${n}`;
  return `${n} ${inv.currency}`;
}

type ColKey = 'idx' | 'code' | 'name' | 'qty' | 'price' | 'total';
interface Col {
  key: ColKey;
  label: string;
  w: number;
}

function columns(inv: Invoice, L: (typeof LABELS)['ar']): Col[] {
  const cols: Col[] = [{ key: 'idx', label: L.idx, w: 64 }];
  if (inv.lines.some((l) => l.code)) cols.push({ key: 'code', label: L.code, w: 150 });
  cols.push(
    { key: 'name', label: L.item, w: 0 },
    { key: 'qty', label: L.qty, w: 120 },
    { key: 'price', label: L.price, w: 170 },
    { key: 'total', label: L.total, w: 200 },
  );
  const name = cols.find((c) => c.key === 'name')!;
  name.w = CW - cols.reduce((s, c) => s + c.w, 0);
  return cols;
}

interface Row {
  i: number;
  nameLines: string[];
  h: number;
}

/** Everything below the table: totals, notes, signatures. */
function tailHeight(noteLines: string[]) {
  return 30 + 3 * 54 + (noteLines.length ? 40 + noteLines.length * 34 : 0) + 150;
}

/** Rounded rectangle path, with a plain rectangle on browsers without roundRect. */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

export async function renderInvoicePages(o: InvoicePdfOptions): Promise<HTMLCanvasElement[]> {
  await loadFonts();
  const inv = o.invoice;
  const lang = invoiceLang(inv);
  const L = LABELS[lang];
  const rtl = lang === 'ar';
  const settings = getSettings();
  const nf = rtl ? settings : { ...settings, arabicDigits: false };
  const num = (n: number) => formatNumber(n, nf);
  const qtyText = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const dateText = formatDate(`${inv.date}T00:00:00`, nf);

  // Layout helpers: "start" is the reading side (right in Arabic, left in English).
  type Align = 'left' | 'right' | 'center';
  const START: Align = rtl ? 'right' : 'left';
  const END: Align = rtl ? 'left' : 'right';
  /** x of a point `off` px from the start edge of the content area. */
  const at = (off: number) => (rtl ? W - M - off : M + off);
  /** Left edge of a box `w` wide whose start side is `off` from the content start. */
  const boxX = (off: number, w: number) => (rtl ? W - M - off - w : M + off);

  const logo = o.logoUrl ? await loadImage(o.logoUrl) : null;
  const cols = columns(inv, L);
  const nameW = cols.find((c) => c.key === 'name')!.w - 28;

  // Measure rows and notes.
  const m = newPage(10, 10).ctx;
  const rows: Row[] = inv.lines.map((l, i) => {
    const nameLines = wrapText(m, l.name, nameW, font(700, 23), 2);
    return { i, nameLines, h: nameLines.length > 1 ? ROW_2 : ROW_1 };
  });
  const noteLines = inv.notes ? inv.notes.split('\n').flatMap((p) => wrapText(m, p, CW - 40, font(400, 21), 4)).slice(0, 8) : [];
  const tailH = tailHeight(noteLines);

  // Lay out pages.
  const limit = A4_H - M - FOOT_H;
  type Page = { rows: Row[]; first: boolean; tail: boolean; height: number };
  const pages: Page[] = [{ rows: [], first: true, tail: false, height: A4_H }];
  let y = M + HEAD_FIRST + THEAD_H;
  for (const r of rows) {
    if (y + r.h > limit) {
      pages.push({ rows: [], first: false, tail: false, height: A4_H });
      y = M + HEAD_NEXT + THEAD_H;
    }
    pages[pages.length - 1].rows.push(r);
    y += r.h;
  }
  if (y + tailH > limit) {
    pages.push({ rows: [], first: false, tail: true, height: 0 });
    y = M + HEAD_NEXT;
  } else pages[pages.length - 1].tail = true;
  const last = pages[pages.length - 1];
  last.height = y + tailH + FOOT_H + M / 2;

  const totals = invoiceTotals(inv.lines);
  const priceLabel = rtl ? PRICE_TYPE_LABEL[inv.priceType] : PRICE_TYPE_LABEL_EN[inv.priceType];

  return pages.map((pg, pi) => {
    const { canvas, ctx } = newPage(W, pg.height);
    let y: number;

    if (pg.first) {
      if (logo) {
        // Logo on the end side, title on the start side.
        const s = Math.min(320 / logo.width, 130 / logo.height);
        drawLogo(ctx, logo, rtl ? M : W - M - logo.width * s, M - 6, 320, 130);
      }
      text(ctx, L.invoice, at(0), M + 30, { weight: 800, size: rtl ? 52 : 50, color: C.primaryDark, align: START });
      text(ctx, o.title, at(0), M + 94, { weight: 700, size: 30, color: C.primary, maxW: CW - 380, align: START });
      ctx.fillStyle = C.primary;
      ctx.fillRect(M, M + 140, CW, 5);

      // Info box.
      const by = M + 165;
      ctx.fillStyle = '#f6faf8';
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 2;
      roundRect(ctx, M, by, CW, 110, 14);
      ctx.fill();
      ctx.stroke();
      const half = CW / 2;
      const kv = (k: string, v: string, off: number, yy: number, maxW: number) => {
        const x = at(off);
        const kw = text(ctx, k, x, yy, { size: 22, color: C.muted, align: START });
        const vx = rtl ? x - kw - 10 : x + kw + 10;
        text(ctx, v, vx, yy, { weight: 700, size: 24, color: C.text, maxW: maxW - kw - 10, align: START });
      };
      kv(L.number, invoiceNo(inv.number), 24, by + 32, half - 40);
      kv(L.date, dateText, half + 10, by + 32, half - 40);
      kv(L.customer, inv.customer || '—', 24, by + 78, half - 40);
      kv(L.priceType, priceLabel, half + 10, by + 78, half - 40);
      y = M + HEAD_FIRST;
    } else {
      text(ctx, L.continued(invoiceNo(inv.number)), at(0), M + 20, { weight: 700, size: 26, color: C.primaryDark, align: START });
      text(ctx, o.title, at(CW), M + 20, { size: 22, color: C.muted, align: END, maxW: CW / 2 });
      ctx.fillStyle = C.primary;
      ctx.fillRect(M, M + 50, CW, 3);
      y = M + HEAD_NEXT;
    }

    // Table: header + exactly one row per item.
    if (pg.rows.length) {
      const top = y;
      ctx.fillStyle = C.headBg;
      ctx.fillRect(M, y, CW, THEAD_H);
      // Cell anchor for a column: centred, start-aligned, or (numbers in English) end-aligned.
      const anchor = (c: Col, off: number): [number, Align] => {
        if (c.key === 'idx' || c.key === 'qty') return [at(off + c.w / 2), 'center'];
        if (!rtl && (c.key === 'price' || c.key === 'total')) return [at(off + c.w - 16), END];
        return [at(off + 16), START];
      };
      let off = 0;
      for (const c of cols) {
        const [x, align] = anchor(c, off);
        text(ctx, c.label, x, y + THEAD_H / 2, { weight: 800, size: 22, color: C.primaryDark, align });
        off += c.w;
      }
      ctx.fillStyle = C.primary;
      ctx.fillRect(M, y + THEAD_H - 3, CW, 3);
      y += THEAD_H;

      for (const r of pg.rows) {
        const l = inv.lines[r.i];
        if (r.i % 2 === 1) {
          ctx.fillStyle = C.zebra;
          ctx.fillRect(M, y, CW, r.h);
        }
        const mid = y + r.h / 2;
        let off = 0;
        for (const c of cols) {
          const [x, align] = anchor(c, off);
          const maxW = c.w - 26;
          switch (c.key) {
            case 'idx':
              text(ctx, String(r.i + 1), x, mid, { size: 21, color: C.muted, align });
              break;
            case 'code':
              text(ctx, l.code, x, mid, { weight: 700, size: 19, color: C.muted, maxW, align });
              break;
            case 'name':
              if (r.nameLines.length === 1) text(ctx, r.nameLines[0], x, mid, { weight: 700, size: 23, maxW, align });
              else r.nameLines.forEach((s, k) => text(ctx, s, x, mid + (k ? 16 : -16), { weight: 700, size: 23, maxW, align }));
              break;
            case 'qty':
              text(ctx, qtyText(l.qty), x, mid, { weight: 700, size: 23, align });
              break;
            case 'price':
              text(ctx, num(l.price), x, mid, { size: 23, color: C.body, maxW, align });
              break;
            case 'total':
              text(ctx, num(lineTotal(l)), x, mid, { weight: 800, size: 24, color: C.text, maxW, align });
              break;
          }
          off += c.w;
        }
        ctx.fillStyle = C.border;
        ctx.fillRect(M, y + r.h - 1, CW, 1);
        y += r.h;
      }
      // Grid: outer border and column separators.
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 2;
      ctx.strokeRect(M, top, CW, y - top);
      let sep = 0;
      for (const c of cols.slice(0, -1)) {
        sep += c.w;
        ctx.fillStyle = C.border;
        ctx.fillRect(at(sep), top, 1, y - top);
      }
    }

    if (pg.tail) {
      y += 30;
      // Totals box on the end side.
      const bw = 520;
      const bx = boxX(CW - 520, bw);
      const labelX = rtl ? bx + bw - 20 : bx + 20;
      const valueX = rtl ? bx + 20 : bx + bw - 20;
      const items: [string, string, boolean][] = [
        [L.count, String(totals.count), false],
        [L.totalQty, qtyText(totals.qty), false],
        [L.grand, invoiceMoney(totals.total, inv, nf), true],
      ];
      items.forEach(([k, v, strong], i) => {
        const yy = y + i * 54;
        if (strong) {
          ctx.fillStyle = C.primary;
          roundRect(ctx, bx, yy, bw, 54, 10);
          ctx.fill();
        } else {
          ctx.fillStyle = C.border;
          ctx.fillRect(bx, yy + 53, bw, 1);
        }
        text(ctx, k, labelX, yy + 27, { weight: strong ? 800 : 400, size: strong ? 25 : 22, color: strong ? '#fff' : C.muted, align: START });
        text(ctx, v, valueX, yy + 27, { weight: 800, size: strong ? 28 : 23, color: strong ? '#fff' : C.text, align: END });
      });
      y += 3 * 54;

      if (noteLines.length) {
        y += 40;
        text(ctx, L.notes, at(0), y, { weight: 700, size: 22, color: C.text, align: START });
        noteLines.forEach((s) => {
          y += 34;
          text(ctx, s, at(0), y, { size: 21, color: C.body, maxW: CW, align: START });
        });
      }

      // Signatures: seller on the start side, receiver on the end side.
      y += 110;
      const sw = 300;
      ctx.fillStyle = C.muted;
      ctx.fillRect(boxX(0, sw), y, sw, 2);
      ctx.fillRect(boxX(CW - sw, sw), y, sw, 2);
      text(ctx, L.seller, at(sw / 2), y + 26, { size: 20, color: C.muted, align: 'center' });
      text(ctx, L.receiver, at(CW - sw / 2), y + 26, { size: 20, color: C.muted, align: 'center' });
    }

    // Footer.
    const fy = pg.height - M / 2 - 22;
    ctx.fillStyle = C.border;
    ctx.fillRect(M, fy - 26, CW, 2);
    if (pages.length > 1) text(ctx, L.page(pi + 1, pages.length), at(0), fy, { size: 18, color: C.muted, align: START });
    const sig = o.signature?.[lang];
    if (sig) text(ctx, sig, at(CW), fy, { size: 18, color: C.muted, align: END });
    return canvas;
  });
}

export async function buildInvoicePdf(o: InvoicePdfOptions): Promise<Blob> {
  return canvasesToPdf(await renderInvoicePages(o));
}

export const invoiceFileName = (inv: Invoice) => `invoice-${invoiceNo(inv.number)}-${inv.date}.pdf`;
