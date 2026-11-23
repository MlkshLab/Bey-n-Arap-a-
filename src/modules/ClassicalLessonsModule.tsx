import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GraduationCap,
  Layers,
  List,
  Loader2,
  MessageSquarePlus,
  ScrollText,
  Send,
  Sparkles,
  Table2,
  Volume2,
} from 'lucide-react';
import type {
  AppSettings,
  ArabicToken,
  ClassicalBook,
  ClassicalBookId,
  ClassicalLesson,
  ClassicalSentenceExample,
  ClassicalTrack,
  Emsile24Entry,
} from '../types/arabic';
import { CLASSICAL_LESSONS } from '../data/classicalLessonsData';
import { CLASSICAL_BOOKS } from '../data/classicalBooksData';
import { EMSILE_24_PRESETS, EMSILE_MUTTARIDE_14 } from '../data/emsile24Data';
import { ArabicTokenView } from '../components/ArabicTokenView';
import { ReaderToolbar } from '../components/ReaderToolbar';
import {
  askClassicalHoca,
  generateClassicalDrill,
  type HocaDeepResponse,
} from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, stopSpeech } from '../services/speechService';
import { stripHarakat } from '../utils/arabicText';
import { scrollToElement, scrollToElementId } from '../utils/scrollNavigation';

export type ClassicalSubView = 'books' | 'emsile24' | 'lessons';

interface ClassicalLessonsModuleProps {
  settings: AppSettings;
  completedIds: Set<string>;
  progressScores: Record<string, number>;
  subView: ClassicalSubView;
  activeBookId: ClassicalBookId;
  activeLessonId: string;
  trackFilter: 'all' | ClassicalTrack;
  selectedTokenId: string | null;
  onChangeSubView: (view: ClassicalSubView) => void;
  onChangeActiveBookId: (bookId: ClassicalBookId) => void;
  onChangeActiveLessonId: (lessonId: string) => void;
  onChangeTrackFilter: (track: 'all' | ClassicalTrack) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
  onCompleteLesson: (lessonId: string, score: number) => Promise<void> | void;
}

const TRACK_LABELS: Record<'all' | ClassicalTrack, string> = {
  all: 'Tüm Dersler',
  sarf: 'Sarf (Emsile & Binâ)',
  nahiv: 'Nahiv (Avâmil & İ‘râb)',
  belagat: 'Klasik Metin & Belâgat',
};

const TRACK_SHORT: Record<ClassicalTrack, string> = {
  sarf: 'Sarf',
  nahiv: 'Nahiv',
  belagat: 'Klasik Metin',
};

const HOCA_QUICK_PROMPTS = [
  'Bu ibarenin kelime kelime kırık manasını ve terkîbini detaylıca açıkla',
  'Bu kaideye Kur’ân-ı Kerîm ve klasik Arapçadan 3 açık örnek ver',
  'Talebelerin bu fasılda en çok karıştırdığı incelikleri ve püf noktalarını anlat',
];

