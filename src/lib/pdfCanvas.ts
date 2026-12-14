/**
 * Shared tools for the app's PDFs (price list, invoices), fully offline and
 * without libraries: pages are drawn on canvases (so the browser shapes Arabic
 * correctly) and embedded in the PDF as JPEG images.
 */

/** Drawing resolution: 150 dpi. An A4 page is 1240 × 1754 px. */
export const DPI = 150;
export const A4_W = 1240;
export const A4_H = 1754;
export const MARGIN = 64;

export const FONT = "'Cairo', Tahoma, 'Segoe UI', sans-serif";
export const C = {
  primary: '#087f5b',
  primaryDark: '#075e45',
  text: '#0f172a',
  body: '#334155',
  muted: '#64748b',
  border: '#dfe7e4',
  headBg: '#eef6f2',
  catBg: '#f3f6f5',
  zebra: '#fbfcfc',
  warn: '#b45309',
};

export function font(weight: number, size: number) {
  return `${weight} ${size}px ${FONT}`;
}

export interface TextOpts {
  weight?: number;
  size?: number;
  color?: string;
  maxW?: number;
  align?: 'right' | 'left' | 'center';
}

/** Draws text (right-aligned by default), cut with "…" when wider than maxW. Returns the drawn width. */
export function text(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, opts: TextOpts = {}): number {
  const { weight = 400, size = 22, color = C.text, maxW, align = 'right' } = opts;
  ctx.font = font(weight, size);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  let s = str;
  if (maxW && ctx.measureText(s).width > maxW) {
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    s = s.trimEnd() + '…';
  }
  // English-only text (e.g. "30 Tablets") must keep its own word order.
  ctx.direction = /[؀-ۿ]/.test(s) ? 'rtl' : 'ltr';
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}

/** Splits text into at most maxLines lines that fit maxW (last line cut with "…"). */
export function wrapText(ctx: CanvasRenderingContext2D, str: string, maxW: number, f: string, maxLines = 2): string[] {
  ctx.font = f;
  const words = str.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = lines.slice(maxLines - 1).join(' ');
    return kept;
  }
  return lines;
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Waits for the app font so canvas text uses it, not a fallback. */
export async function loadFonts() {
  if (!document.fonts) return;
  await Promise.all([400, 700, 800].map((w) => document.fonts.load(font(w, 24), 'فاتورة أسعار'))).catch(() => undefined);
  await document.fonts.ready;
}

/** Draws the logo inside a box, keeping its proportions, anchored top-left. */
export function drawLogo(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, maxW: number, maxH: number) {
  const s = Math.min(maxW / img.width, maxH / img.height);
  ctx.drawImage(img, x, y, img.width * s, img.height * s);
}

export function newPage(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.ceil(height);
  const ctx = canvas.getContext('2d')!;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject) : reject(new Error('canvas'))),
      'image/jpeg',
      0.9,
    );
  });
}

/**
 * Minimal PDF writer: one full-page JPEG image per page. Each page takes the
 * size of its image (at 150 dpi), so a short invoice gets a short page.
 */
export function buildImagePdf(pages: { jpeg: Uint8Array; width: number; height: number }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (d: string | Uint8Array) => {
    const u = typeof d === 'string' ? enc.encode(d) : d;
    chunks.push(u);
    len += u.length;
  };
  const obj = (num: number, ...body: (string | Uint8Array)[]) => {
    offsets[num] = len;
    push(`${num} 0 obj\n`);
    body.forEach(push);
    push('\nendobj\n');
  };
  const pt = (px: number) => Math.round((px * 72 * 100) / DPI) / 100;

  const n = pages.length;
  const total = 2 + n * 3;
  push('%PDF-1.4\n%âãÏÓ\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach((p, i) => {
    const pn = 3 + i * 3;
    const PW = pt(p.width);
    const PH = pt(p.height);
    obj(
      pn,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${pn + 2} 0 R >> >> /Contents ${pn + 1} 0 R >>`,
    );
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    obj(pn + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(
      pn + 2,
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
      p.jpeg,
      '\nendstream',
    );
  });
  const xref = len;
  push(`xref\n0 ${total + 1}\n0000000000 65535 f \n`);
  for (let k = 1; k <= total; k++) push(`${String(offsets[k]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export async function canvasesToPdf(canvases: HTMLCanvasElement[]): Promise<Blob> {
  const pages = [];
  for (const c of canvases) pages.push({ jpeg: await canvasToJpeg(c), width: c.width, height: c.height });
  return new Blob([buildImagePdf(pages) as BlobPart], { type: 'application/pdf' });
}
