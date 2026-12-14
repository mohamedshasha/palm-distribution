// Renders the PWA PNG icons with a locally installed Edge/Chrome.
// Uses the client mark (public/client-mark.png, from scripts/client-brand.mjs)
// on a white tile; falls back to the generic green cross if it is missing.
// Run with `npm run icons`; the generated PNGs live in /public.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const markPath = path.join(pub, 'client-mark.png');
const mark = fs.existsSync(markPath) ? 'data:image/png;base64,' + fs.readFileSync(markPath).toString('base64') : null;

const html = (size, scale, radius) =>
  mark
    ? `<div id="i" style="width:${size}px;height:${size}px;background:#fff;border-radius:${(radius / 512) * size}px;display:grid;place-items:center">
         <img src="${mark}" style="width:${scale * 100}%;height:${scale * 100}%;object-fit:contain"></div>`
    : `<svg id="i" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
         <rect width="512" height="512" rx="${radius}" fill="#087F5B"/>
         <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
           <rect x="216" y="120" width="80" height="272" rx="20" fill="#fff"/>
           <rect x="120" y="216" width="272" height="80" rx="20" fill="#fff"/></g></svg>`;

// [file, size, mark scale, corner radius (of 512)]
const targets = [
  ['pwa-192x192.png', 192, 0.8, 112],
  ['pwa-512x512.png', 512, 0.8, 112],
  ['maskable-512x512.png', 512, 0.6, 0],
  ['apple-touch-icon.png', 180, 0.78, 0],
  ['favicon-64.png', 64, 0.86, 112],
];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
const page = await browser.newPage();
for (const [name, size, scale, radius] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${html(size, scale, radius)}</body></html>`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.locator('#i').screenshot({ path: path.join(pub, name), omitBackground: true });
  console.log('wrote', name);
}
await browser.close();
