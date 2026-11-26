import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Table2,
  Tag,
  Trash2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  ArabicToken,
  IrabCase,
  IrabCategory,
  IrabDocument,
  IrabSentenceAnalysis,
  IrabWordAnalysis,
} from '../types/arabic';
import { IRAB_PRESETS } from '../data/irabPresetsData';
import { analyzeArabicIrab } from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, stopSpeech } from '../services/speechService';
import { getPosLabelTr, stripHarakat } from '../utils/arabicText';
import { scrollToElement } from '../utils/scrollNavigation';

interface IrabAnalyzerViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

type StudioView = 'analyze' | 'table' | 'quiz';
type DrawerTab = 'none' | 'presets' | 'archive';
type PresetFilter = 'all' | 'ayet' | 'hadis' | 'klasik';
type QuizFocus = 'mixed' | 'role' | 'case' | 'sign';
type QuizQuestionKind = 'role' | 'case' | 'sign';

interface IrabQuizItem {
  id: string;
  sentenceIndex: number;
  wordId: string;
  wordSurface: string;
  wordBare: string;
  kind: QuizQuestionKind;
  promptTr: string;
  options: string[];
  correctIndex: number;
  explanationTr: string;
  arabicIrab: string;
}

const ARCHIVE_STORAGE_KEY = 'beyan_irab_archive_v1';

const CASE_META: Record<
  IrabCase,
  {
    labelTr: string;
    shortTr: string;
    underlineClass: string;
    dotClass: string;
    textClass: string;
  }
