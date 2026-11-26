import type { TashkeelMode, TashkeelWordStatus } from '../types/arabic';
import { stripHarakat } from './arabicText';

export const DIACRITIC = {
  FATHA: '\u064E',
  DAMMA: '\u064F',
  KASRA: '\u0650',
  SUKUN: '\u0652',
  SHADDA: '\u0651',
  TANWIN_FATH: '\u064B',
  TANWIN_DAMM: '\u064C',
  TANWIN_KASR: '\u064D',
  DAGGER_ALIF: '\u0670',
} as const;

export interface HarakaOption {
  id: string;
  char: string;
  display: string;
  labelTr: string;
  shortTr: string;
  keyHint: string;
  isShadda?: boolean;
}

export const HARAKA_OPTIONS: HarakaOption[] = [
  { id: 'fatha', char: DIACRITIC.FATHA, display: 'ـَ', labelTr: 'Fetha (Üstün)', shortTr: 'Fetha', keyHint: 'A' },
  { id: 'kasra', char: DIACRITIC.KASRA, display: 'ـِ', labelTr: 'Kesre (Esre)', shortTr: 'Kesre', keyHint: 'I' },
  { id: 'damma', char: DIACRITIC.DAMMA, display: 'ـُ', labelTr: 'Damme (Ötre)', shortTr: 'Damme', keyHint: 'U' },
  { id: 'sukun', char: DIACRITIC.SUKUN, display: 'ـْ', labelTr: 'Sükûn (Cezm)', shortTr: 'Sükûn', keyHint: 'S' },
  { id: 'shadda', char: DIACRITIC.SHADDA, display: 'ـّ', labelTr: 'Şedde', shortTr: 'Şedde', keyHint: 'W', isShadda: true },
  { id: 'tanwin_fath', char: DIACRITIC.TANWIN_FATH, display: 'ـً', labelTr: 'Tenvîn Feth', shortTr: 'En / An', keyHint: '1' },
  { id: 'tanwin_kasr', char: DIACRITIC.TANWIN_KASR, display: 'ـٍ', labelTr: 'Tenvîn Kesr', shortTr: 'İn', keyHint: '2' },
  { id: 'tanwin_damm', char: DIACRITIC.TANWIN_DAMM, display: 'ـٌ', labelTr: 'Tenvîn Damm', shortTr: 'Un / Ün', keyHint: '3' },
];

const ALL_MARKS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;
const VOWEL_MARKS_SET = new Set<string>([
  DIACRITIC.FATHA,
  DIACRITIC.DAMMA,
  DIACRITIC.KASRA,
  DIACRITIC.SUKUN,
  DIACRITIC.TANWIN_FATH,
  DIACRITIC.TANWIN_DAMM,
  DIACRITIC.TANWIN_KASR,
  DIACRITIC.DAGGER_ALIF,
]);

