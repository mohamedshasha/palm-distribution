import { useLiveQuery } from 'dexie-react-hooks';
import { ImagePlus, ScanBarcode, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BarcodeScanner, barcodeScanSupported } from '../components/BarcodeScanner';
import { FieldError } from '../components/Common';
import { TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import {
  createProduct,
  DOSAGE_FORMS,
  emptyProductInput,
  findByBarcode,
  normalizeBarcode,
  productToInput,
  updateProduct,
} from '../data/products';
import { db, storageErrorMessage, ValidationError } from '../db/db';
import type { ProductInput } from '../db/types';
import { parseNumber } from '../lib/format';
import { useCategories } from '../lib/hooks';
import { compressImage } from '../lib/image';
import { availableCurrencies, useSettings } from '../lib/settings';

type Errors = Partial<Record<keyof ProductInput | 'image', string>>;

interface FormState {
  input: ProductInput;
  sellingPrice: string;
  retailPrice: string;
  purchasePrice: string;
}

const toState = (input: ProductInput): FormState => ({
  input,
  sellingPrice: input.sellingPrice === null ? '' : String(input.sellingPrice),
  retailPrice: input.retailPrice == null ? '' : String(input.retailPrice),
  purchasePrice: input.purchasePrice === null ? '' : String(input.purchasePrice),
});

export default function ProductFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const settings = useSettings();
  const categories = useCategories();
  const makers = useLiveQuery(async () => {
    const all = await db.products.toArray();
    return [...new Set(all.map((p) => p.manufacturer).filter(Boolean))].sort();
  }, []);

  const [state, setState] = useState<FormState | null>(editing ? null : toState(emptyProductInput(params.get('cat') ?? '')));
  const [image, setImage] = useState<string | null>(null);
  const [imageChanged, setImageChanged] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Load the product when editing.
  useEffect(() => {
    if (!id) return;
    (async () => {
      const p = await db.products.get(id);
      if (!p) return setNotFound(true);
      setState(toState(productToInput(p)));
      if (p.hasImage) setImage((await db.images.get(id))?.dataUrl ?? null);
    })();
  }, [id]);

  // Default to the first category once categories load.
  useEffect(() => {
    if (state && !state.input.categoryId && categories?.length && !editing) {
      setState((s) => s && { ...s, input: { ...s.input, categoryId: categories[0].id } });
    }
  }, [categories, state, editing]);

  const currencies = useMemo(() => {
    const list = availableCurrencies(settings);
    if (state && !list.some((c) => c.code === state.input.currency)) {
      list.push({ code: state.input.currency, symbol: state.input.currency, name: 'عملة الصنف' });
    }
    return list;
  }, [settings, state]);

  if (notFound) {
    return (
      <>
        <TopBar title="تعديل صنف" back />
        <main className="page">
          <div className="banner err">الصنف غير موجود.</div>
          <Link to="/products" className="btn">
            عرض الأصناف
          </Link>
        </main>
      </>
    );
  }
  if (!state) {
    return (
      <>
        <TopBar title="تعديل صنف" back />
        <main className="page">
          <div className="skeleton" style={{ height: 300 }} />
        </main>
      </>
    );
  }

  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => {
    setState((s) => s && { ...s, input: { ...s.input, [k]: v } });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const checkBarcode = async () => {
    const b = normalizeBarcode(state.input.barcode);
    if (!b) return;
    const other = await findByBarcode(b, id);
    if (other) {
      setErrors((e) => ({
        ...e,
        barcode: `هذا الباركود مستخدم مسبقاً للصنف «${other.name}»${other.isActive ? '' : ' (في سلة المحذوفات)'}`,
      }));
    }
  };

  const onPickImage = async (file?: File) => {
    if (!file) return;
    try {
      setImage(await compressImage(file));
      setImageChanged(true);
      setErrors((e) => ({ ...e, image: undefined }));
    } catch (e) {
      setErrors((er) => ({ ...er, image: (e as Error).message }));
    }
  };

  const save = async (addAnother: boolean) => {
    const sp = parseNumber(state.sellingPrice);
    const pp = parseNumber(state.purchasePrice);
    const rp = parseNumber(state.retailPrice);
    const errs: Errors = {};
    if (state.sellingPrice.trim() && sp === null) errs.sellingPrice = 'أدخل رقماً صحيحاً';
    if (state.retailPrice.trim() && rp === null) errs.retailPrice = 'أدخل رقماً صحيحاً';
    if (state.purchasePrice.trim() && pp === null) errs.purchasePrice = 'أدخل رقماً صحيحاً';
    if (errs.sellingPrice || errs.retailPrice || errs.purchasePrice) return setErrors(errs);
    const input: ProductInput = { ...state.input, sellingPrice: sp, retailPrice: rp, purchasePrice: pp };

    setSaving(true);
    try {
      if (editing) {
        await updateProduct(id!, input, { image: imageChanged ? image : undefined });
        toast('تم حفظ التعديلات');
        nav(`/products/${id}`, { replace: true });
      } else {
        const p = await createProduct(input, { image });
        if (addAnother) {
          toast(`تم حفظ «${p.name}». أضف الصنف التالي`);
          // Keep category and currency for faster batch entry.
          setState(toState({ ...emptyProductInput(input.categoryId), currency: input.currency }));
          setImage(null);
          setErrors({});
          window.scrollTo(0, 0);
          nameRef.current?.focus();
        } else {
          toast('تمت إضافة الصنف');
          nav(`/products/${p.id}`, { replace: true });
        }
      }
    } catch (e) {
      if (e instanceof ValidationError && e.field) {
        setErrors({ [e.field]: e.message });
        document.getElementById(`f-${e.field}`)?.focus();
      } else {
        toast(storageErrorMessage(e), 'error', undefined, 5000);
      }
    } finally {
      setSaving(false);
    }
  };

  const inp = state.input;
  const text = (k: keyof ProductInput, label: string, opts: { placeholder?: string; list?: string; ltr?: boolean } = {}) => (
    <div className="field">
      <label htmlFor={`f-${k}`}>{label}</label>
      <input
        id={`f-${k}`}
        className={`input ${errors[k] ? 'invalid' : ''}`}
        value={(inp[k] as string) ?? ''}
        placeholder={opts.placeholder}
        list={opts.list}
        dir={opts.ltr ? 'ltr' : 'auto'}
        onChange={(e) => set(k, e.target.value as never)}
      />
      <FieldError msg={errors[k]} />
    </div>
  );

  return (
    <>
      <TopBar title={editing ? 'تعديل صنف' : 'إضافة صنف'} back />
      <main className="page no-nav">
        <form
          className="stack"
          style={{ gap: 22 }}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save(false);
          }}
        >
          {inp.isDemo && <div className="banner warn">هذا صنف توضيحي وسعره غير حقيقي.</div>}

          <section className="form-section">
            <span className="form-section-title">البيانات الأساسية</span>
            <div className="field">
              <label htmlFor="f-name">
                الاسم التجاري <span className="req">*</span>
              </label>
              <input
                id="f-name"
                ref={nameRef}
                className={`input ${errors.name ? 'invalid' : ''}`}
                value={inp.name}
                dir="auto"
                autoFocus={!editing}
                placeholder="مثال: Panadol Extra"
                onChange={(e) => set('name', e.target.value)}
              />
              <span className="hint">الاسم الظاهر في نتائج البحث</span>
              <FieldError msg={errors.name} />
            </div>
            {text('scientificName', 'الاسم العلمي / المادة الفعالة', { placeholder: 'مثال: Paracetamol' })}
            <div className="grid-2">
              {text('strength', 'التركيز', { placeholder: '500mg' })}
              {text('dosageForm', 'الشكل الدوائي', { placeholder: 'أقراص', list: 'dl-forms' })}
            </div>
            <div className="grid-2">
              {text('manufacturer', 'الشركة المصنعة', { list: 'dl-makers' })}
              {text('packSize', 'حجم العبوة', { placeholder: '24 قرص' })}
            </div>
            <datalist id="dl-forms">
              {DOSAGE_FORMS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <datalist id="dl-makers">
              {(makers ?? []).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>

            <div className="field">
              <label htmlFor="f-categoryId">
                التصنيف <span className="req">*</span>
              </label>
              <select
                id="f-categoryId"
                className={`input ${errors.categoryId ? 'invalid' : ''}`}
                value={inp.categoryId}
                onChange={(e) => set('categoryId', e.target.value)}
              >
                <option value="">اختر التصنيف</option>
                {(categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <FieldError msg={errors.categoryId} />
              <Link to="/categories" className="hint" style={{ color: 'var(--primary)' }}>
                إدارة التصنيفات
              </Link>
            </div>

            <div className="field">
              <label htmlFor="f-barcode">الكود / الباركود</label>
              <div className="row">
                <input
                  id="f-barcode"
                  className={`input ${errors.barcode ? 'invalid' : ''}`}
                  value={inp.barcode ?? ''}
                  dir="ltr"
                  placeholder="اختياري — مثل BPA269"
                  autoCapitalize="characters"
                  onChange={(e) => set('barcode', e.target.value)}
                  onBlur={checkBarcode}
                />
                {barcodeScanSupported() && (
                  <button type="button" className="btn secondary" style={{ padding: '0 12px' }} aria-label="مسح بالكاميرا" onClick={() => setScanning(true)}>
                    <ScanBarcode size={22} />
                  </button>
                )}
              </div>
              <span className="hint">يجب أن يكون فريداً لكل صنف</span>
              <FieldError msg={errors.barcode} />
            </div>
          </section>

          <section className="form-section">
            <span className="form-section-title">السعر</span>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="f-sellingPrice">
                  سعر الجملة <span className="req">*</span>
                </label>
                <input
                  id="f-sellingPrice"
                  className={`input num ${errors.sellingPrice ? 'invalid' : ''}`}
                  value={state.sellingPrice}
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="0"
                  onChange={(e) => {
                    setState({ ...state, sellingPrice: e.target.value });
                    setErrors((er) => ({ ...er, sellingPrice: undefined }));
                  }}
                />
                <FieldError msg={errors.sellingPrice} />
              </div>
              <div className="field">
                <label htmlFor="f-retailPrice">سعر القطاعي</label>
                <input
                  id="f-retailPrice"
                  className={`input num ${errors.retailPrice ? 'invalid' : ''}`}
                  value={state.retailPrice}
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="اختياري"
                  onChange={(e) => {
                    setState({ ...state, retailPrice: e.target.value });
                    setErrors((er) => ({ ...er, retailPrice: undefined }));
                  }}
                />
                <FieldError msg={errors.retailPrice} />
              </div>
            </div>
            <div className="field">
                <label htmlFor="f-currency">
                  العملة <span className="req">*</span>
                </label>
                <select id="f-currency" className="input" value={inp.currency} onChange={(e) => set('currency', e.target.value)}>
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.symbol} — {c.name}
                    </option>
                  ))}
                </select>
                <FieldError msg={errors.currency} />
            </div>
            <div className="field">
              <label htmlFor="f-purchasePrice">
                سعر الشراء <span className="badge">للإدارة فقط</span>
              </label>
              <input
                id="f-purchasePrice"
                className={`input num ${errors.purchasePrice ? 'invalid' : ''}`}
                value={state.purchasePrice}
                inputMode="decimal"
                dir="ltr"
                placeholder="اختياري"
                onChange={(e) => {
                  setState({ ...state, purchasePrice: e.target.value });
                  setErrors((er) => ({ ...er, purchasePrice: undefined }));
                }}
              />
              <span className="hint">لا يظهر في وضع العرض ولا في ملفات العرض المصدّرة</span>
              <FieldError msg={errors.purchasePrice} />
            </div>
          </section>

          <section className="form-section">
            <span className="form-section-title">إضافات</span>
            <div className="field">
              <span className="label">صورة الصنف</span>
              <div className="row" style={{ gap: 12 }}>
                <div className="detail-img" style={{ width: 88, height: 88, margin: 0, borderRadius: 14 }}>
                  {image ? <img src={image} alt="معاينة الصورة" /> : <ImagePlus size={30} />}
                </div>
                <div className="stack" style={{ gap: 6 }}>
                  <button type="button" className="btn sm secondary" onClick={() => fileRef.current?.click()}>
                    <ImagePlus size={16} /> {image ? 'تغيير الصورة' : 'اختيار صورة'}
                  </button>
                  {image && (
                    <button
                      type="button"
                      className="btn sm ghost"
                      style={{ color: 'var(--error)' }}
                      onClick={() => {
                        setImage(null);
                        setImageChanged(true);
                      }}
                    >
                      <Trash2 size={16} /> إزالة
                    </button>
                  )}
                </div>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  onPickImage(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <span className="hint">تُصغَّر الصورة وتُضغط تلقائياً قبل الحفظ</span>
              <FieldError msg={errors.image} />
            </div>
            <div className="field">
              <label htmlFor="f-expiryDate">تاريخ الانتهاء</label>
              <input
                id="f-expiryDate"
                type="date"
                className={`input ${errors.expiryDate ? 'invalid' : ''}`}
                value={inp.expiryDate ?? ''}
                onChange={(e) => set('expiryDate', e.target.value || null)}
              />
              <span className="hint">اختياري</span>
              <FieldError msg={errors.expiryDate} />
            </div>
            <div className="field">
              <label htmlFor="f-notes">ملاحظات</label>
              <textarea
                id="f-notes"
                className="input"
                maxLength={500}
                value={inp.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="ملاحظة داخلية قصيرة (اختياري)"
              />
            </div>
          </section>
        </form>
      </main>

      <div className="actions-bar">
        <button className="btn grow" disabled={saving} onClick={() => save(false)}>
          حفظ
        </button>
        {!editing && (
          <button className="btn soft grow" disabled={saving} onClick={() => save(true)}>
            حفظ وإضافة آخر
          </button>
        )}
        <button className="btn ghost" disabled={saving} onClick={() => nav(-1)}>
          إلغاء
        </button>
      </div>

      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onDetected={(code) => {
            setScanning(false);
            set('barcode', code);
          }}
        />
      )}
    </>
  );
}
