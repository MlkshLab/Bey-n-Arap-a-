import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  List,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { AppSettings, ArabicToken, CEFRLevel, DialogueTopic } from '../types/arabic';
import { CURATED_DIALOGUES } from '../data/dialoguesAndExercises';
import { enrichCuratedDialogues } from '../data/dialogueEnhancements';
import { ArabicTokenView } from '../components/ArabicTokenView';
import { DialogueQuizView, DialogueRoleplayView } from '../components/DialoguePracticeModes';
import { ReaderToolbar } from '../components/ReaderToolbar';
import { generateDialogue } from '../services/aiApi';
import { speakArabic, speakArabicSequence, stopSpeech } from '../services/speechService';
import { stripHarakat } from '../utils/arabicText';
import { scrollToElement } from '../utils/scrollNavigation';

interface DialoguesModuleProps {
  settings: AppSettings;
  customDialogues: DialogueTopic[];
  completedDialogueIds: Set<string>;
  selectedTokenId: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
  onSaveCustomDialogue: (dialogue: DialogueTopic) => void;
  onDeleteCustomDialogue: (dialogueId: string) => void;
  onCompleteDialogue: (dialogueId: string, score?: number) => void;
  onToggleDialogueComplete: (dialogueId: string) => void;
}

type DialogueMode = 'read' | 'roleplay' | 'quiz';

const QUICK_TOPIC_SUGGESTIONS = [
  'Otel Rezervasyonu',
  'Doktor Muayenesi',
  'Tren İstasyonu',
  'Kitapçıda Sohbet',
  'Üniversite Kaydı',
  'Misafirlik & İkram',
];

const ENRICHED_CURATED_DIALOGUES = enrichCuratedDialogues(CURATED_DIALOGUES);

