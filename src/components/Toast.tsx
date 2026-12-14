import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Kind = 'success' | 'error' | 'warn' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
  action?: { label: string; run: () => void };
}
type Show = (text: string, kind?: Kind, action?: ToastItem['action'], ms?: number) => void;

const Ctx = createContext<Show>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const show = useCallback<Show>((text, kind = 'success', action, ms) => {
    const id = ++seq.current;
    setItems((list) => [...list.slice(-2), { id, kind, text, action }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), ms ?? (action ? 5000 : 2800));
  }, []);

  const Icon = { success: CheckCircle2, error: XCircle, warn: AlertTriangle, info: Info };

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => {
          const I = Icon[t.kind];
          return (
            <div key={t.id} className={`toast ${t.kind}`}>
              <I size={20} aria-hidden />
              <span>{t.text}</span>
              {t.action && (
                <button
                  className="act"
                  onClick={() => {
                    t.action!.run();
                    setItems((l) => l.filter((x) => x.id !== t.id));
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