const LEADING_PUNCT_REGEX = /^([«"'((\[{—–\-]+)(.*)$/;
const TRAILING_PUNCT_REGEX = /^(.*?)([.,!?;:،؛؟»"')\]}…—–\-]+)$/;

export interface ParsedTashkeelToken {
  index: number;
  bare: string;
  initialText: string;
  punctuationBefore: string;
  punctuationAfter: string;
  lineBreakAfter: boolean;
}

export interface LetterSlot {
  base: string;
  shadda: boolean;
  vowel: string;
}

export interface LetterDiffItem {
  base: string;
  userRendered: string;
  correctRendered: string;
  match: boolean;
  isEndingLetter: boolean;
}

export interface WordComparisonResult {
  status: TashkeelWordStatus;
  letterDiffs: LetterDiffItem[];
  matchedLetters: number;
  totalGradedLetters: number;
}

/**
 * Splits an Arabic text into editable word tokens while preserving punctuation and paragraph breaks.
 */
export function tokenizeArabicForTashkeel(
  rawText: string,
  stripExistingHarakat = true
): ParsedTashkeelToken[] {
  const normalizedLines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\u0640/g, '')
    .split('\n');

  const tokens: ParsedTashkeelToken[] = [];

  normalizedLines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const rawParts = trimmed.split(/\s+/).filter(Boolean);
    rawParts.forEach((rawPart, partIdx) => {
      let body = rawPart;
      let punctuationBefore = '';
      let punctuationAfter = '';

      const leadMatch = body.match(LEADING_PUNCT_REGEX);
      if (leadMatch && leadMatch[2]) {
        punctuationBefore = leadMatch[1];
        body = leadMatch[2];
      }

      const trailMatch = body.match(TRAILING_PUNCT_REGEX);
      if (trailMatch && trailMatch[1]) {
        body = trailMatch[1];
        punctuationAfter = trailMatch[2];
      }

      const bare = stripHarakat(body).trim();
      if (!bare || !/[\u0600-\u06FF]/.test(bare)) {
        // Attach orphan punctuation to previous token if possible
        if (tokens.length > 0) {
          tokens[tokens.length - 1].punctuationAfter += ` ${rawPart}`.trimEnd();
        }
        return;
      }

      tokens.push({
        index: tokens.length,
        bare,
        initialText: stripExistingHarakat ? bare : body,
        punctuationBefore,
        punctuationAfter,
        lineBreakAfter: partIdx === rawParts.length - 1 && lineIdx < normalizedLines.length - 1,
      });
    });
  });

  return tokens;
}

/**
 * Splits a single Arabic word (vocalized or bare) into letter slots with normalized shadda + vowel marks.
 */
export function splitWordIntoLetterSlots(word: string): LetterSlot[] {
  const slots: LetterSlot[] = [];
  for (const ch of word) {
    if (ALL_MARKS_REGEX.test(ch)) {
      if (slots.length === 0) continue;
      const last = slots[slots.length - 1];
      if (ch === DIACRITIC.SHADDA) {
        last.shadda = true;
      } else if (VOWEL_MARKS_SET.has(ch)) {
        last.vowel = ch;
      }
    } else if (ch !== '\u0640') {
      slots.push({ base: ch, shadda: false, vowel: '' });
    }
  }
  return slots;
}

/**
 * Rebuilds a vocalized Arabic word from letter slots using canonical Unicode order (base + shadda + vowel).
 */
export function composeWordFromSlots(slots: LetterSlot[]): string {
  return slots
    .map((s) => `${s.base}${s.shadda ? DIACRITIC.SHADDA : ''}${s.vowel}`)
    .join('');
}

/**
 * Checks whether a word contains any user-entered haraka marks.
 */
export function hasAnyHaraka(word: string): boolean {
  return ALL_MARKS_REGEX.test(word);
}

/**
 * Finds the index of the grammatical ending letter (skips silent trailing tanwin alif like رجلاً -> ل).
 */
export function getGrammaticalEndingIndex(slots: LetterSlot[]): number {
  if (slots.length === 0) return -1;
  const lastIdx = slots.length - 1;
  const last = slots[lastIdx];
  // Trailing accusative alif (e.g., رجلاً / لائحاً / ظاهراً) — ending mark can sit on penultimate letter OR alif
  if (
    lastIdx >= 1 &&
    last.base === 'ا' &&
    (slots[lastIdx - 1].vowel === DIACRITIC.TANWIN_FATH || last.vowel === DIACRITIC.TANWIN_FATH)
  ) {
    return lastIdx - 1;
  }
  return lastIdx;
}

/**
 * Normalizes trailing tanwin fath placement (whether placed on the letter before trailing ا or on ا itself).
 */
function normalizeTanwinAlifSlots(slots: LetterSlot[]): LetterSlot[] {
  const copy = slots.map((s) => ({ ...s }));
  if (copy.length >= 2) {
    const last = copy[copy.length - 1];
    const prev = copy[copy.length - 2];
    if (last.base === 'ا' && last.vowel === DIACRITIC.TANWIN_FATH && !prev.vowel) {
      prev.vowel = DIACRITIC.TANWIN_FATH;
      last.vowel = '';
    }
  }
  return copy;
}

function isMedOrSilentOptionalLetter(
  slots: LetterSlot[],
  idx: number,
  expectedSlot: LetterSlot
): boolean {
  // Alif in definite article ال or standalone long alif/alif maqsura without vowel/shadda
  if (
    (expectedSlot.base === 'ا' || expectedSlot.base === 'ى') &&
    !expectedSlot.shadda &&
    (!expectedSlot.vowel || expectedSlot.vowel === DIACRITIC.SUKUN)
  ) {
    return true;
  }
  // Definite article lam when followed by shamsiyya shadda or silent sukun
  if (
    idx === 1 &&
    slots[0]?.base === 'ا' &&
    expectedSlot.base === 'ل' &&
    !expectedSlot.shadda &&
    (!expectedSlot.vowel || expectedSlot.vowel === DIACRITIC.SUKUN)
  ) {
    return true;
  }
  // Long vowel و after damma or ي after kasra where sukun is optional in standard vocalization
  if (
    idx > 0 &&
    !expectedSlot.shadda &&
    (!expectedSlot.vowel || expectedSlot.vowel === DIACRITIC.SUKUN)
  ) {
    const prev = slots[idx - 1];
    if (expectedSlot.base === 'و' && prev.vowel === DIACRITIC.DAMMA) return true;
    if (expectedSlot.base === 'ي' && prev.vowel === DIACRITIC.KASRA) return true;
  }
  // Silent alif al-fariqa after plural waw (e.g., أحسّوا)
  if (
    idx === slots.length - 1 &&
    idx > 0 &&
    expectedSlot.base === 'ا' &&
    slots[idx - 1]?.base === 'و' &&
    !expectedSlot.vowel &&
    !expectedSlot.shadda
  ) {
    return true;
  }
  return false;
}

function slotMatches(
  userSlot: LetterSlot,
  correctSlot: LetterSlot,
  correctSlots: LetterSlot[],
  idx: number
): boolean {
  const userV = userSlot.vowel === DIACRITIC.DAGGER_ALIF ? DIACRITIC.FATHA : userSlot.vowel;
  const corrV = correctSlot.vowel === DIACRITIC.DAGGER_ALIF ? DIACRITIC.FATHA : correctSlot.vowel;

  // Optional silent/med letters: accept either empty or sukun when expected has empty or sukun
  if (isMedOrSilentOptionalLetter(correctSlots, idx, correctSlot)) {
    const userIsQuiet = !userSlot.shadda && (!userV || userV === DIACRITIC.SUKUN);
    if (userIsQuiet) return true;
  }

  // Optional sukun on unvoweled hamzat al-wasl / alif
  if (
    idx === 0 &&
    correctSlot.base === 'ا' &&
    !correctSlot.shadda &&
    !corrV &&
    !userSlot.shadda &&
    !userV
  ) {
    return true;
  }

  return userSlot.shadda === correctSlot.shadda && userV === corrV;
}

function compareAgainstSingleTarget(
  userWord: string,
  correctWord: string,
  mode: TashkeelMode
): WordComparisonResult {
  const userSlots = normalizeTanwinAlifSlots(splitWordIntoLetterSlots(userWord));
  const correctSlots = normalizeTanwinAlifSlots(splitWordIntoLetterSlots(correctWord));

  if (!hasAnyHaraka(userWord)) {
    const endingIdx = getGrammaticalEndingIndex(correctSlots);
    return {
      status: 'skipped',
      letterDiffs: correctSlots.map((c, idx) => ({
        base: c.base,
        userRendered: c.base,
        correctRendered: `${c.base}${c.shadda ? DIACRITIC.SHADDA : ''}${c.vowel}`,
        match: false,
        isEndingLetter: idx === endingIdx,
      })),
      matchedLetters: 0,
      totalGradedLetters: mode === 'ending' ? 1 : correctSlots.length,
    };
  }

  const endingIdx = getGrammaticalEndingIndex(correctSlots);
  const letterDiffs: LetterDiffItem[] = [];
  let matchedLetters = 0;
  let totalGradedLetters = 0;

  for (let i = 0; i < correctSlots.length; i++) {
    const cSlot = correctSlots[i];
    const uSlot = userSlots[i] || { base: cSlot.base, shadda: false, vowel: '' };
    const isEnding = i === endingIdx;
    const isMatch = slotMatches(uSlot, cSlot, correctSlots, i);

    letterDiffs.push({
      base: cSlot.base,
      userRendered: `${uSlot.base}${uSlot.shadda ? DIACRITIC.SHADDA : ''}${uSlot.vowel}`,
      correctRendered: `${cSlot.base}${cSlot.shadda ? DIACRITIC.SHADDA : ''}${cSlot.vowel}`,
      match: isMatch,
      isEndingLetter: isEnding,
    });

    if (mode === 'ending') {
      if (isEnding) {
        totalGradedLetters += 1;
        if (isMatch) matchedLetters += 1;
      }
    } else {
      // Only count letters that actually carry a meaningful expected mark or were marked by user
      const isTrivialSilent =
        isMedOrSilentOptionalLetter(correctSlots, i, cSlot) && isMatch;
      if (!isTrivialSilent) {
        totalGradedLetters += 1;
        if (isMatch) matchedLetters += 1;
      }
    }
  }

  if (totalGradedLetters === 0) {
    return { status: 'correct', letterDiffs, matchedLetters: 1, totalGradedLetters: 1 };
  }

  const ratio = matchedLetters / totalGradedLetters;
  let status: TashkeelWordStatus;
  if (matchedLetters === totalGradedLetters) {
    status = 'correct';
  } else if (mode === 'full' && ratio >= 0.5) {
    status = 'partial';
  } else {
    status = 'wrong';
  }

  return {
    status,
    letterDiffs,
    matchedLetters,
    totalGradedLetters,
  };
}

/**
 * Compares user's vocalized word against the canonical vocalization (and optional valid alternative).
 */
export function compareVocalizedWord(
  userWord: string,
  correctWord: string,
  mode: TashkeelMode,
  alternativeVocalized?: string
): WordComparisonResult {
  const primary = compareAgainstSingleTarget(userWord, correctWord, mode);
  if (primary.status === 'correct' || !alternativeVocalized?.trim()) {
    return primary;
  }
  const alt = compareAgainstSingleTarget(userWord, alternativeVocalized.trim(), mode);
  if (
    alt.status === 'correct' ||
    (alt.status === 'partial' && primary.status === 'wrong')
  ) {
    return alt;
  }
  return primary;
}

export interface TashkeelPreset {
  id: string;
  titleTr: string;
  sourceTr: string;
  levelTr: string;
  rawArabic: string;
}

export const TASHKEEL_PRESETS: TashkeelPreset[] = [
  {
    id: 'preset_ibn_hazm_tawq',
    titleTr: 'İbn Hazm · Tavku’l-Hamâme’den',
    sourceTr: 'Tavku’l-Hamâme (s. 271)',
    levelTr: 'Klasik Nesir · B2',
    rawArabic:
      'ما رأيت قط امرأة في مكان تحس أن رجلاً يراها أو يسمع حسها إلا وأحدثت حركة فاضلة كانت بمعزل، وأتت بكلام زائد كانت عنه في غنية، مخالفين لكلامها وحركتها قبل ذلك؛ ورأيت التهمم لمخارج لفظها وهيئة تقلبها لائحاً فيها ظاهراً عليها لا خفاء به؛ والرجال كذلك إذا أحسوا بالنساء. وأما إظهار الزينة وترتيب المشي وإيقاع المزح عند خطور المرأة بالرجل واجتياز الرجل بالمرأة فهذا أشهر من الشمس في كل مكان.',
  },
  {
    id: 'preset_gazali_ilim',
    titleTr: 'İmam Gazâlî · İlim ve Edep',
    sourceTr: 'Eyyühe’l-Veled’den seçme',
    levelTr: 'Klasik İbare · B1',
    rawArabic:
      'اعلم أن العلم بلا عمل جنون والعمل بغير علم لا يكون. ومن لم يذق مر التعلم ساعة تجرع ذل الجهل طول حياته. فاجتهد في تحصيل العلم النافع واصحب أهل الفضل والأدب.',
  },
  {
    id: 'preset_cahiz_kitap',
    titleTr: 'Câhiz · Kitap Dostluğu',
    sourceTr: 'Kitâbü’l-Hayevân’dan',
    levelTr: 'Edebî Metin · A2–B1',
    rawArabic:
      'الكتاب نعم الذخر والعقدة ونعم الجليس والعدة. يطيعك بالليل كطاعته بالنهار، ويسافر معك في السفر كما يقيم معك في الحضر، ولا ينام بنومك ولا يتعب من طول صحبتك.',
  },
];
