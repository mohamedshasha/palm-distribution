import {
  BarChart3,
  ChevronLeft,
  DatabaseBackup,
  FileSpreadsheet,
  Info,
  Lock,
  LogOut,
  PackagePlus,
  ReceiptText,
  Settings,
  ShieldCheck,
  Tags,
  Trash2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useRequestAdmin } from '../components/AdminGate';
import { InstallMenuItem } from '../components/InstallApp';
import { BrandSignature, TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import { exitAdmin, pinRequired, useAdmin } from '../lib/admin';
import { formatDate } from '../lib/format';
import { useSettings } from '../lib/settings';

function Item({ to, icon: I, label, desc }: { to: string; icon: LucideIcon; label: string; desc?: string }) {
  return (
    <Link to={to}>
      <span className="ic">
        <I size={20} />
      </span>
      <span className="grow">
        {label}
        {desc && <span className="desc">{desc}</span>}
      </span>
      <ChevronLeft size={18} className="chev" />
    </Link>
  );
}

export default function MorePage() {
  const admin = useAdmin();
  const requestAdmin = useRequestAdmin();
  const toast = useToast();
  const s = useSettings();

  return (
    <>
      <TopBar title="المزيد" />
      <main className="page">
        <div className={`card pad row ${admin ? '' : ''}`} style={{ gap: 12 }}>
          <span className="ic" style={{ width: 44, height: 44, borderRadius: 12, background: admin ? 'var(--green-soft)' : '#f1f5f9', display: 'grid', placeItems: 'center', color: admin ? 'var(--primary)' : 'var(--muted)' }}>
            {admin ? <ShieldCheck size={22} /> : <Lock size={22} />}
          </span>
          <span className="grow">
            <strong>{admin ? 'وضع الإدارة مفعّل' : 'وضع العرض'}</strong>
            <span className="xs muted" style={{ display: 'block' }}>
              {admin
                ? 'يمكنك إضافة الأصناف وتعديلها ورؤية أسعار الشراء.'
                : 'تصفّح الأصناف والأسعار. أسعار الشراء مخفية.'}
            </span>
          </span>
          {admin ? (
            <button
              className="btn sm secondary"
              onClick={() => {
                exitAdmin();
                toast('تم الخروج إلى وضع العرض', 'info');
              }}
            >
              <LogOut size={16} /> خروج
            </button>
          ) : (
            <button className="btn sm" onClick={() => requestAdmin()}>
              {pinRequired() ? <Lock size={16} /> : <ShieldCheck size={16} />} دخول
            </button>
          )}
        </div>

        <section className="stack">
          <h2 className="h2">التصفح</h2>
          <div className="list menu">
            <Item to="/categories" icon={Tags} label="التصنيفات" />
            <Item to="/price-list" icon={FileSpreadsheet} label="قائمة الأسعار (PDF)" desc="حفظ PDF ومشاركته عبر واتساب" />
            <Item to="/invoices" icon={ReceiptText} label="الفواتير" desc="فاتورة جديدة، سجل الفواتير، مشاركة PDF" />
            <InstallMenuItem />
          </div>
        </section>

        {admin && (
          <section className="stack">
            <h2 className="h2">الإدارة</h2>
            <div className="list menu">
              <Item to="/products/new" icon={PackagePlus} label="إضافة صنف" />
              <Item to="/price-management" icon={Wallet} label="إدارة الأسعار" desc="تعديل فردي أو جماعي وسجل الأسعار" />
              <Item to="/categories" icon={Tags} label="إدارة التصنيفات" />
              <Item to="/import-export" icon={FileSpreadsheet} label="الاستيراد والتصدير" desc="Excel و CSV و PDF" />
              <Item to="/reports" icon={BarChart3} label="الإحصائيات" />
              <Item
                to="/backup"
                icon={DatabaseBackup}
                label="النسخ الاحتياطي"
                desc={s.lastBackupAt ? `آخر نسخة: ${formatDate(s.lastBackupAt)}` : 'لا توجد نسخة احتياطية بعد'}
              />
              <Item to="/trash" icon={Trash2} label="سلة المحذوفات" />
              <Item to="/settings" icon={Settings} label="الإعدادات" />
            </div>
          </section>
        )}

        <div className="banner info">
          <Info size={18} />
          <span>
            فارما ليست كتالوج أصناف وأسعار، وليس مرجعاً طبياً. بياناتك محفوظة على هذا الجهاز فقط ولا تُرسل لأي خادم.
          </span>
        </div>
        <p className="xs muted" style={{ textAlign: 'center' }}>
          الإصدار {__APP_VERSION__}
        </p>
        <BrandSignature />
      </main>
    </>
  );
}
