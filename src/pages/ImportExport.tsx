import { CheckCircle2, Download, FileSpreadsheet, FileText, FileUp, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import {
  analyzeRows,
  autoMap,
  exportProducts,
  FIELDS,
  readSpreadsheet,
  runImport,
  templateBlob,
  type ImportOptions,
  type ImportReport,
  type ImportRow,
  type Mapping,
  type Sheet,
} from '../data/importExport';
import { db, storageErrorMessage } from '../db/db';
import { dateStamp, downloadBlob } from '../lib/download';
import { useActiveProducts, useCategories } from '../lib/hooks';
import { filterProducts } from './Products';

export default function ImportExportPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'export' ? 'export' : 'import';
  return (
    <>
      <TopBar title="الاستيراد والتصدير" back />
      <main className="page">
        <div className="segmented">
          <button className={tab === 'import' ? 'on' : ''} onClick={() => setParams({ tab: 'import' }, { replace: true })}>
            <Upload size={16} /> استيراد
          </button>
          <button className={tab === 'export' ? 'on' : ''} onClick={() => setParams({ tab: 'export' }, { replace: true })}>
            <Download size={16} /> تصدير
          </button>
        </div>
        {tab === 'import' ? <ImportSection /> : <ExportSection />}
      </main>
    </>
  );
}

// ---------------------------------------------------------------------------

const STATUS: Record<ImportRow['status'], { label: string; cls: string }> = {
  new: { label: 'جديد', cls: '' },
  update: { label: 'تحديث', cls: 'gray' },
  skip: { label: 'تجاهل', cls: 'warn' },
  error: { label: 'خطأ', cls: 'err' },
};

