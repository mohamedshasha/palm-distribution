import { currencySymbol, getSettings, type Settings } from './settings';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toArabicDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

export function formatNumber(value: number, s: Settings = getSettings()): string {
  const fixed = value.toFixed(s.priceDecimals);
  let [int, frac] = fixed.split('.');
  const neg = int.startsWith('-');
  if (neg) int = int.slice(1);
  if (s.thousandsSeparator) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let out = (neg ? '-' : '') + int + (frac ? '.' + frac : '');
  if (s.arabicDigits) out = toArabicDigits(out).replace(/,/g, '٬').replace('.', '٫');
  return out;
}

/** Formats a price with its currency symbol, e.g. "5,500 ج.س". */
export function formatPrice(
  value: number | null | undefined,
  currency: string,
  s: Settings = getSettings(),
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'بلا سعر';
  const n = formatNumber(value, s);
  const sym = currencySymbol(currency, s);
  return s.symbolPosition === 'before' ? `${sym} ${n}` : `${n} ${sym}`;
}

/** Number and currency symbol separately, for stacked price layouts. */
export function priceParts(
  value: number | null | undefined,
  currency: string,
  s: Settings = getSettings(),
): { num: string; sym: string } | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  return { num: formatNumber(value, s), sym: currencySymbol(currency, s) };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** dd-mm-yyyy, matching the share format in the spec. */
export function formatDate(iso: string | null | undefined, s: Settings = getSettings()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const out = `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
  return s.arabicDigits ? toArabicDigits(out) : out;
}

export function formatDateTime(iso: string | null | undefined, s: Settings = getSettings()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const out = `${formatDate(iso, { ...s, arabicDigits: false })} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return s.arabicDigits ? toArabicDigits(out) : out;
}

/** Short relative description such as "منذ 3 أيام". */
export function relativeDays(iso: string | null | undefined): string {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'اليوم';
  if (days === 1) return 'أمس';
  if (days === 2) return 'منذ يومين';
  if (days <= 10) return `منذ ${days} أيام`;
  return `منذ ${days} يوماً`;
}

/** Parses user-typed numbers, accepting Arabic-Indic digits and separators. */
export function parseNumber(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  let s = input.trim();
  if (!s) return null;
  s = s
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٬,\s]/g, '')
    .replace('٫', '.');
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
