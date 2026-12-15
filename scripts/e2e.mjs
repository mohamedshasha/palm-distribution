// End-to-end smoke test against the production preview server.
// Usage: npm run build && npm run preview  (in another terminal)  then  node scripts/e2e.mjs
// Uses the locally installed Microsoft Edge (or set PW_CHANNEL=chrome).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const OUT = process.env.SHOTS || path.join(os.tmpdir(), 'pharma-shots');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};
const appears = (loc, timeout = 5000) => loc.waitFor({ timeout }).then(() => true, () => false);

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
const context = await browser.newContext({
  viewport: { width: 360, height: 740 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'ar',
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (n, fullPage = false) => page.screenshot({ path: path.join(OUT, `${n}.png`), fullPage });
const noHScroll = async (label) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`no horizontal scroll: ${label}`, w <= 0, `overflow=${w}px`);
};
const dialog = () => page.getByRole('dialog');
// Act like a computer without file sharing, so the WhatsApp button takes its
// download-and-open-chat path (phones show the share sheet instead). wa.me is stubbed.
await context.addInitScript(() => {
  delete Navigator.prototype.share;
  delete Navigator.prototype.canShare;
});
await context.route(/wa\.me/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'whatsapp' }));
const sendWhatsApp = async () => {
  const [dl, popup] = await Promise.all([page.waitForEvent('download'), context.waitForEvent('page'), page.locator('button.btn.wa').click()]);
  await popup.waitForURL(/wa\.me/);
  const url = decodeURIComponent(popup.url());
  await popup.close();
  return { file: dl.suggestedFilename(), head: fs.readFileSync(await dl.path()).subarray(0, 5).toString(), url };
};

