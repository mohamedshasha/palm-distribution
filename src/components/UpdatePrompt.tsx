import { RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Shows a banner when a new app version is downloaded. Updating only swaps
 * the cached app files; IndexedDB data is untouched.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for updates hourly while the app stays open.
      if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    },
  });

  if (!needRefresh && !offlineReady) return null;

  return (
    <div className="toasts" style={{ bottom: 'calc(var(--nav-h) + var(--safe-b) + 70px)' }}>
      <div className="toast info" role="alert">
        <RefreshCw size={20} />
        <span>{needRefresh ? 'يتوفر إصدار جديد من التطبيق. بياناتك لن تتأثر.' : 'التطبيق جاهز للعمل دون إنترنت.'}</span>
        {needRefresh ? (
          <button className="act" onClick={() => updateServiceWorker(true)}>
            تحديث
          </button>
        ) : (
          <button className="act" onClick={() => setOfflineReady(false)}>
            حسناً
          </button>
        )}
        {needRefresh && (
          <button className="act" style={{ color: '#cbd5e1', marginInlineStart: 0 }} onClick={() => setNeedRefresh(false)}>
            لاحقاً
          </button>
        )}
      </div>
    </div>
  );
}
