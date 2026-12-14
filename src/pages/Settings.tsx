import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, DatabaseBackup, Download, ImagePlus, KeyRound, Lock, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FieldError } from '../components/Common';
import { Sheet, useConfirm } from '../components/Dialog';
import { BrandSignature, TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import { wipeAllData } from '../data/backup';
import { ensureDefaultCategories } from '../data/categories';
import { removeDemoData } from '../data/seed';
import { db } from '../db/db';
import { checkPin, disablePin, setPin, validatePinFormat } from '../lib/admin';
import { formatDate, formatPrice } from '../lib/format';
import { compressImage } from '../lib/image';
import { availableCurrencies, updateSettings, useSettings } from '../lib/settings';

export default function SettingsPage() {
  const s = useSettings();
  const toast = useToast();
  const confirm = useConfirm();
  const logoRef = useRef<HTMLInputElement>(null);
  const [pinSheet, setPinSheet] = useState<null | 'set' | 'disable'>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const demoCount = useDemoCount();

  useEffect(() => {
    (async () => {
      const est = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      if (est) setStorage({ usage: est.usage ?? 0, quota: est.quota ?? 0, persisted });
    })();
  }, []);

  const onLogo = async (f?: File) => {
    if (!f) return;
    try {
      updateSettings({ logo: await compressImage(f, 160, 0.85) });
      toast('تم تحديث الشعار');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const applyCurrencyToAll = async () => {
    const n = await db.products.count();
    if (
      !(await confirm({
        title: 'تطبيق العملة على كل الأصناف؟',
        message: `سيتم تغيير عملة ${n} صنف إلى ${s.currency}. لن تتغير الأرقام نفسها، بل رمز العملة فقط.`,
        confirmLabel: 'تطبيق',
      }))
    )
      return;
    await db.products.toCollection().modify({ currency: s.currency });
    toast(`تم تحديث عملة ${n} صنف`);
  };

  const onRemoveDemo = async () => {
    if (!(await confirm({ title: 'حذف البيانات التوضيحية؟', message: `سيتم حذف ${demoCount} صنف توضيحي نهائياً.`, confirmLabel: 'حذف', danger: true })))
      return;
    const n = await removeDemoData();
    toast(`تم حذف ${n} صنف توضيحي`);
  };

  const onWipe = async () => {
    const ok = await confirm({
      title: 'حذف جميع البيانات؟',
      message: (
        <>
          سيتم حذف <strong>كل الأصناف والتصنيفات وسجل الأسعار والمفضلة</strong> من هذا الجهاز نهائياً. أنشئ نسخة احتياطية
          أولاً إن كنت تحتاج البيانات.
        </>
      ),
      confirmLabel: 'نعم، احذف كل شيء',
      danger: true,
    });
    if (!ok) return;
    const again = await confirm({ title: 'تأكيد أخير', message: 'لا يمكن التراجع عن هذه العملية.', confirmLabel: 'حذف نهائي', danger: true });
    if (!again) return;
    await wipeAllData();
    await ensureDefaultCategories();
    toast('تم حذف جميع البيانات');
  };

  const sample = formatPrice(5500, s.currency, s);
  const mb = (b: number) => (b / 1024 / 1024).toFixed(1);

  return (
    <>
      <TopBar title="الإعدادات" back />
      <main className="page">
        {/* Business */}
        <section className="card pad form-section">
          <h2 className="h2">النشاط والتطبيق</h2>
          <div className="field">
            <label htmlFor="s-biz">اسم النشاط / الصيدلية</label>
            <input
              id="s-biz"
              className="input"
              value={s.businessName}
              placeholder="مثال: صيدلية الشفاء"
              onChange={(e) => updateSettings({ businessName: e.target.value })}
            />
            <span className="hint">يظهر في الترحيب وفي قائمة الأسعار المطبوعة</span>
          </div>
          <div className="field">
            <label htmlFor="s-app">اسم التطبيق في الرأس</label>
            <input
              id="s-app"
              className="input"
              value={s.appName}
              onChange={(e) => updateSettings({ appName: e.target.value })}
              onBlur={(e) => !e.target.value.trim() && updateSettings({ appName: 'فارما ليست' })}
            />
          </div>
          <div className="field">
            <span className="label">الشعار</span>
            <div className="row" style={{ gap: 12 }}>
              <span className="logo" style={{ width: 56, height: 56, borderRadius: 14, background: 'var(--primary)', display: 'grid', placeItems: 'center', overflow: 'hidden', color: '#fff' }}>
                {s.logo ? <img src={s.logo} alt="الشعار" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <strong>+</strong>}
              </span>
              <button className="btn sm secondary" onClick={() => logoRef.current?.click()}>
                <ImagePlus size={16} /> {s.logo ? 'تغيير' : 'اختيار شعار'}
              </button>
              {s.logo && (
                <button className="btn sm ghost" onClick={() => updateSettings({ logo: null })}>
                  إزالة
                </button>
              )}
              <input ref={logoRef} type="file" accept="image/*" hidden onChange={(e) => (onLogo(e.target.files?.[0]), (e.target.value = ''))} />
            </div>
          </div>
        </section>

        {/* Currency */}
        <section className="card pad form-section">
          <h2 className="h2">العملة وتنسيق الأسعار</h2>
          <div className="field">
            <label htmlFor="s-cur">العملة الافتراضية للأصناف الجديدة</label>
            <select id="s-cur" className="input" value={s.currency} onChange={(e) => updateSettings({ currency: e.target.value })}>
              {availableCurrencies(s).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} — {c.name} ({c.code})
                </option>
              ))}
            </select>
            <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={applyCurrencyToAll}>
              تطبيق هذه العملة على كل الأصناف الحالية
            </button>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="s-ccode">رمز عملة مخصصة</label>
              <input
                id="s-ccode"
                className="input"
                dir="ltr"
                maxLength={6}
                placeholder="مثال: SSP"
                value={s.customCurrencyCode}
                onChange={(e) => updateSettings({ customCurrencyCode: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
              />
            </div>
            <div className="field">
              <label htmlFor="s-csym">الرمز المعروض</label>
              <input
                id="s-csym"
                className="input"
                maxLength={8}
                placeholder="مثال: ج.ج.س"
                value={s.customCurrencySymbol}
                onChange={(e) => updateSettings({ customCurrencySymbol: e.target.value })}
              />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="s-dec">الكسور العشرية</label>
              <select id="s-dec" className="input" value={s.priceDecimals} onChange={(e) => updateSettings({ priceDecimals: Number(e.target.value) as 0 | 2 })}>
                <option value={0}>بدون (5,500)</option>
                <option value={2}>منزلتان (5,500.00)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="s-pos">موضع رمز العملة</label>
              <select id="s-pos" className="input" value={s.symbolPosition} onChange={(e) => updateSettings({ symbolPosition: e.target.value as 'after' | 'before' })}>
                <option value="after">بعد الرقم</option>
                <option value="before">قبل الرقم</option>
              </select>
            </div>
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={s.thousandsSeparator} onChange={(e) => updateSettings({ thousandsSeparator: e.target.checked })} />
            فاصل الآلاف
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={s.arabicDigits} onChange={(e) => updateSettings({ arabicDigits: e.target.checked })} />
            أرقام عربية (٠١٢٣)
          </label>
          <div className="price-box" style={{ padding: '10px 14px' }}>
            <span className="small muted">مثال العرض</span>
            <strong className="num" style={{ color: 'var(--primary)', fontSize: 20 }}>
              {sample}
            </strong>
          </div>
        </section>

        {/* PIN */}
        <section className="card pad form-section">
          <h2 className="h2">حماية وضع الإدارة</h2>
          <div className="row" style={{ gap: 10 }}>
            <Lock size={20} className="muted" />
            <span className="grow small">
              {s.pinEnabled ? 'وضع الإدارة محمي برمز PIN.' : 'وضع الإدارة غير محمي؛ يستطيع أي مستخدم للجهاز الدخول إليه.'}
            </span>
          </div>
          <div className="grid-2">
            <button className="btn secondary" onClick={() => setPinSheet('set')}>
              <KeyRound size={18} /> {s.pinEnabled ? 'تغيير الرمز' : 'تفعيل رمز PIN'}
            </button>
            {s.pinEnabled && (
              <button className="btn danger-outline" onClick={() => setPinSheet('disable')}>
                إيقاف الرمز
              </button>
            )}
          </div>
          <p className="xs muted">
            تنبيه: رمز PIN المحلي يمنع الاستخدام العابر فقط، ولا يحمي البيانات من شخص لديه وصول تقني إلى الجهاز.
          </p>
        </section>

        {/* Data */}
        <section className="stack">
          <h2 className="h2">البيانات</h2>
          <div className="list menu">
            <Link to="/backup">
              <span className="ic">
                <DatabaseBackup size={20} />
              </span>
              <span className="grow">
                النسخ الاحتياطي والاستعادة
                <span className="desc">{s.lastBackupAt ? `آخر نسخة: ${formatDate(s.lastBackupAt)}` : 'لا توجد نسخة احتياطية بعد'}</span>
              </span>
              <ChevronLeft size={18} className="chev" />
            </Link>
            <Link to="/import-export?tab=export">
              <span className="ic">
                <Download size={20} />
              </span>
              <span className="grow">تصدير البيانات</span>
              <ChevronLeft size={18} className="chev" />
            </Link>
            <Link to="/trash">
              <span className="ic">
                <Trash2 size={20} />
              </span>
              <span className="grow">سلة المحذوفات</span>
              <ChevronLeft size={18} className="chev" />
            </Link>
          </div>
          {demoCount > 0 && (
            <button className="btn secondary" onClick={onRemoveDemo}>
              حذف البيانات التوضيحية ({demoCount})
            </button>
          )}
          <button className="btn danger-outline" onClick={onWipe}>
            حذف جميع البيانات من الجهاز
          </button>
        </section>

        {/* About */}
        <section className="card pad stack small" style={{ gap: 6 }}>
          <h2 className="h2">حول التطبيق</h2>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted">الإصدار</span>
            <strong className="num">{__APP_VERSION__}</strong>
          </div>
          {storage && (
            <>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">المساحة المستخدمة</span>
                <strong className="num">
                  {mb(storage.usage)} MB من {mb(storage.quota)} MB
                </strong>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">تخزين دائم</span>
                <strong>{storage.persisted ? 'مفعّل' : 'غير مضمون (ثبّت التطبيق لتحسينه)'}</strong>
              </div>
            </>
          )}
          <p className="xs muted">
            تُحفظ البيانات على هذا الجهاز فقط (IndexedDB). لا توجد مزامنة بين الأجهزة ولا يتم إرسال أي بيانات أو
            إحصاءات استخدام لأي خادم. استخدم النسخ الاحتياطي لنقل البيانات إلى جهاز آخر.
          </p>
        </section>
        <BrandSignature />
      </main>

      <PinSheet mode={pinSheet} onClose={() => setPinSheet(null)} />
    </>
  );
}

function useDemoCount() {
  return useLiveQuery(() => db.products.filter((p) => !!p.isDemo).count(), []) ?? 0;
}

function PinSheet({ mode, onClose }: { mode: null | 'set' | 'disable'; onClose: () => void }) {
  const toast = useToast();
  const [pin, setPinValue] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setPinValue('');
    setPin2('');
    setError('');
  }, [mode]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'disable') {
      if (!checkPin(pin)) return setError('الرمز غير صحيح');
      disablePin();
      toast('تم إيقاف رمز PIN');
      return onClose();
    }
    const err = validatePinFormat(pin);
    if (err) return setError(err);
    if (pin !== pin2) return setError('الرمزان غير متطابقين');
    setPin(pin);
    toast('تم حفظ رمز PIN. سيُطلب عند الدخول لوضع الإدارة');
    onClose();
  };

  return (
    <Sheet open={!!mode} onClose={onClose} label="رمز PIN">
      <form className="stack" onSubmit={submit}>
        <h2 className="h2">{mode === 'disable' ? 'إيقاف رمز PIN' : 'تعيين رمز PIN'}</h2>
        <div className="field">
          <label htmlFor="pin1">{mode === 'disable' ? 'الرمز الحالي' : 'الرمز الجديد (4–8 أرقام)'}</label>
          <input
            id="pin1"
            className="input pin-input"
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoFocus
            value={pin}
            onChange={(e) => (setPinValue(e.target.value.replace(/\D/g, '')), setError(''))}
          />
        </div>
        {mode === 'set' && (
          <div className="field">
            <label htmlFor="pin2">تأكيد الرمز</label>
            <input
              id="pin2"
              className="input pin-input"
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin2}
              onChange={(e) => (setPin2(e.target.value.replace(/\D/g, '')), setError(''))}
            />
          </div>
        )}
        <FieldError msg={error} />
        <div className="sheet-actions">
          <button className={`btn ${mode === 'disable' ? 'danger' : ''}`} type="submit">
            {mode === 'disable' ? 'إيقاف' : 'حفظ'}
          </button>
          <button className="btn secondary" type="button" onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </Sheet>
  );
}