// 1. First launch: the client's Baby Park catalogue appears automatically, RTL, client logo
await page.goto(BASE + '/');
check('catalogue loaded on first launch', await appears(page.getByText('الأصناف المضافة حديثاً'), 10000));
check('html is rtl+ar', await page.evaluate(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar'));
check('client logo in header', await page.locator('.topbar img.client-logo').evaluate((i) => i.complete && i.naturalWidth > 0));
await page.goto(BASE + '/products');
check('products list not empty', await appears(page.locator('.ptable-row').first()));
check('reload does not duplicate catalogue', (await page.reload(), await page.locator('.ptable-row').first().waitFor(), await page.getByText(/عدد الأصناف: 40 صنف/).isVisible()));

// 2. Home
await page.goto(BASE + '/');
await page.getByText('الأصناف المضافة حديثاً').waitFor();
await page.waitForTimeout(400);
await shot('02-home');
await shot('02-home-full', true);
await noHScroll('home');
const sig = page.locator('.brand-sign a');
check('brand signature links to website', (await sig.getAttribute('href')) === 'https://shashatechsolutions.com/');
check('brand logo loads', await page.locator('.brand-sign img').evaluate((i) => i.complete && i.naturalWidth > 0));

// 3. Search on home (Arabic name, item code)
const search = page.getByRole('searchbox', { name: 'بحث' });
await search.fill('سكاته');
check('search by Arabic name (normalized)', await appears(page.getByText('سكاتة سيليكون 0-3 شهور').first()));
await search.fill('BPA269');
check('search by item code', await appears(page.getByText('بزازة فايبر مع ماسكة يد 300ml').first()));
await search.fill('zzzz-nothing');
check('no-results state', await appears(page.getByText('لا توجد نتائج')));
await page.getByRole('button', { name: 'مسح البحث' }).first().click();

// 4. Products list, tabs, filter and sort
await page.goto(BASE + '/products');
await page.locator('.ptable-row').first().waitFor();
await page.waitForTimeout(300);
await shot('03-products');
await noHScroll('products');
await page.getByRole('button', { name: 'الفلاتر والترتيب' }).click();
await page.getByLabel('ترتيب حسب').selectOption('price-desc');
const firstName = await page.locator('.ptable-row .name').first().innerText();
check('sort price desc puts most expensive first', firstName.includes('صندوق'), firstName);
await page.locator('.cat-tabs').getByRole('button', { name: 'مستلزمات الأم' }).click();
await page.waitForTimeout(250);
const vitCount = await page.locator('.ptable-row').count();
check('category tab filter', vitCount === 3, `rows=${vitCount}`);
check('count label updates', await page.getByText(/عدد الأصناف: 3/).isVisible());

// 5. View mode hides purchase price
await page.locator('.ptable-link').first().click();
await page.getByText('معلومات الصنف').waitFor();
check('purchase price hidden in view mode', (await page.getByText('سعر الشراء').count()) === 0);
check('wholesale and retail prices shown', (await page.getByText('سعر الجملة').isVisible()) && (await page.getByText(/سعر القطاعي/).isVisible()));
await shot('04-detail-view');
await noHScroll('detail');

// 6. Favorites
await page.locator('.detail-actions').getByRole('button', { name: /^للمفضلة$/ }).click();
await page.getByText('أضيف إلى المفضلة').waitFor();
await page.goto(BASE + '/favorites');
await appears(page.getByRole('button', { name: 'إزالة من المفضلة' }));
check('favorite saved', (await page.locator('.prod-card:not(:has(.skeleton))').count()) === 1);
await page.getByRole('button', { name: 'إزالة من المفضلة' }).click();
check('favorite removed', await appears(page.getByText('لا توجد أصناف في المفضلة')));

// 7. Admin via centre "+" button, add product with validation
await page.goto(BASE + '/');
await page.getByRole('button', { name: 'إضافة', exact: true }).click();
await dialog().getByRole('button', { name: /^إضافة صنف/ }).click();
await page.waitForURL(/\/products\/new$/);
check('centre + opens add form', true);
await page.getByRole('button', { name: 'حفظ', exact: true }).click();
check('required-field error shown', await page.getByText('الاسم التجاري مطلوب').isVisible());
await page.locator('#f-name').fill('Test Product E2E');
await page.locator('#f-sellingPrice').fill('2500');
await page.locator('#f-barcode').fill('BPA269'); // duplicate of a catalogue code
await page.getByRole('button', { name: 'حفظ', exact: true }).click();
check('duplicate barcode rejected', await appears(page.getByText(/هذا الباركود مستخدم مسبقاً/).first()));
await page.locator('#f-barcode').fill('9990001112223');
await page.locator('#f-retailPrice').fill('3000');
await page.locator('#f-purchasePrice').fill('1800');
await page.locator('#f-expiryDate').fill('2027-05-31');
await shot('05-form');
await page.getByRole('button', { name: 'حفظ', exact: true }).click();
await page.getByRole('heading', { name: 'Test Product E2E' }).waitFor();
check('product created', true);
check('purchase price visible in admin mode', await page.getByText('سعر الشراء').isVisible());
check('expiry saved', await page.getByText('31-05-2027').isVisible());
check('retail price saved', await page.locator('.retail-line').getByText('3,000').isVisible());

// 8. Edit price -> history
await page.locator('.detail-actions').getByRole('button', { name: /تعديل الصنف/ }).click();
await page.locator('#f-sellingPrice').fill('2750');
await page.getByRole('button', { name: 'حفظ', exact: true }).click();
await page.locator('.big-price').getByText('2,750').waitFor();
check('edit saved & price history recorded', await appears(page.getByText('2,500 جنيه').first()));

// 9. Persistence across reload
await page.reload();
check('data persists after reload', await appears(page.getByRole('heading', { name: 'Test Product E2E' })));

// 10. Delete (soft) via ⋮ menu and restore via trash
await page.getByRole('button', { name: 'خيارات إضافية' }).click();
await page.getByRole('button', { name: 'حذف الصنف' }).click();
await dialog().getByRole('button', { name: 'حذف', exact: true }).click();
await page.waitForURL(/\/products$/);
await page.goto(BASE + '/trash');
check('deleted product in trash', await appears(page.getByText('Test Product E2E')));
await page.getByRole('button', { name: 'استعادة Test Product E2E' }).click();
check('restored from trash', await appears(page.getByText('السلة فارغة')));

// 11. Bulk price change with review
await page.goto(BASE + '/price-management');
await page.getByLabel('التصنيف').selectOption({ label: 'مستلزمات الأم' });
await page.getByText(/الكل \(/).click();
await page.getByRole('button', { name: /تعديل جماعي/ }).click();
await page.locator('#bulk-val').fill('10');
await page.getByRole('button', { name: 'مراجعة التعديل' }).click();
await page.getByText('مراجعة التعديل').first().waitFor();
await shot('06-bulk-review');
await page.getByRole('button', { name: /تأكيد وتطبيق/ }).click();
await dialog().getByRole('button', { name: /طبّق/ }).click();
check('bulk price change applied to 3 items', await appears(page.getByText(/تم تعديل سعر 3 صنف/)));

// 12. Import CSV with errors
const csv = '﻿Item No,Description,Whole,Retail,التصنيف\nBPX001,Imported A,100,120,بزازات\n,Imported B,abc,,بزازات\n,,50,,بزازات\nBPX002,Imported C,75,90,تصنيف مستورد\n'; // same headers as the client's price list
const csvPath = path.join(OUT, 'import.csv');
fs.writeFileSync(csvPath, csv);
await page.goto(BASE + '/import-export');
await page.locator('input[type=file]').setInputFiles(csvPath);
await page.getByText('مطابقة الأعمدة').waitFor();
const errRows = await page.locator('tr.error').count();
check('import preview flags 2 error rows', errRows === 2, `errors=${errRows}`);
await page.getByRole('button', { name: /استيراد 2 صف/ }).click();
await dialog().getByRole('button', { name: 'استيراد' }).click();
check('import report shown', await appears(page.getByText('اكتمل الاستيراد')));

// 13. Export
await page.goto(BASE + '/import-export?tab=export');
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'تصدير الملف' }).click()]);
check('excel export downloads', /\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());

