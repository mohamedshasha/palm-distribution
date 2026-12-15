import { useSyncExternalStore } from 'react';

/**
 * "Install the app" from inside the app.
 *
 * Chrome/Edge on Android and desktop fire `beforeinstallprompt` once per page
 * load when the app is installable. The browser shows its own banner only
 * sometimes (and never again after it was dismissed), so the event is kept
 * here and replayed when the user taps our install button. Safari (iPhone)
 * has no such event: there the button explains the Share → Add to Home
 * Screen steps instead.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios-safari' | 'ios-other' | 'android' | 'desktop';

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari home-screen apps.
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** Call once, before the app renders, so the early event is not missed. */
export function initInstall() {
  if (typeof window === 'undefined') return;
  installed = isStandalone();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep it for our own button
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', (e) => {
    installed = e.matches;
    emit();
  });
}

export function installPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? 'ios-other' : 'ios-safari';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Shows the browser's install dialog when it is available.
 * Returns 'unavailable' when the user must follow manual steps instead.
 */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferred;
  if (!e) return 'unavailable';
  deferred = null; // an event can be prompted only once
  emit();
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === 'accepted') installed = true;
    emit();
    return outcome;
  } catch {
    return 'unavailable';
  }
}

interface InstallState {
  installed: boolean;
  canPrompt: boolean;
}
let snap: InstallState = { installed: false, canPrompt: false };
const read = () => {
  if (snap.installed !== installed || snap.canPrompt !== !!deferred) snap = { installed, canPrompt: !!deferred };
  return snap;
};

export function useInstall(): InstallState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    read,
  );
}

const DISMISS_KEY = 'pharma-list:install-banner-dismissed';

/** The home-screen banner comes back 14 days after it is closed. */
export function bannerDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < 14 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}
export function dismissBanner() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    /* storage blocked: banner just shows again next time */
  }
}
