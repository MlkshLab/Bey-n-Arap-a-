import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  Flame,
  Headphones,
  HelpCircle,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  ArabicToken,
  PartOfSpeech,
  UserStats,
  VocabularyCard,
} from '../types/arabic';
import {
  ALL_STARTER_SEEDS,
  STARTER_VOCAB_PACKS,
  type StarterVocabSeed,
} from '../data/starterVocabPacks';
import { analyzeArabicWord } from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, stopSpeech } from '../services/speechService';
import {
  calculateSM2,
  formatNextReviewTr,
  getCardMastery,
  previewSM2IntervalLabel,
  type ReviewQuality,
} from '../services/sm2';
import {
  getPosColorClasses,
  getPosLabelTr,
  normalizeArabicWordId,
  stripHarakat,
} from '../utils/arabicText';
import { scrollToElement } from '../utils/scrollNavigation';

interface VocabularyBankViewProps {
  settings: AppSettings;
  stats: UserStats;
  vocabulary: VocabularyCard[];
  onReviewCard: (
    wordId: string,
    review: Pick<
      VocabularyCard,
      'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt' | 'lastReviewedAt'
    >
  ) => void;
  onAddCards: (seeds: StarterVocabSeed[]) => Promise<number> | number;
  onUpdateCardDetails: (
    wordId: string,
    details: { meaningTr: string; exampleSentence: string }
  ) => Promise<void> | void;
  onDeleteCard: (wordId: string) => void;
  onInspectToken: (token: ArabicToken, contextSentence: string) => void;
}

type StudyMode = 'flashcards' | 'quiz' | 'add';
type CardDirection = 'ar-to-tr' | 'tr-to-ar';
type QuizVariant = 'ar-to-tr' | 'tr-to-ar' | 'audio';
type DeckScope = 'due' | 'hard' | 'all';
type ListStatusFilter = 'all' | 'due' | 'hard' | 'mastered';
type ListSort = 'priority' | 'hardest' | 'alpha';

interface DailyReviewLog {
  date: string;
  count: number;
  goal: number;
}

interface QuizQuestion {
  card: VocabularyCard;
  options: Array<{ id: string; label: string; sublabel?: string; isCorrect: boolean; isArabic: boolean }>;
}

