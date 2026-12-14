import { useLiveQuery } from 'dexie-react-hooks';
import { CheckSquare, Heart, SearchX, Share2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Common';
import { TopBar } from '../components/Layout';
import { ProductRow, RowSkeleton } from '../components/ProductRow';
import { SearchBox } from '../components/SearchBox';
import { useToast } from '../components/Toast';
import { addFavorite, removeFavorite } from '../data/favorites';
import { db } from '../db/db';
import type { Product } from '../db/types';
import { useCategoryMap, useDebounced } from '../lib/hooks';
import { searchProducts } from '../lib/search';
import { listShareText, shareText } from '../lib/share';

export default function FavoritesPage() {
  const products = useLiveQuery(async () => {
    const favs = await db.favorites.orderBy('createdAt').reverse().toArray();
    const list = await db.products.bulkGet(favs.map((f) => f.productId));
    return list.filter((p): p is Product => !!p && p.isActive);
  }, []);
  const catMap = useCategoryMap();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const q = useDebounced(query);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => (products ? searchProducts(products, q) : []), [products, q]);

  const onRemove = async (p: Product) => {
    await removeFavorite(p.id);
    toast('أزيل من المفضلة', 'success', { label: 'تراجع', run: () => addFavorite(p.id) });
  };
  const toggleSel = (p: Product) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(p.id)) n.delete(p.id);
      else n.add(p.id);
      return n;
    });

  const share = async (list: Product[]) => {
    if (list.length === 0) return toast('اختر صنفاً واحداً على الأقل', 'warn');
    const r = await shareText(listShareText(list, 'أصناف مختارة'), 'أصناف مختارة');
    if (r === 'copied') toast('تم نسخ القائمة، الصقها في أي تطبيق');
    if (r === 'shared' || r === 'copied') {
      setSelecting(false);
      setSelected(new Set());
    }
  };

  return (
    <>
      <TopBar
        title="المفضلة"
        actions={
          products && products.length > 0 ? (
            <button
              className="icon-btn"
              aria-label={selecting ? 'إلغاء التحديد' : 'تحديد للمشاركة'}
              onClick={() => {
                setSelecting((v) => !v);
                setSelected(new Set());
              }}
            >
              {selecting ? <X size={22} /> : <CheckSquare size={22} />}
            </button>
          ) : undefined
        }
      />
      <main className="page" style={selecting ? { paddingBottom: 160 } : undefined}>
        <h2 className="h1">
          المفضلة{' '}
          {products && (
            <span className="muted" style={{ fontSize: 16 }}>
              ({products.length})
            </span>
          )}
        </h2>
        {products === undefined ? (
          <RowSkeleton />
        ) : products.length === 0 ? (
          <EmptyState icon={Heart} title="لا توجد أصناف في المفضلة" text="اضغط على رمز القلب بجانب أي صنف لحفظه هنا والوصول إليه بسرعة.">
            <Link to="/products" className="btn">
              تصفّح الأصناف
            </Link>
          </EmptyState>
        ) : (
          <>
            <SearchBox value={query} onChange={setQuery} placeholder="ابحث داخل المفضلة…" scan={false} />
            {selecting && (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="small muted">حدد الأصناف ثم اضغط مشاركة</span>
                <button
                  className="link-btn"
                  onClick={() =>
                    setSelected(selected.size === filtered.length ? new Set() : new Set(filtered.map((p) => p.id)))
                  }
                >
                  {selected.size === filtered.length ? 'إلغاء الكل' : 'تحديد الكل'}
                </button>
              </div>
            )}
            {filtered.length === 0 ? (
              <EmptyState icon={SearchX} title="لا توجد نتائج" text="لا يوجد صنف في المفضلة يطابق البحث.">
                <button className="btn secondary" onClick={() => setQuery('')}>
                  مسح البحث
                </button>
              </EmptyState>
            ) : (
              <div className="cards">
                {filtered.map((p) =>
                  selecting ? (
                    <ProductRow key={p.id} product={p} category={catMap.get(p.categoryId)} selected={selected.has(p.id)} onSelect={toggleSel} />
                  ) : (
                    <ProductRow key={p.id} product={p} category={catMap.get(p.categoryId)} favorite onToggleFavorite={onRemove} />
                  ),
                )}
              </div>
            )}
            {!selecting && (
              <button className="btn secondary" onClick={() => share(filtered)}>
                <Share2 size={18} /> مشاركة القائمة ({filtered.length})
              </button>
            )}
          </>
        )}
      </main>
      {selecting && (
        <div className="actions-bar above-nav">
          <button
            className="btn grow"
            disabled={selected.size === 0}
            onClick={() => share(filtered.filter((p) => selected.has(p.id)))}
          >
            <Share2 size={18} /> مشاركة ({selected.size})
          </button>
        </div>
      )}
    </>
  );
}
