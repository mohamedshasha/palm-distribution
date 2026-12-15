import { Bell, Info, PackagePlus, SearchX, Settings, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { InstallBanner } from '../components/InstallApp';
import { useRequestAdmin } from '../components/AdminGate';
import { CategoryIcon } from '../components/CategoryIcon';
import { EmptyState } from '../components/Common';
import { Sheet } from '../components/Dialog';
import { BrandSignature, TopBar } from '../components/Layout';
import { ProductRow, RowSkeleton } from '../components/ProductRow';
import { SearchBox } from '../components/SearchBox';
import { useToast } from '../components/Toast';
import { toggleFavorite } from '../data/favorites';
import { CATALOG_BRAND, loadCatalog } from '../data/catalog';
import type { Product } from '../db/types';
import { relativeDays } from '../lib/format';
import { useActiveProducts, useCategories, useDebounced, useFavoriteIds } from '../lib/hooks';
import { searchProducts } from '../lib/search';
import { useSettings } from '../lib/settings';

const RECENT_DAYS = 7;

export default function HomePage() {
  const products = useActiveProducts();
  const categories = useCategories();
  const favs = useFavoriteIds();
  const settings = useSettings();
  const [query, setQuery] = useState('');
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const q = useDebounced(query, 150);
  const nav = useNavigate();
  const requestAdmin = useRequestAdmin();
  const toast = useToast();

  const results = useMemo(() => (q.trim() && products ? searchProducts(products, q) : []), [products, q]);
  const recent = useMemo(
    () => [...(products ?? [])].sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)).slice(0, 6),
    [products],
  );
  const priceUpdates = useMemo(() => {
    const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
    return (products ?? [])
      .filter((p) => p.priceUpdatedAt && p.priceUpdatedAt >= since)
      .sort((a, b) => (b.priceUpdatedAt! > a.priceUpdatedAt! ? 1 : -1));
  }, [products]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products ?? []) m.set(p.categoryId, (m.get(p.categoryId) ?? 0) + 1);
    return m;
  }, [products]);
  const hasDemo = useMemo(() => (products ?? []).some((p) => p.isDemo), [products]);

  const onFav = async (p: Product) => {
    const on = await toggleFavorite(p.id);
    toast(on ? 'أضيف إلى المفضلة' : 'أزيل من المفضلة');
  };
  const addFirst = async () => {
    if (await requestAdmin()) nav('/products/new');
  };
  const loadDemo = async () => {
    const n = await loadCatalog();
    toast(`أضيف ${n} صنفاً من قائمة ${CATALOG_BRAND}`, 'info');
  };

  const searching = q.trim().length > 0;

  return (
    <>
      <TopBar
        start={
          <Link to="/settings" className="icon-btn" aria-label="الإعدادات">
            <Settings size={23} />
          </Link>
        }
        actions={
          <button className="icon-btn" aria-label="آخر تحديثات الأسعار" onClick={() => setUpdatesOpen(true)}>
            <Bell size={23} />
            {priceUpdates.length > 0 && <span className="dot" />}
          </button>
        }
      />
      <main className="page">
        {settings.businessName && (
          <p className="h2" style={{ marginBottom: -8 }}>
            {settings.businessName}
          </p>
        )}
        <InstallBanner />
        <SearchBox value={query} onChange={setQuery} placeholder="ابحث باسم الصنف أو الكود…" />

        {searching ? (
          <section className="stack" aria-live="polite">
            {results.length === 0 ? (
              <EmptyState icon={SearchX} title="لا توجد نتائج" text={`لم نجد صنفاً يطابق «${q.trim()}». جرّب جزءاً من الاسم أو الاسم العلمي.`}>
                <button className="btn secondary" onClick={() => setQuery('')}>
                  مسح البحث
                </button>
              </EmptyState>
            ) : (
              <>
                <div className="section-head">
                  <span className="muted small">{results.length} نتيجة</span>
                  {results.length > 8 && <Link to={`/products?q=${encodeURIComponent(q.trim())}`}>عرض الكل</Link>}
                </div>
                <div className="cards">
                  {results.slice(0, 8).map((p) => (
                    <ProductRow key={p.id} product={p} favorite={favs.has(p.id)} onToggleFavorite={onFav} />
                  ))}
                </div>
              </>
            )}
          </section>
        ) : products === undefined ? (
          <RowSkeleton />
        ) : products.length === 0 ? (
          <div className="card">
            <EmptyState icon={PackagePlus} title="لا توجد أصناف بعد" text="ابدأ بإضافة أصنافك وأسعارها، أو استورد ملف Excel، أو حمّل قائمة الأصناف الجاهزة.">
              <button className="btn" onClick={addFirst}>
                <PackagePlus size={20} /> أضف أول صنف
              </button>
              <button className="btn soft" onClick={loadDemo}>
                <Sparkles size={18} /> تحميل قائمة {CATALOG_BRAND}
              </button>
            </EmptyState>
          </div>
        ) : (
          <>
            {hasDemo && (
              <div className="banner warn" style={{ padding: '8px 12px' }}>
                <Info size={16} />
                <span className="xs">
                  تعرض القائمة أدوية تجريبية بأسعار توضيحية غير حقيقية.{' '}
                  <Link to="/settings" style={{ textDecoration: 'underline' }}>
                    حذفها
                  </Link>
                </span>
              </div>
            )}
            <section className="stack">
              <div className="section-head">
                <h2 className="h2">التصنيفات الرئيسية</h2>
                <Link to="/categories">عرض الكل</Link>
              </div>
              <div className="cat-grid">
                {(categories ?? []).slice(0, 6).map((c) => (
                  <Link key={c.id} to={`/products?cat=${c.id}`} className="cat-tile">
                    <CategoryIcon name={c.icon} size={36} toned />
                    <span>{c.name}</span>
                    <span className="count">{counts.get(c.id) ?? 0} صنف</span>
                  </Link>
                ))}
              </div>
            </section>

            <section className="stack">
              <div className="section-head">
                <h2 className="h2">الأصناف المضافة حديثاً</h2>
                <Link to="/products?sort=added">عرض الكل</Link>
              </div>
              <div className="cards">
                {recent.map((p) => (
                  <ProductRow key={p.id} product={p} />
                ))}
              </div>
            </section>
          </>
        )}
        <BrandSignature />
      </main>

      <Sheet open={updatesOpen} onClose={() => setUpdatesOpen(false)} label="آخر تحديثات الأسعار">
        <h2 className="h2">آخر تحديثات الأسعار</h2>
        {priceUpdates.length === 0 ? (
          <p className="muted small">لم يتغير سعر أي صنف خلال آخر {RECENT_DAYS} أيام.</p>
        ) : (
          <>
            <p className="muted small">
              {priceUpdates.length} صنف حُدّث سعره خلال آخر {RECENT_DAYS} أيام.
            </p>
            <div className="cards" onClick={() => setUpdatesOpen(false)}>
              {priceUpdates.slice(0, 20).map((p) => (
                <div key={p.id} className="stack" style={{ gap: 2 }}>
                  <ProductRow product={p} />
                  <span className="xs muted" style={{ paddingInlineStart: 8 }}>
                    حُدّث {relativeDays(p.priceUpdatedAt)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
        <button className="btn secondary" onClick={() => setUpdatesOpen(false)}>
          إغلاق
        </button>
      </Sheet>
    </>
  );
}
