import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useRequestAdmin } from '../components/AdminGate';
import { CATEGORY_ICONS, CategoryIcon } from '../components/CategoryIcon';
import { FieldError } from '../components/Common';
import { Sheet, useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { useToast } from '../components/Toast';
import { CATEGORY_COLORS, createCategory, deleteCategory, moveCategory, updateCategory } from '../data/categories';
import { db, storageErrorMessage, ValidationError } from '../db/db';
import type { Category } from '../db/types';
import { useAdmin } from '../lib/admin';
import { useCategories } from '../lib/hooks';

type Draft = { id?: string; name: string; icon: string; color: string };

export default function CategoriesPage() {
  const categories = useCategories();
  const counts = useLiveQuery(async () => {
    const m = new Map<string, number>();
    await db.products.each((p) => {
      if (p.isActive) m.set(p.categoryId, (m.get(p.categoryId) ?? 0) + 1);
    });
    return m;
  }, []);
  const admin = useAdmin();
  const requestAdmin = useRequestAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [moveTo, setMoveTo] = useState('');

  const openNew = async () => {
    if (!(await requestAdmin())) return;
    setError('');
    setDraft({ name: '', icon: 'pill', color: CATEGORY_COLORS[(categories?.length ?? 0) % CATEGORY_COLORS.length] });
  };

  const saveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    try {
      if (draft.id) await updateCategory(draft.id, draft);
      else await createCategory(draft);
      toast(draft.id ? 'تم حفظ التصنيف' : 'تمت إضافة التصنيف');
      setDraft(null);
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : storageErrorMessage(err));
    }
  };

  const askDelete = async (c: Category) => {
    const total = await db.products.where('categoryId').equals(c.id).count();
    if (total === 0) {
      if (await confirm({ title: `حذف تصنيف «${c.name}»؟`, confirmLabel: 'حذف', danger: true })) {
        await deleteCategory(c.id);
        toast('تم حذف التصنيف');
      }
      return;
    }
    setMoveTo(categories?.find((x) => x.id !== c.id)?.id ?? '');
    setDeleting(c);
  };

  const confirmMoveDelete = async () => {
    if (!deleting) return;
    try {
      await deleteCategory(deleting.id, moveTo);
      toast('نُقلت الأصناف وحُذف التصنيف');
      setDeleting(null);
    } catch (e) {
      toast(storageErrorMessage(e), 'error');
    }
  };

  return (
    <>
      <TopBar title="التصنيفات" back />
      <main className="page">
        <div className="section-head">
          <h2 className="h1">التصنيفات</h2>
          {admin && (
            <button className="btn sm" onClick={openNew}>
              <Plus size={18} /> تصنيف جديد
            </button>
          )}
        </div>
        <div className="list">
          {(categories ?? []).map((c, i) => (
            <div key={c.id} className="prod-row">
              <Link to={`/products?cat=${c.id}`} className="main row">
                <span className="cat-dot" style={{ background: c.color }}>
                  <CategoryIcon name={c.icon} size={20} />
                </span>
                <span className="grow">
                  <span className="name" style={{ display: 'block' }}>
                    {c.name}
                  </span>
                  <span className="sub" style={{ display: 'block' }}>
                    {counts?.get(c.id) ?? 0} صنف
                  </span>
                </span>
              </Link>
              {admin && (
                <div className="row" style={{ gap: 0 }}>
                  <button className="icon-btn" aria-label="تحريك لأعلى" disabled={i === 0} onClick={() => moveCategory(c.id, -1)}>
                    <ChevronUp size={18} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="تحريك لأسفل"
                    disabled={i === (categories?.length ?? 0) - 1}
                    onClick={() => moveCategory(c.id, 1)}
                  >
                    <ChevronDown size={18} />
                  </button>
                  <button className="icon-btn" aria-label={`تعديل ${c.name}`} onClick={() => (setError(''), setDraft({ ...c }))}>
                    <Pencil size={18} />
                  </button>
                  <button className="icon-btn" style={{ color: 'var(--error)' }} aria-label={`حذف ${c.name}`} onClick={() => askDelete(c)}>
                    <Trash2 size={18} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        {!admin && (
          <button className="btn secondary" onClick={() => requestAdmin()}>
            تفعيل وضع الإدارة لتعديل التصنيفات
          </button>
        )}
      </main>

      <Sheet open={!!draft} onClose={() => setDraft(null)} label="تصنيف">
        {draft && (
          <form className="stack" style={{ gap: 14 }} onSubmit={saveDraft}>
            <h2 className="h2">{draft.id ? 'تعديل التصنيف' : 'تصنيف جديد'}</h2>
            <div className="field">
              <label htmlFor="cat-name">اسم التصنيف</label>
              <input
                id="cat-name"
                className={`input ${error ? 'invalid' : ''}`}
                value={draft.name}
                autoFocus
                onChange={(e) => (setDraft({ ...draft, name: e.target.value }), setError(''))}
              />
              <FieldError msg={error} />
            </div>
            <div className="field">
              <span className="label">الأيقونة</span>
              <div className="row wrap" style={{ gap: 6 }}>
                {Object.keys(CATEGORY_ICONS).map((k) => (
                  <button
                    type="button"
                    key={k}
                    aria-label={k}
                    aria-pressed={draft.icon === k}
                    className="icon-btn"
                    style={{
                      background: draft.icon === k ? 'var(--green-soft)' : '#f4f6f6',
                      color: 'var(--primary)',
                      outline: draft.icon === k ? '2px solid var(--primary)' : 'none',
                    }}
                    onClick={() => setDraft({ ...draft, icon: k })}
                  >
                    <CategoryIcon name={k} size={20} />
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="label">اللون</span>
              <div className="row wrap" style={{ gap: 8 }}>
                {CATEGORY_COLORS.map((col) => (
                  <button
                    type="button"
                    key={col}
                    aria-label={col}
                    aria-pressed={draft.color === col}
                    onClick={() => setDraft({ ...draft, color: col })}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: col,
                      border: draft.color === col ? '2px solid var(--primary)' : '1px solid var(--border)',
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="sheet-actions">
              <button className="btn" type="submit">
                حفظ
              </button>
              <button className="btn secondary" type="button" onClick={() => setDraft(null)}>
                إلغاء
              </button>
            </div>
          </form>
        )}
      </Sheet>

      <Sheet open={!!deleting} onClose={() => setDeleting(null)} label="حذف تصنيف">
        {deleting && (
          <>
            <h2 className="h2">حذف تصنيف «{deleting.name}»</h2>
            <p className="muted">هذا التصنيف يحتوي على أصناف. اختر تصنيفاً لنقلها إليه قبل الحذف.</p>
            <select className="input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="نقل إلى">
              {(categories ?? [])
                .filter((c) => c.id !== deleting.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <div className="sheet-actions">
              <button className="btn danger" disabled={!moveTo} onClick={confirmMoveDelete}>
                نقل الأصناف وحذف التصنيف
              </button>
              <button className="btn secondary" onClick={() => setDeleting(null)}>
                إلغاء
              </button>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}
