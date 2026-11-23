import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Recover automatically if a dynamic chunk or asset hash ever mismatches after a deploy
window.addEventListener('vite:preloadError', () => {
  window.location.reload();
});

// Clean up any legacy workbox-precache that previously cached a stale index.html
if ('caches' in window) {
  caches
    .keys()
    .then((keys) => {
      for (const key of keys) {
        if (key.startsWith('workbox-precache')) {
          caches.open(key).then((cache) => {
            cache.keys().then((requests) => {
              for (const req of requests) {
                if (req.url.includes('/index.html')) {
                  cache.delete(req);
                }
              }
            });
          });
        }
      }
    })
    .catch(() => {});
}

registerSW({
  immediate: true,
});

interface ErrorBoundaryState {
  hasError: boolean;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('Application render error:', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAF9] dark:bg-[#0B111B] p-6 text-center">
          <div className="max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-lg space-y-4">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Beyân — Arapça Öğrenme Stüdyosu
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Sayfa yüklenirken geçici bir önbellek uyumsuzluğu oluştu.
            </p>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.caches) {
                  window.caches
                    .keys()
                    .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
                    .finally(() => {
                      window.location.reload();
                    });
                } else {
                  window.location.reload();
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
            >
              Önbelleği Temizle ve Yeniden Yükle
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
