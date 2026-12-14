import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../db/db';
import type { Category, Product } from '../db/types';

export function useDebounced<T>(value: T, ms = 180): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** All active products; undefined while loading. */
export function useActiveProducts(): Product[] | undefined {
  return useLiveQuery(() => db.products.filter((p) => p.isActive).toArray(), []);
}

export function useCategories(): Category[] | undefined {
  return useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []);
}

export function useCategoryMap() {
  const cats = useCategories();
  return useMemo(() => new Map((cats ?? []).map((c) => [c.id, c])), [cats]);
}

export function useFavoriteIds(): Set<string> {
  const favs = useLiveQuery(() => db.favorites.toArray(), []);
  return useMemo(() => new Set((favs ?? []).map((f) => f.productId)), [favs]);
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Renders a growing slice of a long list (simple incremental loading). */
export function useIncremental<T>(items: T[], step = 60) {
  const [count, setCount] = useState(step);
  useEffect(() => setCount(step), [items, step]);
  return {
    visible: items.slice(0, count),
    hasMore: count < items.length,
    loadMore: () => setCount((c) => c + step),
  };
}
