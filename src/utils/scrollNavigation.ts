/**
 * Merkezi navigasyon ve kaydırma (scroll) yardımcıları.
 * Üstteki yapışkan (sticky h-14 = 56px) başlık çubuğunu hesaba katarak
 * hedef içeriklerin tam başına, hareket azaltma tercihine saygılı şekilde gider.
 */

const STICKY_HEADER_OFFSET = 76;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function scrollToTop(instant = false): void {
  if (typeof window === 'undefined') return;
  const behavior: ScrollBehavior =
    instant || prefersReducedMotion() ? 'auto' : 'smooth';
  window.scrollTo({ top: 0, behavior });
}

export function scrollToElement(
  el: HTMLElement | null | undefined,
  offset: number = STICKY_HEADER_OFFSET,
  instant = false,
): void {
  if (typeof window === 'undefined' || !el) return;
  // React state güncellemesinin DOM'a yansıması için iki frame bekle
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      const rect = el.getBoundingClientRect();
      const targetY = Math.max(0, Math.round(rect.top + window.scrollY - offset));
      const behavior: ScrollBehavior =
        instant || prefersReducedMotion() ? 'auto' : 'smooth';
      window.scrollTo({ top: targetY, behavior });
    });
  });
}

export function scrollToElementId(
  id: string,
  offset: number = STICKY_HEADER_OFFSET,
  instant = false,
): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  scrollToElement(el, offset, instant);
}
