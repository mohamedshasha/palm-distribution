import { db, nowIso, uuid } from '../db/db';

export async function isFavorite(productId: string) {
  return (await db.favorites.where('productId').equals(productId).count()) > 0;
}

export async function addFavorite(productId: string) {
  await db.transaction('rw', db.favorites, async () => {
    if (await isFavorite(productId)) return;
    await db.favorites.add({ id: uuid(), productId, createdAt: nowIso() });
  });
}

export async function removeFavorite(productId: string) {
  await db.favorites.where('productId').equals(productId).delete();
}

/** Returns the new state. */
export async function toggleFavorite(productId: string): Promise<boolean> {
  if (await isFavorite(productId)) {
    await removeFavorite(productId);
    return false;
  }
  await addFavorite(productId);
  return true;
}
