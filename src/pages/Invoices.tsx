import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, FilePlus2, ReceiptText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Common';
import { TopBar } from '../components/Layout';
import { SearchBox } from '../components/SearchBox';
import { invoiceNo } from '../data/invoices';
import { db } from '../db/db';
import { formatDate, formatPrice } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { normalize } from '../lib/search';
import { useSettings } from '../lib/settings';

/** Rows drawn at a time: the log stays fast with thousands of invoices. */
const PAGE = 50;

export default function InvoicesPage() {
  const settings = useSettings();
  const all = useLiveQuery(() => db.invoices.orderBy('number').reverse().toArray(), []);
  const [q, setQ] = useState('');
  const dq = useDebounced(q);

  const [shown, setShown] = useState(PAGE);

  // Search text is built once per data change, not on every keystroke.
  const indexed = useMemo(
    () =>
      (all ?? []).map((inv) => ({
        inv,
        hay: normalize(
          [invoiceNo(inv.number), String(inv.number), inv.customer, inv.rep ?? '', inv.date, ...inv.lines.map((l) => `${l.name} ${l.code}`)].join(' '),
        ),
      })),
    [all],
  );

  const list = useMemo(() => {
    const n = normalize(dq);
    if (!n) return all ?? [];
    const tokens = n.split(' ').filter(Boolean);
    return indexed.filter(({ hay }) => tokens.every((t) => hay.includes(t))).map(({ inv }) => inv);
  }, [all, indexed, dq]);

  useEffect(() => setShown(PAGE), [dq]);

  const sum = list.reduce((s, i) => s + i.total, 0);

  return (
    <>
      <TopBar
        title="الفواتير"
        back
        actions={
          <Link to="/invoices/new" className="icon-btn" aria-label="فاتورة جديدة">
            <FilePlus2 size={22} />
          </Link>
        }
      />
      <main className="page">
        <Link to="/invoices/new" className="btn block">
          <FilePlus2 size={20} /> فاتورة جديدة
        </Link>

        {all === undefined ? (
          <div className="skeleton" style={{ height: 200 }} />
        ) : all.length === 0 ? (
          <EmptyState icon={ReceiptText} title="لا توجد فواتير بعد" text="أنشئ أول فاتورة: اختر الأصناف واكتب الكميات، ويُحسب الإجمالي تلقائياً." />
        ) : (
          <>
            <SearchBox value={q} onChange={setQ} placeholder="ابحث برقم الفاتورة أو العميل أو المندوب أو الصنف…" scan={false} />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="small muted">
                {list.length} فاتورة
              </span>
              <span className="small">
                المجموع: <strong className="num">{formatPrice(sum, settings.currency)}</strong>
              </span>
            </div>
            {list.length === 0 ? (
              <p className="muted center">لا توجد فواتير مطابقة.</p>
            ) : (
              <div className="list">
                {list.slice(0, shown).map((inv) => (
                  <Link key={inv.id} to={`/invoices/${inv.id}`} className="inv-item">
                    <span className="inv-badge num">{invoiceNo(inv.number)}</span>
                    <span className="grow" style={{ minWidth: 0 }}>
                      <span className="nm">{inv.customer || 'بدون اسم عميل'}</span>
                      <span className="xs muted">
                        <span className="num">{formatDate(`${inv.date}T00:00:00`)}</span> • {inv.lines.length} صنف{inv.rep ? ` • المندوب: ${inv.rep}` : ''}
                      </span>
                    </span>
                    <strong className="num total">{formatPrice(inv.total, inv.currency)}</strong>
                    <ChevronLeft size={18} className="muted" />
                  </Link>
                ))}
                {list.length > shown && (
                  <button type="button" className="btn secondary block" onClick={() => setShown((s) => s + PAGE * 2)}>
                    عرض المزيد ({list.length - shown} فاتورة أخرى)
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
