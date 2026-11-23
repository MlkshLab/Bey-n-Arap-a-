import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Cloud, Copy, LogIn, LogOut, Moon, RefreshCw, Smartphone, Sun, Volume2, X } from 'lucide-react';
import type { AppSettings, UserStats } from '../types/arabic';
import { PWAInstallButton } from './PWAInstallButton';

interface AccountSettingsModalProps {
  isOpen: boolean;
  user: User | null;
  authLoading: boolean;
  settings: AppSettings;
  stats: UserStats;
  vocabCount: number;
  lessonsCompleted?: number;
  totalLessons?: number;
  onClose: () => void;
  onLogin: () => Promise<void>;
  onLogout: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({
  isOpen,
  user,
  authLoading,
  settings,
  stats,
  vocabCount,
  lessonsCompleted = 0,
  totalLessons = 9,
  onClose,
  onLogin,
  onLogout,
  onUpdateSettings,
}) => {
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);

  if (!isOpen) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleForceUpdate = async () => {
    setUpdatingApp(true);
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cache clear errors
    } finally {
      window.location.reload();
    }
  };

  const handleLogin = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await onLogin();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google ile giriş yapılamadı.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await onLogout();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Çıkış yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Hesap ve Stüdyo Ayarları"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Hesap Eşitleme &amp; Tercihler
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Cloud Sync Section */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <Cloud className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {user
                    ? user.displayName || 'Google Hesabı Bağlı'
                    : 'Cihazlar Arası Bulut Eşitleme'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {user
                    ? 'Kelime kumbaranız, ilerlemeniz ve ayarlarınız eşitleniyor.'
                    : 'Telefon ve bilgisayar arasında ilerlemenizi eşitlemek için giriş yapın.'}
                </div>
              </div>
            </div>

            {authError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>
            )}

            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                disabled={busy || authLoading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Oturumu Kapat</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLogin}
                disabled={busy || authLoading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy ? 'Bağlanıyor...' : 'Google ile Giriş Yap & Eşitle'}</span>
              </button>
            )}
          </div>

          {/* Learning Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-lg font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                {lessonsCompleted}/{totalLessons}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Klasik Ders</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {stats.storiesCompleted}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Hikâye</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {stats.sentencesSolved}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Cümle</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {vocabCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Kelime</div>
            </div>
          </div>

          {/* Theme Switch (Light / Night Reading Mode) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Okuma Teması
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  settings.theme === 'light'
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/30 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-4 h-4" />
                <span>Gündüz (Açık)</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  settings.theme === 'dark'
                    ? 'border-teal-500 bg-teal-950/40 text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-4 h-4" />
                <span>Gece Okuma Modu</span>
              </button>
            </div>
          </div>

          {/* TTS Engine Preference */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Seslendirme Motoru</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'auto', label: 'Otomatik' },
                  { id: 'studio', label: 'Stüdyo TTS' },
                  { id: 'browser', label: 'Cihaz Sesi' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ttsMode: opt.id })}
                  className={`min-h-[40px] rounded-xl border text-xs font-medium cursor-pointer ${
                    settings.ttsMode === opt.id
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Telefonda Açma ve Paylaşım Rehberi */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Smartphone className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Telefonda Açma &amp; Kurulum</span>
              </div>
              <PWAInstallButton />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Paylaşım bağlantısının telefonunuzda açılması için sağ üst köşedeki <strong>Share (Paylaş)</strong> veya <strong>Deploy (Yayınla)</strong> butonuna tıklayıp erişimi <strong>Public (Herkese Açık)</strong> olarak etkinleştirin.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Bağlantı Kopyalandı</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Bağlantıyı Kopyala</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleForceUpdate}
                disabled={updatingApp}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-950/50 transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${updatingApp ? 'animate-spin' : ''}`} />
                <span>{updatingApp ? 'Yenileniyor...' : 'Son Sürüme Güncelle'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

