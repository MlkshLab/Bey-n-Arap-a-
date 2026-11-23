import type { VocabularyCard } from '../types/arabic';

export type ReviewQuality = 1 | 3 | 5; // 1 = Zor (Tekrar), 3 = Hatırladım (İyi), 5 = Kolay

export interface CardMasteryInfo {
  level: 'new' | 'learning' | 'mastered';
  labelTr: string;
  segmentsFilled: 0 | 1 | 2 | 3;
  isHard: boolean;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function calculateSM2(
  card: VocabularyCard,
  quality: ReviewQuality,
  now = Date.now()
): Pick<VocabularyCard, 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt' | 'lastReviewedAt'> {
  let { easeFactor, intervalDays, repetitions } = card;

  if (quality === 1) {
    repetitions = 0;
    intervalDays = 0;
  } else if (quality === 3) {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 4;
    } else {
      intervalDays = Math.max(intervalDays + 1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
  } else {
    // quality === 5 (Kolay)
    if (repetitions === 0) {
      intervalDays = 4;
    } else if (repetitions === 1) {
      intervalDays = 7;
    } else {
      intervalDays = Math.max(intervalDays + 2, Math.round(intervalDays * easeFactor * 1.3));
    }
    repetitions += 1;
  }

  easeFactor = easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  if (easeFactor < 1.3) easeFactor = 1.3;
  if (easeFactor > 4.5) easeFactor = 4.5;

  const nextReviewAt = quality === 1 ? now + 10 * MINUTE_MS : now + intervalDays * DAY_MS;

  return {
    easeFactor: Number(easeFactor.toFixed(2)),
    intervalDays,
    repetitions,
    nextReviewAt,
    lastReviewedAt: now,
  };
}

export function previewSM2IntervalLabel(card: VocabularyCard, quality: ReviewQuality): string {
  if (quality === 1) return '10 dk';
  const sim = calculateSM2(card, quality, 0);
  if (sim.intervalDays <= 1) return '1 gün';
  if (sim.intervalDays >= 30) {
    const months = Math.round(sim.intervalDays / 30);
    return `${months} ay`;
  }
  return `${sim.intervalDays} gün`;
}

export function formatNextReviewTr(nextReviewAt: number, now = Date.now()): string {
  const diff = nextReviewAt - now;
  if (diff <= 0) return 'Tekrar zamanı';
  if (diff < HOUR_MS) {
    const mins = Math.max(1, Math.ceil(diff / MINUTE_MS));
    return `${mins} dk sonra`;
  }
  if (diff < DAY_MS) {
    const hrs = Math.max(1, Math.round(diff / HOUR_MS));
    return `${hrs} saat sonra`;
  }
  const days = Math.max(1, Math.round(diff / DAY_MS));
  if (days >= 30) {
    return `${Math.round(days / 30)} ay sonra`;
  }
  return `${days} gün sonra`;
}

export function getCardMastery(card: VocabularyCard): CardMasteryInfo {
  const isHard = card.lastReviewedAt > 0 && (card.easeFactor < 2.1 || (card.repetitions === 0 && card.intervalDays === 0));

  if (card.repetitions >= 3 && card.intervalDays >= 6) {
    return {
      level: 'mastered',
      labelTr: 'Pekiştirildi',
      segmentsFilled: 3,
      isHard: false,
    };
  }
  if (card.repetitions >= 1 || card.lastReviewedAt > 0) {
    return {
      level: 'learning',
      labelTr: isHard ? 'Zorlanıyor' : 'Öğreniliyor',
      segmentsFilled: card.repetitions >= 2 ? 2 : 1,
      isHard,
    };
  }
  return {
    level: 'new',
    labelTr: 'Yeni',
    segmentsFilled: 0,
    isHard: false,
  };
}
