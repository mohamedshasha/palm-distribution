import { Lock } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { enterAdmin, isAdmin, pinRequired, useAdmin } from '../lib/admin';
import { Sheet } from './Dialog';
import { useToast } from './Toast';

type RequestFn = () => Promise<boolean>;
const Ctx = createContext<RequestFn>(async () => false);

/**
 * Provides `requestAdmin()`: resolves true once admin mode is active,
 * asking for the PIN only if one is configured.
 */
export function AdminProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<((v: boolean) => void) | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const toast = useToast();

  const requestAdmin = useCallback<RequestFn>(async () => {
    if (isAdmin()) return true;
    if (!pinRequired()) {
      enterAdmin();
      toast('تم تفعيل وضع الإدارة', 'info');
      return true;
    }
    setPin('');
    setError('');
    return new Promise<boolean>((resolve) => setPending(() => resolve));
  }, [toast]);

  const close = (v: boolean) => {
    pending?.(v);
    setPending(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (enterAdmin(pin)) {
      toast('تم تفعيل وضع الإدارة', 'info');
      close(true);
    } else {
      setError('الرمز غير صحيح');
      setPin('');
    }
  };

  return (
    <Ctx.Provider value={requestAdmin}>
      {children}
      <Sheet open={!!pending} onClose={() => close(false)} label="رمز وضع الإدارة">
        <form onSubmit={submit} className="stack">
          <div className="row">
            <Lock size={20} className="muted" />
            <h2 className="h2">أدخل رمز الإدارة</h2>
          </div>
          <input
            className={`input pin-input ${error ? 'invalid' : ''}`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            autoFocus
            aria-label="رمز PIN"
          />
          {error && <div className="field"><span className="err">{error}</span></div>}
          <div className="sheet-actions">
            <button className="btn" type="submit" disabled={pin.length < 4}>
              دخول
            </button>
            <button className="btn secondary" type="button" onClick={() => close(false)}>
              إلغاء
            </button>
          </div>
        </form>
      </Sheet>
    </Ctx.Provider>
  );
}

export const useRequestAdmin = () => useContext(Ctx);

/** Route wrapper: shows a prompt to unlock admin mode instead of the page. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const admin = useAdmin();
  const request = useRequestAdmin();
  if (admin) return <>{children}</>;
  return (
    <div className="empty">
      <div className="ic">
        <Lock size={32} />
      </div>
      <h2 className="h2">هذه الصفحة لوضع الإدارة</h2>
      <p>إدارة الأصناف والأسعار متاحة للمسؤول فقط.</p>
      <button className="btn" onClick={() => request()}>
        تفعيل وضع الإدارة
      </button>
    </div>
  );
}
