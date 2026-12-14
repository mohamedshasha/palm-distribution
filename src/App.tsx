import { AlertTriangle } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AdminProvider, RequireAdmin } from './components/AdminGate';
import { ConfirmProvider } from './components/Dialog';
import { BottomNav, OfflineBar, TopBar } from './components/Layout';
import { useAdmin } from './lib/admin';
import { ToastProvider } from './components/Toast';
import { UpdatePrompt } from './components/UpdatePrompt';
import { CLIENT } from './brand';
import { ensureDefaultCategories } from './data/categories';
import { installCatalogOnce } from './data/catalog';
import { db } from './db/db';
// Pages that pull in the spreadsheet library load on demand (still precached for offline use).
const BackupPage = lazy(() => import('./pages/Backup'));
const ImportExportPage = lazy(() => import('./pages/ImportExport'));
import CategoriesPage from './pages/Categories';
import FavoritesPage from './pages/Favorites';
import InvoiceEditorPage from './pages/InvoiceEditor';
import InvoicesPage from './pages/Invoices';
import InvoiceViewPage from './pages/InvoiceView';
import HomePage from './pages/Home';
import MorePage from './pages/More';
import NotFound from './pages/NotFound';
import PriceListPrint from './pages/PriceListPrint';
import PriceManagementPage from './pages/PriceManagement';
import ProductDetailPage from './pages/ProductDetail';
import ProductFormPage from './pages/ProductForm';
import ProductsPage from './pages/Products';
import ReportsPage from './pages/Reports';
import SettingsPage from './pages/Settings';
import TrashPage from './pages/Trash';

type Boot = 'loading' | 'ready' | 'error';

export default function App() {
  const [boot, setBoot] = useState<Boot>('loading');
  const location = useLocation();

  useEffect(() => {
    (async () => {
      try {
        await db.open();
        await ensureDefaultCategories();
        // Install the client's catalogue once (replaces the old demo medicines).
        await installCatalogOnce().catch((e) => console.error(e));
        // Ask the browser not to evict our data under storage pressure.
        navigator.storage?.persist?.().catch(() => {});
        setBoot('ready');
      } catch (e) {
        console.error(e);
        setBoot('error');
      }
    })();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  if (boot === 'loading') {
    return (
      <div id="boot">
        <img src={CLIENT.logo} alt={CLIENT.name} width={200} />
        <div className="bar">
          <i />
        </div>
      </div>
    );
  }

  if (boot === 'error') {
    return (
      <div className="app">
        <div className="empty" style={{ marginTop: '20vh' }}>
          <div className="ic warn">
            <AlertTriangle size={34} />
          </div>
          <h2 className="h2">تعذّر فتح قاعدة البيانات</h2>
          <p>
            قد يكون المتصفح في وضع التصفح الخاص أو أن التخزين معطّل. افتح التطبيق في نافذة عادية وتأكد من السماح
            بتخزين البيانات للموقع.
          </p>
          <button className="btn" onClick={() => window.location.reload()}>
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const isPrint = location.pathname === '/price-list';
  const hideNav = isPrint || /^\/(products|invoices)\/(new|[^/]+\/edit)$/.test(location.pathname);

  return (
    <ToastProvider>
      <ConfirmProvider>
        <AdminProvider>
          <div className="app">
            {!isPrint && <OfflineBar />}
            <Suspense fallback={<div className="page"><div className="skeleton" style={{ height: 200 }} /></div>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/products/new" element={<Admin page={<ProductFormPage />} />} />
              <Route path="/products/:id" element={<ProductDetailPage />} />
              <Route path="/products/:id/edit" element={<Admin page={<ProductFormPage />} />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/favorites" element={<FavoritesPage />} />
              <Route path="/more" element={<MorePage />} />
              <Route path="/price-management" element={<Admin page={<PriceManagementPage />} title="إدارة الأسعار" />} />
              <Route path="/reports" element={<Admin page={<ReportsPage />} title="الإحصائيات" />} />
              <Route path="/import-export" element={<Admin page={<ImportExportPage />} title="الاستيراد والتصدير" />} />
              <Route path="/backup" element={<Admin page={<BackupPage />} title="النسخ الاحتياطي" />} />
              <Route path="/trash" element={<Admin page={<TrashPage />} title="سلة المحذوفات" />} />
              <Route path="/settings" element={<Admin page={<SettingsPage />} title="الإعدادات" />} />
              <Route path="/price-list" element={<PriceListPrint />} />
              <Route path="/invoices" element={<Admin page={<InvoicesPage />} title="الفواتير" />} />
              <Route path="/invoices/new" element={<Admin page={<InvoiceEditorPage />} title="فاتورة جديدة" />} />
              <Route path="/invoices/:id" element={<Admin page={<InvoiceViewPage />} title="الفاتورة" />} />
              <Route path="/invoices/:id/edit" element={<Admin page={<InvoiceEditorPage />} title="تعديل فاتورة" />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            {!hideNav && <BottomNav />}
          </div>
          <UpdatePrompt />
        </AdminProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}

/** Admin-only route: shows the unlock prompt with a header until unlocked. */
function Admin({ page, title }: { page: React.ReactElement; title?: string }) {
  const admin = useAdmin();
  if (admin) return page;
  return (
    <>
      <TopBar title={title ?? 'وضع الإدارة'} back />
      <main className="page">
        <RequireAdmin>{page}</RequireAdmin>
      </main>
    </>
  );
}
