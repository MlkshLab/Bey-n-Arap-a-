import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Layers,
  Loader2,
  Puzzle,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  AppSettings,
  ArabicToken,
  CEFRLevel,
  ExerciseWord,
  SentenceExercise,
  UserStats,
  VocabularyCard,
} from '../types/arabic';
import type { StarterVocabSeed } from '../data/starterVocabPacks';
import { CURATED_EXERCISES } from '../data/dialoguesAndExercises';
import { generateSentenceExercises } from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, stopSpeech } from '../services/speechService';
import { VocabularyBankView } from '../components/VocabularyBankView';
import {
  getPosColorClasses,
  normalizeArabicForCompare,
  stripHarakat,
} from '../utils/arabicText';
import { scrollToElement, scrollToTop } from '../utils/scrollNavigation';

interface WorkshopModuleProps {
  settings: AppSettings;
  stats: UserStats;
  vocabulary: VocabularyCard[];
  customExercises: SentenceExercise[];
  completedIds: Set<string>;
  subTab: 'sentence' | 'flashcards';
  levelFilter: 'ALL' | CEFRLevel;
  genLevel: CEFRLevel;
  activeExerciseId: string;
  onChangeSubTab: (tab: 'sentence' | 'flashcards') => void;
  onChangeLevelFilter: (level: 'ALL' | CEFRLevel) => void;
  onChangeGenLevel: (level: CEFRLevel) => void;
  onChangeActiveExerciseId: (id: string) => void;
  onSaveCustomExercises: (exercises: SentenceExercise[]) => Promise<void> | void;
  onReviewCard: (
    wordId: string,
    review: Pick<VocabularyCard, 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt' | 'lastReviewedAt'>
  ) => void;
  onAddVocabularyCards: (seeds: StarterVocabSeed[]) => Promise<number> | number;
  onUpdateVocabularyDetails: (
    wordId: string,
    details: { meaningTr: string; exampleSentence: string }
  ) => Promise<void> | void;
  onDeleteCard: (wordId: string) => void;
  onSentenceSolved: (exerciseId: string) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

interface WorkshopDraft {
  exerciseId: string;
  selectedWordIds: string[];
  checkResult: 'idle' | 'correct' | 'wrong';
}

const LEVELS: Array<'ALL' | CEFRLevel> = ['ALL', 'A1', 'A2', 'B1', 'B2'];

function shuffleWords(words: ExerciseWord[]): ExerciseWord[] {
  const arr = [...words];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeWords(ex: SentenceExercise): ExerciseWord[] {
  return ex.words.map((w, idx) => ({
    ...w,
    id: `${ex.id}_w${idx}_${w.id}`,
    text: w.text.replace(/[.,!?;:،؛؟"«»()\[\]{}…]/g, '').trim(),
  }));
}

export const WorkshopModule: React.FC<WorkshopModuleProps> = ({
  settings,
  stats,
  vocabulary,
  customExercises,
  completedIds,
  subTab,
  levelFilter,
  genLevel,
  activeExerciseId,
  onChangeSubTab,
  onChangeLevelFilter,
  onChangeGenLevel,
  onChangeActiveExerciseId,
  onSaveCustomExercises,
  onReviewCard,
  onAddVocabularyCards,
  onUpdateVocabularyDetails,
  onDeleteCard,
  onSentenceSolved,
  onSelectToken,
}) => {
  // --- Sentence Building State ---
  const allExercises = useMemo(() => {
    const seen = new Set<string>();
    const combined: SentenceExercise[] = [];
    for (const ex of [...customExercises, ...CURATED_EXERCISES]) {
      if (!seen.has(ex.id)) {
        seen.add(ex.id);
        combined.push(ex);
      }
    }
    return combined;
  }, [customExercises]);

  const filteredExercises = useMemo(
    () =>
      levelFilter === 'ALL'
        ? allExercises
        : allExercises.filter((ex) => ex.level === levelFilter),
    [allExercises, levelFilter]
  );

  const currentExercise = useMemo(
    () =>
      filteredExercises.find((ex) => ex.id === activeExerciseId) ||
      filteredExercises[0] ||
      allExercises[0],
    [filteredExercises, activeExerciseId, allExercises]
  );

  const exIdx = Math.max(
    0,
    filteredExercises.findIndex((ex) => ex.id === currentExercise?.id)
  );

  const [poolWords, setPoolWords] = useState<ExerciseWord[]>([]);
  const [selectedWords, setSelectedWords] = useState<ExerciseWord[]>([]);
  const [checkResult, setCheckResult] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [isGenEx, setIsGenEx] = useState(false);
  const [exError, setExError] = useState<string | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const exerciseCardRef = useRef<HTMLElement | null>(null);

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  // Restore or initialize word tray whenever currentExercise changes
  useEffect(() => {
    if (!currentExercise) return;
    const normalized = normalizeWords(currentExercise);
    const draft = loadLocalJson<WorkshopDraft | null>('beyan_workshop_draft', null);

    if (draft && draft.exerciseId === currentExercise.id) {
      const wordMap = new Map(normalized.map((w) => [w.id, w]));
      const restoredSelected: ExerciseWord[] = [];
      const usedIds = new Set<string>();
      for (const wid of draft.selectedWordIds) {
        const found = wordMap.get(wid);
        if (found) {
          restoredSelected.push(found);
          usedIds.add(wid);
        }
      }
      const remainingPool = normalized.filter((w) => !usedIds.has(w.id));
      setSelectedWords(restoredSelected);
      setPoolWords(shuffleWords(remainingPool));
      setCheckResult(draft.checkResult || 'idle');
    } else {
      setPoolWords(shuffleWords(normalized));
      setSelectedWords([]);
      setCheckResult('idle');
    }
    setShowSolution(false);
  }, [currentExercise?.id]);

  const persistDraft = (
    exerciseId: string,
    nextSelected: ExerciseWord[],
    nextResult: 'idle' | 'correct' | 'wrong'
  ) => {
    saveLocalJson<WorkshopDraft>('beyan_workshop_draft', {
      exerciseId,
      selectedWordIds: nextSelected.map((w) => w.id),
      checkResult: nextResult,
    });
  };

  const selectExerciseById = (id: string, shouldScroll = true) => {
    const target = allExercises.find((e) => e.id === id);
    if (!target) return;
    stopSpeech();
    onChangeActiveExerciseId(target.id);
    const normalized = normalizeWords(target);
    setPoolWords(shuffleWords(normalized));
    setSelectedWords([]);
    setCheckResult('idle');
    setShowSolution(false);
    persistDraft(target.id, [], 'idle');
    if (shouldScroll) {
      scrollToElement(exerciseCardRef.current);
    }
  };

  const handleSelectLevelFilter = (lvl: 'ALL' | CEFRLevel) => {
    onChangeLevelFilter(lvl);
    if (lvl !== 'ALL') {
      onChangeGenLevel(lvl);
    }
    const candidates =
      lvl === 'ALL' ? allExercises : allExercises.filter((e) => e.level === lvl);
    if (candidates.length > 0 && !candidates.some((e) => e.id === currentExercise?.id)) {
      const nextTarget =
        candidates.find((e) => !completedIds.has(e.id)) || candidates[0];
      onChangeActiveExerciseId(nextTarget.id);
      const normalized = normalizeWords(nextTarget);
      setPoolWords(shuffleWords(normalized));
      setSelectedWords([]);
      setCheckResult('idle');
      setShowSolution(false);
      persistDraft(nextTarget.id, [], 'idle');
    }
  };

  const handlePickWord = (word: ExerciseWord) => {
    if (!currentExercise) return;
    const nextSelected = [...selectedWords, word];
    setPoolWords((prev) => prev.filter((w) => w.id !== word.id));
    setSelectedWords(nextSelected);
    setCheckResult('idle');
    persistDraft(currentExercise.id, nextSelected, 'idle');
  };

  const handleRemoveWord = (word: ExerciseWord) => {
    if (!currentExercise) return;
    const nextSelected = selectedWords.filter((w) => w.id !== word.id);
    setSelectedWords(nextSelected);
    setPoolWords((prev) => [...prev, word]);
    setCheckResult('idle');
    persistDraft(currentExercise.id, nextSelected, 'idle');
  };

  const handleCheckSentence = () => {
    if (!currentExercise) return;
    const built = selectedWords.map((w) => w.text).join(' ');
    const target = currentExercise.correctArabic;
    if (normalizeArabicForCompare(built) === normalizeArabicForCompare(target)) {
      setCheckResult('correct');
      setShowSolution(false);
      persistDraft(currentExercise.id, selectedWords, 'correct');
      onSentenceSolved(currentExercise.id);
    } else {
      setCheckResult('wrong');
      persistDraft(currentExercise.id, selectedWords, 'wrong');
    }
  };

  const handleResetExercise = () => {
    if (!currentExercise) return;
    setPoolWords(shuffleWords(normalizeWords(currentExercise)));
    setSelectedWords([]);
    setCheckResult('idle');
    setShowSolution(false);
    persistDraft(currentExercise.id, [], 'idle');
  };

  const handleGenerateMoreExercises = async () => {
    setIsGenEx(true);
    setExError(null);
    try {
      const generated = await generateSentenceExercises(
        genLevel,
        'Özne-yüklem uyumu ve harf-i cer kullanımı'
      );
      if (generated.length > 0) {
        const normalizedGenerated = generated.map((ex) => ({
          ...ex,
          level: ex.level || genLevel,
        }));
        await onSaveCustomExercises(normalizedGenerated);
        onChangeLevelFilter(genLevel);
        const firstNew = normalizedGenerated[0];
        onChangeActiveExerciseId(firstNew.id);
        const normalized = normalizeWords(firstNew);
        setPoolWords(shuffleWords(normalized));
        setSelectedWords([]);
        setCheckResult('idle');
        setShowSolution(false);
        persistDraft(firstNew.id, [], 'idle');
        scrollToElement(exerciseCardRef.current);
      }
    } catch (err) {
      setExError(err instanceof Error ? err.message : 'Yeni alıştırma üretilemedi.');
    } finally {
      setIsGenEx(false);
    }
  };

  const dueCount = useMemo(() => {
    const now = Date.now();
    return vocabulary.filter((c) => c.nextReviewAt <= now).length;
  }, [vocabulary]);

  const solvedInFilteredCount = filteredExercises.filter((ex) =>
    completedIds.has(ex.id)
  ).length;
  const isCurrentSolved = currentExercise ? completedIds.has(currentExercise.id) : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Cümle Kurma &amp; Kelime Kumbarası Atölyesi
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Karışık kelimeleri sağdan sola sıralayarak nahiv pratiği yapın veya lügatten kaydettiğiniz kelimeleri aralıklı tekrarla pekiştirin.
          </p>
        </div>

        {/* Sub-module Switcher */}
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start">
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onChangeSubTab('sentence');
              scrollToTop();
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'sentence'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Puzzle className="w-4 h-4" />
            <span>Cümle Kurma</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onChangeSubTab('flashcards');
              scrollToTop();
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'flashcards'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span className="tabular-nums">
              Kelime Kumbarası ({vocabulary.length}
              {dueCount > 0 ? ` · ${dueCount} tekrar` : ''})
            </span>
          </button>
        </div>
      </div>

      {subTab === 'sentence' ? (
        <div className="space-y-4">
          {/* Interactive Level Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Seviye Filtresi">
              {LEVELS.map((lvl) => {
                const active = levelFilter === lvl;
                const count =
                  lvl === 'ALL'
                    ? allExercises.length
                    : allExercises.filter((e) => e.level === lvl).length;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handleSelectLevelFilter(lvl)}
                    className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {lvl === 'ALL' ? `Tümü (${count})` : `${lvl} (${count})`}
                  </button>
                );
              })}
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {solvedInFilteredCount} / {filteredExercises.length} soru çözüldü
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Exercise Card */}
            <section
              ref={exerciseCardRef}
              className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-6"
            >
              {currentExercise ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-teal-700 dark:text-teal-400">
                        {currentExercise.level}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{currentExercise.grammarTopic}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Soru {exIdx + 1} / {filteredExercises.length}
                      </span>
                      {isCurrentSolved && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Çözüldü</span>
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleResetExercise}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Sıfırla</span>
                    </button>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Türkçe Cümleyi Arapçaya Diziniz:
                    </div>
                    <h2 className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                      “{currentExercise.promptTr}”
                    </h2>
                  </div>

                  {/* Sentence Assembly Tray (RTL) */}
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Kurduğunuz Cümle (Sağdan Sola)</span>
                      <span>Kaldırmak için kelimeye dokunun</span>
                    </div>
                    <div
                      dir="rtl"
                      lang="ar"
                      className={`min-h-[84px] rounded-2xl border-2 border-dashed p-4 flex flex-wrap items-center gap-2.5 transition-colors ${
                        checkResult === 'correct'
                          ? 'border-emerald-400 bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/20'
                          : checkResult === 'wrong'
                            ? 'border-rose-400 bg-rose-50/40 dark:border-rose-700 dark:bg-rose-950/20'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50'
                      }`}
                    >
                      {selectedWords.length === 0 ? (
                        <span className="text-sm font-sans text-slate-400 mx-auto" dir="ltr">
                          Aşağıdaki kelimelere sırayla dokunarak cümleyi kurun
                        </span>
                      ) : (
                        selectedWords.map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => handleRemoveWord(w)}
                            className={`min-h-[44px] px-4 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm ${fontClass} text-2xl ${getPosColorClasses(
                              w.pos,
                              settings.showColorCoding
                            )} hover:border-rose-300 transition-colors cursor-pointer`}
                          >
                            {settings.showHarakat ? w.text : stripHarakat(w.text)}
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Shuffled Word Pool */}
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Kelime Havuzu
                    </div>
                    <div dir="rtl" lang="ar" className="flex flex-wrap gap-2.5">
                      {poolWords.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => handlePickWord(w)}
                          className="min-h-[48px] px-4 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-teal-50 dark:hover:bg-teal-950/30 hover:border-teal-500 transition-colors cursor-pointer flex flex-col items-center"
                        >
                          <span
                            className={`${fontClass} text-2xl leading-snug ${getPosColorClasses(
                              w.pos,
                              settings.showColorCoding
                            )}`}
                          >
                            {settings.showHarakat ? w.text : stripHarakat(w.text)}
                          </span>
                          <span dir="ltr" className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                            {w.phonetic}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Feedback Banner */}
                  {checkResult === 'correct' && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 text-emerald-800 dark:text-emerald-200">
                        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                        <div>
                          <div className="text-sm font-semibold">Tebrikler, cümle dizilimi doğru!</div>
                          <div className="text-xs mt-0.5 opacity-90">{currentExercise.grammarHintTr}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          speakArabic(currentExercise.correctArabic, {
                            speed: settings.playbackSpeed,
                            mode: settings.ttsMode,
                          })
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 text-white px-3.5 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                        <span>Dinle</span>
                      </button>
                    </div>
                  )}

                  {checkResult === 'wrong' && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2.5 text-amber-900 dark:text-amber-200">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                        <div className="space-y-1 flex-1">
                          <div className="text-sm font-semibold">Sıralamayı tekrar gözden geçirelim</div>
                          <p className="text-xs leading-relaxed">
                            <strong>Gramer İpucu:</strong> {currentExercise.grammarHintTr}
                          </p>
                        </div>
                      </div>
                      <div className="pl-7 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowSolution((s) => !s)}
                          className="text-xs font-semibold underline hover:opacity-80 cursor-pointer"
                        >
                          {showSolution ? 'Doğru Dizilişi Gizle' : 'Doğru Dizilişi Göster'}
                        </button>
                        {showSolution && (
                          <span dir="rtl" lang="ar" className={`${fontClass} text-xl font-bold`}>
                            {currentExercise.correctArabic}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleCheckSentence}
                      disabled={poolWords.length > 0}
                      className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      <span>Kontrol Et</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {filteredExercises.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const prevEx =
                              filteredExercises[
                                (exIdx - 1 + filteredExercises.length) % filteredExercises.length
                              ];
                            selectExerciseById(prevEx.id);
                          }}
                          className="min-h-[46px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          <span>Önceki</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (filteredExercises.length === 0) return;
                          const nextEx = filteredExercises[(exIdx + 1) % filteredExercises.length];
                          selectExerciseById(nextEx.id);
                        }}
                        className="min-h-[46px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>Sonraki Soru</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Bu seviyede henüz soru yok. Sağdaki panelden yeni sorular üretebilirsiniz.
                </div>
              )}
            </section>

            {/* AI Exercise Generator Sidebar */}
            <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Yeni Egzersiz Üret
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Seçtiğiniz seviyeye uygun özne-yüklem uyumu ve harf-i cer odaklı yeni cümle kurma soruları hazırlayın.
              </p>
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Hedef Seviye
                </label>
                <select
                  value={genLevel}
                  onChange={(e) => {
                    const lvl = e.target.value as CEFRLevel;
                    onChangeGenLevel(lvl);
                    handleSelectLevelFilter(lvl);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="A1">A1 · Başlangıç</option>
                  <option value="A2">A2 · Temel</option>
                  <option value="B1">B1 · Orta</option>
                  <option value="B2">B2 · İleri</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleGenerateMoreExercises}
                disabled={isGenEx}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {isGenEx ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Üretiliyor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>3 Yeni Soru Üret</span>
                  </>
                )}
              </button>
              {exError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{exError}</p>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  <span>{levelFilter === 'ALL' ? 'Tüm Sorular' : `${levelFilter} Soruları`}</span>
                  <span className="font-normal text-slate-400 tabular-nums">
                    {solvedInFilteredCount}/{filteredExercises.length}
                  </span>
                </div>
                <div className="max-h-[300px] overflow-y-auto space-y-1 pr-0.5">
                  {filteredExercises.map((ex, i) => {
                    const isActive = ex.id === currentExercise?.id;
                    const isSolved = completedIds.has(ex.id);
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => selectExerciseById(ex.id)}
                        className={`w-full flex items-center justify-between gap-2 text-left rounded-xl px-3 py-2 text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-teal-50 text-teal-800 font-semibold dark:bg-teal-950/40 dark:text-teal-300'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-semibold mr-1.5">{ex.level}</span>
                          {i + 1}. {ex.promptTr}
                        </span>
                        {isSolved && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>
        </div>
      ) : (
        <VocabularyBankView
          settings={settings}
          stats={stats}
          vocabulary={vocabulary}
          onReviewCard={onReviewCard}
          onAddCards={onAddVocabularyCards}
          onUpdateCardDetails={onUpdateVocabularyDetails}
          onDeleteCard={onDeleteCard}
          onInspectToken={onSelectToken}
        />
      )}
    </div>
  );
};
