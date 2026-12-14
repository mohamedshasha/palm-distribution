import { ArrowRight, Download, Loader2, MessageCircle, Printer, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BRAND, CLIENT } from '../brand';
import { BrandSignature } from '../components/Layout';
import { useToast } from '../components/Toast';
import { dateStamp, downloadBlob } from '../lib/download';
import { buildPriceListPdf, priceListColumns } from '../lib/pricePdf';
import { sendPdfViaWhatsApp, shareFile } from '../lib/share';
import type { SortKey } from '../lib/search';
import { formatDate, formatPrice } from '../lib/format';
import { useActiveProducts, useCategories } from '../lib/hooks';
import { useSettings } from '../lib/settings';
import { filterProducts } from './Products';

/**
 * Printable price list. "Save as PDF" in the print dialog produces the PDF;
 * the browser handles Arabic shaping correctly, unlike most JS PDF libraries.
 * Purchase prices are never included.
 */
export default function PriceListPrint() {
  const [params] = useSearchParams();
  const products = useActiveProducts();
  const categories = useCategories();
  const settings = useSettings();
  const nav = useNavigate();

  const cat = params.get('cat') ?? '';
  const filters = {
    q: params.get('q') ?? '',
    cat,
    maker: params.get('maker') ?? '',
    form: params.get('form') ?? '',
    sort: (params.get('sort') as SortKey) || 'name',
  };
  const list = useMemo(() => (products ? filterProducts(products, filters) : []), [products, params]); // eslint-disable-line

  const groups = useMemo(() => {
    const out: { name: string; items: typeof list }[] = [];
    for (const c of categories ?? []) {
      const items = list.filter((p) => p.categoryId === c.id);
      if (items.length) out.push({ name: c.name, items });
    }
    const known = new Set((categories ?? []).map((c) => c.id));
    const other = list.filter((p) => !known.has(p.categoryId));
    if (other.length) out.push({ name: 'أخرى', items: other });
    return out;
  }, [list, categories]);

  const hasDemo = list.some((p) => p.isDemo);
  const title = settings.businessName || CLIENT.name;
  const catName = categories?.find((c) => c.id === cat)?.name;
  const { show, sharedMaker } = useMemo(() => {
    const { cols, sharedMaker } = priceListColumns(list);
    const has = (k: string) => cols.some((c) => c.key === k);
    const show: Show = { code: has('code'), str: has('str'), pack: has('pack'), co: has('co'), retail: has('retail') };
    return { show, sharedMaker };
  }, [list]);
  const meta = [
    `بتاريخ ${formatDate(new Date().toISOString())}`,
    `${list.length} صنف`,
    catName && `التصنيف: ${catName}`,
    filters.q && `البحث: ${filters.q}`,
  ]
    .filter(Boolean)
    .join(' • ');

  // The PDF is prepared ahead of time, so tapping "share" opens the share sheet
  // immediately (iOS refuses to share if too much time passed since the tap).
  const toast = useToast();
  const [pdf, setPdf] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const building = useRef<Promise<File | null> | null>(null);
  const fileName = `${CLIENT.name.replace(/\s+/g, '-')}-price-list-${dateStamp()}.pdf`;

  const ready = products !== undefined && categories !== undefined && list.length > 0;
  useEffect(() => {
    setPdf(null);
    if (!ready) return;
    let alive = true;
    const job = (async () => {
      // Let the page paint first.
      await new Promise((r) => setTimeout(r, 150));
      if (!alive) return null;
      const blob = await buildPriceListPdf({
        title,
        groups,
        meta,
        hasDemo,
        logoUrl: CLIENT.logo,
        signature: `تصميم وتطوير: ${BRAND.nameAr}`,
      });
      return new File([blob], fileName, { type: 'application/pdf' });
    })().catch((e) => {
      console.error(e);
      return null;
    });
    building.current = job;
    job.then((f) => alive && f && setPdf(f));
    return () => {
      alive = false;
    };
  }, [ready, groups, title, meta, hasDemo, fileName]); // eslint-disable-line

  const getPdf = async () => {
    if (pdf) return pdf;
    setBusy(true);
    try {
      return (await building.current) ?? null;
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    const f = await getPdf();
    if (!f) return toast('تعذّر تجهيز ملف PDF، حاول مرة أخرى');
    const r = await shareFile(f, `قائمة أسعار — ${title}`);
    if (r === 'blocked') toast('الملف جاهز، اضغط «مشاركة» مرة أخرى');
    else if (r === 'unsupported' || r === 'failed') {
      downloadBlob(f, f.name);
      toast('تم تنزيل الملف. أرفقه في محادثة واتساب');
    }
  };

  const onDownload = async () => {
    const f = await getPdf();
    if (!f) return toast('تعذّر تجهيز ملف PDF، حاول مرة أخرى');
    downloadBlob(f, f.name);
    toast('تم حفظ ملف PDF');
  };

  const onWhatsApp = async () => {
    const f = await getPdf();
    if (!f) return toast('تعذّر تجهيز ملف PDF، حاول مرة أخرى');
    const r = await sendPdfViaWhatsApp(f, `قائمة أسعار — ${title}`);
    if (r === 'blocked') toast('الملف جاهز، اضغط «إرسال» مرة أخرى');
    else if (r === 'downloaded') toast('تم تنزيل الملف. أرفقه في محادثة واتساب التي فُتحت');
  };

  return (
    <div className="print-page">
      <div className="no-print row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <button className="btn secondary sm" onClick={() => nav(-1)}>
          <ArrowRight size={18} /> رجوع
        </button>
        <button className="btn ghost sm" onClick={() => window.print()} disabled={!list.length}>
          <Printer size={18} /> طباعة
        </button>
      </div>

      {list.length > 0 && (
        <div className="no-print pl-share">
          <button className="btn wa" onClick={onWhatsApp} disabled={busy}>
            {busy ? <Loader2 size={20} className="spin" /> : <MessageCircle size={20} />} إرسال PDF عبر واتساب
          </button>
          <button className="btn secondary" onClick={onDownload} disabled={busy}>
            <Download size={20} /> حفظ PDF
          </button>
          <button className="btn secondary" onClick={onShare} disabled={busy}>
            <Share2 size={20} /> تطبيق آخر
          </button>
          <p className="xs muted">
            في الجوال تظهر قائمة المشاركة والملف مرفق: اختر واتساب ثم المحادثة فيصل ملف PDF. على الكمبيوتر يُنزَّل الملف ويُفتح واتساب لإرفاقه.
            {!pdf && ' جارٍ تجهيز الملف…'}
          </p>
        </div>
      )}

      <header style={{ borderBottom: '3px solid var(--primary)', paddingBottom: 10, marginBottom: 14 }}>
        <div className="pl-head">
          <h1>قائمة أسعار — {title}</h1>
          <img src={CLIENT.logo} alt={CLIENT.name} />
        </div>
        <div className="small muted">
          بتاريخ {formatDate(new Date().toISOString())} • {list.length} صنف
          {catName && ` • التصنيف: ${catName}`}
          {filters.q && ` • البحث: ${filters.q}`}
          {sharedMaker && ` • ${sharedMaker}`}
        </div>
        <div className="xs muted">الأسعار قابلة للتغيير. يظهر تاريخ آخر تحديث لكل صنف.</div>
        {hasDemo && (
          <div className="xs" style={{ color: '#b45309', fontWeight: 700 }}>
            تتضمن القائمة بيانات توضيحية غير حقيقية.
          </div>
        )}
      </header>

      {products === undefined ? (
        <p>جارٍ التحميل…</p>
      ) : list.length === 0 ? (
        <p>لا توجد أصناف مطابقة.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {show.code && <th className="pl-code">الكود</th>}
              <th>الصنف</th>
              {show.str && <th className="pl-str">التركيز</th>}
              {show.pack && <th className="pl-pack">العبوة</th>}
              {show.co && <th className="pl-co">الشركة</th>}
              <th>{show.retail ? 'الجملة' : 'السعر'}</th>
              {show.retail && <th className="pl-retail">القطاعي</th>}
              <th className="pl-date">آخر تحديث</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Group key={g.name} name={g.name} items={g.items} show={show} />
            ))}
          </tbody>
        </table>
      )}      <BrandSignature />
    </div>
  );
}

