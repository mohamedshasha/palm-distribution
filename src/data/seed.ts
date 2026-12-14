import { db } from '../db/db';

/**
 * Earlier versions shipped illustrative medicine data flagged with isDemo.
 * It is replaced by the client's real catalogue (data/catalog.ts); this
 * removes any that remain on a device.
 */
export async function removeDemoData(): Promise<number> {
  const ids = await db.products.filter((p) => !!p.isDemo).primaryKeys();
  if (!ids.length) return 0;
  await db.transaction('rw', [db.products, db.favorites, db.priceHistory, db.images], async () => {
    await db.products.bulkDelete(ids);
    await db.images.bulkDelete(ids);
    await db.favorites.where('productId').anyOf(ids).delete();
    await db.priceHistory.where('productId').anyOf(ids).delete();
  });
  return ids.length;
}