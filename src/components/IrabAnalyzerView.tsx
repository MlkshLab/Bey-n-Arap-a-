import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Volume2,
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
import { speakArabic } from '../services/speechService';
import { getPosLabelTr, stripHarakat } from '../utils/arabicText';
import { scrollToElement } from '../utils/scrollNavigation';

interface IrabAnalyzerViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

type StudioMode = 'analyze' | 'quiz';
type PresetFilter = 'all' | 'ayet' | 'hadis' | 'klasik';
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
    underlineClass: 'border-b-2 border-emerald-500/80 dark:border-emerald-400/80',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  mansub: {
    labelTr: 'Mansûb (Nasb)',
    shortTr: 'Mansûb',
    underlineClass: 'border-b-2 border-amber-500/80 dark:border-amber-400/80',
    dotClass: 'bg-amber-600 dark:bg-amber-400',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  mecrur: {
    labelTr: 'Mecrûr (Cer)',
    shortTr: 'Mecrûr',
    underlineClass: 'border-b-2 border-sky-500/80 dark:border-sky-400/80',
    dotClass: 'bg-sky-600 dark:bg-sky-400',
    textClass: 'text-sky-700 dark:text-sky-300',
  },
  meczum: {
    labelTr: 'Meczûm (Cezm)',
    shortTr: 'Meczûm',
    underlineClass: 'border-b-2 border-rose-500/80 dark:border-rose-400/80',
    dotClass: 'bg-rose-600 dark:bg-rose-400',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  mebni: {
    labelTr: 'Mebnî',
    shortTr: 'Mebnî',
    underlineClass: 'border-b-2 border-slate-400/80 dark:border-slate-500/80',
    dotClass: 'bg-slate-500 dark:bg-slate-400',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
  mahalli: {
    labelTr: 'Mahallî İ‘râb',
    shortTr: 'Mahallî',
    underlineClass: 'border-b-2 border-violet-500/80 dark:border-violet-400/80',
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

function buildOptions(correct: string, pool: string[], seedStr: string): { options: string[]; correctIndex: number } {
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

function buildIrabQuiz(doc: IrabDocument, attemptSeed: number): IrabQuizItem[] {
  const allEntries: Array<{ sentenceIndex: number; sentence: IrabSentenceAnalysis; word: IrabWordAnalysis }> = [];
  doc.sentences.forEach((sentence, sentenceIndex) => {
    sentence.words.forEach((word) => {
      allEntries.push({ sentenceIndex, sentence, word });
    });
  });

  if (allEntries.length === 0) return [];

  const docRoles = Array.from(new Set([...allEntries.map((e) => e.word.roleTr), ...ROLE_DISTRACTOR_POOL]));
  const docSigns = Array.from(new Set([...allEntries.map((e) => e.word.signTr), ...SIGN_DISTRACTOR_POOL]));
  const caseOptionsPool = (Object.keys(CASE_META) as IrabCase[]).map((k) => CASE_META[k].labelTr);

  const selectedEntries = allEntries.slice(0, 8);
  const questions: IrabQuizItem[] = [];

  selectedEntries.forEach(({ sentenceIndex, word }, idx) => {
    const kindCycle: QuizQuestionKind[] = ['role', 'case', 'sign'];
    const kind = kindCycle[(idx + attemptSeed) % kindCycle.length];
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
        promptTr: `Vurgulanan «${word.surface}» kelimesinin cümledeki nahiv ögesi hangisidir?`,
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
        promptTr: `Vurgulanan «${word.bare}» kelimesinin bu cümledeki i‘râb hâli hangisidir?`,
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
        promptTr: `Vurgulanan «${word.bare}» kelimesinin i‘râb / mebnîlik alâmeti (harekesi) hangisidir?`,
        options,
        correctIndex,
        explanationTr: `Doğru harekeli okunuş: «${word.surface}» — ${word.signTr}. ${word.turkishExplanation}`,
        arabicIrab: word.arabicIrab,
      });
    }
  });

  return questions;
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
      hour: '2-digit',
      minute: '2-digit',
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

  const [mode, setMode] = useState<StudioMode>('analyze');
  const [presetFilter, setPresetFilter] = useState<PresetFilter>('all');
  const [colorByCase, setColorByCase] = useState(true);
  const [showTerkibTable, setShowTerkibTable] = useState(false);
  const [showArchivePanel, setShowArchivePanel] = useState(false);
  const [archiveQuery, setArchiveQuery] = useState('');

  const [inputArabic, setInputArabic] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  // Quiz state
  const [quizSeed, setQuizSeed] = useState(0);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedQuizOption, setSelectedQuizOption] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizAnsweredCount, setQuizAnsweredCount] = useState(0);
  const [quizCompleted, setQuizCompleted] = useState(false);

  const workbenchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveLocalJson(ARCHIVE_STORAGE_KEY, archive);
  }, [archive]);

  const activeSentence: IrabSentenceAnalysis | undefined =
    activeDoc.sentences[activeSentenceIdx] || activeDoc.sentences[0];

  const quizItems = useMemo(() => buildIrabQuiz(activeDoc, quizSeed), [activeDoc, quizSeed]);
  const currentQuizItem = quizItems[quizIndex] || null;

  // Keep sentence/word focused when navigating quiz questions
  useEffect(() => {
    if (mode === 'quiz' && currentQuizItem && !quizCompleted) {
      setActiveSentenceIdx(currentQuizItem.sentenceIndex);
      setSelectedWordId(currentQuizItem.wordId);
    }
  }, [mode, currentQuizItem, quizCompleted]);

  const selectedWord: IrabWordAnalysis | undefined = useMemo(() => {
    if (!activeSentence) return undefined;
    return (
      activeSentence.words.find((w) => w.id === selectedWordId) || activeSentence.words[0]
    );
  }, [activeSentence, selectedWordId]);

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
    // Also include any word in the sentence whose amilWordId points to selectedWord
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

  const openDocument = (doc: IrabDocument, scroll = true) => {
    setActiveDoc(doc);
    setActiveSentenceIdx(0);
    setSelectedWordId(doc.sentences[0]?.words[0]?.id || 'w1');
    setMode('analyze');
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
      setErrorMsg(err instanceof Error ? err.message : 'İ‘râb çözümlemesi sırasında bir hata oluştu.');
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
    setSpeakingKey(key);
    setErrorMsg(null);
    try {
      await speakArabic(text, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Seslendirme başlatılamadı.');
    } finally {
      setSpeakingKey(null);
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
    if (!activeSentence || !selectedWord) return;
    const idx = activeSentence.words.findIndex((w) => w.id === selectedWord.id);
    if (idx === -1) return;
    const nextIdx = (idx + delta + activeSentence.words.length) % activeSentence.words.length;
    setSelectedWordId(activeSentence.words[nextIdx].id);
  };

  const startQuizMode = () => {
    setMode('quiz');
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
    mode === 'quiz' && !quizCompleted && selectedQuizOption === null;

  return (
    <div className="space-y-6">
      {/* Input & Curated Presets Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <form onSubmit={handleAnalyzeCustom} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="irab-arabic-input"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Arapça Metni İ‘râb Et (Öge, Âmil–Ma‘mûl, Alâmet ve Cümle Mahalli)
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Harekeli veya harekesiz âyet, hadis ya da klasik cümle yapıştırın
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              id="irab-arabic-input"
              dir="rtl"
              lang="ar"
              rows={2}
              value={inputArabic}
              onChange={(e) => setInputArabic(e.target.value)}
              placeholder="Örn: إِنَّ اللَّهَ مَعَ الصَّابِرِينَ veya ذَهَبَ الطَّالِبُ إِلَى المَكْتَبَةِ..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-lg font-arabic-scheherazade text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:text-sm placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={isAnalyzing || !inputArabic.trim()}
              className="min-h-[44px] sm:self-stretch inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>İ‘râb Çözümleniyor...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>İ‘râbını Çözümle</span>
                </>
              )}
            </button>
          </div>
          {errorMsg && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </form>

        {/* Curated Preset Picker + Archive Toggle */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 mr-1">
                Hazır Örnekler:
              </span>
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
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    presetFilter === tab.id
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowArchivePanel((v) => !v)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                showArchivePanel
                  ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-700'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Arşivim ({archive.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredPresets.map((preset) => {
              const isSelected = activeDoc.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => openDocument(preset, true)}
                  className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {CATEGORY_LABELS[preset.category]}
                    </span>
                    <span className="truncate">{preset.sourceRefTr}</span>
                  </div>
                  <div
                    dir="rtl"
                    lang="ar"
                    className="mt-1 font-arabic-scheherazade text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
                  >
                    {preset.rawArabic}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                    {preset.titleTr}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Saved Archive Drawer */}
        {showArchivePanel && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Çözümlenen Metin Arşivi
              </h3>
              {archive.length > 0 && (
                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={archiveQuery}
                    onChange={(e) => setArchiveQuery(e.target.value)}
                    placeholder="Arşivde ara..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              )}
            </div>

            {archive.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Henüz özel bir metin çözümlemediniz. Yukarıya Arapça bir metin yapıştırıp çözümlediğinizde otomatik olarak burada saklanır.
              </p>
            ) : filteredArchive.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Aramanızla eşleşen arşiv kaydı bulunamadı.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                {filteredArchive.map((item) => {
                  const isCurrent = activeDoc.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-start justify-between gap-2 rounded-xl border p-3 ${
                        isCurrent
                          ? 'border-teal-600 bg-teal-50/60 dark:border-teal-500 dark:bg-teal-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          openDocument(item, true);
                          setShowArchivePanel(false);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div
                          dir="rtl"
                          lang="ar"
                          className="font-arabic-scheherazade text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
                        >
                          {item.rawArabic}
                        </div>
                        <div className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate mt-0.5">
                          {item.titleTr}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.sentences.length} cümle · {formatArchiveDate(item.createdAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteArchive(item.id)}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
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
      </section>

      {/* Workbench Controls Strip */}
      <div
        ref={workbenchRef}
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3"
      >
        {/* Mode Switcher */}
        <div
          className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
          role="tablist"
          aria-label="İ'râb çalışma modu"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'analyze'}
            onClick={() => setMode('analyze')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'analyze'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>İ‘râb Çözümleme</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'quiz'}
            onClick={startQuizMode}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'quiz'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Kendini Dene</span>
          </button>
        </div>

        {/* Display Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ showHarakat: !settings.showHarakat })}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              settings.showHarakat
                ? 'border-teal-600/50 bg-teal-50/70 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-700'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {settings.showHarakat ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Harekeler</span>
          </button>

          <button
            type="button"
            onClick={() => setColorByCase((v) => !v)}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              colorByCase
                ? 'border-teal-600/50 bg-teal-50/70 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-700'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <span>İ‘râb Hâli Çizgisi</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTerkibTable((v) => !v)}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              showTerkibTable
                ? 'border-teal-600/50 bg-teal-50/70 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-700'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Terkîb Cetveli</span>
          </button>
        </div>
      </div>

      {/* Main Two-Zone Educational Workbench */}
      {activeSentence && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* ZONE A: Interactive RTL Text Canvas + Âmil–Ma‘mûl Live Map + Sentence Mahal */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
            {/* Document Meta Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {activeDoc.titleTr}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {CATEGORY_LABELS[activeDoc.category]}
                  {activeDoc.sourceRefTr ? ` · ${activeDoc.sourceRefTr}` : ''}
                  {` · ${activeDoc.sentences.length} cümle`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSpeak(`sent_${activeSentence.id}`, activeSentence.arabic)}
                disabled={speakingKey === `sent_${activeSentence.id}`}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-950/50 dark:hover:text-teal-300 transition-colors cursor-pointer disabled:opacity-60"
              >
                {speakingKey === `sent_${activeSentence.id}` ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>Cümleyi Dinle</span>
              </button>
            </div>

            {/* Multi-sentence switcher when passage has multiple clauses/sentences */}
            {activeDoc.sentences.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {activeDoc.sentences.map((sent, idx) => {
                  const isCurrent = idx === activeSentenceIdx;
                  return (
                    <button
                      key={sent.id}
                      type="button"
                      disabled={mode === 'quiz' && !quizCompleted}
                      onClick={() => {
                        setActiveSentenceIdx(idx);
                        setSelectedWordId(sent.words[0]?.id || 'w1');
                      }}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                        isCurrent
                          ? 'bg-teal-700 text-white dark:bg-teal-600'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {idx + 1}. Cümle
                    </button>
                  );
                })}
              </div>
            )}

            {/* Interactive RTL Word Canvas */}
            <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 py-7">
              <div
                dir="rtl"
                lang="ar"
                className="flex flex-wrap items-end justify-start gap-x-3 gap-y-6 leading-loose"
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
                    colorByCase && !isQuizMaskingActive && !isSelected
                      ? CASE_META[word.irabCase]?.underlineClass || ''
                      : '';

                  let relationBoxClass =
                    'border-transparent hover:bg-white hover:border-slate-200 dark:hover:bg-slate-900 dark:hover:border-slate-700 text-slate-900 dark:text-slate-100';
                  let microLabel: { text: string; cls: string } | null = null;

                  if (isSelected) {
                    relationBoxClass =
                      'bg-teal-700 text-white border-teal-700 dark:bg-teal-600 dark:border-teal-500 shadow-xs';
                    microLabel = {
                      text: mode === 'quiz' && !quizCompleted ? 'Sorulan' : 'Seçili',
                      cls: 'text-teal-700 dark:text-teal-300',
                    };
                  } else if (isAmil) {
                    relationBoxClass =
                      'bg-amber-50 text-amber-950 border-amber-500 dark:bg-amber-950/50 dark:text-amber-100 dark:border-amber-400';
                    microLabel = {
                      text: 'Âmil',
                      cls: 'text-amber-700 dark:text-amber-300',
                    };
                  } else if (isMamul) {
                    relationBoxClass =
                      'bg-sky-50 text-sky-950 border-sky-500 dark:bg-sky-950/50 dark:text-sky-100 dark:border-sky-400';
                    microLabel = {
                      text: 'Ma‘mûl',
                      cls: 'text-sky-700 dark:text-sky-300',
                    };
                  }

                  return (
                    <div key={word.id} className="inline-flex flex-col items-center gap-1">
                      <span
                        dir="ltr"
                        className={`h-4 text-[10px] font-bold tracking-wide uppercase ${
                          microLabel ? microLabel.cls : 'opacity-0 select-none'
                        }`}
                      >
                        {microLabel ? microLabel.text : '·'}
                      </span>
                      <button
                        type="button"
                        disabled={mode === 'quiz' && !quizCompleted}
                        onClick={() => setSelectedWordId(word.id)}
                        className={`min-h-[46px] min-w-[44px] px-3 py-1.5 rounded-xl border transition-colors cursor-pointer disabled:cursor-default ${fontClass} ${sizeClass} ${relationBoxClass} ${caseUnderline}`}
                      >
                        {displayText}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Dual-Coded Âmil–Ma‘mûl & Case Legend */}
              <div className="mt-6 pt-4 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 dark:bg-teal-500" />
                    <span>Seçili Kelime</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs border-2 border-amber-500 bg-amber-100 dark:bg-amber-950" />
                    <span>Âmil (Yöneten)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs border-2 border-sky-500 bg-sky-100 dark:bg-sky-950" />
                    <span>Ma‘mûl (Yönetilen)</span>
                  </span>
                </div>

                {colorByCase && !isQuizMaskingActive && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {(['merfu', 'mansub', 'mecrur', 'meczum', 'mebni', 'mahalli'] as IrabCase[]).map(
                      (c) => (
                        <span key={c} className="inline-flex items-center gap-1">
                          <span className={`w-2 h-2 rounded-full ${CASE_META[c].dotClass}`} />
                          <span>{CASE_META[c].shortTr}</span>
                        </span>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Sentence Type, Sentence Mahal & Translation Summary */}
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Cümle Türü
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeSentence.sentenceTypeTr}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Cümle Mahalli
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeSentence.sentenceMahalTr}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                <p>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Meal: </span>
                  {activeSentence.translationTr}
                </p>
                {activeSentence.nahivNoteTr && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-teal-800 dark:text-teal-300">
                      Nahiv Notu:{' '}
                    </span>
                    {activeSentence.nahivNoteTr}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* ZONE B: Deep İ‘râb Inspector OR Self-Test Quiz Panel */}
          <aside className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
            {mode === 'analyze' && selectedWord ? (
              <div className="space-y-5">
                {/* Word Identity Header */}
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <span
                        dir="rtl"
                        lang="ar"
                        className={`${fontClass} text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-100`}
                      >
                        {selectedWord.surface}
                      </span>
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {selectedWord.meaningTr}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {getPosLabelTr(selectedWord.pos)}
                      {selectedWord.root && selectedWord.root !== '-'
                        ? ` · Kök: ${selectedWord.root}`
                        : ''}
                      {selectedWord.pattern ? ` · ${selectedWord.pattern}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleSpeak(`w_${selectedWord.id}`, selectedWord.surface.replace(/ـ/g, ''))
                      }
                      disabled={speakingKey === `w_${selectedWord.id}`}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-950/50 transition-colors cursor-pointer"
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
                      onClick={() => handleOpenWordInspector(selectedWord, activeSentence.arabic)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-950/70 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Lügat &amp; Kök</span>
                    </button>
                  </div>
                </div>

                {/* Core Grammatical Breakdown (Öge, Hâl, Alâmet) */}
                <div className="grid grid-cols-1 gap-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Cümledeki Ögesi
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                      {selectedWord.roleTr}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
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

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        İ‘râb Alâmeti
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {selectedWord.signTr}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Âmil–Ma‘mûl Governance Chain */}
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                    Âmil – Ma‘mûl Bağı
                  </div>

                  {/* Governor (Âmil) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Âmili (Yöneten):</span>
                    </span>
                    {amilWord ? (
                      <button
                        type="button"
                        onClick={() => setSelectedWordId(amilWord.id)}
                        className="inline-flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-amber-950 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors cursor-pointer"
                      >
                        <span dir="rtl" className="font-arabic-scheherazade text-base font-bold">
                          {amilWord.surface}
                        </span>
                        <span className="text-[11px] font-medium">({amilWord.roleTr})</span>
                      </button>
                    ) : (
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {selectedWord.amilLabelTr}
                      </span>
                    )}
                  </div>

                  {/* Governed (Ma‘mûl) */}
                  {mamulWords.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-sky-800 dark:text-sky-300">
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        <span>Ma‘mûlü (Yönettikleri):</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {mamulWords.map((mw) => (
                          <button
                            key={mw.id}
                            type="button"
                            onClick={() => setSelectedWordId(mw.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 text-sky-950 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-950/70 transition-colors cursor-pointer"
                          >
                            <span dir="rtl" className="font-arabic-scheherazade text-base font-bold">
                              {mw.surface}
                            </span>
                            <span className="text-[11px] font-medium">({mw.roleTr})</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedWord.amilRelationTr && (
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 pt-1">
                      {selectedWord.amilRelationTr}
                    </p>
                  )}
                </div>

                {/* Classical Arabic Formula + Turkish Commentary */}
                <div className="space-y-2.5">
                  {selectedWord.arabicIrab && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-4 py-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                        Klasik Arapça İ‘râb İbaresi
                      </div>
                      <p
                        dir="rtl"
                        lang="ar"
                        className={`${fontClass} text-xl leading-relaxed text-slate-900 dark:text-slate-100`}
                      >
                        {selectedWord.arabicIrab}
                      </p>
                    </div>
                  )}
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {selectedWord.turkishExplanation}
                  </p>
                </div>

                {/* Word Step Navigation */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleStepWord(-1)}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Önceki</span>
                  </button>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {activeSentence.words.findIndex((w) => w.id === selectedWord.id) + 1} /{' '}
                    {activeSentence.words.length} kelime
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStepWord(1)}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span>Sonraki</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : mode === 'quiz' ? (
              /* KENDİNİ DENE (İ‘râb & Hareke Testi) */
              <div className="space-y-5">
                {quizCompleted ? (
                  <div className="space-y-4 py-4 text-center">
                    <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 mx-auto">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        İ‘râb Testi Tamamlandı
                      </h3>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        {quizItems.length} sorudan{' '}
                        <strong className="text-teal-700 dark:text-teal-300">{quizScore}</strong>{' '}
                        doğru cevap verdiniz (
                        {quizItems.length > 0 ? Math.round((quizScore / quizItems.length) * 100) : 0}
                        %).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={startQuizMode}
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Farklı Sorularla Tekrar Dene</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('analyze')}
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>Çözümlemeye Dön</span>
                      </button>
                    </div>
                  </div>
                ) : currentQuizItem ? (
                  <>
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300">
                        <HelpCircle className="w-4 h-4" />
                        <span>
                          Soru {quizIndex + 1} / {quizItems.length}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Doğru: {quizScore} / {quizAnsweredCount}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {currentQuizItem.kind === 'role'
                          ? 'Öge Tespiti'
                          : currentQuizItem.kind === 'case'
                            ? 'İ‘râb Hâli Tespiti'
                            : 'Alâmet & Hareke Tespiti'}
                      </div>
                      <p className="text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                        {currentQuizItem.promptTr}
                      </p>
                    </div>

                    <div className="space-y-2">
                      {currentQuizItem.options.map((opt, idx) => {
                        const isChosen = selectedQuizOption === idx;
                        const isCorrect = idx === currentQuizItem.correctIndex;
                        const isAnswered = selectedQuizOption !== null;

                        let btnStyle =
                          'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50 text-slate-800 dark:text-slate-200 hover:border-teal-500 hover:bg-teal-50/40 dark:hover:bg-teal-950/30';

                        if (isAnswered) {
                          if (isCorrect) {
                            btnStyle =
                              'border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-100';
                          } else if (isChosen) {
                            btnStyle =
                              'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-100';
                          } else {
                            btnStyle =
                              'border-slate-200/60 dark:border-slate-800 text-slate-400 dark:text-slate-500 opacity-70';
                          }
                        }

                        return (
                          <button
                            key={`${currentQuizItem.id}_opt_${idx}`}
                            type="button"
                            disabled={isAnswered}
                            onClick={() => handleSelectQuizAnswer(idx)}
                            className={`w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:cursor-default ${btnStyle}`}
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
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {selectedQuizOption === currentQuizItem.correctIndex
                            ? 'Doğru cevap!'
                            : 'Doğru çözüm:'}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {currentQuizItem.explanationTr}
                        </p>
                        {currentQuizItem.arabicIrab && (
                          <p
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-lg text-slate-900 dark:text-slate-100 pt-1`}
                          >
                            {currentQuizItem.arabicIrab}
                          </p>
                        )}
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={handleNextQuizQuestion}
                            className="w-full min-h-[42px] rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors cursor-pointer"
                          >
                            {quizIndex + 1 >= quizItems.length
                              ? 'Sonucu Gör'
                              : 'Sonraki Soruya Geç'}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bu metin için soru oluşturulamadı.
                  </p>
                )}
              </div>
            ) : null}
          </aside>
        </div>
      )}

      {/* Collapsible Full Word-by-Word Terkîb Table */}
      {showTerkibTable && activeSentence && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Tam Terkîb Cetveli ({activeSentence.words.length} Kelime)
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              İncelemek için herhangi bir satıra dokunun
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Kelime</th>
                  <th className="py-2.5 px-4">Öge</th>
                  <th className="py-2.5 px-4">İ‘râb Hâli</th>
                  <th className="py-2.5 px-4">Alâmet</th>
                  <th className="py-2.5 px-4">Âmil</th>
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
                        setMode('analyze');
                        setSelectedWordId(word.id);
                      }}
                      className={`transition-colors cursor-pointer ${
                        isRowSelected
                          ? 'bg-teal-50/80 dark:bg-teal-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          dir="rtl"
                          lang="ar"
                          className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}
                        >
                          {word.surface}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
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
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {rowAmil ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              dir="rtl"
                              className="font-arabic-scheherazade text-base font-bold text-amber-800 dark:text-amber-300"
                            >
                              {rowAmil.surface}
                            </span>
                            <span>({rowAmil.roleTr})</span>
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
        </section>
      )}
    </div>
  );
};
