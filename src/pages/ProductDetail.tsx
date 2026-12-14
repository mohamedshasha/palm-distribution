import { useLiveQuery } from 'dexie-react-hooks';
import { Barcode, CalendarDays, Copy, EllipsisVertical, Heart, History, PackageX, Pencil, Share2, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useRequestAdmin } from '../components/AdminGate';
import { CategoryIcon } from '../components/CategoryIcon';
import { EmptyState } from '../components/Common';
import { Sheet, useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { productSubtitle } from '../components/ProductRow';
import { ProductThumb } from '../components/ProductThumb';
import { useToast } from '../components/Toast';
import { toggleFavorite } from '../data/favorites';
import { getPriceHistory } from '../data/prices';
import { restoreProduct, trashProduct } from '../data/products';
import { db } from '../db/db';
import { useAdmin } from '../lib/admin';
import { formatDate, formatDateTime, formatPrice, priceParts, relativeDays } from '../lib/format';
import { copyText, productShareText, shareText } from '../lib/share';

export default function ProductDetailPage() {
  const { id = '' } = useParams();
  const product = useLiveQuery(() => db.products.get(id).then((p) => p ?? null), [id]);
  const category = useLiveQuery(
    () => (product ? db.categories.get(product.categoryId) : undefined),
    [product?.categoryId],
  );
  const isFav = useLiveQuery(() => db.favorites.where('productId').equals(id).count(), [id]);
  const admin = useAdmin();
  const history = useLiveQuery(() => (admin ? getPriceHistory(id) : []), [id, admin]);
  const toast = useToast();
  const confirm = useConfirm();
  const requestAdmin = useRequestAdmin();
  const nav = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  if (product === undefined) {
    return (
      <>
        <TopBar back title="" />
        <main className="page">
          <div className="skeleton" style={{ height: 220 }} />
        </main>
      </>
    );
  }

  if (product === null || (!product.isActive && !admin)) {
    return (
      <>
        <TopBar title="تفاصيل الصنف" back />
        <main className="page">
          <EmptyState icon={PackageX} title="الصنف غير موجود" text="ربما حُذف هذا الصنف أو أن الرابط غير صحيح.">
            <Link to="/products" className="btn">
              عرض جميع الأصناف
            </Link>
          </EmptyState>
        </main>
      </>
    );
  }

  const p = product;
  const price = priceParts(p.sellingPrice, p.currency);
  const expired = p.expiryDate ? p.expiryDate < new Date().toISOString().slice(0, 10) : false;

  const onShare = async () => {
    const r = await shareText(productShareText(p), p.name);
    if (r === 'copied') toast('تم نسخ بيانات الصنف، الصقها في أي تطبيق');
    else if (r === 'failed') toast('تعذّرت المشاركة', 'error');
  };
  const onCopy = async () => {
    toast((await copyText(productShareText(p))) ? 'تم نسخ بيانات الصنف' : 'تعذّر النسخ');
  };
  const onFav = async () => {
    const on = await toggleFavorite(p.id);
    toast(on ? 'أضيف إلى المفضلة' : 'أزيل من المفضلة');
  };
  const onEdit = async () => {
    if (admin || (await requestAdmin())) nav(`/products/${p.id}/edit`);
  };
  const onDelete = async () => {
    const ok = await confirm({
      title: `حذف «${p.name}»؟`,
      message: 'سينقل الصنف إلى سلة المحذوفات ويمكنك استعادته لاحقاً.',
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!ok) return;
    await trashProduct(p.id);
    toast('نُقل الصنف إلى سلة المحذوفات', 'success', { label: 'تراجع', run: () => restoreProduct(p.id) });
    nav('/products', { replace: true });
  };

  const margin =
    p.purchasePrice !== null && p.sellingPrice !== null && p.purchasePrice > 0
      ? ((p.sellingPrice - p.purchasePrice) / p.purchasePrice) * 100
      : null;

  const rows: [React.ReactNode, React.ReactNode][] = [
    ['الاسم العلمي', p.scientificName],
    ['التركيز', p.strength && <span dir="ltr">{p.strength}</span>],
    ['الشكل الدوائي', p.dosageForm],
    ['الشركة المصنعة', p.manufacturer],
    ['حجم العبوة', p.packSize],
    [
      'التصنيف',
      category && (
        <Link to={`/products?cat=${category.id}`} className="row" style={{ gap: 6, color: 'var(--primary)', justifyContent: 'flex-end' }}>
          <CategoryIcon name={category.icon} size={16} /> {category.name}
        </Link>
      ),
    ],
    [
      <>
        <Barcode size={16} /> الكود / الباركود
      </>,
      p.barcode && <span className="ltr num">{p.barcode}</span>,
    ],
    [
      <>
        <CalendarDays size={16} /> تاريخ الانتهاء
      </>,
      p.expiryDate && (
        <span className="num" style={expired ? { color: 'var(--error)' } : undefined}>
          {formatDate(p.expiryDate)}
          {expired && ' (منتهي)'}
        </span>
      ),
    ],
  ];

  return (
    <>
      <TopBar
        back
        title=""
        actions={
          <>
            <button className="icon-btn" aria-label="مشاركة" onClick={onShare}>
              <Share2 size={21} />
            </button>
            <button className={`icon-btn fav ${isFav ? 'on' : ''}`} style={isFav ? undefined : { color: 'inherit' }} aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'} aria-pressed={!!isFav} onClick={onFav}>
              <Heart size={21} fill={isFav ? 'currentColor' : 'none'} />
            </button>
            {p.isActive && (
              <button className="icon-btn" aria-label="تعديل" onClick={onEdit}>
                <Pencil size={21} />
              </button>
            )}
            <button className="icon-btn" aria-label="خيارات إضافية" onClick={() => setMenuOpen(true)}>
              <EllipsisVertical size={21} />
            </button>
          </>
        }
      />
      <main className="page" style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-b) + 96px)' }}>
        {!p.isActive && (
          <div className="banner warn">
            <Trash2 size={18} />
            <span className="grow">هذا الصنف في سلة المحذوفات.</span>
            <button className="btn sm soft" onClick={() => restoreProduct(p.id).then(() => toast('تمت استعادة الصنف'))}>
              <Undo2 size={16} /> استعادة
            </button>
          </div>
        )}

        <section className="card detail-hero">
          <div className="stack" style={{ gap: 4, minWidth: 0 }}>
            <h2 className="h1" dir="auto">
              {p.name}
            </h2>
            {productSubtitle(p) && (
              <span className="muted" dir="auto">
                {productSubtitle(p)}
              </span>
            )}
            {p.manufacturer && (
              <span className="muted" dir="auto">
                {p.manufacturer}
              </span>
            )}
            <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
              {category && <span className="cat-chip">{category.name}</span>}
              {p.isDemo && <span className="badge warn">تجريبي — سعر توضيحي</span>}
            </div>
          </div>
          <ProductThumb product={p} size={128} />
          <div className="price-line">
            <span className="xs muted">سعر الجملة</span>
            {price ? (
              <span className="big-price num">
                {price.num}
                <small>{price.sym}</small>
              </span>
            ) : (
              <span className="big-price" style={{ color: 'var(--warn)', fontSize: 20 }}>
                بلا سعر
              </span>
            )}
            {p.retailPrice != null && (
              <span className="small retail-line">
                سعر القطاعي: <strong className="num">{formatPrice(p.retailPrice, p.currency)}</strong>
              </span>
            )}
            <span className="xs muted row" style={{ gap: 4 }}>
              <CalendarDays size={14} />
              آخر تحديث للسعر: <strong className="num" style={{ color: 'var(--text)' }}>{formatDate(p.priceUpdatedAt)}</strong>
              {p.priceUpdatedAt && <span>({relativeDays(p.priceUpdatedAt)})</span>}
            </span>
          </div>
        </section>

        <section className="stack" style={{ gap: 8 }}>
          <h2 className="h2">معلومات الصنف</h2>
          <div className="list">
            {rows
              .filter(([, v]) => v)
              .map(([k, v], i) => (
                <div className="kv" key={i}>
                  <span className="k">{k}</span>
                  <span className="v" dir="auto">
                    {v}
                  </span>
                </div>
              ))}
          </div>
          <p className="xs muted">الأسعار قابلة للتغيير وليست أسعاراً رسمية. تحقق من تاريخ آخر تحديث.</p>
        </section>

        {admin && (
          <section className="admin-box stack" style={{ padding: 14 }}>
            <div className="row">
              <span className="badge">للإدارة فقط</span>
            </div>
            <div className="kv" style={{ padding: 0 }}>
              <span className="k">سعر الشراء</span>
              <span className="v num">{p.purchasePrice === null ? '—' : formatPrice(p.purchasePrice, p.currency)}</span>
            </div>
            {margin !== null && (
              <div className="kv" style={{ padding: 0 }}>
                <span className="k">هامش الربح</span>
                <span className="v num">{margin.toFixed(1)}%</span>
              </div>
            )}
            {p.notes && (
              <div className="kv" style={{ padding: 0 }}>
                <span className="k">ملاحظات</span>
                <span className="v" style={{ fontWeight: 500 }}>
                  {p.notes}
                </span>
              </div>
            )}
            <div className="kv" style={{ padding: 0 }}>
              <span className="k">أضيف في</span>
              <span className="v num">{formatDateTime(p.createdAt)}</span>
            </div>
            <div className="stack" style={{ gap: 6 }}>
              <span className="label row" style={{ gap: 6 }}>
                <History size={16} /> سجل تغيّر السعر
              </span>
              {!history || history.length === 0 ? (
                <span className="small muted">لا توجد تغييرات مسجلة بعد.</span>
              ) : (
                history.slice(0, 8).map((h) => (
                  <div key={h.id} className="row small" style={{ justifyContent: 'space-between' }}>
                    <span className="arrow-price num">
                      <span className="old">{formatPrice(h.oldPrice, h.currency)}</span>←
                      <span className="new">{formatPrice(h.newPrice, h.currency)}</span>
                    </span>
                    <span className="muted num">{formatDate(h.changedAt)}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </main>

      <div className="detail-actions">
        {p.isActive ? (
          <button className="btn" onClick={onEdit}>
            <Pencil size={20} /> تعديل الصنف
          </button>
        ) : (
          <button className="btn" onClick={() => restoreProduct(p.id).then(() => toast('تمت استعادة الصنف'))}>
            <Undo2 size={20} /> استعادة
          </button>
        )}
        <button className="btn secondary" onClick={onFav} aria-pressed={!!isFav}>
          <Heart size={20} fill={isFav ? '#e11d48' : 'none'} color={isFav ? '#e11d48' : 'currentColor'} />
          {isFav ? 'في المفضلة' : 'للمفضلة'}
        </button>
        <button className="btn secondary" onClick={onShare}>
          <Share2 size={20} /> مشاركة
        </button>
      </div>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} label="خيارات الصنف">
        <h2 className="h2" dir="auto">
          {p.name}
        </h2>
        <div className="list menu" onClick={() => setMenuOpen(false)}>
          <button className="menu-item" onClick={onCopy}>
            <span className="ic">
              <Copy size={20} />
            </span>
            <span className="grow">نسخ بيانات الصنف</span>
          </button>
          <Link to={`/products?cat=${p.categoryId}`}>
            <span className="ic">
              <CategoryIcon name={category?.icon} size={20} />
            </span>
            <span className="grow">أصناف من نفس التصنيف</span>
          </Link>
          {admin && p.isActive && (
            <button className="menu-item" onClick={onDelete} style={{ color: 'var(--error)' }}>
              <span className="ic" style={{ background: 'var(--error-soft)', color: 'var(--error)' }}>
                <Trash2 size={20} />
              </span>
              <span className="grow">حذف الصنف</span>
            </button>
          )}
        </div>
      </Sheet>
    </>
  );
}
