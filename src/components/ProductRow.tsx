import { Heart, Star } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import type { Category, Product } from '../db/types';
import { formatNumber, priceParts } from '../lib/format';
import { ProductThumb } from './ProductThumb';

export function productSubtitle(p: Product): string {
  const parts = [p.strength, p.packSize || p.dosageForm].filter(Boolean);
  if (parts.length === 0 && p.scientificName) return p.scientificName;
  if (parts.length === 0) {
    // Catalogue items without strength/pack: show the item code and retail price.
    return [p.barcode, p.retailPrice != null && `قطاعي ${formatNumber(p.retailPrice)}`].filter(Boolean).join(' • ');
  }
  return parts.join(' - ');
}

/** Price with the currency on its own line, as in the design. */
export function StackedPrice({ p, className = '' }: { p: Product; className?: string }) {
  const parts = priceParts(p.sellingPrice, p.currency);
  if (!parts) return <span className={`stacked-price none ${className}`}>بلا سعر</span>;
  return (
    <span className={`stacked-price ${className}`}>
      <b className="num">{parts.num}</b>
      <small>{parts.sym}</small>
    </span>
  );
}

interface Props {
  product: Product;
  category?: Category;
  favorite?: boolean;
  onToggleFavorite?: (p: Product) => void;
  /** Selection mode (checkbox instead of the link). */
  selected?: boolean;
  onSelect?: (p: Product) => void;
}

/** Card row: picture, name, strength/pack and price. */
export const ProductRow = memo(function ProductRow({ product: p, favorite, onToggleFavorite, selected, onSelect }: Props) {
  const content = (
    <>
      <ProductThumb product={p} size={56} />
      <span className="grow">
        <span className="name" dir="auto">
          {p.name}
        </span>
        <span className="sub" dir="auto">
          {productSubtitle(p) || p.manufacturer || ' '}
        </span>
      </span>
      <StackedPrice p={p} />
    </>
  );

  if (onSelect) {
    return (
      <label className="prod-card" style={{ cursor: 'pointer' }}>
        <input type="checkbox" className="check" checked={!!selected} onChange={() => onSelect(p)} aria-label={`تحديد ${p.name}`} />
        <span className="main">{content}</span>
      </label>
    );
  }

  return (
    <div className="prod-card">
      <Link to={`/products/${p.id}`} className="main">
        {content}
      </Link>
      {onToggleFavorite && (
        <button
          className={`icon-btn fav ${favorite ? 'on' : ''}`}
          aria-label={favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
          aria-pressed={favorite}
          onClick={() => onToggleFavorite(p)}
        >
          <Heart size={20} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  );
});

/** Table header for the product list. */
export function ProductTableHead() {
  return (
    <div className="ptable-head" aria-hidden>
      <span className="c-name">الاسم التجاري</span>
      <span className="c-str">التركيز</span>
      <span className="c-co">الشركة</span>
      <span className="c-pack">العبوة</span>
      <span className="c-price">السعر</span>
      <span className="c-fav" />
    </div>
  );
}

/** Dense table row for the product list. */
export const ProductTableRow = memo(function ProductTableRow({
  product: p,
  favorite,
  onToggleFavorite,
}: {
  product: Product;
  favorite: boolean;
  onToggleFavorite: (p: Product) => void;
}) {
  return (
    <div className="ptable-row">
      <Link to={`/products/${p.id}`} className="ptable-link">
        <span className="c-name">
          <ProductThumb product={p} size={42} />
          <span className="grow">
            <span className="name" dir="auto">
              {p.name}
            </span>
            <span className="sub narrow-only" dir="auto">
              {[p.strength, p.packSize || p.dosageForm, p.manufacturer].filter(Boolean).join(' • ')}
            </span>
          </span>
        </span>
        <span className="c-str" dir="ltr">
          {p.strength || '—'}
        </span>
        <span className="c-co" dir="auto">
          {p.manufacturer || '—'}
        </span>
        <span className="c-pack" dir="auto">
          {p.packSize || p.dosageForm || '—'}
        </span>
        <span className="c-price">
          <StackedPrice p={p} />
        </span>
      </Link>
      <button
        className={`icon-btn c-fav star ${favorite ? 'on' : ''}`}
        aria-label={favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
        aria-pressed={favorite}
        onClick={() => onToggleFavorite(p)}
      >
        <Star size={19} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
});

export function RowSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="prod-card">
          <span className="main">
            <span className="skeleton" style={{ width: 56, height: 56 }} />
            <span className="grow stack" style={{ gap: 6 }}>
              <span className="skeleton" style={{ height: 14, width: '60%' }} />
              <span className="skeleton" style={{ height: 10, width: '40%' }} />
            </span>
            <span className="skeleton" style={{ height: 14, width: 60 }} />
          </span>
        </div>
      ))}
    </div>
  );
}
