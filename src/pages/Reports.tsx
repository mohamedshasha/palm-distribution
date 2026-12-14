import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopBar } from '../components/Layout';
import { db } from '../db/db';
import { useActiveProducts, useCategories } from '../lib/hooks';

const PERIODS = [
  { days: 7, label: '7 أيام' },
  { days: 30, label: '30 يوماً' },
  { days: 90, label: '90 يوماً' },
];

export default function ReportsPage() {
  const products = useActiveProducts();
  const categories = useCategories();
  const trashCount = useLiveQuery(() => db.products.filter((p) => !p.isActive).count(), []);
  const changes = useLiveQuery(() => db.priceHistory.toArray(), []);
  const [days, setDays] = useState(30);

  const stats = useMemo(() => {
    const list = products ?? [];
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const byCat = new Map<string, number>();
    for (const p of list) byCat.set(p.categoryId, (byCat.get(p.categoryId) ?? 0) + 1);
    return {
      total: list.length,
      noPrice: list.filter((p) => p.sellingPrice === null || p.sellingPrice === 0).length,
      noBarcode: list.filter((p) => !p.barcode).length,
      priceUpdated: list.filter((p) => p.priceUpdatedAt && p.priceUpdatedAt >= since).length,
      added: list.filter((p) => p.createdAt >= since).length,
      priceChanges: (changes ?? []).filter((c) => c.changedAt >= since).length,
      demo: list.filter((p) => p.isDemo).length,
      byCat,
    };
  }, [products, changes, days]);

  const maxCat = Math.max(1, ...stats.byCat.values());

  return (
    <>
      <TopBar title="الإحصائيات" back />
      <main className="page">
        <h2 className="h1">الإحصائيات</h2>
        <div className="stats">
          <Stat value={stats.total} label="إجمالي الأصناف" to="/products" />
          <Stat value={categories?.length ?? 0} label="عدد التصنيفات" to="/categories" />
          <Stat value={stats.noPrice} label="أصناف بلا سعر" warn={stats.noPrice > 0} to="/products?sort=price-asc" />
          <Stat value={stats.noBarcode} label="أصناف بلا باركود" />
        </div>

        <section className="stack">
          <div className="section-head">
            <h2 className="h2">خلال آخر</h2>
          </div>
          <div className="segmented">
            {PERIODS.map((p) => (
              <button key={p.days} className={days === p.days ? 'on' : ''} onClick={() => setDays(p.days)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="stats">
            <Stat value={stats.added} label="أصناف مضافة" />
            <Stat value={stats.priceUpdated} label="أصناف حُدّث سعرها" to="/products?sort=updated" />
            <Stat value={stats.priceChanges} label="تغييرات أسعار مسجلة" to="/price-management" />
            <Stat value={trashCount ?? 0} label="في سلة المحذوفات" to="/trash" />
          </div>
        </section>

        <section className="card pad stack">
          <h2 className="h2">الأصناف حسب التصنيف</h2>
          {(categories ?? []).map((c) => {
            const n = stats.byCat.get(c.id) ?? 0;
            return (
              <Link to={`/products?cat=${c.id}`} key={c.id} className="bar-row">
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                <span className="bar">
                  <i style={{ width: `${(n / maxCat) * 100}%` }} />
                </span>
                <span className="num" style={{ fontWeight: 700, textAlign: 'end' }}>
                  {n}
                </span>
              </Link>
            );
          })}
        </section>

        {stats.demo > 0 && (
          <div className="banner warn">يتضمن العدد {stats.demo} صنفاً توضيحياً غير حقيقي. يمكن حذفها من الإعدادات.</div>
        )}
        <p className="xs muted">
          قيمة المخزون غير محسوبة لأن التطبيق لا يتتبع الكميات في هذا الإصدار.
        </p>
      </main>
    </>
  );
}

function Stat({ value, label, warn, to }: { value: number; label: string; warn?: boolean; to?: string }) {
  const body = (
    <>
      <span className="val num">{value.toLocaleString('en-US')}</span>
      <span className="lbl">{label}</span>
    </>
  );
  return to ? (
    <Link to={to} className={`card stat ${warn ? 'warn' : ''}`}>
      {body}
    </Link>
  ) : (
    <div className={`card stat ${warn ? 'warn' : ''}`}>{body}</div>
  );
}
