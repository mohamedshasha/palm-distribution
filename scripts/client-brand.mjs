// Builds the client's brand assets from its logo image using a local Edge/Chrome:
//   public/client-logo.png   trimmed full logo (header, print, splash)
//   public/client-mark.png   the bag/leaf mark only (used for app icons)
// Then run `npm run icons` to regenerate the PWA icons from the mark.
// Usage: node scripts/client-brand.mjs [path-to-logo-image]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2] || path.join(root, 'client-logo-source.jpg');
const mime = /\.png$/i.test(src) ? 'image/png' : 'image/jpeg';
const dataUrl = `data:${mime};base64,${fs.readFileSync(src).toString('base64')}`;

// Mark region as a fraction of the source image (bag + leaf "P" + swoosh).
const MARK = { x0: 0, y0: 0, x1: Number(process.env.MARK_X1 || 0.457), y1: Number(process.env.MARK_Y1 || 0.665) };

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
const page = await browser.newPage();
const out = await page.evaluate(
  async ({ dataUrl, MARK }) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    const ink = (x, y) => {
      const i = (y * W + x) * 4;
      return px[i] < 235 || px[i + 1] < 235 || px[i + 2] < 235;
    };
    // Bounding box of non-white pixels inside a region.
    const bbox = (x0, y0, x1, y1) => {
      let minX = x1, minY = y1, maxX = x0, maxY = y0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++)
          if (ink(x, y)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
      return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    };
    // Crop, making near-white pixels transparent so it sits on any background.
    const crop = (b, pad, maxW) => {
      const scale = Math.min(1, maxW / (b.w + pad * 2));
      const o = document.createElement('canvas');
      o.width = Math.round((b.w + pad * 2) * scale);
      o.height = Math.round((b.h + pad * 2) * scale);
      const octx = o.getContext('2d');
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(c, b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 0, 0, o.width, o.height);
      const d = octx.getImageData(0, 0, o.width, o.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const m = Math.min(d.data[i], d.data[i + 1], d.data[i + 2]);
        if (m > 245) d.data[i + 3] = 0;
        else if (m > 215) d.data[i + 3] = Math.round(((245 - m) / 30) * 255);
      }
      octx.putImageData(d, 0, 0);
      return o.toDataURL('image/png').split(',')[1];
    };
    const full = bbox(0, 0, W, H);
    const mark = bbox(Math.floor(MARK.x0 * W), Math.floor(MARK.y0 * H), Math.floor(MARK.x1 * W), Math.floor(MARK.y1 * H));
    return { logo: crop(full, 8, 900), mark: crop(mark, 6, 600), full, markBox: mark };
  },
  { dataUrl, MARK },
);
await browser.close();
fs.writeFileSync(path.join(root, 'public', 'client-logo.png'), Buffer.from(out.logo, 'base64'));
fs.writeFileSync(path.join(root, 'public', 'client-mark.png'), Buffer.from(out.mark, 'base64'));
console.log('logo box', out.full, 'mark box', out.markBox);
