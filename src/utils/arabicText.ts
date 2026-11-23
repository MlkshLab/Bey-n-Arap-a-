import type { PartOfSpeech } from '../types/arabic.ts';

const HARAKAT_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const PUNCTUATION_REGEX = /[.,!?;:،؛؟"«»()\[\]{}\-_…]/g;

export function stripHarakat(text: string): string {
  return text.replace(HARAKAT_REGEX, '');
}

export function normalizeArabicForCompare(text: string): string {
  return stripHarakat(text)
    .replace(/\u0640/g, '')
    .replace(PUNCTUATION_REGEX, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArabicWordId(arabic: string): string {
  const bare = stripHarakat(arabic).trim();
  let hash1 = 0x811c9dc5;
  let hash2 = 0x12345678;
  for (let i = 0; i < bare.length; i++) {
    const code = bare.charCodeAt(i);
    hash1 ^= code;
    hash1 = Math.imul(hash1, 0x01000193);
    hash2 = Math.imul(hash2 ^ code, 0x85ebca6b);
  }
  const part1 = (hash1 >>> 0).toString(36);
  const part2 = (hash2 >>> 0).toString(36);
  return `w_${part1}_${part2}`;
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now().toString(36)}`;
}

export function getPosLabelTr(pos: PartOfSpeech): string {
  switch (pos) {
    case 'isim':
      return 'İsim';
    case 'fiil':
      return 'Fiil';
    case 'harf':
      return 'Harf / Edat';
  }
}

export function getPosColorClasses(pos: PartOfSpeech, enabled: boolean): string {
  if (!enabled) {
    return 'text-slate-900 dark:text-slate-100';
  }
  switch (pos) {
    case 'isim':
      return 'text-sky-700 dark:text-sky-300';
    case 'fiil':
      return 'text-emerald-700 dark:text-emerald-300';
    case 'harf':
      return 'text-amber-700 dark:text-amber-300';
  }
}

export function getPosUnderlineClasses(pos: PartOfSpeech, enabled: boolean): string {
  if (!enabled) return 'border-transparent';
  switch (pos) {
    case 'isim':
      return 'border-sky-300/70 dark:border-sky-500/40';
    case 'fiil':
      return 'border-emerald-300/70 dark:border-emerald-500/40';
    case 'harf':
      return 'border-amber-300/70 dark:border-amber-500/40';
  }
}
