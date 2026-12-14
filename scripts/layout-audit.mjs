// Visits every screen at several phone widths (view + admin mode) and reports
// anything that sticks out of the screen. Run against `npm run preview`.
// Usage: node scripts/layout-audit.mjs   (SHOTS=dir to save screenshots)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const WIDTHS = [320, 360, 390, 414];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

// Seed via first run, grab a product id.
await page.goto(BASE + '/products');
await page.locator('.ptable-row').first().waitFor({ timeout: 15000 });
const href = await page.locator('.ptable-link').first().getAttribute('href');

const routes = [
  '/', '/products', href, '/favorites', '/more', '/categories', '/price-list',
  '#admin', `${href}`, `${href}/edit`, '/products/new', '/price-management', '/reports',
  '/import-export', '/import-export?tab=export', '/backup', '/trash', '/settings', '/price-list', '/categories', '/more', '/invoices', '/invoices/new',
];

/** Elements whose box leaves the viewport, ignoring those inside horizontal scrollers. */
const findOverflow = () =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    const inScroller = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden') && p !== document.body && p !== document.documentElement) return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const s = getComputedStyle(el);
      if (s.position === 'fixed' && (r.left < -1 || r.right > vw + 1)) { /* fixed bars use inset 0 */ }
      if ((r.right > vw + 1 || r.left < -1) && !inScroller(el)) {
        const id = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
        out.push(`${id} [${Math.round(r.left)}..${Math.round(r.right)}] "${(el.textContent || '').trim().slice(0, 30)}"`);
      }
    }
    return { docOverflow: document.documentElement.scrollWidth - vw, items: [...new Set(out)].slice(0, 8) };
  });

let problems = 0;
let admin = false;
for (const r of routes) {
  if (r === '#admin') {
    await page.evaluate(() => sessionStorage.setItem('pharma-list:admin', '1'));
    admin = true;
    continue;
  }
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 760 });
    await page.goto(BASE + r);
    await page.waitForTimeout(450);
    const res = await findOverflow();
    const label = `${admin ? '[admin] ' : ''}${r} @${w}`;
    if (res.docOverflow > 0 || res.items.length) {
      problems++;
      console.log(`FAIL ${label} docOverflow=${res.docOverflow}`);
      res.items.forEach((i) => console.log('     ' + i));
    }
    if (SHOTS && w === 360) await page.screenshot({ path: path.join(SHOTS, `${admin ? 'admin' : 'view'}${r.replace(/[/?=]/g, '_')}.png`), fullPage: true });
  }
}
console.log(problems ? `\n${problems} screen/width combos with overflow` : '\nNo overflow on any screen.');
if (errors.length) console.log('page errors:', errors.slice(0, 5));
await browser.close();
process.exit(problems ? 1 : 0);
