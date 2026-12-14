import type { Product } from '../db/types';
import { downloadBlob } from './download';
import { formatDate, formatPrice } from './format';

/** Builds the plain-text card used for sharing. No therapeutic claims. */
export function productShareText(p: Product): string {
  const lines = [`*${p.name}*`];
  if (p.barcode) lines.push(`الكود: ${p.barcode}`);
  if (p.scientificName) lines.push(`المادة الفعالة: ${p.scientificName}`);
  if (p.strength) lines.push(`التركيز: ${p.strength}`);
  if (p.dosageForm) lines.push(`الشكل: ${p.dosageForm}`);
  if (p.packSize) lines.push(`العبوة: ${p.packSize}`);
  lines.push(`سعر الجملة: ${formatPrice(p.sellingPrice, p.currency)}`);
  if (p.retailPrice != null) lines.push(`سعر القطاعي: ${formatPrice(p.retailPrice, p.currency)}`);
  lines.push(`آخر تحديث: ${formatDate(p.priceUpdatedAt ?? p.updatedAt)}`);
  return lines.join('\n');
}

export function listShareText(products: Product[], title = 'قائمة أصناف'): string {
  const body = products.map((p) => {
    const name = `• *${p.name}${p.strength ? ' ' + p.strength : ''}${p.packSize ? ' (' + p.packSize + ')' : ''}*`;
    const retail = p.retailPrice != null ? `  |  قطاعي ${formatPrice(p.retailPrice, p.currency)}` : '';
    return `${name}\n   جملة ${formatPrice(p.sellingPrice, p.currency)}${retail}`;
  });
  return [`*${title}*`, ...body, '', `بتاريخ: ${formatDate(new Date().toISOString())}`].join('\n');
}

/**
 * Shares a file (e.g. the price-list PDF) through the phone's share sheet, where
 * WhatsApp appears. Where file sharing isn't supported (most desktops), returns
 * 'unsupported' so the caller can download it instead.
 * 'blocked' means the browser wants a fresh tap (iOS after a slow step).
 */
export async function shareFile(file: File, title?: string): Promise<'shared' | 'cancelled' | 'unsupported' | 'blocked' | 'failed'> {
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) return 'unsupported';
  try {
    await navigator.share({ files: [file], title });
    return 'shared';
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === 'AbortError') return 'cancelled';
    if (name === 'NotAllowedError') return 'blocked';
    return 'failed';
  }
}

/** Opens WhatsApp (app on phones, WhatsApp Web on desktop) with a ready message. */
export function whatsappTextUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Sends a PDF to WhatsApp as a file, not as text.
 * - Phones (and Windows/Mac with file sharing): opens the share sheet with the
 *   PDF attached; WhatsApp is in it. A web app cannot open a WhatsApp chat with
 *   a file already attached, so the share sheet is the way in.
 * - Elsewhere: downloads the PDF and opens WhatsApp with a short message, so the
 *   file can be attached in the chat.
 */
export async function sendPdfViaWhatsApp(file: File, caption: string): Promise<'shared' | 'cancelled' | 'blocked' | 'downloaded'> {
  const r = await shareFile(file, caption);
  if (r === 'shared' || r === 'cancelled' || r === 'blocked') return r;
  downloadBlob(file, file.name);
  window.open(whatsappTextUrl(`${caption}\n📎 ${file.name}`), '_blank', 'noopener');
  return 'downloaded';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for non-secure contexts.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/**
 * Opens the native share sheet when available, otherwise copies the text.
 * Returns what happened so the caller can show the right message.
 */
export async function shareText(text: string, title?: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (navigator.share) {
    try {
      await navigator.share({ text, title });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}