const DAILY_GOALS = [10, 15, 25] as const;

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadDailyLog(): DailyReviewLog {
  const today = getTodayKey();
  const saved = loadLocalJson<DailyReviewLog>('beyan_daily_review_log', {
    date: today,
    count: 0,
    goal: 15,
  });
  const goal = DAILY_GOALS.includes(saved.goal as (typeof DAILY_GOALS)[number])
    ? saved.goal
    : 15;
  if (saved.date !== today) {
    return { date: today, count: 0, goal };
  }
  return { date: today, count: Math.max(0, Number(saved.count) || 0), goal };
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildTokenFromCard(card: VocabularyCard): ArabicToken {
  return {
    id: `vocab_${card.id}`,
    surface: card.arabic,
    stem: card.arabic,
    attachedPronoun: card.attachedPronoun || undefined,
    pos: card.pos,
    phonetic: card.phonetic || '',
    root: card.root && card.root !== '-' ? card.root : '',
    pattern: card.pattern && card.pattern !== '-' ? card.pattern : '',
    meaningTr: card.meaningTr,
  };
}

function buildQuizQuestions(
  sourceCards: VocabularyCard[],
  allCards: VocabularyCard[],
  variant: QuizVariant,
  maxCount = 10
): QuizQuestion[] {
  if (sourceCards.length === 0) return [];
  const selected = shuffleArray(sourceCards).slice(0, Math.min(maxCount, sourceCards.length));

  const distractorPool = [
    ...allCards.map((c) => ({
      id: c.id,
      arabic: c.arabic,
      meaningTr: c.meaningTr,
      phonetic: c.phonetic,
      pos: c.pos,
    })),
    ...ALL_STARTER_SEEDS.map((s) => ({
      id: normalizeArabicWordId(s.arabic),
      arabic: s.arabic,
      meaningTr: s.meaningTr,
      phonetic: s.phonetic,
      pos: s.pos,
    })),
  ];

  return selected.map((card) => {
    const seenMeanings = new Set([card.meaningTr.trim().toLowerCase()]);
    const seenArabic = new Set([stripHarakat(card.arabic).trim()]);

    // Prefer same POS distractors first so questions feel realistic
    const sortedPool = shuffleArray(distractorPool).sort((a, b) => {
      const aSame = a.pos === card.pos ? 0 : 1;
      const bSame = b.pos === card.pos ? 0 : 1;
      return aSame - bSame;
    });

    const distractors: Array<{
      id: string;
      label: string;
      sublabel?: string;
      isCorrect: boolean;
      isArabic: boolean;
    }> = [];

    for (const candidate of sortedPool) {
      if (distractors.length >= 3) break;
      const bare = stripHarakat(candidate.arabic).trim();
      const meaningKey = candidate.meaningTr.trim().toLowerCase();
      if (seenArabic.has(bare) || seenMeanings.has(meaningKey)) continue;
      seenArabic.add(bare);
      seenMeanings.add(meaningKey);

      if (variant === 'tr-to-ar') {
        distractors.push({
          id: candidate.id,
          label: candidate.arabic,
          sublabel: candidate.phonetic,
          isCorrect: false,
          isArabic: true,
        });
      } else {
        distractors.push({
          id: candidate.id,
          label: candidate.meaningTr,
          isCorrect: false,
          isArabic: false,
        });
      }
    }

    const correctOption =
      variant === 'tr-to-ar'
        ? {
            id: card.id,
            label: card.arabic,
            sublabel: card.phonetic,
            isCorrect: true,
            isArabic: true,
          }
        : {
            id: card.id,
            label: card.meaningTr,
            isCorrect: true,
            isArabic: false,
          };

    return {
      card,
      options: shuffleArray([correctOption, ...distractors]),
    };
  });
}

export const VocabularyBankView: React.FC<VocabularyBankViewProps> = ({
  settings,
  stats,
  vocabulary,
  onReviewCard,
  onAddCards,
  onUpdateCardDetails,
  onDeleteCard,
  onInspectToken,
}) => {
  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';
  const formatArabic = useCallback(
    (txt: string) => (settings.showHarakat ? txt : stripHarakat(txt)),
    [settings.showHarakat]
  );

  // --- Motivation & Preferences ---
  const [dailyLog, setDailyLog] = useState<DailyReviewLog>(() => loadDailyLog());
  const [autoAudio, setAutoAudio] = useState<boolean>(() =>
    loadLocalJson<boolean>('beyan_vocab_auto_audio', false)
  );
  const [studyMode, setStudyMode] = useState<StudyMode>('flashcards');
  const [cardDirection, setCardDirection] = useState<CardDirection>(() =>
    loadLocalJson<CardDirection>('beyan_vocab_direction', 'ar-to-tr')
  );
  const [deckScope, setDeckScope] = useState<DeckScope>('due');

  // --- Flashcard Session Queue State ---
  const [sessionQueue, setSessionQueue] = useState<string[]>([]);
  const [sessionInitialTotal, setSessionInitialTotal] = useState(0);
  const [sessionDoneCount, setSessionDoneCount] = useState(0);
  const [sessionRememberedCount, setSessionRememberedCount] = useState(0);
  const [sessionCombo, setSessionCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  // --- Quiz State ---
  const [quizVariant, setQuizVariant] = useState<QuizVariant>('ar-to-tr');
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizMissedIds, setQuizMissedIds] = useState<string[]>([]);
  const [quizCompleted, setQuizCompleted] = useState(false);

  // --- Quick Add Word & Starter Pack State ---
  const [newArabic, setNewArabic] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [newPhonetic, setNewPhonetic] = useState('');
  const [newRoot, setNewRoot] = useState('');
  const [newPattern, setNewPattern] = useState('');
  const [newPos, setNewPos] = useState<PartOfSpeech>('isim');
  const [newExample, setNewExample] = useState('');
  const [isAnalyzingWord, setIsAnalyzingWord] = useState(false);
  const [addFeedback, setAddFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [addingPackId, setAddingPackId] = useState<string | null>(null);

  // --- Word Bank List Filters & Inline Edit ---
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<ListStatusFilter>('all');
  const [posFilter, setPosFilter] = useState<'all' | PartOfSpeech>('all');
  const [sortBy, setSortBy] = useState<ListSort>('priority');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMeaning, setEditMeaning] = useState('');
  const [editExample, setEditExample] = useState('');

  // Keep a live timestamp refreshed on actions so due counts remain accurate
  const [nowTick, setNowTick] = useState(() => Date.now());
  const feedbackTimerRef = useRef<number | null>(null);
  const studyStageRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    saveLocalJson('beyan_vocab_auto_audio', autoAudio);
  }, [autoAudio]);

  useEffect(() => {
    saveLocalJson('beyan_vocab_direction', cardDirection);
  }, [cardDirection]);

  useEffect(() => {
    saveLocalJson('beyan_daily_review_log', dailyLog);
  }, [dailyLog]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const vocabById = useMemo(
    () => new Map(vocabulary.map((c) => [c.id, c])),
    [vocabulary]
  );

  const dueCards = useMemo(
    () =>
      vocabulary
        .filter((c) => c.nextReviewAt <= nowTick)
        .sort((a, b) => a.nextReviewAt - b.nextReviewAt),
    [vocabulary, nowTick]
  );

  const hardCards = useMemo(
    () =>
      vocabulary
        .filter((c) => getCardMastery(c).isHard)
        .sort((a, b) => a.easeFactor - b.easeFactor),
    [vocabulary]
  );

  const masteredCards = useMemo(
    () => vocabulary.filter((c) => getCardMastery(c).level === 'mastered'),
    [vocabulary]
  );

  const masteryPct =
    vocabulary.length > 0 ? Math.round((masteredCards.length / vocabulary.length) * 100) : 0;

  const incrementDailyReviewed = useCallback(() => {
    const today = getTodayKey();
    setDailyLog((prev) => ({
      date: today,
      goal: prev.goal,
      count: prev.date === today ? prev.count + 1 : 1,
    }));
  }, []);

  const flashToast = useCallback((msg: string) => {
    setLastFeedback(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setLastFeedback(null), 2200);
  }, []);

  // Build / reset flashcard session queue for a given scope
  const startFlashcardSession = useCallback(
    (scope: DeckScope, focusCardId?: string) => {
      const ts = Date.now();
      setNowTick(ts);
      let cards: VocabularyCard[];
      if (scope === 'due') {
        cards = vocabulary
          .filter((c) => c.nextReviewAt <= ts)
          .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
      } else if (scope === 'hard') {
        cards = vocabulary
          .filter((c) => getCardMastery(c).isHard)
          .sort((a, b) => a.easeFactor - b.easeFactor);
      } else {
        cards = [...vocabulary].sort((a, b) => a.nextReviewAt - b.nextReviewAt);
      }

      let ids = cards.map((c) => c.id);
      if (focusCardId && vocabById.has(focusCardId)) {
        ids = [focusCardId, ...ids.filter((id) => id !== focusCardId)];
      }

      setDeckScope(scope);
      setSessionQueue(ids);
      setSessionInitialTotal(ids.length);
      setSessionDoneCount(0);
      setSessionRememberedCount(0);
      setSessionCombo(0);
      setBestCombo(0);
      setIsFlipped(false);
      setShowHint(false);
      setSessionFinished(false);
    },
    [vocabulary, vocabById]
  );

  // Initialize queue automatically when vocabulary loads or scope has no active queue yet
  const initializedRef = useRef(false);
  useEffect(() => {
    if (vocabulary.length === 0) {
      setSessionQueue([]);
      setSessionInitialTotal(0);
      setSessionFinished(false);
      initializedRef.current = false;
      return;
    }
    if (!initializedRef.current) {
      initializedRef.current = true;
      const ts = Date.now();
      const initialDue = vocabulary.filter((c) => c.nextReviewAt <= ts);
      if (initialDue.length > 0) {
        startFlashcardSession('due');
      } else {
        startFlashcardSession('all');
      }
    } else {
      // Remove any deleted cards from active queue
      setSessionQueue((prev) => prev.filter((id) => vocabById.has(id)));
    }
  }, [vocabulary.length, vocabById, startFlashcardSession]);

  const activeCardId = sessionQueue[0] || null;
  const activeCard = activeCardId ? vocabById.get(activeCardId) || null : null;

  // Auto-audio when active flashcard changes or flips in Tr->Ar mode
  useEffect(() => {
    if (!autoAudio || studyMode !== 'flashcards' || !activeCard) return;
    if (cardDirection === 'ar-to-tr' && !isFlipped) {
      speakArabic(activeCard.arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } else if (cardDirection === 'tr-to-ar' && isFlipped) {
      speakArabic(activeCard.arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    }
  }, [
    autoAudio,
    studyMode,
    activeCard?.id,
    cardDirection,
    isFlipped,
    settings.playbackSpeed,
    settings.ttsMode,
  ]);

  const handleRateCard = useCallback(
    (quality: ReviewQuality) => {
      if (!activeCard) return;
      const ts = Date.now();
      const updated = calculateSM2(activeCard, quality, ts);
      onReviewCard(activeCard.id, updated);
      incrementDailyReviewed();
      setNowTick(ts);

      const rest = sessionQueue.slice(1);
      if (quality === 1) {
        // Re-insert hard card 2 spots ahead (or at end) so learner reinforces it in-session
        const reinsertAt = Math.min(2, rest.length);
        const nextQueue = [...rest.slice(0, reinsertAt), activeCard.id, ...rest.slice(reinsertAt)];
        setSessionQueue(nextQueue);
        setSessionCombo(0);
        flashToast('Bu kart oturum içinde birazdan tekrar gelecek.');
      } else {
        setSessionQueue(rest);
        setSessionDoneCount((c) => c + 1);
        setSessionRememberedCount((c) => c + 1);
        setSessionCombo((prev) => {
          const next = prev + 1;
          setBestCombo((b) => Math.max(b, next));
          return next;
        });
        if (rest.length === 0) {
          setSessionFinished(true);
        }
        flashToast(
          quality === 5
            ? `Pekiştirildi · Sonraki tekrar ${previewSM2IntervalLabel(activeCard, 5)} sonra`
            : `Kaydedildi · Sonraki tekrar ${previewSM2IntervalLabel(activeCard, 3)} sonra`
        );
      }
      setIsFlipped(false);
      setShowHint(false);
    },
    [activeCard, onReviewCard, incrementDailyReviewed, sessionQueue, flashToast]
  );

  // Desktop keyboard shortcuts in Flashcards mode
  useEffect(() => {
    if (studyMode !== 'flashcards' || !activeCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.key === '1' && isFlipped) {
        e.preventDefault();
        handleRateCard(1);
      } else if (e.key === '2' && isFlipped) {
        e.preventDefault();
        handleRateCard(3);
      } else if (e.key === '3' && isFlipped) {
        e.preventDefault();
        handleRateCard(5);
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        speakArabic(activeCard.arabic, {
          speed: settings.playbackSpeed,
          mode: settings.ttsMode,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studyMode, activeCard, isFlipped, handleRateCard, settings.playbackSpeed, settings.ttsMode]);

  // --- Quiz Logic ---
  const startQuizRound = useCallback(
    (variant: QuizVariant, specificIds?: string[]) => {
      const ts = Date.now();
      let pool: VocabularyCard[];
      if (specificIds && specificIds.length > 0) {
        pool = specificIds
          .map((id) => vocabById.get(id))
          .filter((c): c is VocabularyCard => Boolean(c));
      } else {
        const due = vocabulary.filter((c) => c.nextReviewAt <= ts);
        pool = due.length >= 4 ? due : vocabulary;
      }
      const questions = buildQuizQuestions(pool, vocabulary, variant, 10);
      setQuizVariant(variant);
      setQuizQuestions(questions);
      setQuizIndex(0);
      setSelectedOptionId(null);
      setQuizScore(0);
      setQuizMissedIds([]);
      setQuizCompleted(false);
      setStudyMode('quiz');

      if (variant === 'audio' && questions[0]) {
        speakArabic(questions[0].card.arabic, {
          speed: settings.playbackSpeed,
          mode: settings.ttsMode,
        });
      }
    },
    [vocabulary, vocabById, settings.playbackSpeed, settings.ttsMode]
  );

  const currentQuizQuestion = quizQuestions[quizIndex] || null;

  // Auto-play audio on Audio Quiz step advance
  useEffect(() => {
    if (
      studyMode === 'quiz' &&
      quizVariant === 'audio' &&
      currentQuizQuestion &&
      !selectedOptionId &&
      !quizCompleted
    ) {
      speakArabic(currentQuizQuestion.card.arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    }
  }, [
    studyMode,
    quizVariant,
    currentQuizQuestion?.card.id,
    quizIndex,
    selectedOptionId,
    quizCompleted,
    settings.playbackSpeed,
    settings.ttsMode,
  ]);

  const handleSelectQuizOption = (optionId: string, isCorrect: boolean) => {
    if (!currentQuizQuestion || selectedOptionId) return;
    setSelectedOptionId(optionId);
    const ts = Date.now();
    const card = currentQuizQuestion.card;

    if (isCorrect) {
      setQuizScore((s) => s + 1);
      const updated = calculateSM2(card, 3, ts);
      onReviewCard(card.id, updated);
    } else {
      setQuizMissedIds((prev) => (prev.includes(card.id) ? prev : [...prev, card.id]));
      const updated = calculateSM2(card, 1, ts);
      onReviewCard(card.id, updated);
    }
    incrementDailyReviewed();
    setNowTick(ts);
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizCompleted(true);
      return;
    }
    setQuizIndex((i) => i + 1);
    setSelectedOptionId(null);
  };

  // --- Quick Add Word & Starter Pack Handlers ---
  const handleAutoAnalyzeNewWord = async () => {
    const cleaned = newArabic.trim();
    if (!cleaned) {
      setAddFeedback({ type: 'err', text: 'Önce bir Arapça kelime yazın.' });
      return;
    }
    setIsAnalyzingWord(true);
    setAddFeedback(null);
    try {
      const analyzed = await analyzeArabicWord(cleaned, newExample.trim() || cleaned);
      setNewArabic(analyzed.surface || cleaned);
      setNewMeaning(analyzed.meaningTr || newMeaning);
      setNewPhonetic(analyzed.phonetic || '');
      setNewRoot(analyzed.root && analyzed.root !== '-' ? analyzed.root : '');
      setNewPattern(analyzed.pattern && analyzed.pattern !== '-' ? analyzed.pattern : '');
      setNewPos(analyzed.pos || 'isim');
      setAddFeedback({ type: 'ok', text: 'Kök, vezin ve anlam otomatik dolduruldu.' });
    } catch (err) {
      setAddFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kelime çözümlenemedi, elle doldurabilirsiniz.',
      });
    } finally {
      setIsAnalyzingWord(false);
    }
  };

  const handleSubmitQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ar = newArabic.trim();
    const tr = newMeaning.trim();
    if (!ar || !tr) {
      setAddFeedback({ type: 'err', text: 'Arapça kelime ve Türkçe anlam zorunludur.' });
      return;
    }
    const added = await onAddCards([
      {
        arabic: ar,
        meaningTr: tr,
        phonetic: newPhonetic.trim(),
        root: newRoot.trim() || '-',
        pattern: newPattern.trim() || '-',
        pos: newPos,
        exampleSentence: newExample.trim(),
      },
    ]);
    if (added > 0) {
      const newId = normalizeArabicWordId(ar);
      setNewArabic('');
      setNewMeaning('');
      setNewPhonetic('');
      setNewRoot('');
      setNewPattern('');
      setNewExample('');
      setAddFeedback({ type: 'ok', text: 'Kelime kumbaranıza eklendi ve tekrar sırasına alındı.' });
      setSessionQueue((prev) => (prev.includes(newId) ? prev : [newId, ...prev]));
      setSessionFinished(false);
    } else {
      setAddFeedback({ type: 'ok', text: 'Bu kelime zaten kumbaranızda kayıtlı.' });
    }
  };

  const handleAddStarterPack = async (packId: string, words: StarterVocabSeed[]) => {
    setAddingPackId(packId);
    try {
      const addedCount = await onAddCards(words);
      if (addedCount > 0) {
        flashToast(`${addedCount} yeni kelime kumbaranıza eklendi!`);
        const newIds = words.map((w) => normalizeArabicWordId(w.arabic));
        setSessionQueue((prev) => {
          const existing = new Set(prev);
          return [...newIds.filter((id) => !existing.has(id)), ...prev];
        });
        setSessionInitialTotal((prev) => prev + addedCount);
        setSessionFinished(false);
        setStudyMode('flashcards');
        scrollToElement(studyStageRef.current);
      } else {
        flashToast('Bu paketteki tüm kelimeler zaten kumbaranızda.');
      }
    } finally {
      setAddingPackId(null);
    }
  };

  // --- Filtered & Sorted Word List ---
  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const qBare = stripHarakat(searchTerm.trim());

    const list = vocabulary.filter((c) => {
      if (posFilter !== 'all' && c.pos !== posFilter) return false;
      const mastery = getCardMastery(c);
      if (statusFilter === 'due' && c.nextReviewAt > nowTick) return false;
      if (statusFilter === 'hard' && !mastery.isHard) return false;
      if (statusFilter === 'mastered' && mastery.level !== 'mastered') return false;

      if (!q) return true;
      return (
        c.meaningTr.toLowerCase().includes(q) ||
        c.phonetic.toLowerCase().includes(q) ||
        c.arabic.includes(searchTerm.trim()) ||
        c.arabicBare.includes(qBare) ||
        c.root.includes(q)
      );
    });

    if (sortBy === 'priority') {
      return [...list].sort((a, b) => a.nextReviewAt - b.nextReviewAt);
    }
    if (sortBy === 'hardest') {
      return [...list].sort((a, b) => a.easeFactor - b.easeFactor);
    }
    return [...list].sort((a, b) => a.meaningTr.localeCompare(b.meaningTr, 'tr'));
  }, [vocabulary, searchTerm, posFilter, statusFilter, sortBy, nowTick]);

  const dailyPct = Math.min(100, Math.round((dailyLog.count / Math.max(1, dailyLog.goal)) * 100));
  const isDailyGoalMet = dailyLog.count >= dailyLog.goal;

  const sessionProgressPct =
    sessionInitialTotal > 0
      ? Math.min(100, Math.round((sessionDoneCount / sessionInitialTotal) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Daily Goal & Mastery Progress Bar (Quiet Structural Surface, Zero Pill Clutter) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Daily Target Progress */}
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <Target className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Günlük Tekrar Hedefi</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {dailyLog.count} / {dailyLog.goal}
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <div className="inline-flex items-center gap-0.5" role="group" aria-label="Günlük hedef seçimi">
                  {DAILY_GOALS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setDailyLog((prev) => ({ ...prev, goal: g }))}
                      className={`px-1.5 py-0.5 rounded text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                        dailyLog.goal === g
                          ? 'bg-teal-700 text-white dark:bg-teal-600'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isDailyGoalMet ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-teal-700 dark:bg-teal-500'
                }`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
              <span>
                {isDailyGoalMet
                  ? 'Bugünkü hedefe ulaştınız, harika gidiyorsunuz!'
                  : `Hedefe ${dailyLog.goal - dailyLog.count} tekrar kaldı`}
              </span>
              <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                %{dailyPct}
              </span>
            </div>
          </div>

          {/* Key Quantitative Metrics */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 lg:border-l lg:border-slate-100 dark:lg:border-slate-800 lg:pl-5">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Tekrar Bekleyen</div>
              <div className="mt-0.5 text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {dueCards.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Pekiştirilen</div>
              <div className="mt-0.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {masteredCards.length}
                <span className="text-xs font-normal text-slate-400 ml-1">/{vocabulary.length}</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Hakimiyet</div>
              <div className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                %{masteryPct}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                <span>Günlük Seri</span>
              </div>
              <div className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {stats.streakDays} <span className="text-xs font-normal text-slate-500">gün</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Study Mode Switcher + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
          role="tablist"
          aria-label="Çalışma Modu"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studyMode === 'flashcards'}
            onClick={() => {
              stopSpeech();
              setStudyMode('flashcards');
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              studyMode === 'flashcards'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Bilgi Kartı</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studyMode === 'quiz'}
            onClick={() => {
              stopSpeech();
              if (vocabulary.length === 0) {
                setStudyMode('add');
                return;
              }
              if (quizQuestions.length === 0 || quizCompleted) {
                startQuizRound(quizVariant);
              } else {
                setStudyMode('quiz');
              }
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              studyMode === 'quiz'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Hızlı Test</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studyMode === 'add'}
            onClick={() => {
              stopSpeech();
              setStudyMode('add');
              setAddFeedback(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              studyMode === 'add'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>Kelime Ekle &amp; Paketler</span>
          </button>
        </div>

        {/* Utility Controls for Flashcards */}
        {studyMode === 'flashcards' && vocabulary.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCardDirection((d) => (d === 'ar-to-tr' ? 'tr-to-ar' : 'ar-to-tr'));
                setIsFlipped(false);
                setShowHint(false);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              title="Kart yönünü değiştir"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>{cardDirection === 'ar-to-tr' ? 'Arapça → Türkçe' : 'Türkçe → Arapça'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoAudio((v) => !v)}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                autoAudio
                  ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {autoAudio ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>Oto-Ses</span>
            </button>
          </div>
        )}
      </div>

      {/* Toast Feedback Line */}
      {lastFeedback && (
        <div
          role="status"
          className="text-xs font-medium text-teal-800 dark:text-teal-300 flex items-center gap-2 px-1"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{lastFeedback}</span>
        </div>
      )}

      {/* Empty Kumbara State with Instant Starter Packs & Quick Add */}
      {vocabulary.length === 0 && studyMode !== 'add' ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="max-w-xl space-y-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Kelime Kumbaranızı Hemen Doldurun
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Okuduğunuz hikâye ve derslerdeki herhangi bir kelimeye dokunup kaydedebilir, kendi kelimenizi ekleyebilir veya aşağıdaki hazır başlangıç paketlerinden biriyle anında aralıklı tekrara başlayabilirsiniz.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {STARTER_VOCAB_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {pack.titleTr}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{pack.subtitleTr}</p>
                  <div
                    dir="rtl"
                    lang="ar"
                    className={`${fontClass} text-lg text-slate-700 dark:text-slate-300 pt-1 leading-relaxed`}
                  >
                    {pack.words
                      .slice(0, 5)
                      .map((w) => formatArabic(w.arabic))
                      .join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={addingPackId === pack.id}
                  onClick={() => handleAddStarterPack(pack.id, pack.words)}
                  className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {addingPackId === pack.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>{pack.words.length} Kelimeyi Ekle</span>
                </button>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setStudyMode('add')}
              className="min-h-[42px] inline-flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Veya kendi özel Arapça kelimenizi ekleyin</span>
            </button>
          </div>
        </section>
      ) : (
        /* Main Two-Zone Learning Workspace */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT / PRIMARY STAGE (7 cols) */}
          <section
            ref={studyStageRef}
            className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
          >
            {studyMode === 'flashcards' && (
              <>
                {/* Deck Scope Selector & Session Counter */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => startFlashcardSession('due')}
                      className={`min-h-[34px] px-3 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                        deckScope === 'due'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Tekrar ({dueCards.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => startFlashcardSession('hard')}
                      className={`min-h-[34px] px-3 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                        deckScope === 'hard'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Zorlanan ({hardCards.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => startFlashcardSession('all')}
                      className={`min-h-[34px] px-3 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                        deckScope === 'all'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Tümü ({vocabulary.length})
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {sessionCombo >= 2 && (
                      <span className="font-semibold text-teal-700 dark:text-teal-400">
                        {sessionCombo} seri
                      </span>
                    )}
                    {sessionInitialTotal > 0 && (
                      <span>
                        {sessionDoneCount} / {sessionInitialTotal} tamamlandı
                      </span>
                    )}
                  </div>
                </div>

                {/* Thin Session Progress Track */}
                {sessionInitialTotal > 0 && (
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
                      style={{ width: `${sessionProgressPct}%` }}
                    />
                  </div>
                )}

                {activeCard ? (
                  <>
                    {/* Interactive Flashcard Surface */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setIsFlipped((f) => !f)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setIsFlipped((f) => !f);
                        }
                      }}
                      className="min-h-[290px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35 p-6 sm:p-8 flex flex-col items-center justify-between text-center cursor-pointer select-none transition-colors hover:border-teal-600/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      {/* Top quiet metadata line */}
                      <div className="w-full flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {getPosLabelTr(activeCard.pos)} · {getCardMastery(activeCard).labelTr}
                        </span>
                        <span className="tabular-nums">
                          Tekrar: {activeCard.repetitions}
                        </span>
                      </div>

                      {/* Card Center Content */}
                      {!isFlipped ? (
                        <div className="my-6 space-y-4 w-full">
                          {cardDirection === 'ar-to-tr' ? (
                            <>
                              <div
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-5xl sm:text-6xl font-bold leading-snug ${getPosColorClasses(
                                  activeCard.pos,
                                  settings.showColorCoding
                                )}`}
                              >
                                {formatArabic(activeCard.arabic)}
                              </div>

                              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    speakArabic(activeCard.arabic, {
                                      speed: settings.playbackSpeed,
                                      mode: settings.ttsMode,
                                    });
                                  }}
                                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 cursor-pointer"
                                >
                                  <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                                  <span>Dinle</span>
                                </button>

                                {(activeCard.root && activeCard.root !== '-') ||
                                (activeCard.pattern && activeCard.pattern !== '-') ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowHint((h) => !h);
                                    }}
                                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500 cursor-pointer"
                                  >
                                    <HelpCircle className="w-4 h-4 text-slate-400" />
                                    <span>{showHint ? 'İpucunu Gizle' : 'Kök İpucu'}</span>
                                  </button>
                                ) : null}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                Arapça karşılığını hatırlayın
                              </div>
                              <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
                                {activeCard.meaningTr}
                              </div>
                              <div className="flex items-center justify-center pt-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowHint((h) => !h);
                                  }}
                                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500 cursor-pointer"
                                >
                                  <HelpCircle className="w-4 h-4 text-slate-400" />
                                  <span>{showHint ? 'İpucunu Gizle' : 'Kök & Okunuş İpucu'}</span>
                                </button>
                              </div>
                            </>
                          )}

                          {showHint && (
                            <div className="pt-2 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-center gap-3">
                              {activeCard.root && activeCard.root !== '-' && (
                                <span>
                                  Kök:{' '}
                                  <strong dir="rtl" className={`${fontClass} text-base`}>
                                    {activeCard.root}
                                  </strong>
                                </span>
                              )}
                              {activeCard.pattern && activeCard.pattern !== '-' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    Vezin:{' '}
                                    <strong dir="rtl" className={`${fontClass} text-base`}>
                                      {activeCard.pattern}
                                    </strong>
                                  </span>
                                </>
                              )}
                              {cardDirection === 'tr-to-ar' && activeCard.phonetic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    İlk harf:{' '}
                                    <strong>{activeCard.phonetic.slice(0, 2)}...</strong>
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Back Side (Full Answer + Example + Sarf Inspector Bridge) */
                        <div className="my-4 space-y-3.5 w-full">
                          <div
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-4xl font-bold ${getPosColorClasses(
                              activeCard.pos,
                              settings.showColorCoding
                            )}`}
                          >
                            {formatArabic(activeCard.arabic)}
                          </div>

                          <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                            {activeCard.meaningTr}
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                            {activeCard.phonetic && (
                              <span>
                                Okunuş: <strong>{activeCard.phonetic}</strong>
                              </span>
                            )}
                            {activeCard.root && activeCard.root !== '-' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Kök:{' '}
                                  <strong dir="rtl" className={`${fontClass} text-base`}>
                                    {activeCard.root}
                                  </strong>
                                </span>
                              </>
                            )}
                            {activeCard.pattern && activeCard.pattern !== '-' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Vezin:{' '}
                                  <strong dir="rtl" className={`${fontClass} text-base`}>
                                    {activeCard.pattern}
                                  </strong>
                                </span>
                              </>
                            )}
                          </div>

                          {activeCard.exampleSentence && (
                            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700 flex items-center justify-center gap-2">
                              <p
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-xl text-slate-700 dark:text-slate-200 leading-relaxed`}
                              >
                                {formatArabic(activeCard.exampleSentence)}
                              </p>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  speakArabic(activeCard.exampleSentence, {
                                    speed: settings.playbackSpeed,
                                    mode: settings.ttsMode,
                                  });
                                }}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer shrink-0"
                                aria-label="Örnek cümleyi dinle"
                              >
                                <Volume2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                speakArabic(activeCard.arabic, {
                                  speed: settings.playbackSpeed,
                                  mode: settings.ttsMode,
                                });
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                              <span>Dinle</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onInspectToken(
                                  buildTokenFromCard(activeCard),
                                  activeCard.exampleSentence || activeCard.arabic
                                );
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-teal-800 dark:text-teal-300 hover:border-teal-500 cursor-pointer"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>Sarf &amp; Çekim İncele</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Bottom quiet prompt */}
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        {isFlipped
                          ? 'Aşağıdan hatırlama düzeyinizi seçin (Kısayol: 1 · 2 · 3)'
                          : 'Cevabı görmek için karta dokunun veya Boşluk tuşuna basın'}
                      </div>
                    </div>

                    {/* Action Area: Show Answer first, or SM-2 Ratings once flipped */}
                    {!isFlipped ? (
                      <button
                        type="button"
                        onClick={() => setIsFlipped(true)}
                        className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Cevabı Göster</span>
                      </button>
                    ) : (
                      <div className="grid grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleRateCard(1)}
                          className="min-h-[54px] flex flex-col items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition-colors cursor-pointer px-2"
                        >
                          <span className="text-xs font-bold">Zor</span>
                          <span className="text-[11px] opacity-80 tabular-nums">
                            {previewSM2IntervalLabel(activeCard, 1)} · Tekrar sor
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRateCard(3)}
                          className="min-h-[54px] flex flex-col items-center justify-center rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors cursor-pointer px-2"
                        >
                          <span className="text-xs font-bold">Hatırladım</span>
                          <span className="text-[11px] opacity-80 tabular-nums">
                            {previewSM2IntervalLabel(activeCard, 3)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRateCard(5)}
                          className="min-h-[54px] flex flex-col items-center justify-center rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer px-2"
                        >
                          <span className="text-xs font-bold">Kolay</span>
                          <span className="text-[11px] opacity-80 tabular-nums">
                            {previewSM2IntervalLabel(activeCard, 5)}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  /* Session Completed or Empty Scope State */
                  <div className="py-8 px-4 text-center space-y-5">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {sessionFinished
                          ? 'Tekrar Oturumunu Tamamladınız!'
                          : deckScope === 'hard'
                            ? 'Zorlanan Kelime Bulunmuyor'
                            : 'Şu An Tekrar Bekleyen Kelime Yok'}
                      </h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                        {sessionFinished
                          ? `${sessionRememberedCount} kelimeyi pekiştirdiniz${bestCombo >= 2 ? ` · En iyi seri: ${bestCombo}` : ''}. Aralıklı tekrar motoru yeni tarihleri planladı.`
                          : 'Zamanı gelen kelimeler burada otomatik sıralanır. İsterseniz tüm kartlarla serbest pratik yapabilir veya hızlı teste geçebilirsiniz.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => startFlashcardSession('all')}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 text-white px-4 text-xs font-semibold hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Tüm Kartlarla Pratik Yap</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startQuizRound('ar-to-tr')}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Award className="w-4 h-4" />
                        <span>Hızlı Teste Geç</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* QUIZ MODE */}
            {studyMode === 'quiz' && (
              <div className="space-y-5">
                {/* Quiz Variant Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => startQuizRound('ar-to-tr')}
                      className={`min-h-[34px] px-3 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                        quizVariant === 'ar-to-tr'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Anlamı Bul
                    </button>
                    <button
                      type="button"
                      onClick={() => startQuizRound('tr-to-ar')}
                      className={`min-h-[34px] px-3 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                        quizVariant === 'tr-to-ar'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Arapçasını Bul
                    </button>
                    <button
                      type="button"
                      onClick={() => startQuizRound('audio')}
                      className={`min-h-[34px] inline-flex items-center gap-1 px-3 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                        quizVariant === 'audio'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Headphones className="w-3.5 h-3.5" />
                      <span>Dinle &amp; Bil</span>
                    </button>
                  </div>

                  {quizQuestions.length > 0 && !quizCompleted && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Soru {quizIndex + 1} / {quizQuestions.length} · Doğru: {quizScore}
                    </div>
                  )}
                </div>

                {quizCompleted ? (
                  <div className="py-8 text-center space-y-5">
                    <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
                      <Award className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        Test Tamamlandı: {quizScore} / {quizQuestions.length}
                      </h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {quizMissedIds.length === 0
                          ? 'Tüm soruları hatasız bildiniz! Tekrar aralıkları güncellendi.'
                          : `${quizMissedIds.length} kelime tekrar önceliğine alındı. Hemen pekiştirebilirsiniz.`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      {quizMissedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => startQuizRound(quizVariant, quizMissedIds)}
                          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-amber-600 text-white px-4 text-xs font-semibold hover:bg-amber-700 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Yanlışları Tekrarla ({quizMissedIds.length})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startQuizRound(quizVariant)}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 text-white px-4 text-xs font-semibold hover:bg-teal-800 dark:bg-teal-600 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Yeni Test Başlat</span>
                      </button>
                    </div>
                  </div>
                ) : currentQuizQuestion ? (
                  <>
                    {/* Quiz Prompt Card */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35 p-6 text-center space-y-3">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {quizVariant === 'audio'
                          ? 'Kelimeyi dinleyin ve doğru Türkçe anlamı seçin'
                          : quizVariant === 'tr-to-ar'
                            ? 'Bu anlamın Arapça karşılığını seçin'
                            : 'Bu Arapça kelimenin doğru anlamını seçin'}
                      </div>

                      {quizVariant === 'audio' ? (
                        <div className="py-3 flex flex-col items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              speakArabic(currentQuizQuestion.card.arabic, {
                                speed: settings.playbackSpeed,
                                mode: settings.ttsMode,
                              })
                            }
                            className="min-h-[56px] px-6 rounded-2xl bg-teal-700 text-white inline-flex items-center gap-2.5 text-sm font-semibold hover:bg-teal-800 dark:bg-teal-600 cursor-pointer"
                          >
                            <Volume2 className="w-5 h-5" />
                            <span>Tekrar Dinle</span>
                          </button>
                          {selectedOptionId && (
                            <div
                              dir="rtl"
                              lang="ar"
                              className={`${fontClass} text-4xl font-bold text-slate-900 dark:text-slate-100`}
                            >
                              {formatArabic(currentQuizQuestion.card.arabic)}
                            </div>
                          )}
                        </div>
                      ) : quizVariant === 'tr-to-ar' ? (
                        <div className="py-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
                          {currentQuizQuestion.card.meaningTr}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2">
                          <div
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-5xl font-bold ${getPosColorClasses(
                              currentQuizQuestion.card.pos,
                              settings.showColorCoding
                            )}`}
                          >
                            {formatArabic(currentQuizQuestion.card.arabic)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              speakArabic(currentQuizQuestion.card.arabic, {
                                speed: settings.playbackSpeed,
                                mode: settings.ttsMode,
                              })
                            }
                            className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Telaffuzu Dinle</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 4 Answer Options */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {currentQuizQuestion.options.map((opt) => {
                        const isPicked = selectedOptionId === opt.id;
                        const revealed = selectedOptionId !== null;
                        let style =
                          'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-teal-500 text-slate-800 dark:text-slate-100';

                        if (revealed) {
                          if (opt.isCorrect) {
                            style =
                              'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200';
                          } else if (isPicked && !opt.isCorrect) {
                            style =
                              'border-rose-500 bg-rose-50/80 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200';
                          } else {
                            style =
                              'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-55 text-slate-600 dark:text-slate-400';
                          }
                        }

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={revealed}
                            onClick={() => handleSelectQuizOption(opt.id, opt.isCorrect)}
                            className={`min-h-[60px] rounded-xl border px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default ${style}`}
                          >
                            <div className="min-w-0 flex-1">
                              {opt.isArabic ? (
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    dir="rtl"
                                    lang="ar"
                                    className={`${fontClass} text-3xl font-bold leading-snug`}
                                  >
                                    {formatArabic(opt.label)}
                                  </span>
                                  {revealed && opt.sublabel && (
                                    <span className="text-xs opacity-75">{opt.sublabel}</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-sm font-semibold">{opt.label}</span>
                              )}
                            </div>

                            {revealed && opt.isCorrect && (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                            {revealed && isPicked && !opt.isCorrect && (
                              <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Quiz Feedback & Next Button */}
                    {selectedOptionId && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                          <div>
                            <strong>{currentQuizQuestion.card.meaningTr}</strong>
                            {currentQuizQuestion.card.root !== '-' && (
                              <>
                                {' · '}Kök: {currentQuizQuestion.card.root}
                              </>
                            )}
                            {currentQuizQuestion.card.pattern !== '-' && (
                              <>
                                {' · '}Vezin: {currentQuizQuestion.card.pattern}
                              </>
                            )}
                          </div>
                          {currentQuizQuestion.card.exampleSentence && (
                            <div dir="rtl" className={`${fontClass} text-base text-slate-500 dark:text-slate-400`}>
                              {formatArabic(currentQuizQuestion.card.exampleSentence)}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleNextQuizQuestion}
                          className="min-h-[44px] px-5 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 dark:bg-teal-600 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {quizIndex + 1 >= quizQuestions.length ? 'Sonucu Gör' : 'Sonraki Soru'}
                        </button>
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            )}

            {/* QUICK ADD & STARTER PACKS MODE */}
            {studyMode === 'add' && (
              <div className="space-y-6">
                <form onSubmit={handleSubmitQuickAdd} className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      Hızlı Kelime Ekle
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Arapça kelimeyi yazıp “Otomatik Çözümle” ile kök, vezin ve anlamı anında doldurabilirsiniz.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-7 space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Arapça Kelime
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        lang="ar"
                        value={newArabic}
                        onChange={(e) => setNewArabic(e.target.value)}
                        placeholder="Örn: كَتَبَ veya مَدْرَسَة"
                        className={`w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 ${fontClass} text-2xl text-slate-900 dark:text-slate-100`}
                      />
                    </div>
                    <div className="sm:col-span-5 flex items-end">
                      <button
                        type="button"
                        disabled={isAnalyzingWord || !newArabic.trim()}
                        onClick={handleAutoAnalyzeNewWord}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-600/40 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 text-xs font-semibold hover:bg-teal-100 dark:hover:bg-teal-950/60 disabled:opacity-45 cursor-pointer"
                      >
                        {isAnalyzingWord ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        <span>Otomatik Çözümle</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Türkçe Anlamı
                      </label>
                      <input
                        type="text"
                        value={newMeaning}
                        onChange={(e) => setNewMeaning(e.target.value)}
                        placeholder="Örn: yazdı / okul"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Okunuş (Latin)
                      </label>
                      <input
                        type="text"
                        value={newPhonetic}
                        onChange={(e) => setNewPhonetic(e.target.value)}
                        placeholder="Örn: ketebe"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Kök
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        value={newRoot}
                        onChange={(e) => setNewRoot(e.target.value)}
                        placeholder="ك - ت - ب"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Vezin
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        value={newPattern}
                        onChange={(e) => setNewPattern(e.target.value)}
                        placeholder="فَعَلَ"
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Tür
                      </label>
                      <select
                        value={newPos}
                        onChange={(e) => setNewPos(e.target.value as PartOfSpeech)}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value="isim">İsim</option>
                        <option value="fiil">Fiil</option>
                        <option value="harf">Harf / Edat</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Örnek Cümle (İsteğe Bağlı)
                    </label>
                    <input
                      type="text"
                      dir="rtl"
                      lang="ar"
                      value={newExample}
                      onChange={(e) => setNewExample(e.target.value)}
                      placeholder="Örn: كَتَبَ الطَّالِبُ الدَّرْسَ."
                      className={`w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 ${fontClass} text-xl text-slate-900 dark:text-slate-100`}
                    />
                  </div>

                  {addFeedback && (
                    <p
                      className={`text-xs font-medium ${
                        addFeedback.type === 'ok'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {addFeedback.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Kumbaraya Kaydet</span>
                  </button>
                </form>

                {/* Starter Packs Section */}
                <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Hazır Başlangıç Paketleri
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tek dokunuşla harekeli, kök ve örnek cümleli temel kelimeleri kumbaranıza ekleyin.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {STARTER_VOCAB_PACKS.map((pack) => {
                      const alreadyInCount = pack.words.filter((w) =>
                        vocabById.has(normalizeArabicWordId(w.arabic))
                      ).length;
                      const allAdded = alreadyInCount === pack.words.length;
                      return (
                        <div
                          key={pack.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {pack.titleTr}{' '}
                              <span className="text-xs font-normal text-slate-400 tabular-nums">
                                ({alreadyInCount}/{pack.words.length})
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {pack.subtitleTr}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={allAdded || addingPackId === pack.id}
                            onClick={() => handleAddStarterPack(pack.id, pack.words)}
                            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {allAdded
                              ? 'Tümü Eklendi'
                              : addingPackId === pack.id
                                ? 'Ekleniyor...'
                                : `+${pack.words.length - alreadyInCount} Kelime Ekle`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* RIGHT ZONE: Smart Word Bank List (5 cols) */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                Kayıtlı Kelimeler ({filteredList.length})
              </h2>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ListSort)}
                aria-label="Sıralama"
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs text-slate-700 dark:text-slate-300"
              >
                <option value="priority">Tekrar Önceliği</option>
                <option value="hardest">En Zorlananlar</option>
                <option value="alpha">Anlama Göre (A-Z)</option>
              </select>
            </div>

            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Kelime, kök, okunuş veya anlam ara..."
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />

            {/* Compact Interactive Filter Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['all', 'Tümü'],
                    ['due', 'Tekrar'],
                    ['hard', 'Zor'],
                    ['mastered', 'Pekişen'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`min-h-[32px] px-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      statusFilter === key
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                {(
                  [
                    ['all', 'Tür'],
                    ['fiil', 'Fiil'],
                    ['isim', 'İsim'],
                    ['harf', 'Harf'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPosFilter(key)}
                    className={`min-h-[30px] px-2 rounded-lg font-medium transition-colors cursor-pointer ${
                      posFilter === key
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Word Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[480px] overflow-y-auto pr-0.5">
              {filteredList.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Bu filtreye uyan kayıtlı kelime bulunamadı.
                </div>
              ) : (
                filteredList.map((item) => {
                  const mastery = getCardMastery(item);
                  const isDue = item.nextReviewAt <= nowTick;
                  const isActiveInStage =
                    studyMode === 'flashcards' && activeCard?.id === item.id;
                  const isEditing = editingId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`py-3 space-y-2 transition-colors ${
                        isActiveInStage ? 'bg-teal-50/50 dark:bg-teal-950/20 -mx-2 px-2 rounded-xl' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            stopSpeech();
                            setStudyMode('flashcards');
                            startFlashcardSession('all', item.id);
                            scrollToElement(studyStageRef.current);
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate">
                              {item.meaningTr}
                            </span>
                            {item.phonetic && (
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                {item.phonetic}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {item.root !== '-' && <span>Kök: {item.root}</span>}
                            {item.root !== '-' && <span aria-hidden="true">·</span>}
                            <span
                              className={
                                mastery.level === 'mastered'
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : mastery.isHard
                                    ? 'text-rose-700 dark:text-rose-400 font-medium'
                                    : isDue
                                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                                      : ''
                              }
                            >
                              {mastery.labelTr}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatNextReviewTr(item.nextReviewAt, nowTick)}
                            </span>
                          </div>

                          {/* 3-segment mastery bar */}
                          <div className="mt-1.5 flex items-center gap-1 w-20" aria-hidden="true">
                            {[1, 2, 3].map((seg) => (
                              <span
                                key={seg}
                                className={`h-1 flex-1 rounded-full ${
                                  mastery.segmentsFilled >= seg
                                    ? mastery.level === 'mastered'
                                      ? 'bg-emerald-500'
                                      : mastery.isHard
                                        ? 'bg-rose-400'
                                        : 'bg-teal-600'
                                    : 'bg-slate-200 dark:bg-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <span
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-2xl font-bold mr-1.5 ${getPosColorClasses(
                              item.pos,
                              settings.showColorCoding
                            )}`}
                          >
                            {formatArabic(item.arabic)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              speakArabic(item.arabic, {
                                speed: settings.playbackSpeed,
                                mode: settings.ttsMode,
                              })
                            }
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            aria-label="Kelimeyi dinle"
                            title="Dinle"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onInspectToken(
                                buildTokenFromCard(item),
                                item.exampleSentence || item.arabic
                              )
                            }
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer"
                            aria-label="Sarf ve çekim incele"
                            title="Sarf & Çekim İncele"
                          >
                            <BookOpen className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingId(null);
                              } else {
                                setEditingId(item.id);
                                setEditMeaning(item.meaningTr);
                                setEditExample(item.exampleSentence || '');
                              }
                            }}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            aria-label="Anlamı veya örneği düzenle"
                            title="Düzenle"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCard(item.id)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            aria-label="Kumbaradan çıkar"
                            title="Sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Inline Edit Panel */}
                      {isEditing && (
                        <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-slate-800">
                          <input
                            type="text"
                            value={editMeaning}
                            onChange={(e) => setEditMeaning(e.target.value)}
                            placeholder="Türkçe anlam"
                            className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            dir="rtl"
                            lang="ar"
                            value={editExample}
                            onChange={(e) => setEditExample(e.target.value)}
                            placeholder="Örnek Arapça cümle"
                            className={`w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 ${fontClass} text-lg text-slate-900 dark:text-slate-100`}
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="min-h-[34px] px-3 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Vazgeç</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!editMeaning.trim()) return;
                                await onUpdateCardDetails(item.id, {
                                  meaningTr: editMeaning.trim(),
                                  exampleSentence: editExample.trim(),
                                });
                                setEditingId(null);
                                flashToast('Kelime notu güncellendi.');
                              }}
                              className="min-h-[34px] px-3 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Kaydet</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
