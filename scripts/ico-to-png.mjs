// Converts the brand icon.ico into public/brand-logo.png (largest frame) via Edge.
// Usage: node scripts/ico-to-png.mjs [path-to-ico]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2] || path.join(root, 'icon.ico');
const buf = fs.readFileSync(src);

// Parse the ICO directory and pick the largest frame.
const count = buf.readUInt16LE(4);
let best = null;
for (let i = 0; i < count; i++) {
  const o = 6 + i * 16;
  const w = buf[o] || 256;
  const size = buf.readUInt32LE(o + 8);
  const offset = buf.readUInt32LE(o + 12);
  if (!best || w > best.w) best = { w, size, offset };
}
const frame = buf.subarray(best.offset, best.offset + best.size);
const out = path.join(root, 'public', 'brand-logo.png');

if (frame.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
  fs.writeFileSync(out, frame); // PNG-compressed frame: copy as is
} else {
  // BMP frame: let the browser decode the .ico and re-encode as PNG.
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
  const page = await browser.newPage();
  const dataUrl = 'data:image/x-icon;base64,' + buf.toString('base64');
  const png = await page.evaluate(async ({ dataUrl, w }) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = w;
    c.getContext('2d').drawImage(img, 0, 0, w, w);
    return c.toDataURL('image/png').split(',')[1];
  }, { dataUrl, w: best.w });
  fs.writeFileSync(out, Buffer.from(png, 'base64'));
  await browser.close();
}
console.log(`wrote ${out} (${best.w}px)`);
