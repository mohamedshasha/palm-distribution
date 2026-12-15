import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/Common';
import { TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import {
  INVOICE_LANG_LABEL,
  invoiceNo,
  invoiceTotals,
  nextInvoiceNumber,
  PRICE_TYPE_LABEL,
  productPrice,
  recentCustomers,
  recentReps,
  saveInvoice,
  todayIso,
} from '../data/invoices';
import { db, storageErrorMessage, uuid } from '../db/db';
import type { InvoiceLang, InvoiceLine, PriceType, Product } from '../db/types';
import { formatNumber, parseNumber } from '../lib/format';
import { useActiveProducts } from '../lib/hooks';
import { searchProducts } from '../lib/search';
import { currencySymbol, updateSettings, useSettings } from '../lib/settings';

/** One editable line. Numbers stay as text while typing ("1." must be allowed). */
interface UiLine {
  key: string;
  productId: string | null;
  code: string;
  name: string;
  qty: string;
  price: string;
}

const blank = (): UiLine => ({ key: uuid(), productId: null, code: '', name: '', qty: '', price: '' });
const fromLine = (l: InvoiceLine): UiLine => ({
  key: uuid(),
  productId: l.productId,
  code: l.code,
  name: l.name,
  qty: String(l.qty),
  price: String(l.price),
});
const isBlank = (l: UiLine) => !l.name.trim() && !l.qty.trim() && !l.price.trim();

/** Keeps exactly one empty line at the end, like a paper invoice that grows as you write. */
function withTrailingBlank(lines: UiLine[]): UiLine[] {
  const out = [...lines];
  while (out.length > 1 && isBlank(out[out.length - 1]) && isBlank(out[out.length - 2])) out.pop();
  if (!out.length || !isBlank(out[out.length - 1])) out.push(blank());
  return out;
}

const toLine = (l: UiLine): InvoiceLine => ({
  productId: l.productId,
  code: l.code,
  name: l.name,
  qty: parseNumber(l.qty) ?? 0,
  price: parseNumber(l.price) ?? 0,
});

export default function InvoiceEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const fromId = params.get('from');
  const nav = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const products = useActiveProducts();
  // undefined while loading, null when absent.
  const editing = useLiveQuery(async () => (id ? ((await db.invoices.get(id)) ?? null) : null), [id]);
  const source = useLiveQuery(async () => (fromId ? ((await db.invoices.get(fromId)) ?? null) : null), [fromId]);
  const nextNo = useLiveQuery(() => nextInvoiceNumber(), []);
  const customers = useLiveQuery(() => recentCustomers(), []) ?? [];
  const reps = useLiveQuery(() => recentReps(), []) ?? [];

  const [date, setDate] = useState(todayIso());
  const [customer, setCustomer] = useState('');
  const [rep, setRep] = useState(settings.lastRep ?? '');
  const [priceType, setPriceType] = useState<PriceType>('wholesale');
  const [lang, setLang] = useState<InvoiceLang>(settings.invoiceLang ?? 'ar');
  const [lines, setLines] = useState<UiLine[]>([blank()]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);

  // Load the invoice being edited, or the one being duplicated.
  useEffect(() => {
    if (loaded.current) return;
    const inv = id ? editing : source;
    if ((id || fromId) && inv === undefined) return;
    loaded.current = true;
    if (!inv) return;
    setCustomer(inv.customer);
    setRep(inv.rep ?? '');
    setPriceType(inv.priceType);
    setLang(inv.lang ?? 'ar');
    setLines(withTrailingBlank(inv.lines.map(fromLine)));
    setNotes(inv.notes);
    if (id) setDate(inv.date);
  }, [id, fromId, editing, source]);

  const byId = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);

  const update = (key: string, patch: Partial<UiLine>) => {
    setError('');
    setLines((ls) => withTrailingBlank(ls.map((l) => (l.key === key ? { ...l, ...patch } : l))));
  };
  const remove = (key: string) => setLines((ls) => withTrailingBlank(ls.filter((l) => l.key !== key)));

  const pick = (key: string, p: Product) => {
    const price = productPrice(p, priceType);
    // Render the filled line right away, then focus the quantity with its default
    // '1' selected, so whatever is typed next replaces it.
    flushSync(() =>
      setLines((ls) =>
        withTrailingBlank(
          ls.map((l) =>
            l.key === key
              ? { ...l, productId: p.id, code: p.barcode ?? '', name: p.name, price: price == null ? '' : String(price), qty: l.qty || '1' }
              : l,
          ),
        ),
      ),
    );
    const el = document.getElementById(`qty-${key}`) as HTMLInputElement | null;
    el?.focus();
    el?.select();
  };

  // Switching wholesale/retail re-prices lines that came from the catalogue.
  const changeType = (t: PriceType) => {
    setPriceType(t);
    setLines((ls) =>
      ls.map((l) => {
        const p = l.productId ? byId.get(l.productId) : undefined;
        const price = p ? productPrice(p, t) : null;
        return p && price != null ? { ...l, price: String(price) } : l;
      }),
    );
  };

  const filled = lines.filter((l) => l.name.trim());
  const totals = invoiceTotals(filled.map(toLine));

  const save = async () => {
    setSaving(true);
    try {
      const inv = await saveInvoice({ date, customer, rep, priceType, lang, notes, lines: filled.map(toLine) }, id);
      updateSettings({ invoiceLang: lang, lastRep: rep.trim() }); // next new invoice starts in the same language
      toast(id ? 'حُفظت التعديلات' : `حُفظت الفاتورة رقم ${invoiceNo(inv.number)}`, 'success');
      nav(`/invoices/${inv.id}`, { replace: true });
    } catch (e) {
      setError(storageErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (id && editing === null) {
    return (
      <>
        <TopBar title="الفاتورة" back />
        <main className="page">
          <EmptyState icon={X} title="الفاتورة غير موجودة" />
        </main>
      </>
    );
  }

  const number = id ? editing?.number : nextNo;
  const sym = currencySymbol(settings.currency, settings);

  return (
    <>
      <TopBar title={id ? `تعديل فاتورة ${number ? invoiceNo(number) : ''}` : 'فاتورة جديدة'} back />
      <main className="page no-nav inv-editor">
        <section className="card inv-head">
          <div className="inv-no">
            <span className="muted xs">رقم الفاتورة</span>
            <strong className="num">{number ? invoiceNo(number) : '—'}</strong>
          </div>
          <div className="field">
            <label htmlFor="inv-date">التاريخ</label>
            <input id="inv-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field inv-customer">
            <label htmlFor="inv-customer">العميل</label>
            <input
              id="inv-customer"
              className="input"
              value={customer}
              placeholder="اسم الصيدلية أو المحل"
              list="inv-customers"
              autoComplete="off"
              onChange={(e) => setCustomer(e.target.value)}
            />
            <datalist id="inv-customers">
              {customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="field inv-customer">
            <label htmlFor="inv-rep">المندوب</label>
            <input
              id="inv-rep"
              className="input"
              value={rep}
              placeholder="اسم المندوب"
              list="inv-reps"
              autoComplete="off"
              maxLength={80}
              onChange={(e) => setRep(e.target.value)}
            />
            <datalist id="inv-reps">
              {reps.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </div>
          <div className="field inv-type">
            <span className="label">الأسعار من</span>
            <div className="segmented" role="radiogroup" aria-label="الأسعار من">
              {(['wholesale', 'retail'] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={priceType === t} className={priceType === t ? 'on' : ''} onClick={() => changeType(t)}>
                  {PRICE_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <div className="field inv-type">
            <span className="label">لغة الفاتورة</span>
            <div className="segmented" role="radiogroup" aria-label="لغة الفاتورة">
              {(['ar', 'en'] as const).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={lang === l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)} lang={l}>
                  {INVOICE_LANG_LABEL[l]}
                </button>
              ))}
            </div>
            {lang === 'en' && <span className="hint">تُطبع العناوين والأرقام بالإنجليزية، وأسماء الأصناف كما هي مسجّلة.</span>}
          </div>
        </section>

        <section className="inv-lines" aria-label="أصناف الفاتورة">
          <div className="inv-cols" aria-hidden>
            <span>#</span>
            <span>الصنف</span>
            <span>الكمية</span>
            <span>السعر</span>
            <span>الإجمالي</span>
            <span />
          </div>
          {lines.map((l, i) => (
            <LineRow
              key={l.key}
              line={l}
              index={i}
              last={i === lines.length - 1}
              products={products ?? []}
              priceType={priceType}
              onChange={(patch) => update(l.key, patch)}
              onPick={(p) => pick(l.key, p)}
              onRemove={() => remove(l.key)}
              onNext={() => document.getElementById(`name-${lines[i + 1]?.key}`)?.focus()}
            />
          ))}
          <p className="xs muted">اكتب اسم الصنف أو كوده واختره من القائمة فيظهر سعره تلقائياً، ثم اكتب الكمية. يُضاف سطر جديد تلقائياً.</p>
        </section>

        <div className="field">
          <label htmlFor="inv-notes">ملاحظات</label>
          <textarea id="inv-notes" className="input" value={notes} placeholder="اختياري" onChange={(e) => setNotes(e.target.value)} />
        </div>
        {error && (
          <div className="banner err" role="alert">
            {error}
          </div>
        )}
      </main>

      <div className="actions-bar inv-bar">
        <div className="inv-sum">
          <span className="xs muted">
            {totals.count} صنف • الكمية {formatNumber(totals.qty, { ...settings, priceDecimals: totals.qty % 1 ? 2 : 0 })}
          </span>
          <strong className="num" data-testid="inv-total">
            {formatNumber(totals.total)} <small>{sym}</small>
          </strong>
        </div>
        <button className="btn" disabled={saving || !filled.length} onClick={save}>
          حفظ الفاتورة
        </button>
      </div>
    </>
  );
}

function LineRow({
  line: l,
  index,
  last,
  products,
  priceType,
  onChange,
  onPick,
  onRemove,
  onNext,
}: {
  line: UiLine;
  index: number;
  last: boolean;
  products: Product[];
  priceType: PriceType;
  onChange: (patch: Partial<UiLine>) => void;
  onPick: (p: Product) => void;
  onRemove: () => void;
  onNext: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => (open && l.name.trim() ? searchProducts(products, l.name).slice(0, 6) : []), [open, l.name, products]);
  const qty = parseNumber(l.qty);
  const price = parseNumber(l.price);
  const total = qty != null && price != null ? Math.round(qty * price * 100) / 100 : null;
  const blankRow = last && !l.name && !l.qty && !l.price;

  const choose = (p: Product) => {
    setOpen(false);
    onPick(p);
  };

  return (
    <div className={`inv-line ${blankRow ? 'blank' : ''}`} data-testid="inv-line">
      <span className="inv-idx num">{index + 1}</span>
      <div className="inv-name">
        <input
          id={`name-${l.key}`}
          className="input"
          value={l.name}
          placeholder={blankRow ? 'اكتب اسم الصنف أو كوده…' : 'الصنف'}
          autoComplete="off"
          aria-label={`الصنف ${index + 1}`}
          onChange={(e) => {
            onChange({ name: e.target.value, productId: null, code: '' });
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!matches.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(matches[active]);
            }
          }}
        />
        {l.code && <span className="inv-code num">{l.code}</span>}
        {matches.length > 0 && (
          <div className="inv-suggest" role="listbox">
            {matches.map((p, i) => {
              const pr = productPrice(p, priceType);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'on' : ''}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(p)}
                >
                  <span className="grow">
                    <span className="nm" dir="auto">{p.name}</span>
                    {p.barcode && <span className="xs muted num"> {p.barcode}</span>}
                  </span>
                  <span className="num pr">{pr == null ? 'بلا سعر' : formatNumber(pr)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <input
        id={`qty-${l.key}`}
        className="input num inv-qty"
        value={l.qty}
        inputMode="decimal"
        dir="ltr"
        placeholder="الكمية"
        aria-label={`الكمية ${index + 1}`}
        onChange={(e) => onChange({ qty: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && document.getElementById(`price-${l.key}`)?.focus()}
      />
      <input
        id={`price-${l.key}`}
        className="input num inv-price"
        value={l.price}
        inputMode="decimal"
        dir="ltr"
        placeholder="السعر"
        aria-label={`السعر ${index + 1}`}
        onChange={(e) => onChange({ price: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && onNext()}
      />
      <span className="inv-total num" aria-label={`إجمالي السطر ${index + 1}`}>
        {total == null || blankRow ? '—' : formatNumber(total)}
      </span>
      {!blankRow ? (
        <button type="button" className="icon-btn inv-del" aria-label={`حذف السطر ${index + 1}`} onClick={onRemove}>
          <X size={18} />
        </button>
      ) : (
        <span className="inv-del" />
      )}
    </div>
  );
}
