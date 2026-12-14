import { EllipsisVertical, FileText, FileSpreadsheet, Funnel, LayoutList, PackagePlus, SearchX, Sparkles, Tags, Wallet, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useRequestAdmin } from '../components/AdminGate';
import { EmptyState, LoadMoreSentinel } from '../components/Common';
import { Sheet } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { ProductTableHead, ProductTableRow, RowSkeleton } from '../components/ProductRow';
import { SearchBox } from '../components/SearchBox';
import { useToast } from '../components/Toast';
import { toggleFavorite } from '../data/favorites';
import { CATALOG_BRAND, loadCatalog } from '../data/catalog';
import type { Product } from '../db/types';
import { useAdmin } from '../lib/admin';
import { useActiveProducts, useCategories, useDebounced, useFavoriteIds, useIncremental } from '../lib/hooks';
import { searchProducts, sortProducts, type SortKey } from '../lib/search';

export const SORT_LABELS: Record<SortKey, string> = {
  name: 'الاسم (أ-ي)',
  'price-asc': 'السعر: من الأقل',
  'price-desc': 'السعر: من الأعلى',
  added: 'الأحدث إضافة',
  updated: 'آخر تحديث',
};

/** Shared filter logic used by the list, export and print pages. */
export function filterProducts(
  products: Product[],
  f: { q?: string; cat?: string; maker?: string; form?: string; sort?: SortKey },
): Product[] {
  let list = products;
  if (f.cat) list = list.filter((p) => p.categoryId === f.cat);
  if (f.maker) list = list.filter((p) => p.manufacturer === f.maker);
  if (f.form) list = list.filter((p) => p.dosageForm === f.form);
  if (f.q?.trim()) {
    list = searchProducts(list, f.q);
    // Keep relevance order unless the user picked a sort explicitly.
    return f.sort ? sortProducts(list, f.sort) : list;
  }
  return sortProducts(list, f.sort ?? 'name');
}

