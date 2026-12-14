import { AlertTriangle, DatabaseBackup, FileText, FileUp, History } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Common';
import { useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import { backupFileName, createBackup, parseBackup, restoreBackup, type BackupFile, type BackupSummary } from '../data/backup';
import { exportProducts } from '../data/importExport';
import { db, storageErrorMessage } from '../db/db';
import { dateStamp, downloadBlob, downloadText, readFileText } from '../lib/download';
import { formatDateTime } from '../lib/format';
import { updateSettings, useSettings } from '../lib/settings';

export default function BackupPage() {
  const s = useSettings();
  const toast = useToast();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [includeImages, setIncludeImages] = useState(true);
  const [pending, setPending] = useState<{ backup: BackupFile; summary: BackupSummary; name: string } | null>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const makeBackup = async () => {
    setBusy(true);
    try {
      const b = await createBackup(includeImages);
      downloadText(JSON.stringify(b), backupFileName(), 'application/json');
      updateSettings({ lastBackupAt: b.createdAt });
      toast(`تم إنشاء نسخة احتياطية (${b.data.products.length} صنف)`);
    } catch (e) {
      toast(storageErrorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const csvCopy = async () => {
    const [products, cats] = await Promise.all([db.products.filter((p) => p.isActive).toArray(), db.categories.toArray()]);
    downloadBlob(exportProducts(products, cats, { format: 'csv', includeInternal: true }), `pharma-list-data-${dateStamp()}.csv`);
    toast('تم تصدير نسخة CSV');
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    setError('');
    try {
      const { backup, summary } = parseBackup(await readFileText(f));
      setPending({ backup, summary, name: f.name });
    } catch (e) {
      setError((e as Error).message);
      setPending(null);
    }
  };

  const restore = async () => {
    if (!pending) return;
    const ok = await confirm({
      title: mode === 'replace' ? 'استبدال كل البيانات الحالية؟' : 'دمج النسخة مع البيانات الحالية؟',
      message:
        mode === 'replace'
          ? 'سيتم حذف كل الأصناف والتصنيفات والمفضلة والفواتير الحالية على هذا الجهاز واستبدالها بمحتوى النسخة. لا يمكن التراجع.'
          : 'ستُضاف سجلات النسخة، وتُستبدل السجلات التي لها نفس المعرّف. باقي البيانات الحالية تبقى كما هي.',
      confirmLabel: mode === 'replace' ? 'استبدال واستعادة' : 'دمج',
      danger: mode === 'replace',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await restoreBackup(pending.backup, mode);
      toast('تمت استعادة النسخة الاحتياطية');
      setPending(null);
    } catch (e) {
      toast(storageErrorMessage(e), 'error', undefined, 6000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TopBar title="النسخ الاحتياطي" back />
      <main className="page">
        <section className="card pad stack">
          <h2 className="h2">إنشاء نسخة احتياطية</h2>
          {s.lastBackupAt ? (
            <div className="row small">
              <History size={16} className="muted" /> آخر نسخة: <strong className="num">{formatDateTime(s.lastBackupAt)}</strong>
            </div>
          ) : (
            <EmptyState icon={DatabaseBackup} title="لا توجد نسخة احتياطية بعد" tone="warn" text="بياناتك محفوظة على هذا الجهاز فقط. أنشئ نسخة احتياطية واحفظها في مكان آمن (Google Drive أو بريدك) لتجنب فقدانها." />
          )}
          <p className="small muted">
            ملف JSON يحتوي الأصناف والتصنيفات وسجل الأسعار والمفضلة والفواتير والإعدادات العامة. لا يتضمن رمز PIN.
          </p>
          <label className="checkbox">
            <input type="checkbox" checked={includeImages} onChange={(e) => setIncludeImages(e.target.checked)} />
            تضمين صور الأصناف (حجم أكبر)
          </label>
          <button className="btn" onClick={makeBackup} disabled={busy}>
            <DatabaseBackup size={18} /> إنشاء نسخة احتياطية
          </button>
          <button className="btn secondary" onClick={csvCopy}>
            <FileText size={18} /> نسخة إضافية بصيغة CSV
          </button>
        </section>

        <section className="card pad stack">
          <h2 className="h2">استعادة نسخة</h2>
          <p className="small muted">اختر ملف نسخة احتياطية (JSON) أنشأه فارما ليست. سيُعرض ملخص قبل أي تغيير.</p>
          <button className="btn secondary" onClick={() => fileRef.current?.click()}>
            <FileUp size={18} /> اختيار ملف النسخة
          </button>
          <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ''))} />
          {error && (
            <div className="banner err">
              <AlertTriangle size={18} /> {error}
            </div>
          )}
          {pending && (
            <div className="stack" style={{ gap: 12 }}>
              <div className="list">
                {(
                  [
                    ['الملف', pending.name],
                    ['تاريخ النسخة', formatDateTime(pending.summary.createdAt)],
                    ['إصدار التطبيق', pending.summary.appVersion],
                    ['الأصناف', `${pending.summary.activeProducts} (+${pending.summary.products - pending.summary.activeProducts} في السلة)`],
                    ['التصنيفات', pending.summary.categories],
                    ['سجل الأسعار', pending.summary.priceHistory],
                    ['المفضلة', pending.summary.favorites],
                    ['الصور', pending.summary.images],
                ['الفواتير', pending.summary.invoices],
                  ] as const
                ).map(([k, v]) => (
                  <div className="kv" key={k}>
                    <span className="k">{k}</span>
                    <span className="v num" dir="auto">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
              <div className="radio-cards">
                <label className={`radio-card ${mode === 'replace' ? 'on' : ''}`}>
                  <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                  <span>
                    <strong>استبدال كامل</strong>
                    <span className="xs muted" style={{ display: 'block' }}>
                      حذف البيانات الحالية واستعادة النسخة كما هي.
                    </span>
                  </span>
                </label>
                <label className={`radio-card ${mode === 'merge' ? 'on' : ''}`}>
                  <input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                  <span>
                    <strong>دمج</strong>
                    <span className="xs muted" style={{ display: 'block' }}>
                      إضافة سجلات النسخة مع الإبقاء على البيانات الحالية.
                    </span>
                  </span>
                </label>
              </div>
              <div className="grid-2">
                <button className={`btn ${mode === 'replace' ? 'danger' : ''}`} onClick={restore} disabled={busy}>
                  استعادة
                </button>
                <button className="btn secondary" onClick={() => setPending(null)}>
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>
        <Link to="/import-export?tab=export" className="link-btn" style={{ textAlign: 'center' }}>
          تصدير Excel أو قائمة أسعار PDF
        </Link>
      </main>
    </>
  );
}