// 14. Backup and restore
await page.goto(BASE + '/backup');
const [bk] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'إنشاء نسخة احتياطية' }).click()]);
const bkPath = path.join(OUT, 'backup.json');
await bk.saveAs(bkPath);
const bkJson = JSON.parse(fs.readFileSync(bkPath, 'utf8'));
check('backup has products', bkJson.data.products.length >= 43, `products=${bkJson.data.products.length}`);
await page.locator('input[type=file]').setInputFiles(bkPath);
await page.getByText('تاريخ النسخة').waitFor();
await page.getByRole('button', { name: 'استعادة', exact: true }).click();
await dialog().getByRole('button', { name: 'استبدال واستعادة' }).click();
check('backup restored', await appears(page.getByText('تمت استعادة النسخة الاحتياطية')));

// 15. Price list print page
await page.goto(BASE + '/price-list');
await page.getByText(/قائمة أسعار/).first().waitFor();
check('print price list hides purchase price', (await page.getByText('سعر الشراء').count()) === 0);
check('print price list has signature', await page.locator('.brand-sign').isVisible());
{
  await page.getByText('جارٍ تجهيز الملف').waitFor({ state: 'detached', timeout: 20000 });
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'حفظ PDF' }).click()]);
  const pdfPath = await pdf.path();
  const head = (await import('node:fs')).readFileSync(pdfPath);
  if (process.env.PDF_OUT) (await import('node:fs')).copyFileSync(pdfPath, process.env.PDF_OUT);
  check('price list PDF downloads', /\.pdf$/.test(pdf.suggestedFilename()) && head.subarray(0, 5).toString() === '%PDF-', `${pdf.suggestedFilename()} ${head.length} bytes`);
  const wa = await sendWhatsApp();
  check('price list WhatsApp button sends the PDF file', wa.head === '%PDF-' && /\.pdf$/.test(wa.file) && wa.url.includes(wa.file), wa.file);
}