export default function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const products = useActiveProducts();
  const categories = useCategories();
  const favs = useFavoriteIds();
  const admin = useAdmin();
  const requestAdmin = useRequestAdmin();
  const toast = useToast();
  const nav = useNavigate();

  const [query, setQuery] = useState(params.get('q') ?? '');
  const q = useDebounced(query, 180);
  const cat = params.get('cat') ?? '';
  const maker = params.get('maker') ?? '';
  const form = params.get('form') ?? '';
  const sort = (params.get('sort') as SortKey) || undefined;
  const [showFilters, setShowFilters] = useState(!!(maker || form || sort));
  const [menuOpen, setMenuOpen] = useState(false);

  const setParam = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(params);
      if (value) next.set(key, value);
      else next.delete(key);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const onQuery = (v: string) => {
    setQuery(v);
    const next = new URLSearchParams(params);
    if (v.trim()) next.set('q', v);
    else next.delete('q');
    setParams(next, { replace: true });
  };

  const makers = useMemo(
    () => [...new Set((products ?? []).map((p) => p.manufacturer).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')),
    [products],
  );
  const forms = useMemo(
    () => [...new Set((products ?? []).map((p) => p.dosageForm).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')),
    [products],
  );

  const filtered = useMemo(
    () => (products ? filterProducts(products, { q, cat, maker, form, sort }) : []),
    [products, q, cat, maker, form, sort],
  );
  const { visible, hasMore, loadMore } = useIncremental(filtered, 60);

  const onFav = useCallback(
    async (p: Product) => {
      const on = await toggleFavorite(p.id);
      toast(on ? 'أضيف إلى المفضلة' : 'أزيل من المفضلة');
    },
    [toast],
  );

  const extraFilters = !!(maker || form || sort);
  const anyFilter = !!(cat || maker || form || q.trim());
  const clearAll = () => {
    setQuery('');
    setParams(new URLSearchParams(), { replace: true });
  };

  const printLink = `/price-list?${new URLSearchParams(
    Object.entries({ q: q.trim(), cat, maker, form, sort: sort ?? '' }).filter(([, v]) => v),
  ).toString()}`;

  return (
    <>
      <TopBar
        title="جميع الأصناف"
        back
        actions={
          <>
            <button
              className="icon-btn"
              aria-label="الفلاتر والترتيب"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((v) => !v)}
              style={extraFilters ? { color: 'var(--primary)' } : undefined}
            >
              <Funnel size={22} />
              {extraFilters && <span className="dot" style={{ background: 'var(--primary)' }} />}
            </button>
            <button className="icon-btn" aria-label="خيارات إضافية" onClick={() => setMenuOpen(true)}>
              <EllipsisVertical size={22} />
            </button>
          </>
        }
      />
      <main className="page" style={{ gap: 12 }}>
        <SearchBox value={query} onChange={onQuery} placeholder="ابحث في جميع الأصناف..." />

        <nav className="cat-tabs" aria-label="التصنيفات">
          <Link to="/categories" aria-label="كل التصنيفات" className="row">
            <LayoutList size={20} />
          </Link>
          <button className={!cat ? 'on' : ''} onClick={() => setParam('cat', '')}>
            الكل
          </button>
          {(categories ?? []).map((c) => (
            <button key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setParam('cat', c.id)}>
              {c.name}
            </button>
          ))}
        </nav>

        {showFilters && (
          <div className="filter-bar">
            <select className="input" value={sort ?? ''} onChange={(e) => setParam('sort', e.target.value)} aria-label="ترتيب حسب">
              <option value="">{q.trim() ? 'الأقرب للبحث' : 'ترتيب: الاسم'}</option>
              {Object.entries(SORT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select className="input" value={maker} onChange={(e) => setParam('maker', e.target.value)} aria-label="الشركة المصنعة">
              <option value="">كل الشركات</option>
              {makers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select className="input" value={form} onChange={(e) => setParam('form', e.target.value)} aria-label="الشكل الدوائي">
              <option value="">كل الأشكال الدوائية</option>
              {forms.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button className="btn sm secondary" onClick={clearAll} disabled={!anyFilter && !sort}>
              <X size={16} /> مسح الكل
            </button>
          </div>
        )}

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="small" style={{ fontWeight: 600 }}>
            عدد الأصناف: <strong className="num">{products ? filtered.length.toLocaleString('en-US') : '…'}</strong> صنف
            {anyFilter && products && <span className="muted"> من {products.length.toLocaleString('en-US')}</span>}
          </span>
          {anyFilter && (
            <button className="link-btn" onClick={clearAll}>
              مسح البحث والفلاتر
            </button>
          )}
        </div>

        {products === undefined ? (
          <RowSkeleton count={8} />
        ) : products.length === 0 ? (
          <EmptyState icon={PackagePlus} title="لا توجد أصناف بعد" text="أضف أول صنف أو استورد قائمة من ملف Excel.">
            <button className="btn" onClick={async () => (await requestAdmin()) && nav('/products/new')}>
              <PackagePlus size={20} /> أضف أول صنف
            </button>
            <button
              className="btn soft"
              onClick={async () => toast(`أضيف ${await loadCatalog()} صنفاً من قائمة ${CATALOG_BRAND}`, 'info')}
            >
              <Sparkles size={18} /> تحميل قائمة {CATALOG_BRAND}
            </button>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState icon={SearchX} title="لا توجد نتائج" text="لا يوجد صنف يطابق البحث أو الفلاتر الحالية.">
            <button className="btn secondary" onClick={clearAll}>
              مسح البحث والفلاتر
            </button>
          </EmptyState>
        ) : (
          <div className="ptable">
            <ProductTableHead />
            {visible.map((p) => (
              <ProductTableRow key={p.id} product={p} favorite={favs.has(p.id)} onToggleFavorite={onFav} />
            ))}
            {hasMore && <LoadMoreSentinel onVisible={loadMore} />}
          </div>
        )}
      </main>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} label="خيارات">
        <h2 className="h2">خيارات</h2>
        <div className="list menu" onClick={() => setMenuOpen(false)}>
          <Link to={printLink}>
            <span className="ic">
              <FileText size={20} />
            </span>
            <span className="grow">
              قائمة أسعار PDF
              <span className="desc">للأصناف المعروضة حالياً — حفظ أو مشاركة واتساب</span>
            </span>
          </Link>
          <Link to="/categories">
            <span className="ic">
              <Tags size={20} />
            </span>
            <span className="grow">التصنيفات</span>
          </Link>
          {admin && (
            <>
              <Link to="/price-management">
                <span className="ic">
                  <Wallet size={20} />
                </span>
                <span className="grow">إدارة الأسعار</span>
              </Link>
              <Link to="/import-export">
                <span className="ic">
                  <FileSpreadsheet size={20} />
                </span>
                <span className="grow">الاستيراد والتصدير</span>
              </Link>
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