function ImportSection() {
  const categories = useCategories();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [opts, setOpts] = useState<ImportOptions>({ mode: 'add-only', defaultCategoryId: '', createMissingCategories: true });
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [readError, setReadError] = useState('');
  const [busy, setBusy] = useState(false);

  const analyze = async (s: Sheet, m: Mapping, o: ImportOptions) => {
    const [existing, cats] = await Promise.all([db.products.toArray(), db.categories.toArray()]);
    setRows(analyzeRows(s, m, o, existing, cats));
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    setReadError('');
    setReport(null);
    setBusy(true);
    try {
      const s = await readSpreadsheet(file);
      const m = autoMap(s.headers);
      setFileName(file.name);
      setSheet(s);
      setMapping(m);
      await analyze(s, m, opts);
    } catch (e) {
      setReadError((e as Error).message);
      setSheet(null);
    } finally {
      setBusy(false);
    }
  };

  const updateMapping = (m: Mapping) => {
    setMapping(m);
    if (sheet) analyze(sheet, m, opts);
  };
  const updateOpts = (o: ImportOptions) => {
    setOpts(o);
    if (sheet && mapping) analyze(sheet, mapping, o);
  };

  const counts = useMemo(() => {
    const c = { new: 0, update: 0, skip: 0, error: 0 };
    rows?.forEach((r) => c[r.status]++);
    return c;
  }, [rows]);

  const reset = () => {
    setSheet(null);
    setMapping(null);
    setRows(null);
    setReport(null);
    setFileName('');
  };

  const doImport = async () => {
    if (!rows) return;
    const n = counts.new + counts.update;
    const ok = await confirm({
      title: `استيراد ${n} صف؟`,
      message: (
        <>
          سيُضاف {counts.new} صنف جديد{counts.update ? ` ويُحدَّث ${counts.update} صنف موجود` : ''}.
          {counts.error > 0 && ` سيتم تجاهل ${counts.error} صف به أخطاء.`}
        </>
      ),
      confirmLabel: 'استيراد',
    });
    if (!ok) return;
    setBusy(true);
    try {
      setReport(await runImport(rows, opts));
      setRows(null);
      setSheet(null);
      window.scrollTo(0, 0);
    } catch (e) {
      toast(storageErrorMessage(e), 'error', undefined, 5000);
    } finally {
      setBusy(false);
    }
  };

  // ----- Report -----
  if (report) {
    return (
      <section className="stack" style={{ gap: 14 }}>
        <div className="banner ok">
          <CheckCircle2 size={18} /> اكتمل الاستيراد من «{fileName}»
        </div>
        <div className="stats">
          <div className="card stat">
            <span className="val">{report.added}</span>
            <span className="lbl">أضيف</span>
          </div>
          <div className="card stat">
            <span className="val">{report.updated}</span>
            <span className="lbl">تم تحديثه</span>
          </div>
          <div className="card stat">
            <span className="val">{report.skipped}</span>
            <span className="lbl">تم تجاهله</span>
          </div>
          <div className={`card stat ${report.errors.length ? 'warn' : ''}`}>
            <span className="val">{report.errors.length}</span>
            <span className="lbl">أخطاء</span>
          </div>
        </div>
        {report.errors.length > 0 && <ErrorList errors={report.errors} />}
        <div className="grid-2">
          <button className="btn" onClick={() => nav('/products')}>
            عرض الأصناف
          </button>
          <button className="btn secondary" onClick={reset}>
            استيراد ملف آخر
          </button>
        </div>
      </section>
    );
  }

  // ----- Pick file -----
  if (!sheet || !mapping || !rows) {
    return (
      <section className="stack" style={{ gap: 14 }}>
        <div className="card pad stack">
          <h2 className="h2">1. نزّل القالب الجاهز</h2>
          <p className="small muted">
            املأ القالب بأصنافك. الأعمدة المطلوبة: الاسم التجاري، سعر الجملة، التصنيف. يمكنك أيضاً استخدام ملفك الخاص
            ومطابقة الأعمدة يدوياً.
          </p>
          <div className="grid-2">
            <button className="btn secondary" onClick={() => downloadBlob(templateBlob('xlsx'), 'pharma-list-template.xlsx')}>
              <FileSpreadsheet size={18} /> قالب Excel
            </button>
            <button className="btn secondary" onClick={() => downloadBlob(templateBlob('csv'), 'pharma-list-template.csv')}>
              <FileText size={18} /> قالب CSV
            </button>
          </div>
        </div>
        <div className="card pad stack">
          <h2 className="h2">2. اختر الملف</h2>
          <p className="small muted">ملفات Excel (‎.xlsx / .xls) أو CSV بترميز UTF-8. يُقرأ الملف على جهازك فقط ولا يُرفع لأي خادم.</p>
          <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
            <FileUp size={20} /> {busy ? 'جارٍ قراءة الملف…' : 'اختيار ملف'}
          </button>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {readError && <div className="banner err">{readError}</div>}
        </div>
      </section>
    );
  }

  // ----- Map & preview -----
  const missingRequired = FIELDS.filter((f) => f.required && mapping[f.key] < 0);
  return (
    <section className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="small">
          <strong>{fileName}</strong> — {sheet.rows.length} صف
        </span>
        <button className="link-btn" onClick={reset}>
          تغيير الملف
        </button>
      </div>

      <div className="card pad stack">
        <h2 className="h2">مطابقة الأعمدة</h2>
        <p className="small muted">اختر العمود المقابل لكل حقل. تمت المطابقة التلقائية حسب أسماء الأعمدة.</p>
        {FIELDS.map((f) => (
          <div key={f.key} className="row" style={{ justifyContent: 'space-between' }}>
            <label htmlFor={`map-${f.key}`} className="small" style={{ fontWeight: 700, flex: '0 0 42%' }}>
              {f.label} {f.required && <span style={{ color: 'var(--error)' }}>*</span>}
              {f.key === 'id' && <span className="xs muted"> (للتحديث)</span>}
            </label>
            <select
              id={`map-${f.key}`}
              className="input grow"
              style={{ minHeight: 42, fontSize: 14 }}
              value={mapping[f.key]}
              onChange={(e) => updateMapping({ ...mapping, [f.key]: Number(e.target.value) })}
            >
              <option value={-1}>— غير موجود —</option>
              {sheet.headers.map((h, i) => (
                <option key={i} value={i}>
                  {h || `عمود ${i + 1}`}
                </option>
              ))}
            </select>
          </div>
        ))}
        {missingRequired.length > 0 && (
          <div className="banner warn">لم تتم مطابقة: {missingRequired.map((f) => f.label).join('، ')}</div>
        )}
      </div>

      <div className="card pad stack">
        <h2 className="h2">خيارات الاستيراد</h2>
        <div className="radio-cards">
          {(
            [
              ['add-only', 'إضافة الجديد فقط', 'تجاهل الصفوف التي يطابق باركودها أو معرّفها صنفاً موجوداً.'],
              ['upsert', 'إضافة الجديد وتحديث الموجود', 'تحديث الأصناف الموجودة حسب الباركود أو المعرّف. الخلايا الفارغة لا تمسح البيانات الحالية.'],
            ] as const
          ).map(([v, t, d]) => (
            <label key={v} className={`radio-card ${opts.mode === v ? 'on' : ''}`}>
              <input type="radio" name="mode" checked={opts.mode === v} onChange={() => updateOpts({ ...opts, mode: v })} />
              <span>
                <strong>{t}</strong>
                <span className="xs muted" style={{ display: 'block' }}>
                  {d}
                </span>
              </span>
            </label>
          ))}
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={opts.createMissingCategories}
            onChange={(e) => updateOpts({ ...opts, createMissingCategories: e.target.checked })}
          />
          إنشاء التصنيفات غير الموجودة تلقائياً
        </label>
        <div className="field">
          <label htmlFor="def-cat">تصنيف الصفوف التي بلا تصنيف</label>
          <select
            id="def-cat"
            className="input"
            value={opts.defaultCategoryId}
            onChange={(e) => updateOpts({ ...opts, defaultCategoryId: e.target.value })}
          >
            <option value="">— اعتبرها خطأ —</option>
            {(categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="stats">
        <div className="card stat">
          <span className="val">{counts.new}</span>
          <span className="lbl">صنف جديد</span>
        </div>
        <div className="card stat">
          <span className="val">{counts.update}</span>
          <span className="lbl">تحديث</span>
        </div>
        <div className="card stat">
          <span className="val">{counts.skip}</span>
          <span className="lbl">سيتم تجاهله</span>
        </div>
        <div className={`card stat ${counts.error ? 'warn' : ''}`}>
          <span className="val">{counts.error}</span>
          <span className="lbl">صفوف بها أخطاء</span>
        </div>
      </div>

      <div className="stack">
        <h2 className="h2">معاينة أول 20 صفاً</h2>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>الصف</th>
                <th>الحالة</th>
                <th>الاسم</th>
                <th>السعر</th>
                <th>التصنيف</th>
                <th>الباركود</th>
                <th>ملاحظة</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 20).map((r) => (
                <tr key={r.rowNumber} className={r.status}>
                  <td className="num">{r.rowNumber}</td>
                  <td>
                    <span className={`badge ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                  </td>
                  <td dir="auto">{r.values.name}</td>
                  <td className="num">{r.values.sellingPrice}</td>
                  <td>{r.values.category}</td>
                  <td className="num">{r.values.barcode}</td>
                  <td style={{ whiteSpace: 'normal', minWidth: 160, color: r.status === 'error' ? 'var(--error)' : undefined }}>
                    {r.reason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {counts.error > 0 && (
        <ErrorList errors={rows.filter((r) => r.status === 'error').map((r) => ({ rowNumber: r.rowNumber, reason: r.reason }))} />
      )}

      <button className="btn" disabled={busy || counts.new + counts.update === 0} onClick={doImport}>
        <Upload size={18} /> استيراد {counts.new + counts.update} صف
      </button>
    </section>
  );
}

function ErrorList({ errors }: { errors: { rowNumber: number; reason: string }[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? errors : errors.slice(0, 10);
  return (
    <div className="card pad stack" style={{ gap: 6 }}>
      <h3 className="h2" style={{ color: 'var(--error)' }}>
        الصفوف التي بها أخطاء ({errors.length})
      </h3>
      {shown.map((e) => (
        <div key={e.rowNumber} className="small">
          <strong className="num">الصف {e.rowNumber}:</strong> {e.reason}
        </div>
      ))}
      {errors.length > 10 && (
        <button className="link-btn" onClick={() => setAll((v) => !v)}>
          {all ? 'عرض أقل' : `عرض كل الأخطاء (${errors.length})`}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ExportSection() {
  const products = useActiveProducts();
  const categories = useCategories();
  const toast = useToast();
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [internal, setInternal] = useState(false);

  const list = useMemo(() => (products ? filterProducts(products, { q, cat }) : []), [products, q, cat]);

  const doExport = () => {
    if (!list.length) return toast('لا توجد أصناف للتصدير', 'warn');
    const blob = exportProducts(list, categories ?? [], { format, includeInternal: internal });
    downloadBlob(blob, `pharma-list-${internal ? 'internal' : 'prices'}-${dateStamp()}.${format}`);
    toast(`تم تصدير ${list.length} صنف`);
  };

  const printParams = new URLSearchParams(Object.entries({ cat, q }).filter(([, v]) => v)).toString();

  return (
    <section className="stack" style={{ gap: 14 }}>
      <div className="card pad stack">
        <h2 className="h2">نطاق التصدير</h2>
        <div className="field">
          <label htmlFor="ex-cat">التصنيف</label>
          <select id="ex-cat" className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">كل التصنيفات</option>
            {(categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ex-q">تصفية بالبحث (اختياري)</label>
          <input id="ex-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم أو مادة فعالة أو شركة…" />
        </div>
        <p className="small">
          سيتم تصدير <strong>{list.length}</strong> صنف.
        </p>
      </div>

      <div className="card pad stack">
        <h2 className="h2">ملف Excel / CSV</h2>
        <div className="segmented">
          <button className={format === 'xlsx' ? 'on' : ''} onClick={() => setFormat('xlsx')}>
            Excel
          </button>
          <button className={format === 'csv' ? 'on' : ''} onClick={() => setFormat('csv')}>
            CSV
          </button>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
          تضمين الحقول الداخلية (سعر الشراء، الملاحظات، المعرّف)
        </label>
        {internal ? (
          <div className="banner warn">هذا الملف يحتوي على أسعار الشراء. لا تشاركه مع العملاء.</div>
        ) : (
          <p className="xs muted">ملف عرض: لا يحتوي على سعر الشراء أو الحقول الداخلية.</p>
        )}
        <button className="btn" onClick={doExport} disabled={!list.length}>
          <Download size={18} /> تصدير الملف
        </button>
      </div>

      <div className="card pad stack">
        <h2 className="h2">قائمة أسعار PDF</h2>
        <p className="small muted">
          تُفتح قائمة أسعار مرتبة جاهزة للطباعة. اختر «حفظ كـ PDF» من نافذة الطباعة. لا تتضمن أسعار الشراء.
        </p>
        <Link to={`/price-list?${printParams}`} className="btn secondary">
          <FileText size={18} /> فتح قائمة الأسعار
        </Link>
      </div>
    </section>
  );
}
