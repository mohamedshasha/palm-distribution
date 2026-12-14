import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle, Plus, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { db } from '../db/db';

export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
  tone,
}: {
  icon: LucideIcon;
  title: string;
  text?: ReactNode;
  children?: ReactNode;
  tone?: 'warn';
}) {
  return (
    <div className="empty">
      <div className={`ic ${tone ?? ''}`}>
        <Icon size={34} />
      </div>
      <h2 className="h2">{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

export function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <span className="err" role="alert">
      <AlertCircle size={14} /> {msg}
    </span>
  );
}

/** Calls onVisible when scrolled into view (incremental list loading). */
export function LoadMoreSentinel({ onVisible }: { onVisible: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && onVisible(), {
      rootMargin: '400px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [onVisible]);
  return <div ref={ref} className="sentinel" />;
}

export function ProductImage({ id, hasImage, size = 64 }: { id: string; hasImage: boolean; size?: number }) {
  const img = useLiveQuery(() => (hasImage ? db.images.get(id) : undefined), [id, hasImage]);
  if (img?.dataUrl) return <img src={img.dataUrl} alt="صورة الصنف" />;
  return <Plus size={size} strokeWidth={3} aria-label="لا توجد صورة" />;
}