type Show = Record<'code' | 'str' | 'pack' | 'co' | 'retail', boolean>;

function Group({ name, items, show }: { name: string; items: ReturnType<typeof filterProducts>; show: Show }) {
  const span = 3 + Object.values(show).filter(Boolean).length;
  return (
    <>
      <tr className="cat-row">
        <td colSpan={span}>
          {name} ({items.length})
        </td>
      </tr>
      {items.map((p) => (
        <tr key={p.id}>
          {show.code && <td className="pl-code num" dir="ltr">{p.barcode}</td>}
          <td dir="auto">
            <strong>{p.name}</strong>
            {p.scientificName && <div className="xs muted">{p.scientificName}</div>}
            <div className="xs pl-inline" dir="auto">
              {[show.code && p.barcode, p.strength, p.packSize || p.dosageForm, show.co && p.manufacturer].filter(Boolean).join('  •  ')}
            </div>
          </td>
          {show.str && <td dir="auto" className="pl-str">{p.strength}</td>}
          {show.pack && <td dir="auto" className="pl-pack">{p.packSize || p.dosageForm}</td>}
          {show.co && <td dir="auto" className="pl-co">{p.manufacturer}</td>}
          <td className="price num">
            {formatPrice(p.sellingPrice, p.currency)}
            {show.retail && p.retailPrice != null && (
              <div className="xs pl-retail-inline">قطاعي {formatPrice(p.retailPrice, p.currency)}</div>
            )}
          </td>
          {show.retail && (
            <td className="price num pl-retail" style={{ color: 'var(--text)' }}>
              {p.retailPrice != null ? formatPrice(p.retailPrice, p.currency) : '—'}
            </td>
          )}
          <td className="num xs pl-date">{formatDate(p.priceUpdatedAt)}</td>
        </tr>
      ))}
    </>
  );
}