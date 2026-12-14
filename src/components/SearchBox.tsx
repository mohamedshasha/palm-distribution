import { ScanBarcode, Search, X } from 'lucide-react';
import { forwardRef, useState } from 'react';
import { BarcodeScanner, barcodeScanSupported } from './BarcodeScanner';

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Show the camera barcode button when the device supports it. */
  scan?: boolean;
  onFocus?: () => void;
}

export const SearchBox = forwardRef<HTMLInputElement, Props>(function SearchBox(
  { value, onChange, placeholder = 'ابحث باسم الصنف أو الكود أو الباركود…', autoFocus, scan = true, onFocus },
  ref,
) {
  const [scanning, setScanning] = useState(false);
  return (
    <>
      <div className="search" role="search">
        <Search size={20} className="muted" aria-hidden />
        <input
          ref={ref}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          aria-label="بحث"
          autoFocus={autoFocus}
          onFocus={onFocus}
          onChange={(e) => onChange(e.target.value)}
        />
        {value && (
          <button className="icon-btn" type="button" aria-label="مسح البحث" onClick={() => onChange('')}>
            <X size={20} />
          </button>
        )}
        {scan && barcodeScanSupported() && (
          <button className="icon-btn" type="button" aria-label="مسح الباركود بالكاميرا" onClick={() => setScanning(true)}>
            <ScanBarcode size={22} />
          </button>
        )}
      </div>
      {scanning && (
        <BarcodeScanner
          onClose={() => setScanning(false)}
          onDetected={(code) => {
            setScanning(false);
            onChange(code);
          }}
        />
      )}
    </>
  );
});
