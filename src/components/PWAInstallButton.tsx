import React, { useState } from 'react';
import { Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInAppBrowser, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>Uygulamayı Kur</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Uygulama Kurulum Rehberi"
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-2 mb-2" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Telefon veya Bilgisayara Kurulum
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Uygulama İçi Tarayıcı Algılandı</span>
                </div>
                <p>
                  Bağlantıyı WhatsApp veya Telegram içinden açtıysanız kurulum görünmez. Sağ üstteki menüden{' '}
                  <strong>“Tarayıcıda Aç” (Chrome / Safari)</strong> seçeneğine dokunun.
                </p>
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>
                  Sayfayı <strong>Safari</strong> ile açtığınızdan emin olun.
                </li>
                <li>
                  Alt araç çubuğundaki <strong>Paylaş</strong> simgesine dokunun.
                </li>
                <li>
                  Aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğine dokunun.
                </li>
                <li>
                  Sağ üstten <strong>Ekle</strong> diyerek uygulamayı kurun.
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>
                  Sayfayı <strong>Google Chrome</strong> veya <strong>Samsung İnternet</strong> tarayıcısında açın.
                </li>
                <li>
                  Sağ üst köşedeki <strong>⋮ (Üç Nokta)</strong> menüsüne dokunun.
                </li>
                <li>
                  <strong>“Ana ekrana ekle”</strong> veya <strong>“Uygulamayı yükle”</strong> seçeneğine dokunun.
                </li>
                <li>
                  Açılan pencerede <strong>Yükle</strong> diyerek ana ekranınıza ekleyin.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <p>
                  Tarayıcınız doğrudan kurulum penceresi sunmadığında aşağıdaki adımlarla yükleyebilirsiniz:
                </p>
                <ul className="space-y-1.5 text-xs list-disc list-inside">
                  <li>
                    <strong>Bilgisayar (Chrome / Edge):</strong> Adres çubuğunun sağındaki{' '}
                    <strong>Uygulamayı Yükle</strong> simgesine tıklayın.
                  </li>
                  <li>
                    <strong>Android (Chrome):</strong> Sağ üst menü (⋮) →{' '}
                    <strong>Ana ekrana ekle / Uygulamayı yükle</strong>.
                  </li>
                  <li>
                    <strong>iPhone / iPad (Safari):</strong> Paylaş simgesi →{' '}
                    <strong>Ana Ekrana Ekle</strong>.
                  </li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors cursor-pointer"
            >
              Anladım
            </button>
          </div>
        </div>
      )}
    </>
  );
};
