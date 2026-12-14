import { useEffect, useRef, useState } from 'react';
import { Sheet } from './Dialog';

/*
 * Camera scanning uses the browser's built-in BarcodeDetector (Chrome on
 * Android). No extra library and no network access. Where it is missing the
 * scan button is simply hidden and barcodes are typed manually.
 */

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => Detector;
  }
}

export function barcodeScanSupported(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
}

export function BarcodeScanner({ onDetected, onClose }: { onDetected: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const detected = useRef(onDetected);
  detected.current = onDetected;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    (async () => {
      try {
        const detector = new window.BarcodeDetector!({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix'],
        });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            if (codes.length && codes[0].rawValue) {
              navigator.vibrate?.(60);
              detected.current(codes[0].rawValue.trim());
              return;
            }
          } catch {
            /* frame not ready */
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) {
        const name = (e as Error)?.name;
        setError(
          name === 'NotAllowedError'
            ? 'لم يُسمح باستخدام الكاميرا. فعّل الإذن من إعدادات المتصفح أو أدخل الباركود يدوياً.'
            : 'تعذّر تشغيل الكاميرا. أدخل الباركود يدوياً.',
        );
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Sheet open onClose={onClose} label="مسح الباركود">
      <h2 className="h2">وجّه الكاميرا نحو الباركود</h2>
      {error ? (
        <div className="banner err">{error}</div>
      ) : (
        <video ref={video} className="scanner-video" playsInline muted />
      )}
      <button className="btn secondary" onClick={onClose}>
        إغلاق
      </button>
    </Sheet>
  );
}
