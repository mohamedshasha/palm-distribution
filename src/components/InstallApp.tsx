import { Download, MoreVertical, PlusSquare, Share, X } from 'lucide-react';
import { useState } from 'react';
import { bannerDismissed, dismissBanner, installPlatform, promptInstall, useInstall } from '../lib/install';
import { Sheet } from './Dialog';
import { useToast } from './Toast';

/** Opens the browser's install dialog, or the manual steps when there is none. */
function useInstallAction() {
  const toast = useToast();
  const [help, setHelp] = useState(false);
  const run = async () => {
    const r = await promptInstall();
    if (r === 'accepted') toast('تم تثبيت التطبيق — ستجده على الشاشة الرئيسية', 'success');
    else if (r === 'unavailable') setHelp(true);
  };
  return { run, help, closeHelp: () => setHelp(false) };
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="install-step">
      <span className="n num">{n}</span>
      <span>{children}</span>
    </li>
  );
}

export function InstallHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = installPlatform();
  return (
    <Sheet open={open} onClose={onClose} label="تثبيت التطبيق">
      <h2 className="h2">تثبيت التطبيق على جهازك</h2>
      {p === 'ios-safari' && (
        <ol className="install-steps">
          <Step n={1}>
            اضغط زر المشاركة <Share size={18} className="inline-ic" /> أسفل الشاشة في Safari.
          </Step>
          <Step n={2}>
            اختر «إضافة إلى الشاشة الرئيسية» <PlusSquare size={18} className="inline-ic" />. إن لم تظهر، مرّر القائمة للأسفل.
          </Step>
          <Step n={3}>اضغط «إضافة» في الأعلى، وستجد أيقونة التطبيق على الشاشة الرئيسية.</Step>
        </ol>
      )}
      {p === 'ios-other' && (
        <ol className="install-steps">
          <Step n={1}>على الآيفون يتم التثبيت من متصفح Safari فقط. انسخ رابط التطبيق وافتحه في Safari.</Step>
          <Step n={2}>
            ثم اضغط زر المشاركة <Share size={18} className="inline-ic" /> واختر «إضافة إلى الشاشة الرئيسية».
          </Step>
        </ol>
      )}
      {p === 'android' && (
        <ol className="install-steps">
          <Step n={1}>
            اضغط قائمة المتصفح <MoreVertical size={18} className="inline-ic" /> أعلى الشاشة في Chrome.
          </Step>
          <Step n={2}>اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</Step>
          <Step n={3}>اضغط «تثبيت»، وستجد أيقونة التطبيق مع تطبيقاتك.</Step>
        </ol>
      )}
      {p === 'desktop' && (
        <ol className="install-steps">
          <Step n={1}>
            في Chrome أو Edge اضغط أيقونة التثبيت <Download size={18} className="inline-ic" /> في شريط العنوان.
          </Step>
          <Step n={2}>أو من قائمة المتصفح اختر «تثبيت فارما ليست».</Step>
        </ol>
      )}
      <p className="small muted">بعد التثبيت يفتح التطبيق بملء الشاشة ويعمل دون إنترنت، وتبقى بياناتك محفوظة بأمان أكبر.</p>
      <button type="button" className="btn block" onClick={onClose}>
        حسناً
      </button>
    </Sheet>
  );
}

/** Row for the "More" page. Hidden once the app runs installed. */
export function InstallMenuItem() {
  const { installed } = useInstall();
  const a = useInstallAction();
  if (installed) return null;
  return (
    <>
      <button type="button" className="menu-item" onClick={a.run}>
        <span className="ic">
          <Download size={20} />
        </span>
        <span className="grow">
          تثبيت التطبيق
          <span className="desc">أضفه إلى الشاشة الرئيسية ليعمل كتطبيق دون إنترنت</span>
        </span>
      </button>
      <InstallHelp open={a.help} onClose={a.closeHelp} />
    </>
  );
}

/** Dismissible banner on the home screen for visitors using the browser. */
export function InstallBanner() {
  const { installed } = useInstall();
  const a = useInstallAction();
  const [hidden, setHidden] = useState(bannerDismissed);
  if (installed || hidden) return null;
  return (
    <>
      <div className="install-banner" role="region" aria-label="تثبيت التطبيق">
        <Download size={22} className="ic" />
        <span className="grow">
          <strong>ثبّت التطبيق على هاتفك</strong>
          <span className="xs">يفتح بسرعة ويعمل دون إنترنت</span>
        </span>
        <button type="button" className="btn sm" onClick={a.run}>
          تثبيت
        </button>
        <button
          type="button"
          className="icon-btn sm"
          aria-label="إخفاء"
          onClick={() => {
            dismissBanner();
            setHidden(true);
          }}
        >
          <X size={18} />
        </button>
      </div>
      <InstallHelp open={a.help} onClose={a.closeHelp} />
    </>
  );
}