export const ClassicalLessonsModule: React.FC<ClassicalLessonsModuleProps> = ({
  settings,
  completedIds,
  progressScores,
  subView,
  activeBookId,
  activeLessonId,
  trackFilter,
  selectedTokenId,
  onChangeSubView,
  onChangeActiveBookId,
  onChangeActiveLessonId,
  onChangeTrackFilter,
  onUpdateSettings,
  onSelectToken,
  onCompleteLesson,
}) => {
  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  const formatAr = (txt: string) => (settings.showHarakat ? txt : stripHarakat(txt));

  // ---------------- Audio Helper ----------------
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  const handlePlayArabic = async (text: string, key = 'generic') => {
    setSpeakingKey(key);
    try {
      await speakArabic(text, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } finally {
      setSpeakingKey((prev) => (prev === key ? null : prev));
    }
  };

  // ---------------- Navigation Refs ----------------
  const bookReaderRef = useRef<HTMLElement | null>(null);
  const bookFihristRef = useRef<HTMLDivElement | null>(null);
  const bookLinesRef = useRef<HTMLDivElement | null>(null);
  const lessonSidebarRef = useRef<HTMLElement | null>(null);
  const lessonStageRef = useRef<HTMLElement | null>(null);

  // ---------------- 1. Klasik Kitaplar State ----------------
  const activeBook: ClassicalBook = useMemo(
    () => CLASSICAL_BOOKS.find((b) => b.id === activeBookId) || CLASSICAL_BOOKS[0],
    [activeBookId]
  );

  const [showInlineGloss, setShowInlineGloss] = useState(true);
  const [showIrabNotes, setShowIrabNotes] = useState(true);
  const [focusLineIndex, setFocusLineIndex] = useState<number | null>(null);

  const handleSelectSubView = (view: ClassicalSubView) => {
    stopSpeech();
    setSpeakingKey(null);
    onChangeSubView(view);
  };

  const handleSelectBook = (bookId: ClassicalBookId) => {
    stopSpeech();
    setSpeakingKey(null);
    onChangeActiveBookId(bookId);
    setFocusLineIndex(null);
    scrollToElement(bookReaderRef.current);
  };

  const handleSelectBookLine = (idx: number | null) => {
    stopSpeech();
    setSpeakingKey(null);
    setFocusLineIndex(idx);
    scrollToElement(bookLinesRef.current);
  };

  const handleSelectLesson = (lessonId: string, syncTrack = false) => {
    stopSpeech();
    setSpeakingKey(null);
    if (syncTrack && trackFilter !== 'all') {
      const target = CLASSICAL_LESSONS.find((l) => l.id === lessonId);
      if (target && target.track !== trackFilter) {
        onChangeTrackFilter('all');
      }
    }
    onChangeActiveLessonId(lessonId);
    scrollToElement(lessonStageRef.current);
  };

  // Interactive AI Muderris Q&A state per line
  const [hocaResponses, setHocaResponses] = useState<Record<string, HocaDeepResponse>>(
    () => loadLocalJson('beyan_classical_hoca_qa', {})
  );
  const [askingLineId, setAskingLineId] = useState<string | null>(null);
  const [openAskPanelLineId, setOpenAskPanelLineId] = useState<string | null>(null);
  const [customQuestions, setCustomQuestions] = useState<Record<string, string>>({});
  const [hocaError, setHocaError] = useState<Record<string, string>>({});

  useEffect(() => {
    setFocusLineIndex(null);
  }, [activeBook.id]);

  useEffect(() => {
    saveLocalJson('beyan_classical_hoca_qa', hocaResponses);
  }, [hocaResponses]);

  const totalBookLines = useMemo(
    () => CLASSICAL_BOOKS.reduce((sum, b) => sum + b.lines.length, 0),
    []
  );
  const completedBookLines = useMemo(
    () =>
      CLASSICAL_BOOKS.reduce(
        (sum, b) => sum + b.lines.filter((l) => completedIds.has(l.id)).length,
        0
      ),
    [completedIds]
  );
  const booksProgressPct = Math.round(
    (completedBookLines / Math.max(1, totalBookLines)) * 100
  );

  const displayedBookLines =
    focusLineIndex === null
      ? activeBook.lines
      : activeBook.lines.slice(focusLineIndex, focusLineIndex + 1);

  const handleAskHocaForLine = async (
    lineId: string,
    sectionTitle: string,
    arabicMatn: string,
    questionText: string
  ) => {
    const q = questionText.trim();
    if (!q) return;
    setAskingLineId(lineId);
    setHocaError((prev) => ({ ...prev, [lineId]: '' }));
    try {
      const resp = await askClassicalHoca(
        activeBook.titleTr,
        sectionTitle,
        arabicMatn,
        q
      );
      setHocaResponses((prev) => ({ ...prev, [lineId]: resp }));
      setOpenAskPanelLineId(lineId);
    } catch (err) {
      setHocaError((prev) => ({
        ...prev,
        [lineId]:
          err instanceof Error
            ? err.message
            : 'Müderris yanıtı alınırken bir hata oluştu.',
      }));
    } finally {
      setAskingLineId(null);
    }
  };

  // ---------------- 2. 24 Emsile State ----------------
  const [emsileMode, setEmsileMode] = useState<'muhtelife' | 'muttaride'>('muhtelife');
  const [activePresetId, setActivePresetId] = useState<string>(EMSILE_24_PRESETS[0].id);

  const activePreset = useMemo(
    () => EMSILE_24_PRESETS.find((p) => p.id === activePresetId) || EMSILE_24_PRESETS[0],
    [activePresetId]
  );

  const handleInspectEmsileEntry = (entry: Emsile24Entry) => {
    const token: ArabicToken = {
      id: `emsile24-${activePreset.id}-${entry.order}`,
      surface: entry.arabic,
      stem: entry.arabic,
      pos: entry.pos,
      phonetic: entry.phonetic,
      root: entry.root,
      pattern: entry.pattern,
      siga: entry.sigaNameTr,
      meaningTr: entry.meaningTr,
      grammarNote: entry.ruleSummaryTr,
    };
    onSelectToken(token, `${entry.arabic} (${entry.sigaNameTr})`);
  };

  // ---------------- 3. 9 Konu Dersleri State ----------------
  const filteredLessons = useMemo(
    () =>
      trackFilter === 'all'
        ? CLASSICAL_LESSONS
        : CLASSICAL_LESSONS.filter((l) => l.track === trackFilter),
    [trackFilter]
  );

  const activeLesson: ClassicalLesson = useMemo(
    () =>
      filteredLessons.find((l) => l.id === activeLessonId) ||
      CLASSICAL_LESSONS.find((l) => l.id === activeLessonId) ||
      filteredLessons[0] ||
      CLASSICAL_LESSONS[0],
    [filteredLessons, activeLessonId]
  );

  const [showTranslations, setShowTranslations] = useState(true);
  const [expandedIrabIds, setExpandedIrabIds] = useState<Record<string, boolean>>({});
  const [activeAmelIdx, setActiveAmelIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const [extraDrillsMap, setExtraDrillsMap] = useState<
    Record<string, ClassicalSentenceExample[]>
  >(() => loadLocalJson('beyan_classical_extra_drills', {}));
  const [isGeneratingDrill, setIsGeneratingDrill] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);

  useEffect(() => {
    setActiveAmelIdx(0);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setDrillError(null);
  }, [activeLesson.id]);

  useEffect(() => {
    saveLocalJson('beyan_classical_extra_drills', extraDrillsMap);
  }, [extraDrillsMap]);

  const completedLessonsCount = useMemo(
    () => CLASSICAL_LESSONS.filter((l) => completedIds.has(l.id)).length,
    [completedIds]
  );
  const lessonsProgressPct = Math.round(
    (completedLessonsCount / CLASSICAL_LESSONS.length) * 100
  );

  const nextIncompleteLesson = useMemo(
    () => CLASSICAL_LESSONS.find((l) => !completedIds.has(l.id)) || null,
    [completedIds]
  );

  const toggleIrab = (exId: string) => {
    setExpandedIrabIds((prev) => ({ ...prev, [exId]: !prev[exId] }));
  };

  const handleGenerateExtraDrill = async () => {
    setIsGeneratingDrill(true);
    setDrillError(null);
    try {
      const currentList = extraDrillsMap[activeLesson.id] || [];
      const drill = await generateClassicalDrill(
        activeLesson.id,
        activeLesson.titleTr,
        activeLesson.bookRef,
        currentList.length
      );
      if (drill && drill.arabic) {
        setExtraDrillsMap((prev) => ({
          ...prev,
          [activeLesson.id]: [drill, ...(prev[activeLesson.id] || [])],
        }));
        setExpandedIrabIds((prev) => ({ ...prev, [drill.id]: true }));
      }
    } catch (err) {
      setDrillError(
        err instanceof Error ? err.message : 'Ek klasik örnek üretilemedi.'
      );
    } finally {
      setIsGeneratingDrill(false);
    }
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (quizSubmitted) return;
    setQuizAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const handleSubmitQuiz = async () => {
    setQuizSubmitted(true);
    const total = activeLesson.quiz.length;
    const correct = activeLesson.quiz.reduce(
      (acc, q) => (quizAnswers[q.id] === q.correctIndex ? acc + 1 : acc),
      0
    );
    const score = Math.round((correct / Math.max(1, total)) * 100);
    if (correct >= 2) {
      await onCompleteLesson(activeLesson.id, score);
    }
  };

  const handleRetryQuiz = () => {
    setQuizAnswers({});
    setQuizSubmitted(false);
  };

  const currentLessonExamples = useMemo(
    () => [...activeLesson.examples, ...(extraDrillsMap[activeLesson.id] || [])],
    [activeLesson, extraDrillsMap]
  );

  const activeIndexInAll = CLASSICAL_LESSONS.findIndex((l) => l.id === activeLesson.id);
  const prevLesson =
    activeIndexInAll > 0 ? CLASSICAL_LESSONS[activeIndexInAll - 1] : null;
  const nextLesson =
    activeIndexInAll >= 0 && activeIndexInAll < CLASSICAL_LESSONS.length - 1
      ? CLASSICAL_LESSONS[activeIndexInAll + 1]
      : null;

  const isLessonCompleted = completedIds.has(activeLesson.id);
  const lessonScore = progressScores[activeLesson.id];

  const quizAnsweredAll = activeLesson.quiz.every(
    (q) => typeof quizAnswers[q.id] === 'number'
  );
  const quizCorrectCount = activeLesson.quiz.reduce(
    (acc, q) => (quizAnswers[q.id] === q.correctIndex ? acc + 1 : acc),
    0
  );
  const quizScorePct = Math.round(
    (quizCorrectCount / Math.max(1, activeLesson.quiz.length)) * 100
  );

  const activeAmel =
    activeLesson.amelSimulator?.variants[activeAmelIdx] ||
    activeLesson.amelSimulator?.variants[0] ||
    null;

  return (
    <div className="space-y-6">
      {/* Top Studio Header + 3-Way Sub-View Navigation */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Klasik Arapça Medrese Külliyatı
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              Emsile (24 Kalıp &amp; 14 Muttaride), Binâü’l-Ef‘âl (35 Bâb &amp; Aksâm-ı Seb‘a), el-Maksûd (İştikâk, İdğâm &amp; İ‘lâl), el-Avâmil (100 Kural), Tasrîfü’l-İzzî ve Tedrîcü’l-Edânî asıl Arapça metinleri, kelime kelime lügat, terkîb cetvelleri ve satır satır Müderris şerhiyle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
            <span>
              Külliyat: <strong className="text-teal-700 dark:text-teal-400">{completedBookLines}/{totalBookLines}</strong> fasıl
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Dersler: <strong className="text-teal-700 dark:text-teal-400">{completedLessonsCount}/{CLASSICAL_LESSONS.length}</strong> ders
            </span>
          </div>
        </div>

        {/* 3 Sub-Module Switcher */}
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800"
          role="tablist"
          aria-label="Klasik Arapça Alt Bölümleri"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'books'}
            onClick={() => handleSelectSubView('books')}
            className={`min-h-[54px] rounded-xl border px-4 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
              subView === 'books'
                ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">
                  Klasik Kitaplar (6 Tam Eser)
                </div>
                <div
                  className={`text-[11px] truncate ${
                    subView === 'books'
                      ? 'text-teal-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {totalBookLines} fasıl · Asıl metin + Terkîb + Hoca şerhi
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold tabular-nums shrink-0">
              %{booksProgressPct}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'emsile24'}
            onClick={() => handleSelectSubView('emsile24')}
            className={`min-h-[54px] rounded-xl border px-4 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
              subView === 'emsile24'
                ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Layers className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">
                  24 Kalıp (Tam Emsile Cetveli)
                </div>
                <div
                  className={`text-[11px] truncate ${
                    subView === 'emsile24'
                      ? 'text-teal-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Muhtelife (24) &amp; Muttaride (14)
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold tabular-nums shrink-0">
              24
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'lessons'}
            onClick={() => handleSelectSubView('lessons')}
            className={`min-h-[54px] rounded-xl border px-4 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
              subView === 'lessons'
                ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <GraduationCap className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">
                  Konu Dersleri &amp; İmtihan
                </div>
                <div
                  className={`text-[11px] truncate ${
                    subView === 'lessons'
                      ? 'text-teal-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  9 ders + Amel simülatörü
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold tabular-nums shrink-0">
              %{lessonsProgressPct}
            </span>
          </button>
        </div>
      </section>

      {/* =================================================================== */}
      {/* VIEW 1: KLASİK KİTAPLAR (6 ESER + TAM FASILLAR + HOCA ŞERHİ)        */}
      {/* =================================================================== */}
      {subView === 'books' && (
        <div className="space-y-6">
          {/* 6 Classical Books Shelf */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Klasik Medrese Külliyatı (6 Temel Eser — Bütün Bâb ve Fasıllarıyla)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bir eser seçin; asıl Arapça ibaredeki her kelimeye dokunarak manasını açın, terkîb ve cetvelleri inceleyin, sağda hocanın satır satır şerhini okuyun veya hocaya soru sorun.
                </p>
              </div>
              <div className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                Toplam İlerleme: {completedBookLines} / {totalBookLines} Fasıl Okundu
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {CLASSICAL_BOOKS.map((book) => {
                const isSelected = book.id === activeBook.id;
                const readLines = book.lines.filter((l) => completedIds.has(l.id)).length;
                const pct = Math.round((readLines / book.lines.length) * 100);
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => handleSelectBook(book.id)}
                    className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400 truncate">
                          {book.order}. Eser · {book.disciplineTr}
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                          {book.titleTr}
                        </div>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                        {readLines}/{book.lines.length} fasıl
                      </span>
                    </div>

                    <div
                      dir="rtl"
                      lang="ar"
                      className={`${fontClass} text-lg text-slate-800 dark:text-slate-200 truncate`}
                    >
                      {formatAr(book.titleAr)}
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Active Book Banner, Chapter Fihrist & Reader Controls */}
          <section
            ref={bookReaderRef}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-teal-700 dark:text-teal-400">
                    {activeBook.disciplineTr}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeBook.authorTr}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-medium">
                    {activeBook.lines.length} Bâb/Fasıl
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {activeBook.titleTr}
                </h2>
                <p
                  dir="rtl"
                  lang="ar"
                  className={`${fontClass} text-2xl sm:text-3xl text-teal-800 dark:text-teal-300`}
                >
                  {formatAr(activeBook.titleAr)}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
                  {activeBook.summaryTr}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowInlineGloss((s) => !s)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    showInlineGloss
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {showInlineGloss ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <span>Kırık Mana Kartları</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowIrabNotes((s) => !s)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    showIrabNotes
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Terkîb &amp; Cetveller</span>
                </button>
              </div>
            </div>

            {/* Book Fihrist (Bâb / Fasıl Jump Bar) */}
            <div
              ref={bookFihristRef}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Kitap Bâb &amp; Fasıl Fihristi (Tek fasla odaklanmak için seçin):
                </span>
                {focusLineIndex !== null && (
                  <button
                    type="button"
                    onClick={() => handleSelectBookLine(null)}
                    className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    Bütün Fasılları Alt Alta Göster ({activeBook.lines.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectBookLine(null)}
                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    focusLineIndex === null
                      ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>Tam Metin Görünümü (Tüm Fasıllar)</span>
                  <span className="tabular-nums shrink-0">{activeBook.lines.length} fasıl</span>
                </button>

                {activeBook.lines.map((line, idx) => {
                  const isDone = completedIds.has(line.id);
                  const active = focusLineIndex === idx;
                  return (
                    <button
                      key={line.id}
                      type="button"
                      onClick={() => handleSelectBookLine(idx)}
                      className={`min-h-[42px] rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        active
                          ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600 font-semibold'
                          : isDone
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/30 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="truncate">
                        <strong className="tabular-nums">{line.lineNumber}.</strong> {line.sectionTitleTr}
                      </span>
                      {isDone && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 flex justify-end">
                <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />
              </div>
            </div>
          </section>

          {/* Line-by-Line Side-by-Side Matn + Muderris (Hoca) Commentary */}
          <div ref={bookLinesRef} className="space-y-6">
            {displayedBookLines.map((line) => {
              const isLineRead = completedIds.has(line.id);
              const lineIdxInBook = activeBook.lines.findIndex((l) => l.id === line.id);
              const isSpeakingLine = speakingKey === line.id;
              const aiResponse = hocaResponses[line.id];
              const isAsking = askingLineId === line.id;
              const isAskOpen = openAskPanelLineId === line.id || Boolean(aiResponse);

              return (
                <article
                  key={line.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  {/* Line / Chapter Header */}
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                        {line.chapterGroupTr} · Fasıl {line.lineNumber}/{activeBook.lines.length}
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <ScrollText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                          {line.sectionTitleTr}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePlayArabic(line.arabicMatn, line.id)}
                        className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isSpeakingLine
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>İbareyi Dinle</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onCompleteLesson(line.id, 100)}
                        className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isLineRead
                            ? 'border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                            : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isLineRead ? 'Okundu ✓' : 'Bu Faslı Anladım'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Side-by-Side: Original Arabic Matn (7 cols) + Hoca Şerhi (5 cols) */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                    {/* Left / Top: Authentic Arabic Matn + Kırık Mana + Meal + Terkîb + Table */}
                    <div className="lg:col-span-7 p-5 sm:p-6 space-y-5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Asıl Arapça İbare (Metin)
                        </span>
                        <span>Lügat &amp; kök tahlili için kelimeye dokunun →</span>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#FAFBF9] dark:bg-slate-950/60 p-4 sm:p-5">
                        <ArabicTokenView
                          sentence={{
                            id: line.id,
                            arabic: line.arabicMatn,
                            tokens: line.tokens,
                          }}
                          settings={settings}
                          selectedTokenId={selectedTokenId}
                          onSelectToken={onSelectToken}
                        />
                      </div>

                      {/* Inline Word-by-Word Kırık Mana Strip */}
                      {showInlineGloss && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Kelime Kelime Kırık Mana (kök, vezin ve kumbaraya eklemek için dokunun):
                          </div>
                          <div dir="rtl" className="flex flex-wrap gap-1.5">
                            {line.tokens.map((token, tIdx) => {
                              const selected = selectedTokenId === token.id;
                              return (
                                <button
                                  key={`${token.id}-gloss-${tIdx}`}
                                  type="button"
                                  onClick={() => onSelectToken(token, line.arabicMatn)}
                                  className={`rounded-lg border px-2.5 py-1.5 text-center transition-colors cursor-pointer ${
                                    selected
                                      ? 'border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/40'
                                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:bg-teal-50/50 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <div
                                    lang="ar"
                                    className={`${fontClass} text-base font-bold text-slate-900 dark:text-slate-100 leading-tight`}
                                  >
                                    {formatAr(token.surface)}
                                  </div>
                                  <div
                                    dir="ltr"
                                    className="text-[11px] text-teal-800 dark:text-teal-300 font-medium mt-0.5 leading-tight"
                                  >
                                    {token.meaningTr}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Turkish Sentence Translation */}
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Toplu Türkçe Tercüme (Meal)
                        </div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                          {line.translationTr}
                        </p>
                      </div>

                      {/* Classical Terkîb & İ‘râb Breakdown */}
                      {showIrabNotes && line.irabAnalysis && line.irabAnalysis.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            İbarenin Klasik Terkîb &amp; İ‘râb Çözümlemesi
                          </div>
                          <div className="space-y-2">
                            {line.irabAnalysis.map((item, idx) => (
                              <div
                                key={idx}
                                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                              >
                                <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {item.irabTr}
                                </div>
                                <div
                                  dir="rtl"
                                  lang="ar"
                                  className={`${fontClass} text-lg sm:text-xl font-bold text-teal-800 dark:text-teal-300 shrink-0`}
                                >
                                  {formatAr(item.segmentAr)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Structured Summary Table (if present on this chapter) */}
                      {showIrabNotes && line.summaryTable && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            {line.summaryTable.titleTr}
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-semibold text-slate-600 dark:text-slate-300">
                                  {line.summaryTable.headers.map((h, hIdx) => (
                                    <th key={hIdx} className="py-2.5 px-3">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {line.summaryTable.rows.map((r, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                                  >
                                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                                      {r[0]}
                                    </td>
                                    <td className="py-2.5 px-3 text-teal-800 dark:text-teal-300 font-medium">
                                      {r[1]}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                                      {r[2]}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                                      {r[3]}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right / Bottom: Hoca Anlatımı (Satır Satır Şerh + Interactive Muderris Q&A) */}
                    <div className="lg:col-span-5 p-5 sm:p-6 bg-amber-50/30 dark:bg-slate-950/30 space-y-4 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                            <GraduationCap className="w-4 h-4 shrink-0" />
                            <span>Müderris (Hoca) Şerhi · Fasıl {line.lineNumber}</span>
                          </div>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                          {line.hocaCommentaryTr}
                        </p>

                        <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-white/80 dark:bg-slate-900/80 p-3.5 space-y-1">
                          <div className="text-[11px] font-bold text-amber-900 dark:text-amber-300">
                            Faslın Altın Kaidesi
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {line.keyTakeawayTr}
                          </p>
                        </div>

                        {/* Interactive "Müderris'e Sor / Derin Şerh İste" Section */}
                        <div className="pt-3 border-t border-amber-200/60 dark:border-slate-800 space-y-3">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenAskPanelLineId(
                                openAskPanelLineId === line.id ? null : line.id
                              )
                            }
                            className="w-full min-h-[40px] inline-flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2">
                              <MessageSquarePlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                              <span>Müderris’e Bu İbareyi Sor / Derin Tahlil Aç</span>
                            </span>
                            {isAskOpen ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>

                          {isAskOpen && (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Hazır medrese tahlil talepleri veya kendi sorunuz:
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {HOCA_QUICK_PROMPTS.map((presetQ, pIdx) => (
                                  <button
                                    key={pIdx}
                                    type="button"
                                    disabled={isAsking}
                                    onClick={() =>
                                      handleAskHocaForLine(
                                        line.id,
                                        line.sectionTitleTr,
                                        line.arabicMatn,
                                        presetQ
                                      )
                                    }
                                    className="text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:border-teal-600 dark:hover:border-teal-500 transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    • {presetQ}
                                  </button>
                                ))}
                              </div>

                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleAskHocaForLine(
                                    line.id,
                                    line.sectionTitleTr,
                                    line.arabicMatn,
                                    customQuestions[line.id] || ''
                                  );
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  value={customQuestions[line.id] || ''}
                                  onChange={(e) =>
                                    setCustomQuestions((prev) => ({
                                      ...prev,
                                      [line.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Bu ibare hakkında hocaya sorunuz..."
                                  className="min-h-[40px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                                />
                                <button
                                  type="submit"
                                  disabled={
                                    isAsking || !(customQuestions[line.id] || '').trim()
                                  }
                                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45 cursor-pointer shrink-0"
                                >
                                  {isAsking ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Send className="w-3.5 h-3.5" />
                                  )}
                                  <span>Sor</span>
                                </button>
                              </form>

                              {isAsking && (
                                <div className="flex items-center gap-2 text-xs text-teal-700 dark:text-teal-400 py-1">
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Müderris ibareyi şerh ediyor...</span>
                                </div>
                              )}

                              {hocaError[line.id] && (
                                <p className="text-xs text-rose-600 dark:text-rose-400">
                                  {hocaError[line.id]}
                                </p>
                              )}

                              {aiResponse && (
                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                                  <div className="space-y-1">
                                    <div className="font-bold text-teal-800 dark:text-teal-300">
                                      Klasik Kırık Mana:
                                    </div>
                                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                                      {aiResponse.kirikMana}
                                    </p>
                                  </div>

                                  <div className="space-y-1">
                                    <div className="font-bold text-teal-800 dark:text-teal-300">
                                      Detaylı Müderris Şerhi:
                                    </div>
                                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                      {aiResponse.detailedExplanation}
                                    </p>
                                  </div>

                                  {aiResponse.examples?.length > 0 && (
                                    <div className="space-y-1.5">
                                      <div className="font-bold text-teal-800 dark:text-teal-300">
                                        Şâhid ve Misâller:
                                      </div>
                                      {aiResponse.examples.map((exItem, exIdx) => (
                                        <div
                                          key={exIdx}
                                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-2.5 space-y-1"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handlePlayArabic(
                                                  exItem.arabic,
                                                  `hoca-ex-${line.id}-${exIdx}`
                                                )
                                              }
                                              className="inline-flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-400 font-semibold cursor-pointer"
                                            >
                                              <Volume2 className="w-3.5 h-3.5" />
                                              <span>Dinle</span>
                                            </button>
                                            <div
                                              dir="rtl"
                                              lang="ar"
                                              className={`${fontClass} text-lg font-bold text-slate-900 dark:text-slate-100`}
                                            >
                                              {formatAr(exItem.arabic)}
                                            </div>
                                          </div>
                                          <div className="text-slate-600 dark:text-slate-400">
                                            {exItem.meaningTr}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Single-Line Focus Navigation Footer */}
                  {focusLineIndex !== null && (
                    <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/30">
                      <button
                        type="button"
                        disabled={lineIdxInBook <= 0}
                        onClick={() => handleSelectBookLine(Math.max(0, lineIdxInBook - 1))}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Önceki Fasıl</span>
                      </button>

                      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                        <span className="tabular-nums">
                          Fasıl {line.lineNumber} / {activeBook.lines.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => scrollToElement(bookFihristRef.current)}
                          className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          <List className="w-3.5 h-3.5" />
                          <span>Fihriste Dön</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={lineIdxInBook >= activeBook.lines.length - 1}
                        onClick={() =>
                          handleSelectBookLine(
                            Math.min(activeBook.lines.length - 1, lineIdxInBook + 1)
                          )
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                      >
                        <span>Sonraki Fasıl</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: 24 KALIP (TAM EMSİLE-İ MUHTELİFE & MUTTARİDE 14 ŞAHIS)      */}
      {/* =================================================================== */}
      {subView === 'emsile24' && (
        <div className="space-y-6">
          {/* Controls Card */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  Tam Emsile: 24 Kalıp &amp; 14 Şahıs Çekimi
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  Klasik medrese Emsile cetvelindeki 24 sîgayı farklı kökler üzerinde dinleyin, kaidelerini okuyun ve lügatten kelime kumbaranıza ekleyin.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmsileMode('muhtelife')}
                  className={`min-h-[42px] rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    emsileMode === 'muhtelife'
                      ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Emsile-i Muhtelife (24 Kalıp)
                </button>
                <button
                  type="button"
                  onClick={() => setEmsileMode('muttaride')}
                  className={`min-h-[42px] rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    emsileMode === 'muttaride'
                      ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Emsile-i Muttaride (14 Şahıs)
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {emsileMode === 'muhtelife' ? (
                <div className="flex flex-wrap items-center gap-2">
                  {EMSILE_24_PRESETS.map((preset) => {
                    const active = preset.id === activePreset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setActivePresetId(preset.id)}
                        className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-teal-600 bg-teal-50 dark:border-teal-500 dark:bg-teal-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {preset.root} · {preset.babLabelTr}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {preset.baseMeaningTr}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Kök: <strong className="text-teal-700 dark:text-teal-400">ن - ص - ر (Yardım etmek)</strong> · Gâib, Muhâtab ve Mütekellim 14 sîga
                </div>
              )}

              <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />
            </div>
          </section>

          {/* Emsile-i Muhtelife 24 Cards */}
          {emsileMode === 'muhtelife' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {activePreset.entries.map((entry) => {
                const audioKey = `e24-${activePreset.id}-${entry.order}`;
                const isSpeaking = speakingKey === audioKey;
                return (
                  <div
                    key={entry.order}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                            {String(entry.order).padStart(2, '0')} / 24 · {entry.pattern}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                            {entry.sigaNameTr}
                          </h3>
                        </div>

                        <span
                          dir="rtl"
                          lang="ar"
                          className={`${fontClass} text-sm text-slate-500 dark:text-slate-400 shrink-0`}
                        >
                          {formatAr(entry.sigaNameAr)}
                        </span>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-4 py-3 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => handleInspectEmsileEntry(entry)}
                          className="text-right min-w-0 flex-1 cursor-pointer group"
                          title="Lügat penceresini aç ve kumbaraya ekle"
                        >
                          <div
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-3xl font-bold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors`}
                          >
                            {formatAr(entry.arabic)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 text-left mt-0.5">
                            /{entry.phonetic}/
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePlayArabic(entry.arabic, audioKey)}
                          className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                            isSpeaking
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:text-teal-700'
                          }`}
                          aria-label={`${entry.sigaNameTr} seslendir`}
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {entry.meaningTr}
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {entry.ruleSummaryTr}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        Kök: {entry.root}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleInspectEmsileEntry(entry)}
                        className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        Lügat &amp; Kumbaraya Ekle →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Emsile-i Muttaride 14-Person Conjugation Table */
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Şahıs &amp; Cinsiyet</th>
                      <th className="py-3 px-4 text-right">Zamir</th>
                      <th className="py-3 px-4 text-right">Mâzi Çekimi</th>
                      <th className="py-3 px-4 text-right">Muzâri Çekimi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    {EMSILE_MUTTARIDE_14.map((row) => (
                      <tr
                        key={row.order}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                          {String(row.order).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {row.personTr}
                        </td>
                        <td
                          dir="rtl"
                          lang="ar"
                          className={`py-3 px-4 text-right ${fontClass} text-xl font-bold text-slate-600 dark:text-slate-300`}
                        >
                          {formatAr(row.pronounAr)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handlePlayArabic(row.maziAr, `mazi-${row.order}`)}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-1.5 hover:border-teal-600 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                            <div className="text-right">
                              <div
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}
                              >
                                {formatAr(row.maziAr)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {row.maziMeaningTr}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handlePlayArabic(row.muzariAr, `muzari-${row.order}`)}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-1.5 hover:border-teal-600 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                            <div className="text-right">
                              <div
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}
                              >
                                {formatAr(row.muzariAr)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {row.muzariMeaningTr}
                              </div>
                            </div>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 3: KONU DERSLERİ & İMTİHAN (9 YAPILANDIRILMIŞ DERS)            */}
      {/* =================================================================== */}
      {subView === 'lessons' && (
        <div className="space-y-6">
          {/* Curriculum Progress Strip */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Award className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <span className="tabular-nums">
                  Müfredat İlerlemesi: <strong>{completedLessonsCount}</strong> / {CLASSICAL_LESSONS.length} Ders Tamamlandı (%{lessonsProgressPct})
                </span>
              </div>

              {nextIncompleteLesson && nextIncompleteLesson.id !== activeLesson.id && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeTrackFilter('all');
                    handleSelectLesson(nextIncompleteLesson.id);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Sıradaki Derse Git: {nextIncompleteLesson.order}. Ders</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              role="progressbar"
              aria-valuenow={lessonsProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
                style={{ width: `${lessonsProgressPct}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['sarf', 'nahiv', 'belagat'] as const).map((tr) => {
                const totalInTrack = CLASSICAL_LESSONS.filter((l) => l.track === tr);
                const doneInTrack = totalInTrack.filter((l) => completedIds.has(l.id)).length;
                return (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => {
                      const nextTrack = trackFilter === tr ? 'all' : tr;
                      onChangeTrackFilter(nextTrack);
                      if (nextTrack !== 'all' && activeLesson.track !== nextTrack) {
                        const firstMatch = CLASSICAL_LESSONS.find((l) => l.track === nextTrack);
                        if (firstMatch) {
                          onChangeActiveLessonId(firstMatch.id);
                        }
                      }
                    }}
                    className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                      trackFilter === tr
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <span>{TRACK_LABELS[tr]}</span>
                      <span className="tabular-nums text-teal-700 dark:text-teal-400">
                        {doneInTrack}/{totalInTrack.length}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Track Filter & Reader Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="İlim Halkası Filtresi"
            >
              {(['all', 'sarf', 'nahiv', 'belagat'] as const).map((tr) => {
                const active = trackFilter === tr;
                return (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => {
                      onChangeTrackFilter(tr);
                      const firstMatch =
                        tr === 'all'
                          ? CLASSICAL_LESSONS[0]
                          : CLASSICAL_LESSONS.find((l) => l.track === tr);
                      if (
                        firstMatch &&
                        tr !== 'all' &&
                        activeLesson.track !== tr
                      ) {
                        onChangeActiveLessonId(firstMatch.id);
                      }
                    }}
                    className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {TRACK_LABELS[tr]}
                  </button>
                );
              })}
            </div>

            <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />
          </div>

          {/* Main 2-Zone Classroom Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Curriculum Sidebar */}
            <aside
              ref={lessonSidebarRef}
              className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Müfredat Fihristi
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredLessons.length} ders
                </span>
              </div>

              <div className="space-y-1.5">
                {filteredLessons.map((lesson) => {
                  const isActive = lesson.id === activeLesson.id;
                  const isDone = completedIds.has(lesson.id);
                  const score = progressScores[lesson.id];

                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => handleSelectLesson(lesson.id)}
                      className={`w-full text-left rounded-xl p-3 transition-colors cursor-pointer border ${
                        isActive
                          ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-teal-700 dark:text-teal-400">
                              {TRACK_SHORT[lesson.track]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{lesson.bookRef}</span>
                            <span aria-hidden="true">·</span>
                            <span>{lesson.level}</span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {String(lesson.order).padStart(2, '0')}. {lesson.titleTr}
                          </div>
                        </div>

                        {isDone && (
                          <div className="flex items-center gap-1 shrink-0 text-emerald-600 dark:text-emerald-400">
                            {typeof score === 'number' && (
                              <span className="text-[11px] font-semibold tabular-nums">
                                %{score}
                              </span>
                            )}
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Active Lesson Stage */}
            <article ref={lessonStageRef} className="lg:col-span-8 space-y-6">
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => scrollToElement(lessonSidebarRef.current)}
                        className="lg:hidden inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer mr-1"
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>Fihriste Dön</span>
                      </button>
                      <span className="font-semibold text-teal-700 dark:text-teal-400">
                        Ders {activeLesson.order}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeLesson.bookRef}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeLesson.level}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">~{activeLesson.durationMinutes} dk</span>
                      {isLessonCompleted && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              Tamamlandı
                              {typeof lessonScore === 'number' ? ` (%${lessonScore})` : ''}
                            </span>
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                      {activeLesson.titleTr}
                    </h2>
                    <p
                      dir="rtl"
                      lang="ar"
                      className={`${fontClass} text-2xl sm:text-3xl text-teal-800 dark:text-teal-300 leading-relaxed`}
                    >
                      {formatAr(activeLesson.titleAr)}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {activeLesson.subtitleTr}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onCompleteLesson(
                        activeLesson.id,
                        typeof lessonScore === 'number' ? lessonScore : 100
                      )
                    }
                    className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isLessonCompleted
                        ? 'border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isLessonCompleted ? 'Ders Tamamlandı' : 'Dersi Tamamlandı İşaretle'}</span>
                  </button>
                </div>

                {/* Compact In-Lesson Quick Section Navigation */}
                <nav
                  aria-label="Ders İçi Bölümler"
                  className="flex items-center gap-2 overflow-x-auto pb-1 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => scrollToElementId('lesson-sec-rules')}
                    className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    01. Kaide
                  </button>
                  {activeLesson.amelSimulator && activeAmel && (
                    <button
                      type="button"
                      onClick={() => scrollToElementId('lesson-sec-amel')}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      Amel Simülatörü
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => scrollToElementId('lesson-sec-paradigm')}
                    className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    02. Cetvel
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToElementId('lesson-sec-examples')}
                    className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    03. Örnekler
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToElementId('lesson-sec-quiz')}
                    className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-300 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    04. İmtihan
                  </button>
                </nav>

                {/* 1. Kaide & Özlü Şerh */}
                <div id="lesson-sec-rules" className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <BookMarked className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>01. Kaide ve Özlü Şerh</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeLesson.rules.map((rule, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-2.5"
                      >
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {rule.titleTr}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {rule.summaryTr}
                        </p>
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div
                              dir="rtl"
                              lang="ar"
                              className={`${fontClass} text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100`}
                            >
                              {formatAr(rule.arabicExample)}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {rule.translationTr}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePlayArabic(rule.arabicExample, `rule-${idx}`)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-teal-700 cursor-pointer shrink-0"
                            aria-label="Örneği seslendir"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2. Interactive Amel Simulator */}
                {activeLesson.amelSimulator && activeAmel && (
                  <div id="lesson-sec-amel" className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {activeLesson.amelSimulator.titleTr}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeLesson.amelSimulator.subtitleTr}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {activeLesson.amelSimulator.variants.map((variant, idx) => (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setActiveAmelIdx(idx)}
                          className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            idx === activeAmelIdx
                              ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {variant.labelTr}
                        </button>
                      ))}
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div
                          dir="rtl"
                          lang="ar"
                          className={`${fontClass} text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-100`}
                        >
                          {formatAr(activeAmel.arabic)}
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePlayArabic(activeAmel.arabic, 'amel')}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Volume2 className="w-4 h-4 text-teal-600" />
                          <span>Dinle</span>
                        </button>
                      </div>
                      <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        {activeAmel.translationTr}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {activeAmel.explanationTr}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                        {activeAmel.roles.map((r, rIdx) => (
                          <div
                            key={rIdx}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {r.roleTr}
                              </div>
                              <div className="text-[11px] text-teal-700 dark:text-teal-400">
                                {r.vowelTr}
                              </div>
                            </div>
                            <span
                              dir="rtl"
                              lang="ar"
                              className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100 shrink-0`}
                            >
                              {formatAr(r.word)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. Interactive Paradigm Table */}
                <div id="lesson-sec-paradigm" className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      02. {activeLesson.paradigmTitleTr}
                    </h3>
                    <span className="text-xs text-slate-400 hidden sm:inline">
                      Dinlemek için satıra dokunun
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-3.5">Yapı / Sîga</th>
                          <th className="py-2.5 px-3.5 text-right">Arapça</th>
                          <th className="py-2.5 px-3.5">Kalıp / Özellik</th>
                          <th className="py-2.5 px-3.5">Anlam / Kaide</th>
                          <th className="py-2.5 px-2.5 text-center">Ses</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {activeLesson.paradigm.map((row, idx) => (
                          <tr
                            key={idx}
                            onClick={() => handlePlayArabic(row.arabic, `row-${idx}`)}
                            className="hover:bg-teal-50/40 dark:hover:bg-teal-950/20 transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-3.5 font-semibold text-slate-800 dark:text-slate-200">
                              <div>{row.labelTr}</div>
                              <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                {row.phonetic}
                              </div>
                            </td>
                            <td
                              dir="rtl"
                              lang="ar"
                              className={`py-3 px-3.5 text-right ${fontClass} text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap`}
                            >
                              {formatAr(row.arabic)}
                            </td>
                            <td className="py-3 px-3.5 text-slate-600 dark:text-slate-300">
                              {row.pattern}
                            </td>
                            <td className="py-3 px-3.5 text-slate-600 dark:text-slate-300">
                              {row.meaningTr}
                            </td>
                            <td className="py-3 px-2.5 text-center">
                              <span
                                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg ${
                                  speakingKey === `row-${idx}`
                                    ? 'bg-teal-700 text-white'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <Volume2 className="w-4 h-4" />
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* 4. Tokenized Classical Examples & Word-by-Word I'rab */}
              <section id="lesson-sec-examples" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      03. Tahlilli Klasik Cümleler &amp; İ‘râb Çözümlemesi
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Herhangi bir kelimeye dokunarak lügat, kök ve vezin penceresini açıp kumbaraya ekleyebilirsiniz.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTranslations((s) => !s)}
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      {showTranslations ? 'Meali Gizle' : 'Meali Göster'}
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerateExtraDrill}
                      disabled={isGeneratingDrill}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {isGeneratingDrill ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Üretiliyor...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Ek Klasik Tahlil Üret</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {drillError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{drillError}</p>
                )}

                <div className="space-y-4">
                  {currentLessonExamples.map((ex, idx) => {
                    const isIrabOpen = !!expandedIrabIds[ex.id];
                    return (
                      <div
                        key={ex.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <div className="flex items-center gap-2">
                            <ScrollText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            <span>Örnek {idx + 1}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ex.sourceNote}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handlePlayArabic(ex.arabic, ex.id)}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5 text-teal-600" />
                              <span>Dinle</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleIrab(ex.id)}
                              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer"
                            >
                              <span>İ‘râb Tahlili</span>
                              {isIrabOpen ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <ArabicTokenView
                          sentence={ex}
                          settings={settings}
                          selectedTokenId={selectedTokenId}
                          onSelectToken={onSelectToken}
                        />

                        {showTranslations && (
                          <p className="text-sm text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                            {ex.translationTr}
                          </p>
                        )}

                        {isIrabOpen && (
                          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Kelime Kelime İ‘râb Çözümlemesi
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {ex.irabBreakdown.map((item, bIdx) => (
                                <div
                                  key={bIdx}
                                  className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                      {item.roleTr}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {item.caseTr} · {item.signTr}
                                    </div>
                                  </div>
                                  <span
                                    dir="rtl"
                                    lang="ar"
                                    className={`${fontClass} text-xl font-bold text-teal-800 dark:text-teal-300 shrink-0`}
                                  >
                                    {formatAr(item.word)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 5. Lesson Quiz */}
              <section id="lesson-sec-quiz" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      04. Ders Sonu İmtihanı (Kazanım Kontrolü)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      En az 2 soruyu doğru yanıtladığınızda ders ilerlemenize kaydedilir.
                    </p>
                  </div>
                  {quizSubmitted && (
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        quizCorrectCount >= 2
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      Sonuç: {quizCorrectCount}/{activeLesson.quiz.length} (%{quizScorePct})
                    </span>
                  )}
                </div>

                <div className="space-y-5">
                  {activeLesson.quiz.map((q, qIdx) => {
                    const chosen = quizAnswers[q.id];
                    return (
                      <div key={q.id} className="space-y-2.5">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {qIdx + 1}. {q.questionTr}
                        </div>
                        {q.arabicPrompt && (
                          <div
                            dir="rtl"
                            lang="ar"
                            className={`${fontClass} text-2xl font-bold text-teal-800 dark:text-teal-300`}
                          >
                            {formatAr(q.arabicPrompt)}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, optIdx) => {
                            const isSelected = chosen === optIdx;
                            const isCorrect = q.correctIndex === optIdx;

                            let btnStyle =
                              'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800';
                            if (quizSubmitted) {
                              if (isCorrect) {
                                btnStyle =
                                  'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
                              } else if (isSelected && !isCorrect) {
                                btnStyle =
                                  'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200';
                              }
                            } else if (isSelected) {
                              btnStyle =
                                'border-teal-600 bg-teal-50 dark:border-teal-500 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 font-semibold';
                            }

                            return (
                              <button
                                key={optIdx}
                                type="button"
                                onClick={() => handleSelectOption(q.id, optIdx)}
                                className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-left text-xs sm:text-sm transition-colors cursor-pointer ${btnStyle}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>

                        {quizSubmitted && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2">
                            <strong>Şerh:</strong> {q.explanationTr}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {!quizSubmitted ? (
                      <button
                        type="button"
                        onClick={handleSubmitQuiz}
                        disabled={!quizAnsweredAll}
                        className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-45 transition-colors cursor-pointer"
                      >
                        <span>İmtihanı Değerlendir &amp; Kaydet</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleRetryQuiz}
                        className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>İmtihanı Tekrarla</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => scrollToElement(lessonStageRef.current)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <span>Ders Başına Dön</span>
                    </button>
                  </div>

                  {(prevLesson || nextLesson) && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      {prevLesson ? (
                        <button
                          type="button"
                          onClick={() => handleSelectLesson(prevLesson.id, true)}
                          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4 shrink-0" />
                          <span className="truncate max-w-[200px] sm:max-w-[260px]">
                            Önceki: {prevLesson.titleTr}
                          </span>
                        </button>
                      ) : (
                        <div />
                      )}

                      {nextLesson && (
                        <button
                          type="button"
                          onClick={() => handleSelectLesson(nextLesson.id, true)}
                          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-auto"
                        >
                          <span className="truncate max-w-[200px] sm:max-w-[260px]">
                            Sonraki: {nextLesson.titleTr}
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </article>
          </div>
        </div>
      )}
    </div>
  );
};
