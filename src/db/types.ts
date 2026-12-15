export interface Product {
  id: string;
  name: string;
  scientificName: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  packSize: string;
  /** Unique when present. Empty values are stored as null. */
  barcode: string | null;
  categoryId: string;
  /** Admin-only. Never shown in view mode or public exports. */
  purchasePrice: number | null;
  /** Wholesale price (سعر الجملة): the main price everywhere. */
  sellingPrice: number | null;
  /** Retail / consumer price (سعر القطاعي). Optional; not indexed. */
  retailPrice?: number | null;
  currency: string;
  /** True when an image exists in the `images` table for this product. */
  hasImage: boolean;
  notes: string;
  /** Optional expiry date, YYYY-MM-DD. Not indexed, so no schema bump needed. */
  expiryDate?: string | null;
  isActive: boolean;
  /** Marks illustrative seed data that is not real market pricing. */
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  priceUpdatedAt: string | null;
  deletedAt?: string | null;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
}

export interface PriceHistory {
  id: string;
  productId: string;
  oldPrice: number | null;
  newPrice: number | null;
  currency: string;
  changedAt: string;
  /** e.g. "edit", "bulk", "import" */
  source?: string;
}

export interface Favorite {
  id: string;
  productId: string;
  createdAt: string;
}

export interface ProductImage {
  /** Same as the product id. */
  id: string;
  /** Compressed JPEG/WebP data URL. */
  dataUrl: string;
}

export type ProductInput = Omit<
  Product,
  'id' | 'createdAt' | 'updatedAt' | 'priceUpdatedAt' | 'isActive' | 'hasImage' | 'deletedAt'
> & { isActive?: boolean };

export type PriceType = 'wholesale' | 'retail';
export type InvoiceLang = 'ar' | 'en';

export interface InvoiceLine {
  /** Catalogue product, or null for a free-text line. */
  productId: string | null;
  code: string;
  name: string;
  qty: number;
  price: number;
}

export interface Invoice {
  id: string;
  /** Sequential, starting at 1. Shown as 0001. */
  number: number;
  /** YYYY-MM-DD */
  date: string;
  customer: string;
  /** Pricing used to fill line prices in the editor (not printed). */
  priceType: PriceType;
  /** Sales representative printed on the invoice. Missing on older invoices. */
  rep?: string;
  /** Language the invoice is printed in. Missing on invoices made before it existed = Arabic. */
  lang?: InvoiceLang;
  lines: InvoiceLine[];
  /** Stored for fast listing; always equals the sum of qty × price. */
  total: number;
  currency: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}