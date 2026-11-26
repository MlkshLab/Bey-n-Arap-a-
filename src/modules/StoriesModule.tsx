import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  List,
  Loader2,
  Plus,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  AppSettings,
  ArabicToken,
  CEFRLevel,
  LeveledStory,
} from '../types/arabic';
import { CURATED_STORIES } from '../data/storiesData';
import { ArabicTokenView } from '../components/ArabicTokenView';
import { ReaderToolbar } from '../components/ReaderToolbar';
import { generateLeveledStory } from '../services/aiApi';
import { speakArabic, speakArabicSequence, stopSpeech } from '../services/speechService';
import { stripHarakat } from '../utils/arabicText';
import { scrollToElement } from '../utils/scrollNavigation';

interface StoriesModuleProps {
  settings: AppSettings;
  customStories: LeveledStory[];
  completedStoryIds: Set<string>;
  selectedTokenId: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
  onSaveCustomStory: (story: LeveledStory) => void;
  onCompleteStory: (storyId: string) => void;
}

const LEVELS: Array<'ALL' | CEFRLevel> = ['ALL', 'A1', 'A2', 'B1', 'B2'];

export const StoriesModule: React.FC<StoriesModuleProps> = ({
  settings,
  customStories,
  completedStoryIds,
  selectedTokenId,
  onUpdateSettings,
  onSelectToken,
  onSaveCustomStory,
  onCompleteStory,
}) => {
  const [levelFilter, setLevelFilter] = useState<'ALL' | CEFRLevel>('ALL');
  const allStories = useMemo(
    () => [...customStories, ...CURATED_STORIES],
    [customStories]
  );

  const filteredStories = useMemo(
    () =>
      levelFilter === 'ALL'
        ? allStories
        : allStories.filter((s) => s.level === levelFilter),
    [allStories, levelFilter]
  );

  const [activeStoryId, setActiveStoryId] = useState<string>(CURATED_STORIES[0].id);
  const activeStory =
    allStories.find((s) => s.id === activeStoryId) || filteredStories[0] || allStories[0];

  const storyListRef = useRef<HTMLElement | null>(null);
  const storyReaderRef = useRef<HTMLElement | null>(null);
  const playTokenRef = useRef(0);

  const [showTranslations, setShowTranslations] = useState(true);
  const [playingLineIdx, setPlayingLineIdx] = useState<number>(-1);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const [genLevel, setGenLevel] = useState<CEFRLevel>('A2');
  const [genTopic, setGenTopic] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  useEffect(() => {
    return () => {
      playTokenRef.current += 1;
      stopSpeech();
    };
  }, []);

  const handleSelectStory = (storyId: string) => {
    playTokenRef.current += 1;
    stopSpeech();
    setPlayingLineIdx(-1);
    setActiveStoryId(storyId);
    scrollToElement(storyReaderRef.current);
  };

  const handleSelectLevelFilter = (lvl: 'ALL' | CEFRLevel) => {
    setLevelFilter(lvl);
    const matching = lvl === 'ALL' ? allStories : allStories.filter((s) => s.level === lvl);
    if (matching.length > 0 && !matching.some((s) => s.id === activeStory?.id)) {
      playTokenRef.current += 1;
      stopSpeech();
      setPlayingLineIdx(-1);
      setActiveStoryId(matching[0].id);
    }
  };

  const activeIdxInFiltered = filteredStories.findIndex((s) => s.id === activeStory?.id);
  const prevStory =
    activeIdxInFiltered > 0 ? filteredStories[activeIdxInFiltered - 1] : null;
  const nextStory =
    activeIdxInFiltered >= 0 && activeIdxInFiltered < filteredStories.length - 1
      ? filteredStories[activeIdxInFiltered + 1]
      : null;

  const handlePlayAll = async () => {
    if (!activeStory) return;
    if (playingLineIdx >= 0) {
      playTokenRef.current += 1;
      stopSpeech();
      setPlayingLineIdx(-1);
      return;
    }
    const token = ++playTokenRef.current;
    setErrorMsg(null);
    await speakArabicSequence(
      activeStory.sentences.map((s) => s.arabic),
      {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
        onStep: (idx) => {
          if (playTokenRef.current === token) {
            setPlayingLineIdx(idx);
          }
        },
      }
    );
  };

  const handlePlaySentence = async (arabic: string, idx: number) => {
    const token = ++playTokenRef.current;
    setErrorMsg(null);
    setPlayingLineIdx(idx);
    try {
      await speakArabic(arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === token) {
        setErrorMsg(err instanceof Error ? err.message : 'Seslendirme başarısız oldu.');
      }
    } finally {
      if (playTokenRef.current === token) {
        setPlayingLineIdx(-1);
      }
    }
  };

  const handleGenerateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const created = await generateLeveledStory(genLevel, genTopic || 'Bilgelik ve Seyahat');
      onSaveCustomStory(created);
      setLevelFilter('ALL');
      setActiveStoryId(created.id);
      setShowGenerator(false);
      setGenTopic('');
      scrollToElement(storyReaderRef.current);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hikâye üretilemedi.');
    } finally {
      setIsGenerating(false);
    }
  };

  const isCompleted = activeStory ? completedStoryIds.has(activeStory.id) : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Seviyeli Kısa Metinler &amp; Hikâyeler
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            A1’den B2’ye özgün hikâyeler okuyun. Herhangi bir kelimeye dokunarak kök, vezin ve anlam penceresini açın.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowGenerator((v) => !v)}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Yeni Hikâye Üret</span>
        </button>
      </div>

      {/* Optional AI Story Generator Drawer */}
      {showGenerator && (
        <form
          onSubmit={handleGenerateStory}
          className="rounded-2xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              İstediğiniz Seviye ve Konuda Arapça Hikâye Üretin
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Önbellekli · Hızlı
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Seviye
              </label>
              <select
                value={genLevel}
                onChange={(e) => setGenLevel(e.target.value as CEFRLevel)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="A1">A1 · Başlangıç</option>
                <option value="A2">A2 · Temel</option>
                <option value="B1">B1 · Orta</option>
                <option value="B2">B2 · İleri</option>
              </select>
            </div>
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Konu Başlığı
              </label>
              <input
                type="text"
                value={genTopic}
                onChange={(e) => setGenTopic(e.target.value)}
                placeholder="Örn: Kütüphanede Sabah, Kudüs Sokakları, Sabır..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>
            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={isGenerating}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Üretiliyor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Oluştur</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Level Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => handleSelectLevelFilter(lvl)}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              levelFilter === lvl
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {lvl === 'ALL' ? 'Tüm Seviyeler' : lvl}
          </button>
        ))}
      </div>

      {/* Desktop 2-column Split: Story Library + Active Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Story List */}
        <aside ref={storyListRef} className="lg:col-span-4 space-y-2.5">
          {filteredStories.map((story) => {
            const selected = activeStory?.id === story.id;
            const done = completedStoryIds.has(story.id);
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => handleSelectStory(story.id)}
                className={`w-full text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                  selected
                    ? 'border-teal-600 bg-teal-50/50 dark:border-teal-500 dark:bg-teal-950/25'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {story.level}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{story.topic}</span>
                    {story.isCustom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Özel</span>
                      </>
                    )}
                  </div>
                  {done && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </div>
                <div
                  dir="rtl"
                  lang="ar"
                  className={`mt-2 ${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}
                >
                  {settings.showHarakat ? story.title : stripHarakat(story.title)}
                </div>
                <div className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-300">
                  {story.titleTr}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Active Story Reader */}
        {activeStory && (
          <section
            ref={storyReaderRef}
            className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-6"
          >
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <button
                    type="button"
                    onClick={() => scrollToElement(storyListRef.current)}
                    className="lg:hidden inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer mr-1"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Hikâye Listesi</span>
                  </button>
                  <span className="font-semibold text-teal-700 dark:text-teal-400">
                    Seviye {activeStory.level}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeStory.topic}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{activeStory.readMinutes} dk okuma</span>
                </div>
                <h2
                  dir="rtl"
                  lang="ar"
                  className={`mt-2 ${fontClass} text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-100 text-right sm:text-left`}
                >
                  {settings.showHarakat ? activeStory.title : stripHarakat(activeStory.title)}
                </h2>
                <p className="mt-1 text-base font-medium text-slate-600 dark:text-slate-300">
                  {activeStory.titleTr}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTranslations((v) => !v)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {showTranslations ? (
                    <>
                      <EyeOff className="w-4 h-4" />
                      <span>Çeviriyi Gizle</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      <span>Çeviriyi Göster</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePlayAll}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors cursor-pointer"
                >
                  {playingLineIdx >= 0 ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Durdur</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4" />
                      <span>Hikâyeyi Dinle</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            <div className="space-y-6">
              {activeStory.sentences.map((sentence, idx) => {
                const isSpeaking = playingLineIdx === idx;
                return (
                  <div
                    key={sentence.id}
                    className={`rounded-xl p-3 sm:p-4 transition-colors ${
                      isSpeaking
                        ? 'bg-teal-50/70 dark:bg-teal-950/30 ring-1 ring-teal-500/40'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handlePlaySentence(sentence.arabic, idx)}
                        className="min-h-[40px] min-w-[40px] mt-1 flex items-center justify-center rounded-xl text-slate-500 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                        aria-label="Cümleyi dinle"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <ArabicTokenView
                          sentence={sentence}
                          settings={settings}
                          selectedTokenId={selectedTokenId}
                          onSelectToken={onSelectToken}
                        />
                      </div>
                    </div>

                    {showTranslations && (
                      <p className="mt-2.5 pl-12 text-sm text-slate-600 dark:text-slate-300">
                        {sentence.translationTr}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <footer className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  İpucu: Herhangi bir kelimeye dokunup Lügat penceresinden kumbaranıza ekleyebilirsiniz.
                </span>
                <button
                  type="button"
                  onClick={() => onCompleteStory(activeStory.id)}
                  disabled={isCompleted}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCompleted
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-default'
                      : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isCompleted ? 'Okundu Olarak İşaretli' : 'Hikâyeyi Tamamla'}</span>
                </button>
              </div>

              {(prevStory || nextStory) && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  {prevStory ? (
                    <button
                      type="button"
                      onClick={() => handleSelectStory(prevStory.id)}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate max-w-[180px] sm:max-w-[240px]">
                        Önceki: {prevStory.titleTr}
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}

                  {nextStory && (
                    <button
                      type="button"
                      onClick={() => handleSelectStory(nextStory.id)}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-auto"
                    >
                      <span className="truncate max-w-[180px] sm:max-w-[240px]">
                        Sonraki: {nextStory.titleTr}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              )}
            </footer>
          </section>
        )}
      </div>
    </div>
  );
};
