import { ChevronRight, Heart, Home, LayoutGrid, MoreHorizontal, PackagePlus, Plus, ReceiptText, ShieldCheck, WifiOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { BRAND, CLIENT } from '../brand';
import { useAdmin } from '../lib/admin';
import { useOnline } from '../lib/hooks';
import { useSettings } from '../lib/settings';
import { useRequestAdmin } from './AdminGate';
import { Sheet } from './Dialog';

/** The Pharma List mark: a green capsule with a plus. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <g transform="rotate(-40 16 16)">
        <rect x="9" y="2" width="14" height="28" rx="7" fill="#087F5B" />
        <path d="M9 16h14v7a7 7 0 0 1-14 0z" fill="#0FA374" />
        <rect x="9" y="2" width="14" height="28" rx="7" fill="none" stroke="#075E45" strokeWidth="1.2" />
      </g>
      <circle cx="24" cy="8" r="6.5" fill="#fff" stroke="#087F5B" strokeWidth="1.4" />
      <path d="M24 5v6M21 8h6" stroke="#087F5B" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Header logo: a custom logo from settings, otherwise the client's logo. */
export function AppLogo() {
  const s = useSettings();
  if (s.logo) {
    return (
      <span className="app-logo">
        <img src={s.logo} alt="" className="custom-logo" />
        <span>{s.appName === 'فارما ليست' ? 'Pharma List' : s.appName}</span>
      </span>
    );
  }
  return (
    <span className="app-logo">
      <img src={CLIENT.logo} alt={CLIENT.name} className="client-logo" width={84} height={44} />
    </span>
  );
}

/**
 * White app header.
 * - `start`: right-hand slot in RTL (back button by default when `back`).
 * - `title`: centred text; omit to show the app logo.
 * - `actions`: left-hand slot in RTL.
 */
export function TopBar({
  title,
  back,
  actions,
  start,
}: {
  title?: string;
  back?: boolean;
  actions?: ReactNode;
  start?: ReactNode;
}) {
  const admin = useAdmin();
  const nav = useNavigate();
  return (
    <header className="topbar">
      <div className="tb-start">
        {back && (
          <button className="icon-btn" aria-label="رجوع" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>
            <ChevronRight size={26} />
          </button>
        )}
        {start}
        {admin && (
          <span className="admin-dot" title="وضع الإدارة مفعّل" aria-label="وضع الإدارة مفعّل">
            <ShieldCheck size={16} />
          </span>
        )}
      </div>
      <h1 className="tb-title">{title ?? <AppLogo />}</h1>
      <div className="tb-end">{actions}</div>
    </header>
  );
}

export function BottomNav() {
  const admin = useAdmin();
  const requestAdmin = useRequestAdmin();
  const nav = useNavigate();
  const link = (to: string, label: string, I: typeof Home, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')}>
      <I size={22} aria-hidden />
      {label}
    </NavLink>
  );
  const [addOpen, setAddOpen] = useState(false);
  const go = async (to: string) => {
    setAddOpen(false);
    if (admin || (await requestAdmin())) nav(to);
  };
  return (
    <>
      <nav className="bottom-nav" aria-label="التنقل الرئيسي">
        {link('/', 'الرئيسية', Home, true)}
        {link('/products', 'الأصناف', LayoutGrid)}
        <div className="nav-fab-slot">
          <button className="nav-fab" aria-label="إضافة" onClick={() => setAddOpen(true)}>
            <Plus size={30} strokeWidth={2.4} />
          </button>
        </div>
        {link('/favorites', 'المفضلة', Heart)}
        {link('/more', 'المزيد', MoreHorizontal)}
      </nav>
      <Sheet open={addOpen} onClose={() => setAddOpen(false)} label="إضافة">
        <h2 className="h2">إضافة</h2>
        <div className="list menu">
          <button type="button" className="menu-item" onClick={() => go('/invoices/new')}>
            <span className="ic">
              <ReceiptText size={20} />
            </span>
            <span className="grow">
              فاتورة جديدة
              <span className="desc">اختر الأصناف والكميات ويُحسب الإجمالي تلقائياً</span>
            </span>
          </button>
          <button type="button" className="menu-item" onClick={() => go('/products/new')}>
            <span className="ic">
              <PackagePlus size={20} />
            </span>
            <span className="grow">
              إضافة صنف
              <span className="desc">صنف جديد بسعر الجملة والقطاعي</span>
            </span>
          </button>
        </div>
      </Sheet>
    </>
  );
}

export function OfflineBar() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="offline-bar" role="status">
      <WifiOff size={14} /> لا يوجد اتصال بالإنترنت — التطبيق يعمل محلياً وبياناتك محفوظة على الجهاز
    </div>
  );
}

/** Developer signature linking to the company website. */
export function BrandSignature() {
  return (
    <footer className="brand-sign">
      <a href={BRAND.url} target="_blank" rel="noopener noreferrer" aria-label={`تصميم وتطوير ${BRAND.nameAr} — زيارة الموقع الرسمي`}>
        <span>تصميم وتطوير</span>
        <img src={BRAND.logo} alt={BRAND.nameEn} width={96} height={96} loading="lazy" />
      </a>
    </footer>
  );
}
