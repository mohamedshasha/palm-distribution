import { useSyncExternalStore } from 'react';

/** Simple, non-database settings. Kept in localStorage per the spec. */
export interface Settings {
  businessName: string;
  appName: string;
  /** Small compressed data URL, or null for the default logo. */
  logo: string | null;
  currency: string;
  customCurrencyCode: string;
  customCurrencySymbol: string;
  priceDecimals: 0 | 2;
  thousandsSeparator: boolean;
  arabicDigits: boolean;
  symbolPosition: 'after' | 'before';
  pinEnabled: boolean;
  pinHash: string | null;
  pinSalt: string | null;
  lastBackupAt: string | null;
  /** Language of new invoices; remembers the last choice. */
  /** Last sales rep typed on an invoice: prefilled on the next one. */
  lastRep: string;
  invoiceLang: 'ar' | 'en';
}

export const DEFAULT_SETTINGS: Settings = {
  businessName: '',
  appName: 'فارما ليست',
  logo: null,
  currency: 'SDG',
  customCurrencyCode: '',
  customCurrencySymbol: '',
  priceDecimals: 0,
  thousandsSeparator: true,
  arabicDigits: false,
  symbolPosition: 'after',
  pinEnabled: false,
  pinHash: null,
  pinSalt: null,
  lastBackupAt: null,
  lastRep: '',
  invoiceLang: 'ar',
};

/** Settings that must never be written to backup files. */
export const SENSITIVE_SETTING_KEYS: (keyof Settings)[] = ['pinEnabled', 'pinHash', 'pinSalt'];

const KEY = 'pharma-list:settings';
const listeners = new Set<() => void>();
let cache: Settings = load();

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function getSettings(): Settings {
  return cache;
}

export function updateSettings(patch: Partial<Settings>): void {
  cache = { ...cache, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: keep the in-memory value for this session.
  }
  listeners.forEach((l) => l());
}

export function resetSettingsForTests(): void {
  cache = { ...DEFAULT_SETTINGS };
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}

// ---------------------------------------------------------------------------
// Currencies

export const CURRENCIES: { code: string; symbol: string; name: string }[] = [
  { code: 'SDG', symbol: 'جنيه', name: 'جنيه سوداني' },
  { code: 'EGP', symbol: 'ج.م', name: 'جنيه مصري' },
  { code: 'SAR', symbol: 'ر.س', name: 'ريال سعودي' },
  { code: 'AED', symbol: 'د.إ', name: 'درهم إماراتي' },
  { code: 'KWD', symbol: 'د.ك', name: 'دينار كويتي' },
  { code: 'QAR', symbol: 'ر.ق', name: 'ريال قطري' },
  { code: 'OMR', symbol: 'ر.ع', name: 'ريال عماني' },
  { code: 'BHD', symbol: 'د.ب', name: 'دينار بحريني' },
  { code: 'JOD', symbol: 'د.أ', name: 'دينار أردني' },
  { code: 'IQD', symbol: 'د.ع', name: 'دينار عراقي' },
  { code: 'LYD', symbol: 'د.ل', name: 'دينار ليبي' },
  { code: 'YER', symbol: 'ر.ي', name: 'ريال يمني' },
  { code: 'USD', symbol: '$', name: 'دولار أمريكي' },
  { code: 'EUR', symbol: '€', name: 'يورو' },
];

export function availableCurrencies(s: Settings = cache) {
  const list = [...CURRENCIES];
  if (s.customCurrencyCode && !list.some((c) => c.code === s.customCurrencyCode)) {
    list.push({
      code: s.customCurrencyCode,
      symbol: s.customCurrencySymbol || s.customCurrencyCode,
      name: 'عملة مخصصة',
    });
  }
  return list;
}

export function currencySymbol(code: string, s: Settings = cache): string {
  if (s.customCurrencyCode && code === s.customCurrencyCode) return s.customCurrencySymbol || code;
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? code;
}