> = {
  merfu: {
    labelTr: 'Merfû‘ (Ref)',
    shortTr: 'Merfû‘',
    underlineClass: 'border-b-2 border-emerald-500/75 dark:border-emerald-400/75',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  mansub: {
    labelTr: 'Mansûb (Nasb)',
    shortTr: 'Mansûb',
    underlineClass: 'border-b-2 border-amber-500/75 dark:border-amber-400/75',
    dotClass: 'bg-amber-600 dark:bg-amber-400',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  mecrur: {
    labelTr: 'Mecrûr (Cer)',
    shortTr: 'Mecrûr',
    underlineClass: 'border-b-2 border-sky-500/75 dark:border-sky-400/75',
    dotClass: 'bg-sky-600 dark:bg-sky-400',
    textClass: 'text-sky-700 dark:text-sky-300',
  },
  meczum: {
    labelTr: 'Meczûm (Cezm)',
    shortTr: 'Meczûm',
    underlineClass: 'border-b-2 border-rose-500/75 dark:border-rose-400/75',
    dotClass: 'bg-rose-600 dark:bg-rose-400',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  mebni: {
    labelTr: 'Mebnî',
    shortTr: 'Mebnî',
    underlineClass: 'border-b-2 border-slate-400/70 dark:border-slate-500/70',
    dotClass: 'bg-slate-500 dark:bg-slate-400',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
  mahalli: {
    labelTr: 'Mahallî İ‘râb',
    shortTr: 'Mahallî',
    underlineClass: 'border-b-2 border-violet-500/75 dark:border-violet-400/75',
    dotClass: 'bg-violet-600 dark:bg-violet-400',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
};

const CATEGORY_LABELS: Record<IrabCategory, string> = {
  ayet: 'Âyet',
  hadis: 'Hadis',
  klasik: 'Klasik İbare',
  ozel: 'Özel Metin',
};

const ROLE_DISTRACTOR_POOL = [
  'Mübtedâ',
  'Haber',
  'Fâil',
  'Mef‘ûlün Bih',
  'Muzâfün İleyh',
  'İsm-i Mecrûr',
  'Harf-i Cer',
  'Sıfat (Na‘t)',
  'Hâl',
  'İnne’nin İsmi',
  'Kâne’nin Haberi',
  'Fiil-i Muzârî',
];

const SIGN_DISTRACTOR_POOL = [
  'Lafzî damme',
  'Lafzî fetha',
  'Lafzî kesre',
  'Lafzî sükûn',
  'Takdîrî damme',
  'Yâ (Cem-i Müzekker Sâlim / Tesniye)',
  'Vâv (Cem-i Müzekker Sâlim)',
  'Fetha üzere mebnî',
  'Kesre üzere mebnî',
  'Sükûn üzere mebnî',
  'Mahallen mansûb',
];

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildOptions(
  correct: string,
  pool: string[],
  seedStr: string
): { options: string[]; correctIndex: number } {
  const normalizedCorrect = correct.trim().toLowerCase();
  const distractors: string[] = [];
  for (const candidate of deterministicShuffle(pool, seedStr)) {
    if (distractors.length >= 3) break;
    const norm = candidate.trim().toLowerCase();
    if (
      norm !== normalizedCorrect &&
      !norm.includes(normalizedCorrect) &&
      !normalizedCorrect.includes(norm) &&
      !distractors.some((d) => d.toLowerCase() === norm)
    ) {
      distractors.push(candidate);
    }
  }
  const combined = deterministicShuffle([correct, ...distractors.slice(0, 3)], `${seedStr}_ord`);
  return {
    options: combined,
    correctIndex: combined.indexOf(correct),
  };
}

function buildIrabQuiz(doc: IrabDocument, focus: QuizFocus, attemptSeed: number): IrabQuizItem[] {
  const allEntries: Array<{
    sentenceIndex: number;
    sentence: IrabSentenceAnalysis;
    word: IrabWordAnalysis;
  }> = [];
  doc.sentences.forEach((sentence, sentenceIndex) => {
    sentence.words.forEach((word) => {
      allEntries.push({ sentenceIndex, sentence, word });
    });
  });

  if (allEntries.length === 0) return [];

  const docRoles = Array.from(
    new Set([...allEntries.map((e) => e.word.roleTr), ...ROLE_DISTRACTOR_POOL])
  );
  const docSigns = Array.from(
    new Set([...allEntries.map((e) => e.word.signTr), ...SIGN_DISTRACTOR_POOL])
  );
  const caseOptionsPool = (Object.keys(CASE_META) as IrabCase[]).map((k) => CASE_META[k].labelTr);

  const selectedEntries = allEntries.slice(0, 8);
  const questions: IrabQuizItem[] = [];

  selectedEntries.forEach(({ sentenceIndex, word }, idx) => {
    const kindCycle: QuizQuestionKind[] = ['role', 'case', 'sign'];
    const kind: QuizQuestionKind =
      focus === 'mixed' ? kindCycle[(idx + attemptSeed) % kindCycle.length] : focus;
    const seedKey = `${doc.id}_${sentenceIndex}_${word.id}_${kind}_${attemptSeed}`;

    if (kind === 'role') {
      const { options, correctIndex } = buildOptions(word.roleTr, docRoles, seedKey);
      questions.push({
        id: seedKey,
        sentenceIndex,
        wordId: word.id,
        wordSurface: word.surface,
        wordBare: word.bare,
        kind,
        promptTr: `«${word.surface}» kelimesinin cümledeki ögesi nedir?`,
        options,
        correctIndex,
        explanationTr: `${word.roleTr} — ${word.amilRelationTr || word.turkishExplanation}`,
        arabicIrab: word.arabicIrab,
      });
    } else if (kind === 'case') {
      const correctLabel = CASE_META[word.irabCase]?.labelTr || word.irabStateLabelTr;
      const { options, correctIndex } = buildOptions(correctLabel, caseOptionsPool, seedKey);
      questions.push({
        id: seedKey,
        sentenceIndex,
        wordId: word.id,
        wordSurface: word.surface,
        wordBare: word.bare,
        kind,
        promptTr: `«${word.bare}» kelimesinin i‘râb hâli hangisidir?`,
        options,
        correctIndex,
        explanationTr: `${word.irabStateLabelTr} (${word.signTr}). ${word.amilRelationTr || word.turkishExplanation}`,
        arabicIrab: word.arabicIrab,
      });
    } else {
      const { options, correctIndex } = buildOptions(word.signTr, docSigns, seedKey);
      questions.push({
        id: seedKey,
        sentenceIndex,
        wordId: word.id,
        wordSurface: word.surface,
        wordBare: word.bare,
        kind,
        promptTr: `«${word.bare}» kelimesinin i‘râb alâmeti (harekesi) hangisidir?`,
        options,
        correctIndex,
        explanationTr: `Harekeli okunuş: «${word.surface}» — ${word.signTr}. ${word.turkishExplanation}`,
        arabicIrab: word.arabicIrab,
      });
    }
  });

  return questions;
}

function getCompactRoleLabel(roleTr: string): string {
  const cleaned = roleTr.replace(/\s*\([^)]*\)/g, '').trim();
  if (cleaned.length <= 16) return cleaned;
  const firstPart = cleaned.split(/\s+ve\s+|\s*\/\s*/i)[0]?.trim() || cleaned;
  return firstPart.length <= 16 ? firstPart : `${firstPart.slice(0, 15)}…`;
}

function getArabicSizeClass(size: AppSettings['fontSize']): string {
  switch (size) {
    case 'md':
      return 'text-2xl sm:text-3xl';
    case 'xl':
      return 'text-4xl sm:text-5xl';
    default:
      return 'text-3xl sm:text-4xl';
  }
}

function formatArchiveDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const IrabAnalyzerView: React.FC<IrabAnalyzerViewProps> = ({
  settings,
  onUpdateSettings,
  onSelectToken,
}) => {
  const [archive, setArchive] = useState<IrabDocument[]>(() =>
    loadLocalJson<IrabDocument[]>(ARCHIVE_STORAGE_KEY, [])
  );
  const [activeDoc, setActiveDoc] = useState<IrabDocument>(IRAB_PRESETS[0]);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState(0);
  const [selectedWordId, setSelectedWordId] = useState<string>(
    IRAB_PRESETS[0].sentences[0]?.words[0]?.id || 'w1'
  );

  const [studioView, setStudioView] = useState<StudioView>('analyze');
  const [openDrawer, setOpenDrawer] = useState<DrawerTab>('none');
  const [presetFilter, setPresetFilter] = useState<PresetFilter>('all');
  const [showRoleHints, setShowRoleHints] = useState(true);
  const [archiveQuery, setArchiveQuery] = useState('');

  const [inputArabic, setInputArabic] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  // Quiz state
  const [quizFocus, setQuizFocus] = useState<QuizFocus>('mixed');
  const [quizSeed, setQuizSeed] = useState(0);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedQuizOption, setSelectedQuizOption] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizAnsweredCount, setQuizAnsweredCount] = useState(0);
  const [quizCompleted, setQuizCompleted] = useState(false);

  const workbenchRef = useRef<HTMLDivElement | null>(null);
  const playTokenRef = useRef(0);

  useEffect(() => {
    saveLocalJson(ARCHIVE_STORAGE_KEY, archive);
  }, [archive]);

  useEffect(() => {
    return () => {
      playTokenRef.current += 1;
      stopSpeech();
    };
  }, []);

  const activeSentence: IrabSentenceAnalysis | undefined =
    activeDoc.sentences[activeSentenceIdx] || activeDoc.sentences[0];

  const quizItems = useMemo(
    () => buildIrabQuiz(activeDoc, quizFocus, quizSeed),
    [activeDoc, quizFocus, quizSeed]
  );
  const currentQuizItem = quizItems[quizIndex] || null;

  useEffect(() => {
    if (studioView === 'quiz' && currentQuizItem && !quizCompleted) {
      setActiveSentenceIdx(currentQuizItem.sentenceIndex);
      setSelectedWordId(currentQuizItem.wordId);
    }
  }, [studioView, currentQuizItem, quizCompleted]);

  const selectedWord: IrabWordAnalysis | undefined = useMemo(() => {
    if (!activeSentence) return undefined;
    return activeSentence.words.find((w) => w.id === selectedWordId) || activeSentence.words[0];
  }, [activeSentence, selectedWordId]);

  const selectedWordIdx = useMemo(() => {
    if (!activeSentence || !selectedWord) return 0;
    return Math.max(
      0,
      activeSentence.words.findIndex((w) => w.id === selectedWord.id)
    );
  }, [activeSentence, selectedWord]);

  // Smooth RTL keyboard navigation between words when analyzing
  useEffect(() => {
    if (studioView !== 'analyze' || !activeSentence) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const nextIdx = (selectedWordIdx + 1) % activeSentence.words.length;
        setSelectedWordId(activeSentence.words[nextIdx].id);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const prevIdx =
          (selectedWordIdx - 1 + activeSentence.words.length) % activeSentence.words.length;
        setSelectedWordId(activeSentence.words[prevIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioView, activeSentence, selectedWordIdx]);

  const wordMap = useMemo(() => {
    const map = new Map<string, IrabWordAnalysis>();
    if (activeSentence) {
      for (const w of activeSentence.words) {
        map.set(w.id, w);
      }
    }
    return map;
  }, [activeSentence]);

  const amilWord = useMemo(() => {
    if (!selectedWord?.amilWordId) return null;
    return wordMap.get(selectedWord.amilWordId) || null;
  }, [selectedWord, wordMap]);

  const mamulWords = useMemo(() => {
    if (!selectedWord) return [];
    const set = new Set<string>(selectedWord.mamulWordIds || []);
    if (activeSentence) {
      for (const w of activeSentence.words) {
        if (w.amilWordId === selectedWord.id && w.id !== selectedWord.id) {
          set.add(w.id);
        }
      }
    }
    return Array.from(set)
      .map((id) => wordMap.get(id))
      .filter((w): w is IrabWordAnalysis => Boolean(w));
  }, [selectedWord, activeSentence, wordMap]);

  const mamulIdSet = useMemo(() => new Set(mamulWords.map((w) => w.id)), [mamulWords]);

  const filteredPresets = useMemo(() => {
    if (presetFilter === 'all') return IRAB_PRESETS;
    return IRAB_PRESETS.filter((p) => p.category === presetFilter);
  }, [presetFilter]);

  const filteredArchive = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    if (!q) return archive;
    return archive.filter(
      (item) =>
        item.titleTr.toLowerCase().includes(q) ||
        item.rawArabic.includes(q) ||
        stripHarakat(item.rawArabic).includes(stripHarakat(q)) ||
        item.translationTr.toLowerCase().includes(q)
    );
  }, [archive, archiveQuery]);

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';
  const sizeClass = getArabicSizeClass(settings.fontSize);

  const openDocument = (doc: IrabDocument, scroll = false) => {
    playTokenRef.current += 1;
    stopSpeech();
    setSpeakingKey(null);
    setActiveDoc(doc);
    setActiveSentenceIdx(0);
    setSelectedWordId(doc.sentences[0]?.words[0]?.id || 'w1');
    setStudioView('analyze');
    setOpenDrawer('none');
    setErrorMsg(null);
    setQuizIndex(0);
    setSelectedQuizOption(null);
    setQuizScore(0);
    setQuizAnsweredCount(0);
    setQuizCompleted(false);
    if (scroll) {
      scrollToElement(workbenchRef.current);
    }
  };

  const handleAnalyzeCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputArabic.trim();
    if (!trimmed) return;

    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const doc = await analyzeArabicIrab(trimmed);
      setArchive((prev) => {
        const deduped = prev.filter(
          (item) => stripHarakat(item.rawArabic).trim() !== stripHarakat(doc.rawArabic).trim()
        );
        return [doc, ...deduped].slice(0, 40);
      });
      setInputArabic('');
      openDocument(doc, true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'İ‘râb çözümlemesi sırasında bir hata oluştu.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDeleteArchive = (id: string) => {
    setArchive((prev) => prev.filter((item) => item.id !== id));
    if (activeDoc.id === id) {
      openDocument(IRAB_PRESETS[0], false);
    }
  };

  const handleSpeak = async (key: string, text: string) => {
    const token = ++playTokenRef.current;
    setSpeakingKey(key);
    setErrorMsg(null);
    try {
      await speakArabic(text, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === token) {
        setErrorMsg(err instanceof Error ? err.message : 'Seslendirme başlatılamadı.');
      }
    } finally {
      if (playTokenRef.current === token) {
        setSpeakingKey(null);
      }
    }
  };

  const handleOpenWordInspector = (word: IrabWordAnalysis, sentenceArabic: string) => {
    const cleanSurface = word.surface.replace(/ـ/g, '');
    const bridgedToken: ArabicToken = {
      id: `irab_${activeDoc.id}_${word.id}`,
      surface: cleanSurface,
      stem: cleanSurface,
      pos: word.pos,
      phonetic: '',
      root: word.root || '-',
      pattern: word.pattern || '',
      siga: word.roleTr,
      meaningTr: word.meaningTr,
      grammarNote: `${word.roleTr} · ${word.irabStateLabelTr} (${word.signTr}). ${word.turkishExplanation}`,
    };
    onSelectToken(bridgedToken, sentenceArabic);
  };

  const handleStepWord = (delta: -1 | 1) => {
    if (!activeSentence) return;
    const nextIdx =
      (selectedWordIdx + delta + activeSentence.words.length) % activeSentence.words.length;
    setSelectedWordId(activeSentence.words[nextIdx].id);
  };

  const startQuiz = (focusOverride?: QuizFocus) => {
    if (focusOverride) setQuizFocus(focusOverride);
    setStudioView('quiz');
    setOpenDrawer('none');
    setQuizSeed((s) => s + 1);
    setQuizIndex(0);
    setSelectedQuizOption(null);
    setQuizScore(0);
    setQuizAnsweredCount(0);
    setQuizCompleted(false);
  };

  const handleSelectQuizAnswer = (optIdx: number) => {
    if (!currentQuizItem || selectedQuizOption !== null) return;
    setSelectedQuizOption(optIdx);
    setQuizAnsweredCount((c) => c + 1);
    if (optIdx === currentQuizItem.correctIndex) {
      setQuizScore((s) => s + 1);
    }
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= quizItems.length) {
      setQuizCompleted(true);
    } else {
      setQuizIndex((i) => i + 1);
      setSelectedQuizOption(null);
    }
  };

  const isQuizMaskingActive =
    studioView === 'quiz' && !quizCompleted && selectedQuizOption === null;

  return (
    <div className="space-y-4">
      {/* Compact Single-Row Command Bar: Input + Presets Drawer + Archive Drawer */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3">
        <form onSubmit={handleAnalyzeCustom} className="flex flex-col md:flex-row gap-2.5">
          <div className="flex-1 flex items-center gap-2">
            <input
              type="text"
              dir="rtl"
              lang="ar"
              value={inputArabic}
              onChange={(e) => setInputArabic(e.target.value)}
              placeholder="İ‘râb etmek istediğiniz Arapça cümleyi yapıştırın..."
              aria-label="İ'râb edilecek Arapça metin"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2 text-lg font-arabic-scheherazade text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:text-sm placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={isAnalyzing || !inputArabic.trim()}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Çözümleniyor</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Çözümle</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOpenDrawer((d) => (d === 'presets' ? 'none' : 'presets'))}
              className={`flex-1 md:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                openDrawer === 'presets'
                  ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>Örnekler</span>
            </button>

            <button
              type="button"
              onClick={() => setOpenDrawer((d) => (d === 'archive' ? 'none' : 'archive'))}
              className={`flex-1 md:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                openDrawer === 'archive'
                  ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Arşiv ({archive.length})</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 px-1">{errorMsg}</p>
        )}

        {/* On-Demand Curated Presets Drawer */}
        {openDrawer === 'presets' && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Tümü' },
                    { id: 'ayet', label: 'Âyet' },
                    { id: 'hadis', label: 'Hadis' },
                    { id: 'klasik', label: 'Klasik İbare' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPresetFilter(tab.id)}
                    className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      presetFilter === tab.id
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Örnekleri kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {filteredPresets.map((preset) => {
                const isSelected = activeDoc.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => openDocument(preset, false)}
                    className={`text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      dir="rtl"
                      lang="ar"
                      className="font-arabic-scheherazade text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
                    >
                      {preset.rawArabic}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {preset.titleTr}
                      </span>
                      <span className="shrink-0 text-teal-700 dark:text-teal-400">
                        {CATEGORY_LABELS[preset.category]}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* On-Demand Archive Drawer */}
        {openDrawer === 'archive' && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                {archive.length > 0 ? (
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={archiveQuery}
                      onChange={(e) => setArchiveQuery(e.target.value)}
                      placeholder="Arşivde ara..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Çözümlediğiniz özel metinler burada saklanır.
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Arşivi kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {filteredArchive.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {filteredArchive.map((item) => {
                  const isCurrent = activeDoc.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                        isCurrent
                          ? 'border-teal-600 bg-teal-50/60 dark:border-teal-500 dark:bg-teal-950/30'
                          : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openDocument(item, false)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div
                          dir="rtl"
                          lang="ar"
                          className="font-arabic-scheherazade text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
                        >
                          {item.rawArabic}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.titleTr} · {item.sentences.length} cümle ·{' '}
                          {formatArchiveDate(item.createdAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteArchive(item.id)}
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                        title="Arşivden sil"
                        aria-label="Arşivden sil"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Unified Calm Workbench */}
      {activeSentence && (
        <div
          ref={workbenchRef}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        >
          {/* Integrated Workbench Top Bar */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                  {activeDoc.titleTr}
                </h2>
                <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {CATEGORY_LABELS[activeDoc.category]}
                  {activeDoc.sourceRefTr ? ` · ${activeDoc.sourceRefTr}` : ''}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* 3-Way Studio View Switcher */}
              <div
                className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5"
                role="tablist"
                aria-label="İ'râb görünüm modu"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioView === 'analyze'}
                  onClick={() => setStudioView('analyze')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    studioView === 'analyze'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Çözümleme</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioView === 'table'}
                  onClick={() => setStudioView('table')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    studioView === 'table'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Terkîb</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioView === 'quiz'}
                  onClick={() => startQuiz()}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    studioView === 'quiz'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Kendini Dene</span>
                </button>
              </div>

              {/* Minimal Utility Controls */}
              <div className="flex items-center gap-1">
                {studioView === 'analyze' && (
                  <button
                    type="button"
                    onClick={() => setShowRoleHints((v) => !v)}
                    className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      showRoleHints
                        ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                        : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                    title="Kelime altı öge ipuçlarını aç/kapat"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Öge</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showHarakat: !settings.showHarakat })}
                  className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    settings.showHarakat
                      ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                  title="Harekeleri göster/gizle"
                >
                  {settings.showHarakat ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">Hareke</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSpeak(`sent_${activeSentence.id}`, activeSentence.arabic)}
                  disabled={speakingKey === `sent_${activeSentence.id}`}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  title="Cümleyi dinle"
                >
                  {speakingKey === `sent_${activeSentence.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">Dinle</span>
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Sentence Strip (only when passage has > 1 sentence) */}
          {activeDoc.sentences.length > 1 && (
            <div className="px-4 sm:px-6 py-2 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                Cümleler:
              </span>
              {activeDoc.sentences.map((sent, idx) => {
                const isCurrent = idx === activeSentenceIdx;
                return (
                  <button
                    key={sent.id}
                    type="button"
                    disabled={studioView === 'quiz' && !quizCompleted}
                    onClick={() => {
                      setActiveSentenceIdx(idx);
                      setSelectedWordId(sent.words[0]?.id || 'w1');
                    }}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                      isCurrent
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {idx + 1}. Cümle
                  </button>
                );
              })}
            </div>
          )}

          {/* VIEW 1: FULL TERKÎB TABLE */}
          {studioView === 'table' ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="px-5 py-3.5 bg-slate-50/50 dark:bg-slate-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {activeSentence.sentenceTypeTr}
                  </strong>
                  <span> · {activeSentence.sentenceMahalTr}</span>
                </div>
                <span>Detay için herhangi bir satıra dokunun</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-5">Kelime</th>
                      <th className="py-2.5 px-4">Öge</th>
                      <th className="py-2.5 px-4">İ‘râb Hâli</th>
                      <th className="py-2.5 px-4">Alâmet</th>
                      <th className="py-2.5 px-5">Âmil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {activeSentence.words.map((word) => {
                      const isRowSelected = selectedWord?.id === word.id;
                      const rowAmil = word.amilWordId ? wordMap.get(word.amilWordId) : null;
                      return (
                        <tr
                          key={`tbl_${word.id}`}
                          onClick={() => {
                            setSelectedWordId(word.id);
                            setStudioView('analyze');
                          }}
                          className={`transition-colors cursor-pointer ${
                            isRowSelected
                              ? 'bg-teal-50/70 dark:bg-teal-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-3 px-5 whitespace-nowrap">
                            <span
                              dir="rtl"
                              lang="ar"
                              className={`${fontClass} text-2xl font-bold text-slate-900 dark:text-slate-100`}
                            >
                              {settings.showHarakat ? word.surface : word.bare}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                            {word.roleTr}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 font-semibold ${
                                CASE_META[word.irabCase]?.textClass || 'text-slate-700'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  CASE_META[word.irabCase]?.dotClass || 'bg-slate-400'
                                }`}
                              />
                              <span>{word.irabStateLabelTr}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                            {word.signTr}
                          </td>
                          <td className="py-3 px-5 text-slate-600 dark:text-slate-300">
                            {rowAmil ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  dir="rtl"
                                  className="font-arabic-scheherazade text-lg font-bold text-amber-800 dark:text-amber-300"
                                >
                                  {rowAmil.surface}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  ({getCompactRoleLabel(rowAmil.roleTr)})
                                </span>
                              </span>
                            ) : (
                              word.amilLabelTr
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* VIEW 2 & 3: TWO-ZONE WORKBENCH (Analyze OR Self-Test Quiz) */
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
              {/* ZONE A: Serene Interactive RTL Arabic Stage */}
              <section className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-6">
                <div className="space-y-5">
                  {/* RTL Arabic Sentence Tokens */}
                  <div
                    dir="rtl"
                    lang="ar"
                    className="py-4 px-2 flex flex-wrap items-start justify-start gap-x-3.5 gap-y-6"
                  >
                    {activeSentence.words.map((word) => {
                      const isSelected = selectedWord?.id === word.id;
                      const isAmil = !isQuizMaskingActive && amilWord?.id === word.id;
                      const isMamul = !isQuizMaskingActive && mamulIdSet.has(word.id);

                      const shouldHideHarakatForQuiz =
                        isQuizMaskingActive &&
                        isSelected &&
                        (currentQuizItem?.kind === 'sign' || currentQuizItem?.kind === 'case');

                      const displayText =
                        shouldHideHarakatForQuiz || !settings.showHarakat
                          ? word.bare || stripHarakat(word.surface)
                          : word.surface;

                      const caseUnderline =
                        !isQuizMaskingActive && !isSelected
                          ? CASE_META[word.irabCase]?.underlineClass || ''
                          : '';

                      let tokenStyle =
                        'border-transparent text-slate-900 dark:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/70';
                      let topBadge: { text: string; cls: string } | null = null;

                      if (isSelected) {
                        tokenStyle =
                          'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-500';
                        topBadge = {
                          text: studioView === 'quiz' && !quizCompleted ? 'Sorulan' : 'Seçili',
                          cls: 'text-teal-700 dark:text-teal-300',
                        };
                      } else if (isAmil) {
                        tokenStyle =
                          'bg-amber-50 text-amber-950 border-amber-500 dark:bg-amber-950/50 dark:text-amber-100 dark:border-amber-400';
                        topBadge = {
                          text: 'Âmil',
                          cls: 'text-amber-700 dark:text-amber-300',
                        };
                      } else if (isMamul) {
                        tokenStyle =
                          'bg-sky-50 text-sky-950 border-sky-500 dark:bg-sky-950/50 dark:text-sky-100 dark:border-sky-400';
                        topBadge = {
                          text: 'Ma‘mûl',
                          cls: 'text-sky-700 dark:text-sky-300',
                        };
                      }

                      return (
                        <div key={word.id} className="inline-flex flex-col items-center gap-1">
                          <span
                            dir="ltr"
                            className={`h-3.5 text-[10px] font-bold tracking-wide uppercase leading-none ${
                              topBadge ? topBadge.cls : 'opacity-0 select-none'
                            }`}
                          >
                            {topBadge ? topBadge.text : '·'}
                          </span>

                          <button
                            type="button"
                            disabled={studioView === 'quiz' && !quizCompleted}
                            onClick={() => setSelectedWordId(word.id)}
                            className={`min-h-[46px] min-w-[44px] px-3 py-1 rounded-xl border transition-colors leading-relaxed cursor-pointer disabled:cursor-default ${fontClass} ${sizeClass} ${tokenStyle} ${caseUnderline}`}
                          >
                            {displayText}
                          </button>

                          {showRoleHints && !isQuizMaskingActive && (
                            <span
                              dir="ltr"
                              className={`text-[11px] leading-tight text-center max-w-[110px] truncate ${
                                isSelected
                                  ? 'font-semibold text-teal-800 dark:text-teal-300'
                                  : isAmil
                                    ? 'font-semibold text-amber-700 dark:text-amber-300'
                                    : isMamul
                                      ? 'font-semibold text-sky-700 dark:text-sky-300'
                                      : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {getCompactRoleLabel(word.roleTr)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Single-Line Âmil → Ma‘mûl Chain Bar */}
                  {studioView === 'analyze' && selectedWord && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        Bağ:
                      </span>
                      {amilWord ? (
                        <button
                          type="button"
                          onClick={() => setSelectedWordId(amilWord.id)}
                          className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
                        >
                          <span dir="rtl" className="font-arabic-scheherazade text-base">
                            {amilWord.surface}
                          </span>
                          <span>(Âmil)</span>
                        </button>
                      ) : (
                        <span className="font-medium text-amber-800 dark:text-amber-300">
                          {selectedWord.amilLabelTr}
                        </span>
                      )}

                      <span className="text-slate-400">→</span>

                      <span className="inline-flex items-center gap-1 font-bold text-teal-800 dark:text-teal-300">
                        <span dir="rtl" className="font-arabic-scheherazade text-base">
                          {selectedWord.surface}
                        </span>
                        <span>({getCompactRoleLabel(selectedWord.roleTr)})</span>
                      </span>

                      {mamulWords.length > 0 && (
                        <>
                          <span className="text-slate-400">→</span>
                          <div className="inline-flex flex-wrap items-center gap-2">
                            {mamulWords.map((mw) => (
                              <button
                                key={mw.id}
                                type="button"
                                onClick={() => setSelectedWordId(mw.id)}
                                className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                              >
                                <span dir="rtl" className="font-arabic-scheherazade text-base">
                                  {mw.surface}
                                </span>
                                <span>(Ma‘mûl)</span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Distilled Sentence Summary & Mahal Footer */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {activeSentence.translationTr}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {activeSentence.sentenceTypeTr}
                    </span>
                    <span> · Mahalli: </span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {activeSentence.sentenceMahalTr}
                    </span>
                  </p>
                  {activeSentence.nahivNoteTr && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      <span className="font-semibold text-teal-800 dark:text-teal-300">Not: </span>
                      {activeSentence.nahivNoteTr}
                    </p>
                  )}
                </div>
              </section>

              {/* ZONE B: Distilled Hairline-Divided Inspector OR Quiz Panel */}
              <aside className="lg:col-span-5 p-5 sm:p-6">
                {studioView === 'analyze' && selectedWord ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {/* 1. Word Hero Row */}
                    <div className="pb-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-3xl font-bold text-slate-900 dark:text-slate-100`}
                          >
                            {selectedWord.surface}
                          </span>
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            {selectedWord.meaningTr}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {getPosLabelTr(selectedWord.pos)}
                          {selectedWord.root && selectedWord.root !== '-'
                            ? ` · ${selectedWord.root}`
                            : ''}
                          {selectedWord.pattern ? ` · ${selectedWord.pattern}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleSpeak(
                              `w_${selectedWord.id}`,
                              selectedWord.surface.replace(/ـ/g, '')
                            )
                          }
                          disabled={speakingKey === `w_${selectedWord.id}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-teal-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Kelimeyi dinle"
                          aria-label="Kelimeyi dinle"
                        >
                          {speakingKey === `w_${selectedWord.id}` ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenWordInspector(selectedWord, activeSentence.arabic)
                          }
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-teal-50 dark:bg-teal-950/40 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-950/70 transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Lügat</span>
                        </button>
                      </div>
                    </div>

                    {/* 2. At-a-Glance 3-Fact Summary */}
                    <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                      <div className="sm:col-span-2">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Öge
                        </div>
                        <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                          {selectedWord.roleTr}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          İ‘râb Hâli
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              CASE_META[selectedWord.irabCase]?.dotClass || 'bg-slate-400'
                            }`}
                          />
                          <span
                            className={
                              CASE_META[selectedWord.irabCase]?.textClass ||
                              'text-slate-900 dark:text-slate-100'
                            }
                          >
                            {selectedWord.irabStateLabelTr}
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Alâmet
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {selectedWord.signTr}
                        </div>
                      </div>
                    </div>

                    {/* 3. Âmil & Ma‘mûl Governance */}
                    <div className="py-4 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>Âmil:</span>
                        </span>
                        {amilWord ? (
                          <button
                            type="button"
                            onClick={() => setSelectedWordId(amilWord.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/90 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-amber-950 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors cursor-pointer"
                          >
                            <span dir="rtl" className="font-arabic-scheherazade text-base font-bold">
                              {amilWord.surface}
                            </span>
                            <span className="text-[11px]">
                              ({getCompactRoleLabel(amilWord.roleTr)})
                            </span>
                          </button>
                        ) : (
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {selectedWord.amilLabelTr}
                          </span>
                        )}
                      </div>

                      {mamulWords.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-sky-800 dark:text-sky-300">
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                            <span>Ma‘mûl:</span>
                          </span>
                          {mamulWords.map((mw) => (
                            <button
                              key={mw.id}
                              type="button"
                              onClick={() => setSelectedWordId(mw.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300/90 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-0.5 text-sky-950 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-950/70 transition-colors cursor-pointer"
                            >
                              <span
                                dir="rtl"
                                className="font-arabic-scheherazade text-base font-bold"
                              >
                                {mw.surface}
                              </span>
                              <span className="text-[11px]">
                                ({getCompactRoleLabel(mw.roleTr)})
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {selectedWord.amilRelationTr && (
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {selectedWord.amilRelationTr}
                        </p>
                      )}
                    </div>

                    {/* 4. Classical Arabic Formula + Short Commentary */}
                    <div className="py-4 space-y-2.5">
                      {selectedWord.arabicIrab && (
                        <p
                          dir="rtl"
                          lang="ar"
                          className={`${fontClass} rounded-xl bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-xl leading-relaxed text-slate-900 dark:text-slate-100`}
                        >
                          {selectedWord.arabicIrab}
                        </p>
                      )}
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {selectedWord.turkishExplanation}
                      </p>
                    </div>

                    {/* 5. Clean Stepper Footer */}
                    <div className="pt-4 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleStepWord(-1)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                        <span>Önceki</span>
                      </button>
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        {selectedWordIdx + 1} / {activeSentence.words.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepWord(1)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>Sonraki</span>
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  /* KENDİNİ DENE PANEL */
                  <div className="space-y-4">
                    {/* Focus Filter Chips */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'mixed', label: 'Karışık' },
                            { id: 'role', label: 'Öge' },
                            { id: 'case', label: 'Hâl' },
                            { id: 'sign', label: 'Alâmet' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => startQuiz(f.id)}
                            className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              quizFocus === f.id
                                ? 'bg-teal-700 text-white dark:bg-teal-600'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {quizScore}/{quizAnsweredCount} doğru
                      </span>
                    </div>

                    {quizCompleted ? (
                      <div className="py-5 text-center space-y-4">
                        <div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            Test Tamamlandı
                          </h3>
                          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                            {quizItems.length} sorudan{' '}
                            <strong className="text-teal-700 dark:text-teal-300">
                              {quizScore}
                            </strong>{' '}
                            doğru (
                            {quizItems.length > 0
                              ? Math.round((quizScore / quizItems.length) * 100)
                              : 0}
                            %)
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => startQuiz()}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Tekrar Dene</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudioView('analyze')}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <span>Çözümlemeye Dön</span>
                          </button>
                        </div>
                      </div>
                    ) : currentQuizItem ? (
                      <>
                        {/* Progress bar */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              Soru {quizIndex + 1} / {quizItems.length}
                            </span>
                            <span>
                              {currentQuizItem.kind === 'role'
                                ? 'Öge'
                                : currentQuizItem.kind === 'case'
                                  ? 'İ‘râb Hâli'
                                  : 'Alâmet / Hareke'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-teal-600 dark:bg-teal-500 transition-all"
                              style={{
                                width: `${((quizIndex + 1) / Math.max(1, quizItems.length)) * 100}%`,
                              }}
                            />
                          </div>
                        </div>

                        <p className="text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                          {currentQuizItem.promptTr}
                        </p>

                        <div className="space-y-2">
                          {currentQuizItem.options.map((opt, idx) => {
                            const isChosen = selectedQuizOption === idx;
                            const isCorrect = idx === currentQuizItem.correctIndex;
                            const isAnswered = selectedQuizOption !== null;

                            let btnStyle =
                              'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40 text-slate-800 dark:text-slate-200 hover:border-teal-500 hover:bg-teal-50/40 dark:hover:bg-teal-950/30';

                            if (isAnswered) {
                              if (isCorrect) {
                                btnStyle =
                                  'border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-100';
                              } else if (isChosen) {
                                btnStyle =
                                  'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-100';
                              } else {
                                btnStyle =
                                  'border-slate-200/60 dark:border-slate-800 text-slate-400 dark:text-slate-500 opacity-65';
                              }
                            }

                            return (
                              <button
                                key={`${currentQuizItem.id}_opt_${idx}`}
                                type="button"
                                disabled={isAnswered}
                                onClick={() => handleSelectQuizAnswer(idx)}
                                className={`w-full min-h-[42px] flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:cursor-default ${btnStyle}`}
                              >
                                <span>{opt}</span>
                                {isAnswered && isCorrect && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                )}
                                {isAnswered && isChosen && !isCorrect && (
                                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {selectedQuizOption !== null && (
                          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                              <strong className="text-slate-900 dark:text-slate-100">
                                {selectedQuizOption === currentQuizItem.correctIndex
                                  ? 'Doğru: '
                                  : 'Çözüm: '}
                              </strong>
                              {currentQuizItem.explanationTr}
                            </p>
                            {currentQuizItem.arabicIrab && (
                              <p
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-lg text-slate-900 dark:text-slate-100`}
                              >
                                {currentQuizItem.arabicIrab}
                              </p>
                            )}
                            <button
                              type="button"
                              onClick={handleNextQuizQuestion}
                              className="w-full min-h-[40px] rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 transition-colors cursor-pointer"
                            >
                              {quizIndex + 1 >= quizItems.length
                                ? 'Sonucu Gör'
                                : 'Sonraki Soru'}
                            </button>
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
