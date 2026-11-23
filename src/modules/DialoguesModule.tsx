import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  List,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type { AppSettings, ArabicToken, DialogueTopic } from '../types/arabic';
import { CURATED_DIALOGUES } from '../data/dialoguesAndExercises';
import { ArabicTokenView } from '../components/ArabicTokenView';
import { ReaderToolbar } from '../components/ReaderToolbar';
import { generateDialogue } from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, speakArabicSequence, stopSpeech } from '../services/speechService';
import { scrollToElement } from '../utils/scrollNavigation';

interface DialoguesModuleProps {
  settings: AppSettings;
  selectedTokenId: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

export const DialoguesModule: React.FC<DialoguesModuleProps> = ({
  settings,
  selectedTokenId,
  onUpdateSettings,
  onSelectToken,
}) => {
  const [customDialogues, setCustomDialogues] = useState<DialogueTopic[]>(() =>
    loadLocalJson<DialogueTopic[]>('beyan_custom_dialogues', [])
  );
  useEffect(() => {
    saveLocalJson('beyan_custom_dialogues', customDialogues);
  }, [customDialogues]);
  const allTopics = [...customDialogues, ...CURATED_DIALOGUES];
  const [activeTopicId, setActiveTopicId] = useState<string>(CURATED_DIALOGUES[0].id);

  const activeTopic =
    allTopics.find((d) => d.id === activeTopicId) || allTopics[0];

  const dialogueListRef = useRef<HTMLElement | null>(null);
  const dialogueReaderRef = useRef<HTMLElement | null>(null);

  const [showTranslations, setShowTranslations] = useState(true);
  const [playingLineIdx, setPlayingLineIdx] = useState<number>(-1);
  const [showGenerator, setShowGenerator] = useState(false);
  const [genTopic, setGenTopic] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectTopic = (topicId: string) => {
    stopSpeech();
    setPlayingLineIdx(-1);
    setActiveTopicId(topicId);
    scrollToElement(dialogueReaderRef.current);
  };

  const activeTopicIdx = allTopics.findIndex((d) => d.id === activeTopic?.id);
  const prevTopic = activeTopicIdx > 0 ? allTopics[activeTopicIdx - 1] : null;
  const nextTopic =
    activeTopicIdx >= 0 && activeTopicIdx < allTopics.length - 1
      ? allTopics[activeTopicIdx + 1]
      : null;

  const handlePlayLine = async (arabic: string, idx: number) => {
    setErrorMsg(null);
    setPlayingLineIdx(idx);
    try {
      await speakArabic(arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Seslendirme hatası oluştu.');
    } finally {
      setPlayingLineIdx(-1);
    }
  };

  const handlePlayDialogue = async () => {
    if (!activeTopic) return;
    if (playingLineIdx >= 0) {
      stopSpeech();
      setPlayingLineIdx(-1);
      return;
    }
    setErrorMsg(null);
    await speakArabicSequence(
      activeTopic.lines.map((l) => l.arabic),
      {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
        onStep: (idx) => setPlayingLineIdx(idx),
      }
    );
  };

  const handleGenerateDialogue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim()) return;
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const created = await generateDialogue(genTopic);
      setCustomDialogues((prev) => [created, ...prev]);
      setActiveTopicId(created.id);
      setGenTopic('');
      setShowGenerator(false);
      scrollToElement(dialogueReaderRef.current);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Diyalog oluşturulamadı.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Günlük Fasîh Arapça Diyaloglar
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Günlük hayattan konu başlıklarıyla Fasîh Arapça konuşma kalıplarını dinleyin, harekesiz okuyun ve kelimeleri inceleyin.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowGenerator((v) => !v)}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Özel Diyalog Oluştur</span>
        </button>
      </div>

      {showGenerator && (
        <form
          onSubmit={handleGenerateDialogue}
          className="rounded-2xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20 p-4 sm:p-5 flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={genTopic}
            onChange={(e) => setGenTopic(e.target.value)}
            placeholder="Konu girin (Örn: Eczanede ilaç sorma, Otel rezervasyonu, Doktor muayenesi)..."
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={isGenerating || !genTopic.trim()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-5 text-sm font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Hazırlanıyor...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Diyalog Üret</span>
              </>
            )}
          </button>
        </form>
      )}

      <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Topic Selector */}
        <aside ref={dialogueListRef} className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-2.5">
          {allTopics.map((topic) => {
            const active = activeTopic?.id === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => handleSelectTopic(topic.id)}
                className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-600 bg-teal-50/50 dark:border-teal-500 dark:bg-teal-950/25'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{topic.category}</span>
                  <span className="tabular-nums">{topic.lines.length} satır</span>
                </div>
                <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {topic.title}
                </div>
                <div
                  dir="rtl"
                  lang="ar"
                  className="mt-1 font-arabic-scheherazade text-lg text-teal-800 dark:text-teal-300 truncate"
                >
                  {settings.showHarakat ? topic.titleAr : topic.titleAr.replace(/[\u064B-\u065F\u0670]/g, '')}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Dialogue Lines */}
        {activeTopic && (
          <section
            ref={dialogueReaderRef}
            className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
          >
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <button
                    type="button"
                    onClick={() => scrollToElement(dialogueListRef.current)}
                    className="lg:hidden inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer mr-1"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Konu Listesi</span>
                  </button>
                  <MessageSquare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>{activeTopic.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>Fasîh Arapça</span>
                </div>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                  {activeTopic.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeTopic.subtitle}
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
                      <span>Anlamı Gizle</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      <span>Anlamı Göster</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePlayDialogue}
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
                      <span>Tümünü Dinle</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            <div className="space-y-4">
              {activeTopic.lines.map((line, idx) => {
                const isEven = idx % 2 === 0;
                const isActiveLine = playingLineIdx === idx;
                return (
                  <div
                    key={line.id}
                    className={`rounded-2xl border p-4 transition-colors ${
                      isActiveLine
                        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                        : isEven
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-teal-800 dark:text-teal-300">
                          {line.speakerTr}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span dir="rtl" className="font-arabic-scheherazade text-base text-slate-600 dark:text-slate-300">
                          {line.speaker}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePlayLine(line.arabic, idx)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition-colors cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Dinle</span>
                      </button>
                    </div>

                    <ArabicTokenView
                      sentence={line}
                      settings={settings}
                      selectedTokenId={selectedTokenId}
                      onSelectToken={onSelectToken}
                    />

                    {showTranslations && (
                      <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-200/60 dark:border-slate-800 pt-2.5">
                        {line.translationTr}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {(prevTopic || nextTopic) && (
              <footer className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                {prevTopic ? (
                  <button
                    type="button"
                    onClick={() => handleSelectTopic(prevTopic.id)}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[180px] sm:max-w-[240px]">
                      Önceki: {prevTopic.title}
                    </span>
                  </button>
                ) : (
                  <div />
                )}

                {nextTopic && (
                  <button
                    type="button"
                    onClick={() => handleSelectTopic(nextTopic.id)}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-auto"
                  >
                    <span className="truncate max-w-[180px] sm:max-w-[240px]">
                      Sonraki: {nextTopic.title}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                )}
              </footer>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
