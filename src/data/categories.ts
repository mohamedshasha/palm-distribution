import { db, uuid, ValidationError } from '../db/db';
import type { Category } from '../db/types';

export const CATEGORY_COLORS = ['#DDF5E9', '#E6F0FF', '#FEF3D7', '#FDE7EF', '#EDE9FE', '#E0F2FE', '#FFEDD5', '#F1F5F9'];

export const DEFAULT_CATEGORIES: Omit<Category, 'id'>[] = [
  // The client's catalogue groups (see data/catalog.ts).
  { name: 'بزازات', icon: 'milk', color: '#DDF5E9', sortOrder: 1 },
  { name: 'حلمات', icon: 'baby', color: '#DDF5E9', sortOrder: 2 },
  { name: 'سكاتات وعضاضات', icon: 'smile', color: '#FEF3D7', sortOrder: 3 },
  { name: 'أدوات الطعام', icon: 'utensils', color: '#DDF5E9', sortOrder: 4 },
  { name: 'العناية بالطفل', icon: 'bath', color: '#DDF5E9', sortOrder: 5 },
  { name: 'مستلزمات الأم', icon: 'heart', color: '#FDE7EF', sortOrder: 6 },
];

/** Creates the default categories on first run (only if there are none). */
export async function ensureDefaultCategories(): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    if ((await db.categories.count()) > 0) return;
    await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c) => ({ ...c, id: uuid() })));
  });
}

export const getCategories = () => db.categories.orderBy('sortOrder').toArray();

async function assertNameFree(name: string, exceptId?: string) {
  const all = await db.categories.toArray();
  if (all.some((c) => c.id !== exceptId && c.name.trim() === name)) {
    throw new ValidationError('يوجد تصنيف بهذا الاسم', 'name');
  }
}

export async function createCategory(data: Pick<Category, 'name' | 'icon' | 'color'>): Promise<Category> {
  const name = data.name.trim();
  if (!name) throw new ValidationError('اسم التصنيف مطلوب', 'name');
  await assertNameFree(name);
  const last = await db.categories.orderBy('sortOrder').last();
  const cat: Category = { ...data, name, id: uuid(), sortOrder: (last?.sortOrder ?? 0) + 1 };
  await db.categories.add(cat);
  return cat;
}

/** Finds a category by name (case/space insensitive) or creates it. Used by import. */
export async function findOrCreateCategory(name: string): Promise<Category> {
  const n = name.trim();
  const all = await db.categories.toArray();
  const found = all.find((c) => c.name.trim().toLowerCase() === n.toLowerCase());
  if (found) return found;
  return createCategory({ name: n, icon: 'package', color: CATEGORY_COLORS[all.length % CATEGORY_COLORS.length] });
}

export async function updateCategory(id: string, data: Pick<Category, 'name' | 'icon' | 'color'>) {
  const name = data.name.trim();
  if (!name) throw new ValidationError('اسم التصنيف مطلوب', 'name');
  await assertNameFree(name, id);
  await db.categories.update(id, { ...data, name });
}

export async function moveCategory(id: string, dir: -1 | 1) {
  await db.transaction('rw', db.categories, async () => {
    const list = await db.categories.orderBy('sortOrder').toArray();
    const i = list.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await Promise.all(list.map((c, idx) => db.categories.update(c.id, { sortOrder: idx + 1 })));
  });
}

/** Number of products (including trashed) referencing a category. */
export const countProductsInCategory = (id: string) => db.products.where('categoryId').equals(id).count();

/**
 * Deletes a category. If products use it, they must be moved to `moveTo`.
 */
export async function deleteCategory(id: string, moveTo?: string) {
  await db.transaction('rw', db.categories, db.products, async () => {
    const count = await db.products.where('categoryId').equals(id).count();
    if (count > 0) {
      if (!moveTo || moveTo === id) throw new ValidationError('اختر تصنيفاً لنقل الأصناف إليه');
      await db.products.where('categoryId').equals(id).modify({ categoryId: moveTo });
    }
    await db.categories.delete(id);
  });
}