// 16. Invoices: pick items, type quantities, totals update by themselves
await page.goto(BASE + '/invoices/new');
const nameInputs = page.locator('.inv-line .inv-name input');
await nameInputs.first().fill('BPA269');
await page.locator('.inv-suggest button').first().click();
await page.locator('.inv-line').first().locator('.inv-code').waitFor();
await page.keyboard.type('3');
check('picking an item fills code and price', (await page.locator('.inv-line').first().locator('.inv-code').innerText()) === 'BPA269' && (await page.locator('.inv-line').first().locator('.inv-price').inputValue()) === '16800');
check('line total computed', (await page.locator('.inv-line').first().locator('.inv-total').innerText()).includes('50,400'));
await nameInputs.nth(1).fill('سكاتة سيليكون 0');
await page.locator('.inv-suggest button').first().click();
await page.locator('.inv-line').nth(1).locator('.inv-qty').fill('2');
const totalTxt = () => page.getByTestId('inv-total').innerText();
check('invoice total = 3×16,800 + 2×10,500', (await totalTxt()).includes('71,400'), await totalTxt());
check('a new empty line is added automatically', (await page.locator('.inv-line').count()) === 3);
await page.getByRole('radio', { name: 'قطاعي' }).click();
check('retail switch re-prices lines', (await totalTxt()).includes('85,680'), await totalTxt());
await page.getByRole('radio', { name: 'جملة' }).click();
await page.locator('#inv-customer').fill('صيدلية الشفاء');
await page.locator('#inv-rep').fill('أحمد علي');
await shot('09-invoice-editor', true);
await noHScroll('invoice editor');
await page.getByRole('button', { name: 'حفظ الفاتورة' }).click();
await page.waitForURL(/\/invoices\/[^/]+$/);
check('invoice saved with number 0001', await appears(page.getByRole('heading', { name: 'فاتورة 0001' })));
const img = page.locator('.inv-preview img').first();
await img.waitFor({ timeout: 15000 });
const [iw, ih] = await img.evaluate((i) => [i.naturalWidth, i.naturalHeight]);
check('invoice ends after the last item (shorter than A4)', ih < iw * 1.2, `${iw}x${ih}`);
await shot('10-invoice-view', true);
await noHScroll('invoice view');
await page.getByRole('button', { name: 'حفظ PDF' }).and(page.locator(':not([disabled])')).waitFor({ timeout: 15000 });
const [ipdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'حفظ PDF' }).click()]);
const ipdfBytes = fs.readFileSync(await ipdf.path());
if (process.env.INV_PDF_OUT) fs.copyFileSync(await ipdf.path(), process.env.INV_PDF_OUT);
check('invoice PDF downloads', ipdfBytes.subarray(0, 5).toString() === '%PDF-' && /invoice-0001/.test(ipdf.suggestedFilename()), ipdf.suggestedFilename());
{
  const wa = await sendWhatsApp();
  check('invoice WhatsApp button sends the PDF file', wa.head === '%PDF-' && /invoice-0001/.test(wa.file) && wa.url.includes('فاتورة رقم 0001'), wa.file);
}
await page.locator('main').getByRole('link', { name: 'تكرار الفاتورة' }).click();
await page.waitForURL(/\/invoices\/new\?from=/);
await page.locator('.inv-line').nth(2).waitFor();
check('duplicate copies the lines', (await totalTxt()).includes('71,400'));
await page.getByRole('radio', { name: 'English' }).click();
await page.getByRole('button', { name: 'حفظ الفاتورة' }).click();
check('duplicate gets the next number', await appears(page.getByRole('heading', { name: 'فاتورة 0002' })));
await page.locator('.inv-preview img').first().waitFor({ timeout: 15000 });
await shot('10b-invoice-view-en', true);
await page.getByRole('button', { name: 'حفظ PDF' }).and(page.locator(':not([disabled])')).waitFor({ timeout: 15000 });
const [enPdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'حفظ PDF' }).click()]);
if (process.env.EN_PDF_OUT) fs.copyFileSync(await enPdf.path(), process.env.EN_PDF_OUT);
check('English invoice PDF downloads', /invoice-0002/.test(enPdf.suggestedFilename()));
{
  const wa = await sendWhatsApp();
  check('English invoice goes to WhatsApp as PDF with English caption', wa.head === '%PDF-' && wa.url.includes('Invoice No. 0002'), wa.url.split('\n')[0]);
}
{
  // Phone path: the share sheet must receive the PDF file itself.
  await page.evaluate(() => {
    window.__shared = null;
    navigator.canShare = () => true;
    navigator.share = async (d) => {
      window.__shared = { files: d.files?.length ?? 0, type: d.files?.[0]?.type, name: d.files?.[0]?.name, text: d.text ?? null };
    };
  });
  await page.locator('button.btn.wa').click();
  await page.waitForFunction(() => window.__shared);
  const shared = await page.evaluate(() => window.__shared);
  check('on phones WhatsApp gets the PDF file, not text', shared.files === 1 && shared.type === 'application/pdf' && shared.text === null, JSON.stringify(shared));
}
await page.goto(BASE + '/invoices/new');
check('new invoice remembers the last language', (await page.getByRole('radio', { name: 'English' }).getAttribute('aria-checked')) === 'true');
check('new invoice prefills the last sales rep', (await page.locator('#inv-rep').inputValue()) === 'أحمد علي');
await page.goto(BASE + '/invoices');
await page.locator('.inv-item').first().waitFor();
check('invoice log lists both', (await page.locator('.inv-item').count()) === 2);
check('invoice log shows the sales rep', (await page.locator('.inv-item').first().innerText()).includes('المندوب: أحمد علي'));
await page.locator('.search input, input[type=search]').first().fill('أحمد');
await page.waitForTimeout(400);
check('invoice search finds by sales rep', (await page.locator('.inv-item').count()) === 2);
await shot('11-invoices');

