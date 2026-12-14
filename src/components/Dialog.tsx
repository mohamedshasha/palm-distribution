import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export function Sheet({
  open,
  onClose,
  children,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        {children}
      </div>
    </div>
  );
}

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;
const Ctx = createContext<ConfirmFn>(async () => false);

/** Promise-based confirmation sheet: `if (await confirm({...})) ...` */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback<ConfirmFn>((o) => new Promise((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <Sheet open={!!state} onClose={() => close(false)} label={state?.title ?? ''}>
        {state && (
          <>
            <h2 className="h2">{state.title}</h2>
            {state.message && <div className="muted">{state.message}</div>}
            <div className="sheet-actions">
              <button className={`btn ${state.danger ? 'danger' : ''}`} onClick={() => close(true)} autoFocus>
                {state.confirmLabel ?? 'تأكيد'}
              </button>
              <button className="btn secondary" onClick={() => close(false)}>
                {state.cancelLabel ?? 'إلغاء'}
              </button>
            </div>
          </>
        )}
      </Sheet>
    </Ctx.Provider>
  );
}

export const useConfirm = () => useContext(Ctx);