export const DialoguesModule: React.FC<DialoguesModuleProps> = ({
  settings,
  customDialogues,
  completedDialogueIds,
  selectedTokenId,
  onUpdateSettings,
  onSelectToken,
  onSaveCustomDialogue,
  onDeleteCustomDialogue,
  onCompleteDialogue,
  onToggleDialogueComplete,
}) => {
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const allTopics = useMemo(
    () => [...customDialogues, ...ENRICHED_CURATED_DIALOGUES],
    [customDialogues]
  );

  const categories = useMemo(() => {
    const cats = Array.from(new Set(allTopics.map((t) => t.category)));
    return ['Tümü', ...cats];
  }, [allTopics]);

  const [activeCategory, setActiveCategory] = useState<string>('Tümü');
  const [activeTopicId, setActiveTopicId] = useState<string>(ENRICHED_CURATED_DIALOGUES[0].id);

  const visibleTopics = useMemo(() => {
    if (activeCategory === 'Tümü') return allTopics;
    return allTopics.filter((t) => t.category === activeCategory);
  }, [allTopics, activeCategory]);

  const activeTopic =
    visibleTopics.find((d) => d.id === activeTopicId) ||
    allTopics.find((d) => d.id === activeTopicId) ||
    visibleTopics[0] ||
    allTopics[0];

  const dialogueListRef = useRef<HTMLElement | null>(null);
  const dialogueReaderRef = useRef<HTMLElement | null>(null);
  const playTokenRef = useRef(0);

  const [mode, setMode] = useState<DialogueMode>('read');
  const [showTranslations, setShowTranslations] = useState(true);
  const [peekedLines, setPeekedLines] = useState<Record<string, boolean>>({});
  const [playingLineIdx, setPlayingLineIdx] = useState<number>(-1);
  const [speakingExprKey, setSpeakingExprKey] = useState<string | null>(null);

  const [showGenerator, setShowGenerator] = useState(false);
  const [genTopic, setGenTopic] = useState('');
  const [genLevel, setGenLevel] = useState<CEFRLevel>('A2');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isCompleted = activeTopic ? completedDialogueIds.has(activeTopic.id) : false;

  const handleSelectCategory = (cat: string) => {
    setActiveCategory(cat);
    const matching = cat === 'Tümü' ? allTopics : allTopics.filter((t) => t.category === cat);
    if (matching.length > 0 && !matching.some((t) => t.id === activeTopic?.id)) {
      playTokenRef.current += 1;
      stopSpeech();
      setPlayingLineIdx(-1);
      setSpeakingExprKey(null);
      setActiveTopicId(matching[0].id);
      setMode('read');
      setPeekedLines({});
    }
  };

  const handleSelectTopic = (topicId: string) => {
    playTokenRef.current += 1;
    stopSpeech();
    setPlayingLineIdx(-1);
    setSpeakingExprKey(null);
    setActiveTopicId(topicId);
    setMode('read');
    setPeekedLines({});
    scrollToElement(dialogueReaderRef.current);
  };

  const handleDeleteCustomDialogue = (topicId: string) => {
    playTokenRef.current += 1;
    stopSpeech();
    setPlayingLineIdx(-1);
    setSpeakingExprKey(null);
    onDeleteCustomDialogue(topicId);
    if (activeTopicId === topicId) {
      setActiveTopicId(ENRICHED_CURATED_DIALOGUES[0].id);
      setMode('read');
      setPeekedLines({});
    }
  };

  const activeTopicIdx = visibleTopics.findIndex((d) => d.id === activeTopic?.id);
  const prevTopic = activeTopicIdx > 0 ? visibleTopics[activeTopicIdx - 1] : null;
  const nextTopic =
    activeTopicIdx >= 0 && activeTopicIdx < visibleTopics.length - 1
      ? visibleTopics[activeTopicIdx + 1]
      : null;

  const handlePlayLine = async (arabic: string, idx: number) => {
    const token = ++playTokenRef.current;
    setErrorMsg(null);
    setSpeakingExprKey(null);
    setPlayingLineIdx(idx);
    try {
      await speakArabic(arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === token) {
        setErrorMsg(err instanceof Error ? err.message : 'Seslendirme hatası oluştu.');
      }
    } finally {
      if (playTokenRef.current === token) {
        setPlayingLineIdx(-1);
      }
    }
  };

  const handleSpeakExpression = async (key: string, arabic: string) => {
    const token = ++playTokenRef.current;
    setErrorMsg(null);
    setPlayingLineIdx(-1);
    setSpeakingExprKey(key);
    try {
      await speakArabic(arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === token) {
        setErrorMsg(err instanceof Error ? err.message : 'Seslendirme hatası oluştu.');
      }
    } finally {
      if (playTokenRef.current === token) {
        setSpeakingExprKey(null);
      }
    }
  };

  const handlePlayDialogue = async () => {
    if (!activeTopic) return;
    if (playingLineIdx >= 0) {
      playTokenRef.current += 1;
      stopSpeech();
      setPlayingLineIdx(-1);
      return;
    }
    const token = ++playTokenRef.current;
    setErrorMsg(null);
    setSpeakingExprKey(null);
    await speakArabicSequence(
      activeTopic.lines.map((l) => l.arabic),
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

  const handleGenerateDialogue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim()) return;
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const created = await generateDialogue(genTopic, genLevel);
      onSaveCustomDialogue(created);
      setActiveCategory('Tümü');
      setActiveTopicId(created.id);
      setMode('read');
      setPeekedLines({});
      setGenTopic('');
      setShowGenerator(false);
      scrollToElement(dialogueReaderRef.current);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Diyalog oluşturulamadı.');
    } finally {
      setIsGenerating(false);
    }
  };

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Fasîh Arapça Diyalog Stüdyosu
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Günlük konuşmaları dinleyin, rol yaparak pratik yapın ve testle pekiştirin
            {' · '}
            <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
              {allTopics.filter((t) => completedDialogueIds.has(t.id)).length} /{' '}
              {allTopics.length} tamamlandı
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowGenerator((v) => !v)}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {showGenerator ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showGenerator ? 'Kapat' : 'Özel Diyalog Oluştur'}</span>
        </button>
      </div>

      {/* Generator Drawer with CEFR Level & Quick Topic Chips */}
      {showGenerator && (
        <form
          onSubmit={handleGenerateDialogue}
          className="rounded-2xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={genTopic}
              onChange={(e) => setGenTopic(e.target.value)}
              placeholder="Konu yazın (Örn: Otel rezervasyonu, Doktor muayenesi, Kütüphane)..."
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shrink-0 self-start sm:self-auto">
              {(['A1', 'A2', 'B1', 'B2'] as CEFRLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setGenLevel(lvl)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    genLevel === lvl
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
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
                  <span>6 Satır Üret</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400 mr-1">Hızlı öneriler:</span>
            {QUICK_TOPIC_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setGenTopic(s)}
                className="px-2.5 py-1 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition-colors cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        </form>
      )}

      <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Topic Sidebar */}
        <aside ref={dialogueListRef} className="lg:col-span-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleSelectCategory(cat)}
                className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeCategory === cat
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5">
            {visibleTopics.map((topic) => {
              const active = activeTopic?.id === topic.id;
              const done = completedDialogueIds.has(topic.id);
              return (
                <div
                  key={topic.id}
                  className={`relative rounded-2xl border transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/50 dark:border-teal-500 dark:bg-teal-950/25'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectTopic(topic.id)}
                    className="w-full text-left p-3.5 sm:p-4 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pr-6">
                      <span>
                        {topic.category}
                        {topic.level ? ` · ${topic.level}` : ''}
                      </span>
                      <span className="tabular-nums">{topic.lines.length} satır</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span className="truncate">{topic.title}</span>
                      {done && (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                          aria-label="Tamamlandı"
                        />
                      )}
                    </div>
                    <div
                      dir="rtl"
                      lang="ar"
                      className={`mt-1 ${fontClass} text-lg text-teal-800 dark:text-teal-300 truncate`}
                    >
                      {settings.showHarakat ? topic.titleAr : stripHarakat(topic.titleAr)}
                    </div>
                  </button>

                  {topic.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCustomDialogue(topic.id);
                      }}
                      className="absolute top-2.5 right-2.5 min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      title="Özel diyaloğu sil"
                      aria-label="Özel diyaloğu sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main Interactive Dialogue Card */}
        {activeTopic && (
          <section
            ref={dialogueReaderRef}
            className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
          >
            <header className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <button
                      type="button"
                      onClick={() => scrollToElement(dialogueListRef.current)}
                      className="lg:hidden inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer mr-1"
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>Konular</span>
                    </button>
                    <MessageSquare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>{activeTopic.category}</span>
                    {activeTopic.level && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {activeTopic.level}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{activeTopic.lines.length} replik</span>
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                    {activeTopic.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeTopic.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleDialogueComplete(activeTopic.id)}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 self-start ${
                    isCompleted
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isCompleted ? 'Tamamlandı' : 'Tamamlandı İşaretle'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5"
                  role="tablist"
                  aria-label="Diyalog çalışma modu"
                >
                  {(
                    [
                      { id: 'read', label: 'Okuma & Dinleme', Icon: BookOpen },
                      { id: 'roleplay', label: 'Rol Yapma', Icon: Users },
                      { id: 'quiz', label: 'Diyalog Testi', Icon: GraduationCap },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={mode === id}
                      onClick={() => {
                        stopSpeech();
                        setPlayingLineIdx(-1);
                        setMode(id);
                      }}
                      className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        mode === id
                          ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {mode === 'read' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTranslations((v) => !v);
                        setPeekedLines({});
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      {showTranslations ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Çeviriyi Gizle</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Çeviriyi Göster</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayDialogue}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors cursor-pointer"
                    >
                      {playingLineIdx >= 0 ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>Durdur</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Tümünü Dinle</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </header>

            <div className="p-5 sm:p-6 space-y-5">
              {mode === 'read' && (
                <>
                  <div className="space-y-3.5">
                    {activeTopic.lines.map((line, idx) => {
                      const isSpeakerA = idx % 2 === 0;
                      const isActiveLine = playingLineIdx === idx;
                      const isLineTranslationVisible =
                        showTranslations || !!peekedLines[line.id];

                      return (
                        <div
                          key={line.id}
                          className={`flex flex-col ${isSpeakerA ? 'items-start' : 'items-end'}`}
                        >
                          <div
                            className={`w-full sm:w-[92%] rounded-2xl border p-4 transition-colors ${
                              isActiveLine
                                ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/35'
                                : isSpeakerA
                                  ? 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/35'
                                  : 'border-teal-200/70 dark:border-teal-900/60 bg-white dark:bg-slate-900'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-2 text-xs min-w-0">
                                <span
                                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                    isSpeakerA
                                      ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
                                      : 'bg-teal-100 text-teal-800 dark:bg-teal-900/70 dark:text-teal-200'
                                  }`}
                                >
                                  {line.speakerTr.slice(0, 1).toUpperCase()}
                                </span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {line.speakerTr}
                                </span>
                                <span aria-hidden="true" className="text-slate-400">
                                  ·
                                </span>
                                <span
                                  dir="rtl"
                                  className={`${fontClass} text-base text-slate-600 dark:text-slate-300`}
                                >
                                  {line.speaker}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {!showTranslations && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPeekedLines((prev) => ({
                                        ...prev,
                                        [line.id]: !prev[line.id],
                                      }))
                                    }
                                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    title="Bu satırın çevirisini göster/gizle"
                                    aria-label="Bu satırın çevirisini göster veya gizle"
                                  >
                                    {peekedLines[line.id] ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handlePlayLine(line.arabic, idx)}
                                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition-colors cursor-pointer"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                  <span>Dinle</span>
                                </button>
                              </div>
                            </div>

                            <ArabicTokenView
                              sentence={line}
                              settings={settings}
                              selectedTokenId={selectedTokenId}
                              onSelectToken={onSelectToken}
                            />

                            {isLineTranslationVisible && (
                              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-200/60 dark:border-slate-800 pt-2.5">
                                {line.translationTr}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {activeTopic.keyExpressions && activeTopic.keyExpressions.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      <div className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Öne Çıkan Konuşma Kalıpları
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {activeTopic.keyExpressions.map((expr, eIdx) => {
                          const key = `${activeTopic.id}_expr_${eIdx}`;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handleSpeakExpression(key, expr.arabic)}
                              className="text-left rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-3.5 py-2.5 hover:border-teal-500 transition-colors cursor-pointer space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  dir="rtl"
                                  lang="ar"
                                  className={`${fontClass} text-lg font-bold text-slate-900 dark:text-slate-100`}
                                >
                                  {settings.showHarakat ? expr.arabic : stripHarakat(expr.arabic)}
                                </span>
                                {speakingExprKey === key ? (
                                  <Loader2 className="w-3.5 h-3.5 text-teal-600 animate-spin shrink-0" />
                                ) : (
                                  <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-400">
                                {expr.meaningTr}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {mode === 'roleplay' && (
                <DialogueRoleplayView
                  key={activeTopic.id}
                  topic={activeTopic}
                  settings={settings}
                  selectedTokenId={selectedTokenId}
                  onSelectToken={onSelectToken}
                  onPlayLine={handlePlayLine}
                  onComplete={() => {
                    onCompleteDialogue(activeTopic.id, 100);
                    setMode('read');
                  }}
                />
              )}

              {mode === 'quiz' && (
                <DialogueQuizView
                  key={activeTopic.id}
                  topic={activeTopic}
                  allTopics={allTopics}
                  settings={settings}
                  onSpeakText={handleSpeakExpression}
                  onComplete={(scorePct) => onCompleteDialogue(activeTopic.id, scorePct)}
                  onBackToRead={() => setMode('read')}
                />
              )}

              {(prevTopic || nextTopic) && (
                <footer className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  {prevTopic ? (
                    <button
                      type="button"
                      onClick={() => handleSelectTopic(prevTopic.id)}
                      className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                      className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-auto"
                    >
                      <span className="truncate max-w-[180px] sm:max-w-[240px]">
                        Sonraki: {nextTopic.title}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </footer>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