// 17. More page
await page.goto(BASE + '/more');
await page.waitForTimeout(300);
await shot('07-more', true);
{
  // Install from inside the app: no browser prompt yet -> manual steps.
  const item = page.locator('button.menu-item', { hasText: 'تثبيت التطبيق' });
  check('More page has an install button', await item.isVisible());
  await item.click();
  check('install help opens when the browser has no prompt', await appears(page.getByRole('dialog', { name: 'تثبيت التطبيق' })));
  await page.getByRole('button', { name: 'حسناً' }).click();
  // Browser offers installation -> our button replays its dialog.
  await page.evaluate(() => {
    window.__prompted = false;
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = async () => { window.__prompted = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await item.click();
  await page.waitForFunction(() => window.__prompted, null, { timeout: 5000 }).catch(() => {});
  check('install button opens the browser install dialog', await page.evaluate(() => window.__prompted));
  check('install button hides after installing', await item.isHidden());
}
// Home banner: shown in the browser, closable, and stays closed.
{
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/');
  const banner = p2.locator('.install-banner');
  check('home shows the install banner', await appears(banner));
  await banner.getByRole('button', { name: 'إخفاء' }).click();
  await p2.reload();
  await p2.locator('.prod-card').first().waitFor();
  check('closed install banner stays hidden', await banner.isHidden());
  await ctx2.close();
}

// 18. Offline after first load (service worker)
await page.goto(BASE + '/');
await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active);
await page.reload();
await context.setOffline(true);
await page.goto(BASE + '/products');
check('app loads offline', await appears(page.locator('.ptable-row').first(), 10000));
check('offline banner shown', await page.getByText(/لا يوجد اتصال بالإنترنت/).isVisible());
await context.setOffline(false);

// 19. Other phone sizes
for (const [w, h] of [[320, 640], [414, 896]]) {
  await page.setViewportSize({ width: w, height: h });
  for (const r of ['/', '/products', '/more', '/products/new', '/favorites', '/invoices', '/invoices/new']) {
    await page.goto(BASE + r);
    await page.waitForTimeout(300);
    await noHScroll(`${w}px ${r}`);
    if (r === '/products') await shot(`08-products-${w}`);
  }
}

check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed. Screenshots: ${OUT}`);
process.exit(failed ? 1 : 0);
