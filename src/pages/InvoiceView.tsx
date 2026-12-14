import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, Download, FileX, Loader2, MessageCircle, MoreVertical, Pencil, Printer, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BRAND, CLIENT } from '../brand';
import { EmptyState } from '../components/Common';
import { Sheet, useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import { deleteInvoice, INVOICE_LANG_LABEL, invoiceNo } from '../data/invoices';
import { db } from '../db/db';
import { downloadBlob } from '../lib/download';
import { invoiceFileName, invoiceLang, renderInvoicePages } from '../lib/invoicePdf';
import { canvasesToPdf } from '../lib/pdfCanvas';
import { useSettings } from '../lib/settings';
import { sendPdfViaWhatsApp, shareFile } from '../lib/share';

export default function InvoiceViewPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const settings = useSettings();
  const inv = useLiveQuery(() => db.invoices.get(id ?? ''), [id]);
  const [menu, setMenu] = useState(false);
  const [pages, setPages] = useState<string[] | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const title = settings.businessName || CLIENT.name;

  // Draw the invoice once: the same pages are shown here and saved as the PDF,
  // so sharing opens immediately when tapped.
  useEffect(() => {
    if (!inv) return;
    let alive = true;
    setPdf(null);
    (async () => {
      const canvases = await renderInvoicePages({
        invoice: inv,
        title,
        logoUrl: CLIENT.logo,
        signature: { ar: `تصميم وتطوير: ${BRAND.nameAr}`, en: `Designed & developed by ${BRAND.nameEn}` },
      });
      if (!alive) return;
      setPages(canvases.map((c) => c.toDataURL('image/jpeg', 0.9)));
      const blob = await canvasesToPdf(canvases);
      if (alive) setPdf(new File([blob], invoiceFileName(inv), { type: 'application/pdf' }));
    })().catch((e) => {
      console.error(e);
      if (alive) toast('تعذّر تجهيز الفاتورة', 'error');
    });
    return () => {
      alive = false;
    };
  }, [inv, title]); // eslint-disable-line


  if (inv === undefined) {
    return (
      <>
        <TopBar title="الفاتورة" back />
        <main className="page">
          <div className="skeleton" style={{ height: 420 }} />
        </main>
      </>
    );
  }
  if (!inv) {
    return (
      <>
        <TopBar title="الفاتورة" back />
        <main className="page">
          <EmptyState icon={FileX} title="الفاتورة غير موجودة" text="ربما حُذفت.">
            <Link to="/invoices" className="btn">
              كل الفواتير
            </Link>
          </EmptyState>
        </main>
      </>
    );
  }

  const onShare = async () => {
    if (!pdf) return;
    const r = await shareFile(pdf, `فاتورة ${invoiceNo(inv.number)}`);
    if (r === 'blocked') toast('الملف جاهز، اضغط «مشاركة» مرة أخرى');
    else if (r === 'unsupported' || r === 'failed') {
      downloadBlob(pdf, pdf.name);
      toast('تم تنزيل الملف. أرفقه في محادثة واتساب');
    }
  };
  const onWhatsApp = async () => {
    if (!pdf) return;
    const caption =
      invoiceLang(inv) === 'en' ? `Invoice No. ${invoiceNo(inv.number)} — ${title}` : `فاتورة رقم ${invoiceNo(inv.number)} — ${title}`;
    const r = await sendPdfViaWhatsApp(pdf, caption);
    if (r === 'blocked') toast('الملف جاهز، اضغط «إرسال» مرة أخرى');
    else if (r === 'downloaded') toast('تم تنزيل الملف. أرفقه في محادثة واتساب التي فُتحت');
  };
  const onDownload = () => {
    if (!pdf) return;
    downloadBlob(pdf, pdf.name);
    toast('تم حفظ ملف PDF');
  };
  const onDelete = async () => {
    setMenu(false);
    const ok = await confirm({
      title: `حذف الفاتورة ${invoiceNo(inv.number)}؟`,
      message: 'لا يمكن التراجع عن الحذف.',
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!ok) return;
    await deleteInvoice(inv.id);
    toast('حُذفت الفاتورة');
    nav('/invoices', { replace: true });
  };

  return (
    <>
      <TopBar
        title={`فاتورة ${invoiceNo(inv.number)}`}
        back
        actions={
          <>
            <Link to={`/invoices/${inv.id}/edit`} className="icon-btn" aria-label="تعديل الفاتورة">
              <Pencil size={21} />
            </Link>
            <button className="icon-btn" aria-label="خيارات" onClick={() => setMenu(true)}>
              <MoreVertical size={22} />
            </button>
          </>
        }
      />
      <main className="page inv-view">
        <div className="pl-share no-print">
          <button className="btn wa" onClick={onWhatsApp} disabled={!pdf}>
            {!pdf ? <Loader2 size={20} className="spin" /> : <MessageCircle size={20} />} إرسال PDF عبر واتساب
          </button>
          <button className="btn secondary" onClick={onDownload} disabled={!pdf}>
            <Download size={20} /> حفظ PDF
          </button>
          <button className="btn secondary" onClick={onShare} disabled={!pdf}>
            <Share2 size={20} /> تطبيق آخر
          </button>
          <p className="xs muted">
            في الجوال تظهر قائمة المشاركة والملف مرفق: اختر واتساب ثم المحادثة فيصل ملف PDF. على الكمبيوتر يُنزَّل الملف ويُفتح واتساب لإرفاقه.
          </p>
        </div>

        <p className="xs muted no-print" style={{ margin: 0 }}>
          لغة الفاتورة: <strong>{INVOICE_LANG_LABEL[invoiceLang(inv)]}</strong> — تُغيَّر من «تعديل الفاتورة».
        </p>
        <div className="inv-preview" aria-label="معاينة الفاتورة">
          {pages ? (
            pages.map((src, i) => <img key={i} src={src} alt={`الفاتورة ${invoiceNo(inv.number)} — صفحة ${i + 1}`} />)
          ) : (
            <div className="skeleton" style={{ height: 420 }} />
          )}
        </div>

        <div className="row no-print" style={{ gap: 8 }}>
          <button className="btn secondary grow" onClick={() => window.print()} disabled={!pages}>
            <Printer size={18} /> طباعة
          </button>
          <Link to={`/invoices/new?from=${inv.id}`} className="btn secondary grow">
            <Copy size={18} /> تكرار الفاتورة
          </Link>
        </div>
      </main>

      <Sheet open={menu} onClose={() => setMenu(false)} label="خيارات الفاتورة">
        <h2 className="h2">فاتورة {invoiceNo(inv.number)}</h2>
        <div className="list menu" onClick={() => setMenu(false)}>
          <Link to={`/invoices/${inv.id}/edit`}>
            <span className="ic">
              <Pencil size={20} />
            </span>
            <span className="grow">تعديل الفاتورة</span>
          </Link>
          <Link to={`/invoices/new?from=${inv.id}`}>
            <span className="ic">
              <Copy size={20} />
            </span>
            <span className="grow">
              تكرار الفاتورة
              <span className="desc">فاتورة جديدة بنفس الأصناف والعميل</span>
            </span>
          </Link>
        </div>
        <button className="btn danger-outline block" style={{ marginTop: 12 }} onClick={onDelete}>
          <Trash2 size={18} /> حذف الفاتورة
        </button>
      </Sheet>
    </>
  );
}
