import { useLiveQuery } from 'dexie-react-hooks';
import { memo } from 'react';
import { db } from '../db/db';
import type { Product } from '../db/types';

const PALETTE = ['#D62828', '#6D28D9', '#EA580C', '#0284C7', '#15803D', '#DB2777', '#0F766E', '#B45309', '#4338CA'];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Short label for the generated pack: first word, max 9 characters. */
function label(name: string) {
  const w = name.trim().split(/\s+/)[0] ?? '';
  return w.length > 9 ? w.slice(0, 8) + '…' : w;
}

/**
 * Product picture. Shows the stored photo when there is one, otherwise a
 * generated medicine-box illustration coloured from the product name.
 */
export const ProductThumb = memo(function ProductThumb({ product: p, size = 52 }: { product: Product; size?: number }) {
  const img = useLiveQuery(() => (p.hasImage ? db.images.get(p.id) : undefined), [p.id, p.hasImage]);
  if (img?.dataUrl) {
    return (
      <span className="thumb" style={{ width: size, height: size }}>
        <img src={img.dataUrl} alt="" />
      </span>
    );
  }
  const c = PALETTE[hash(p.name) % PALETTE.length];
  const text = label(p.name);
  const isSupply = /مستلزم|supply/i.test(p.dosageForm);
  return (
    <span className="thumb" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 64 64" width="100%" height="100%">
        {/* side face */}
        <path d="M46 16 L56 10 L56 46 L46 52 Z" fill={c} opacity=".55" />
        {/* top face */}
        <path d="M8 16 L18 10 L56 10 L46 16 Z" fill={c} opacity=".35" />
        {/* front face */}
        <rect x="8" y="16" width="38" height="36" rx="2" fill="#fff" stroke={c} strokeOpacity=".25" />
        <rect x="8" y="16" width="38" height="17" rx="2" fill={c} />
        <text
          x="27"
          y="27.5"
          textAnchor="middle"
          fontSize="8"
          fontWeight="800"
          fill="#fff"
          fontFamily="Cairo, sans-serif"
          direction="ltr"
        >
          {text}
        </text>
        {isSupply ? (
          <path d="M27 38v9M22.5 42.5h9" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
        ) : (
          <>
            <rect x="14" y="38" width="16" height="6" rx="3" fill={c} opacity=".85" />
            <rect x="14" y="38" width="8" height="6" rx="3" fill={c} opacity=".45" />
            <rect x="33" y="38" width="8" height="2" rx="1" fill={c} opacity=".4" />
            <rect x="33" y="42" width="6" height="2" rx="1" fill={c} opacity=".3" />
          </>
        )}
      </svg>
    </span>
  );
});
