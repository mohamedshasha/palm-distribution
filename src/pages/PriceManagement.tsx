import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowRight, Check, History, Percent, SearchX } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, FieldError, LoadMoreSentinel } from '../components/Common';
import { Sheet, useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { RowSkeleton } from '../components/ProductRow';
import { SearchBox } from '../components/SearchBox';
import { useToast } from '../components/Toast';
import {
  applyPriceChanges,
  previewBulk,
  setSinglePrice,
  type BulkPreviewRow,
  type BulkRule,
  type Rounding,
} from '../data/prices';
import { db, storageErrorMessage } from '../db/db';
import type { Product } from '../db/types';
import { formatDate, formatPrice, parseNumber } from '../lib/format';
import { useActiveProducts, useCategories, useDebounced, useIncremental } from '../lib/hooks';
import { searchProducts, sortProducts } from '../lib/search';
import { productSubtitle } from '../components/ProductRow';

const ROUNDING_LABELS: Record<Rounding, string> = {
  none: 'بدون تقريب',
  '1': 'أقرب 1',
  '10': 'أقرب 10',
  '50': 'أقرب 50',
  '100': 'أقرب 100',
  '500': 'أقرب 500',
  '1000': 'أقرب 1000',
};

export default function PriceManagementPage() {
  const products = useActiveProducts();
  const categories = useCategories();
  const toast = useToast();
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const q = useDebounced(query);
  const [cat, setCat] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [ruleOpen, setRuleOpen] = useState(false);
  const [rule, setRule] = useState<BulkRule>({ mode: 'percent', direction: 'increase', value: 0, rounding: 'none' });
  const [valueText, setValueText] = useState('');
  const [ruleError, setRuleError] = useState('');
  const [review, setReview] = useState<BulkPreviewRow[] | null>(null);
  const [applying, setApplying] = useState(false);
  const [showLog, setShowLog] = useState(false);

  const filtered = useMemo(() => {
    if (!products) return [];
    let list = cat ? products.filter((p) => p.categoryId === cat) : products;
    list = q.trim() ? searchProducts(list, q) : sortProducts(list, 'name');
    return list;
  }, [products, q, cat]);
  const { visible, hasMore, loadMore } = useIncremental(filtered, 60);

  const allSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allSelected) filtered.forEach((p) => n.delete(p.id));
      else filtered.forEach((p) => n.add(p.id));
      return n;
    });

  const buildReview = () => {
    const value = parseNumber(valueText);
    if (value === null) return setRuleError('أدخل قيمة رقمية');
    const r = { ...rule, value };
    try {
      const chosen = (products ?? []).filter((p) => selected.has(p.id));
      const rows = previewBulk(chosen, r);
      setRule(r);
      if (rows.length === 0) return setRuleError('لن يتغير سعر أي صنف بهذه القيمة.');
      setRuleOpen(false);
      setReview(rows);
      window.scrollTo(0, 0);
    } catch (e) {
      setRuleError((e as Error).message);
    }
  };

  const apply = async () => {
    if (!review) return;
    const ok = await confirm({
      title: `تطبيق التعديل على ${review.length} صنف؟`,
      message: 'سيتم تغيير الأسعار وتسجيل السعر السابق والجديد في سجل الأسعار.',
      confirmLabel: 'نعم، طبّق التعديل',
    });
    if (!ok) return;
    setApplying(true);
    try {
      const n = await applyPriceChanges(review.map((r) => ({ productId: r.product.id, newPrice: r.newPrice })));
      toast(`تم تعديل سعر ${n} صنف`);
      setReview(null);
      setSelected(new Set());
    } catch (e) {
      toast(storageErrorMessage(e), 'error');
    } finally {
      setApplying(false);
    }
  };

  // ---------- Review step ----------
  if (review) {
    const skipped = selected.size - review.length;
    return (
      <>
        <TopBar title="مراجعة التعديل" back />
        <main className="page" style={{ paddingBottom: 170 }}>
          <div className="banner warn">
            <AlertTriangle size={18} />
            <span>
              راجع الأسعار الجديدة قبل التطبيق. سيتأثر <strong>{review.length}</strong> صنف
              {skipped > 0 && ` (استُبعد ${skipped} صنف لا يتغير سعره أو بلا سعر)`}.
            </span>
          </div>
          <p className="small muted">
            القاعدة:{' '}
            {rule.mode === 'set'
              ? `سعر موحد ${rule.value}`
              : `${rule.direction === 'increase' ? 'زيادة' : 'تخفيض'} ${rule.value}${rule.mode === 'percent' ? '%' : ''}`}{' '}
            • {ROUNDING_LABELS[rule.rounding]}
          </p>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th>السعر الحالي</th>
                  <th>السعر الجديد</th>
                </tr>
              </thead>
              <tbody>
                {review.map((r) => (
                  <tr key={r.product.id}>
                    <td dir="auto">{r.product.name}</td>
                    <td className="num muted">{formatPrice(r.oldPrice, r.product.currency)}</td>
                    <td className="num" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                      {formatPrice(r.newPrice, r.product.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </main>
        <div className="actions-bar above-nav">
          <button className="btn grow" disabled={applying} onClick={apply}>
            <Check size={18} /> تأكيد وتطبيق ({review.length})
          </button>
          <button className="btn secondary" disabled={applying} onClick={() => setReview(null)}>
            <ArrowRight size={18} /> رجوع
          </button>
        </div>
      </>
    );
  }

  // ---------- Selection step ----------
  return (
    <>
      <TopBar title="إدارة الأسعار" back />
      <main className="page" style={selected.size ? { paddingBottom: 170 } : undefined}>
        <p className="small muted">
          عدّل سعر أي صنف مباشرة من الحقل ثم اضغط ✓، أو حدد عدة أصناف لتطبيق تعديل جماعي بنسبة مئوية أو قيمة ثابتة.
        </p>
        <SearchBox value={query} onChange={setQuery} placeholder="ابحث عن صنف…" />
        <div className="row">
          <select className="input grow" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="التصنيف">
            <option value="">كل التصنيفات</option>
            {(categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="checkbox chip" style={{ minHeight: 48 }}>
            <input type="checkbox" checked={allSelected} onChange={toggleAll} /> الكل ({filtered.length})
          </label>
        </div>

        {products === undefined ? (
          <RowSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState icon={SearchX} title="لا توجد أصناف" text={products.length ? 'لا يوجد صنف يطابق البحث.' : 'أضف أصنافاً أولاً.'} />
        ) : (
          <div className="list">
            {visible.map((p) => (
              <PriceRow key={`${p.id}:${p.sellingPrice}`} product={p} checked={selected.has(p.id)} onToggle={toggle} />
            ))}
            {hasMore && <LoadMoreSentinel onVisible={loadMore} />}
          </div>
        )}

        <button className="btn ghost" onClick={() => setShowLog((v) => !v)}>
          <History size={18} /> {showLog ? 'إخفاء سجل تغييرات الأسعار' : 'عرض سجل تغييرات الأسعار'}
        </button>
        {showLog && <PriceLog />}
      </main>

      {selected.size > 0 && (
        <div className="actions-bar above-nav">
          <button
            className="btn grow"
            onClick={() => {
              setRuleError('');
              setRuleOpen(true);
            }}
          >
            <Percent size={18} /> تعديل جماعي ({selected.size})
          </button>
          <button className="btn secondary" onClick={() => setSelected(new Set())}>
            إلغاء التحديد
          </button>
        </div>
      )}

      <Sheet open={ruleOpen} onClose={() => setRuleOpen(false)} label="تعديل جماعي">
        <h2 className="h2">تعديل جماعي لـ {selected.size} صنف</h2>
        <div className="segmented" role="tablist">
          {(
            [
              ['percent', 'نسبة مئوية'],
              ['fixed', 'قيمة ثابتة'],
              ['set', 'سعر موحد'],
            ] as const
          ).map(([m, l]) => (
            <button key={m} className={rule.mode === m ? 'on' : ''} onClick={() => setRule({ ...rule, mode: m })} type="button">
              {l}
            </button>
          ))}
        </div>
        {rule.mode !== 'set' && (
          <div className="segmented">
            <button className={rule.direction === 'increase' ? 'on' : ''} onClick={() => setRule({ ...rule, direction: 'increase' })}>
              زيادة ▲
            </button>
            <button className={rule.direction === 'decrease' ? 'on' : ''} onClick={() => setRule({ ...rule, direction: 'decrease' })}>
              تخفيض ▼
            </button>
          </div>
        )}
        <div className="field">
          <label htmlFor="bulk-val">
            {rule.mode === 'percent' ? 'النسبة (%)' : rule.mode === 'fixed' ? 'القيمة' : 'السعر الجديد لكل الأصناف المحددة'}
          </label>
          <input
            id="bulk-val"
            className={`input num ${ruleError ? 'invalid' : ''}`}
            inputMode="decimal"
            dir="ltr"
            value={valueText}
            autoFocus
            onChange={(e) => (setValueText(e.target.value), setRuleError(''))}
          />
          <FieldError msg={ruleError} />
        </div>
        <div className="field">
          <label htmlFor="bulk-round">تقريب النتيجة</label>
          <select
            id="bulk-round"
            className="input"
            value={rule.rounding}
            onChange={(e) => setRule({ ...rule, rounding: e.target.value as Rounding })}
          >
            {Object.entries(ROUNDING_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="sheet-actions">
          <button className="btn" onClick={buildReview}>
            مراجعة التعديل
          </button>
          <button className="btn secondary" onClick={() => setRuleOpen(false)}>
            إلغاء
          </button>
        </div>
        <p className="xs muted">لن يُطبَّق أي تغيير قبل مراجعته وتأكيده.</p>
      </Sheet>
    </>
  );
}

const PriceRow = memo(function PriceRow({
  product: p,
  checked,
  onToggle,
}: {
  product: Product;
  checked: boolean;
  onToggle: (id: string) => void;
}) {
  const [value, setValue] = useState(p.sellingPrice === null ? '' : String(p.sellingPrice));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const dirty = value.trim() !== (p.sellingPrice === null ? '' : String(p.sellingPrice));

  const save = async () => {
    const n = parseNumber(value);
    if (n === null || n < 0) return setError('سعر غير صالح');
    setSaving(true);
    try {
      await setSinglePrice(p.id, n);
      toast(`تم تحديث سعر «${p.name}»`);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="prod-row" style={{ alignItems: 'center' }}>
      <input type="checkbox" className="check" checked={checked} onChange={() => onToggle(p.id)} aria-label={`تحديد ${p.name}`} />
      <Link to={`/products/${p.id}`} className="grow" style={{ minWidth: 0 }}>
        <span className="name" dir="auto" style={{ display: 'block' }}>
          {p.name}
        </span>
        <span className="sub" style={{ display: 'block' }}>
          {productSubtitle(p) || ' '}
          {p.priceUpdatedAt && ` • ${formatDate(p.priceUpdatedAt)}`}
        </span>
        {error && <span className="xs" style={{ color: 'var(--error)', fontWeight: 700 }}>{error}</span>}
      </Link>
      <form
        className="row"
        style={{ gap: 4 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) save();
        }}
      >
        <input
          className={`input num ${error ? 'invalid' : ''}`}
          style={{ width: 96, minHeight: 42, padding: '6px 8px', fontWeight: 700 }}
          inputMode="decimal"
          dir="ltr"
          value={value}
          placeholder="—"
          aria-label={`سعر ${p.name}`}
          onChange={(e) => (setValue(e.target.value), setError(''))}
        />
        <button
          type="submit"
          className="icon-btn"
          disabled={!dirty || saving}
          style={{ background: dirty ? 'var(--primary)' : '#eef2f1', color: dirty ? '#fff' : '#94a3b8', width: 42, height: 42 }}
          aria-label="حفظ السعر"
        >
          <Check size={18} />
        </button>
      </form>
    </div>
  );
});

function PriceLog() {
  const log = useLiveQuery(async () => {
    const items = await db.priceHistory.orderBy('changedAt').reverse().limit(50).toArray();
    const prods = await db.products.bulkGet(items.map((i) => i.productId));
    return items.map((h, i) => ({ h, name: prods[i]?.name ?? 'صنف محذوف' }));
  }, []);
  if (!log) return null;
  if (log.length === 0) return <p className="small muted">لا توجد تغييرات أسعار مسجلة بعد.</p>;
  const sourceLabel: Record<string, string> = { edit: 'تعديل', bulk: 'جماعي', import: 'استيراد' };
  return (
    <div className="table-wrap">
      <table className="t">
        <thead>
          <tr>
            <th>الصنف</th>
            <th>من</th>
            <th>إلى</th>
            <th>التاريخ</th>
            <th>المصدر</th>
          </tr>
        </thead>
        <tbody>
          {log.map(({ h, name }) => (
            <tr key={h.id}>
              <td dir="auto">{name}</td>
              <td className="num muted">{formatPrice(h.oldPrice, h.currency)}</td>
              <td className="num" style={{ fontWeight: 700 }}>
                {formatPrice(h.newPrice, h.currency)}
              </td>
              <td className="num">{formatDate(h.changedAt)}</td>
              <td>{sourceLabel[h.source ?? ''] ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
