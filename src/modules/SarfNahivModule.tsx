import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Loader2,
  PenTool,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { AppSettings, ArabicSentence, ArabicToken } from '../types/arabic';
import { SARF_PRACTICE_SENTENCES } from '../data/storiesData';
import { ArabicTokenView } from '../components/ArabicTokenView';
import { IrabAnalyzerView } from '../components/IrabAnalyzerView';
import { ReaderToolbar } from '../components/ReaderToolbar';
import { TashkeelPracticeView } from '../components/TashkeelPracticeView';
import { WordTasrifPanel } from '../components/WordTasrifPanel';
import { analyzeArabicPassage } from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, stopSpeech } from '../services/speechService';
import { scrollToElement, scrollToTop } from '../utils/scrollNavigation';

type SarfSubTab = 'sarf' | 'irab' | 'tashkeel';

interface SarfNahivModuleProps {
  settings: AppSettings;
  selectedTokenId: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

export const SarfNahivModule: React.FC<SarfNahivModuleProps> = ({
  settings,
  selectedTokenId,
  onUpdateSettings,
  onSelectToken,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SarfSubTab>('sarf');
  const [customInput, setCustomInput] = useState('');
  const [autoOpenTasrif, setAutoOpenTasrif] = useState(true);
  const [customSentences, setCustomSentences] = useState<ArabicSentence[]>(() =>
    loadLocalJson<ArabicSentence[]>('beyan_sarf_custom_sentences_v3', [])
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [hiddenTranslations, setHiddenTranslations] = useState<Record<string, boolean>>({});
  const [openTasrifCards, setOpenTasrifCards] = useState<Record<string, boolean>>({});
  const [selectedTasrifTokenIdx, setSelectedTasrifTokenIdx] = useState<Record<string, number>>({});
  const resultsGridRef = useRef<HTMLDivElement | null>(null);
  const playTokenRef = useRef(0);

  useEffect(() => {
    saveLocalJson('beyan_sarf_custom_sentences_v3', customSentences);
  }, [customSentences]);

  useEffect(() => {
    return () => {
      playTokenRef.current += 1;
      stopSpeech();
    };
  }, []);

  const allSentences = [...customSentences, ...SARF_PRACTICE_SENTENCES];

  const handleAnalyzeCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customInput.trim()) return;
    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const analyzed = await analyzeArabicPassage(customInput);
      if (analyzed.length === 0) {
        setErrorMsg('Metin çözümlenemedi. Lütfen geçerli bir Arapça kelime veya cümle girin.');
      } else {
        setCustomSentences((prev) => [...analyzed, ...prev]);
        if (autoOpenTasrif && analyzed[0]) {
          setOpenTasrifCards((prev) => ({ ...prev, [analyzed[0].id]: true }));
        }
        setCustomInput('');
        scrollToElement(resultsGridRef.current);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analiz sırasında bir hata oluştu.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRemoveCustom = (id: string) => {
    setCustomSentences((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSpeakSentence = async (sentence: ArabicSentence) => {
    const token = ++playTokenRef.current;
    setSpeakingId(sentence.id);
    setErrorMsg(null);
    try {
      await speakArabic(sentence.arabic, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === token) {
        setErrorMsg(err instanceof Error ? err.message : 'Seslendirme başarısız oldu.');
      }
    } finally {
      if (playTokenRef.current === token) {
        setSpeakingId(null);
      }
    }
  };

  const toggleTranslation = (id: string) => {
    setHiddenTranslations((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleTasrif = (sentence: ArabicSentence) => {
    setOpenTasrifCards((prev) => {
      const next = !prev[sentence.id];
      return { ...prev, [sentence.id]: next };
    });
    if (selectedTasrifTokenIdx[sentence.id] === undefined) {
      const defaultIdx = Math.max(
        0,
        sentence.tokens.findIndex((t) => t.pos === 'fiil' || t.pos === 'isim')
      );
      setSelectedTasrifTokenIdx((prev) => ({ ...prev, [sentence.id]: defaultIdx }));
    }
  };

  const handleSwitchSubTab = (tab: SarfSubTab) => {
    playTokenRef.current += 1;
    stopSpeech();
    setSpeakingId(null);
    setActiveSubTab(tab);
    scrollToTop();
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tab Switcher */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {activeSubTab === 'sarf'
              ? 'Sarf & Nahiv Okuma Stüdyosu'
              : activeSubTab === 'irab'
                ? 'Metin İ‘râb Çözümleme'
                : 'Harekeleme Atölyesi'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {activeSubTab === 'sarf'
              ? 'Kelimeleri türüne göre renklerle takip edin, bitişik zamirleri kök kelimeden ayırarak görün, diğer okunuş vecihlerini ve 24 Emsile-i Muhtelife ile 14 şahıs çekim tablosunu inceleyin.'
              : activeSubTab === 'irab'
                ? 'Kelimeye dokunun; öge, i‘râb hâli, alâmet ve âmil–ma‘mûl bağını tek bakışta görün.'
                : 'Harekesiz metin veya sayfa fotoğrafı yükleyin, harf harf kendi harekelerinizi verin; kontrol edip doğru harekeli hâlini Sarf ve İ‘râb açıklamalarıyla görün.'}
          </p>
        </div>

        {/* Three-Way Sub-Tab Switcher */}
        <div
          className="inline-flex flex-wrap self-start lg:self-end rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shrink-0"
          role="tablist"
          aria-label="Sarf ve Nahiv alt sekmeleri"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'sarf'}
            onClick={() => handleSwitchSubTab('sarf')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'sarf'
                ? 'bg-teal-700 text-white dark:bg-teal-600'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Sarf &amp; Okuma</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'irab'}
            onClick={() => handleSwitchSubTab('irab')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'irab'
                ? 'bg-teal-700 text-white dark:bg-teal-600'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>İ‘râb Çözümleme</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'tashkeel'}
            onClick={() => handleSwitchSubTab('tashkeel')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'tashkeel'
                ? 'bg-teal-700 text-white dark:bg-teal-600'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span>Harekeleme</span>
          </button>
        </div>
      </section>

      {activeSubTab === 'irab' ? (
        <IrabAnalyzerView
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onSelectToken={onSelectToken}
        />
      ) : activeSubTab === 'tashkeel' ? (
        <TashkeelPracticeView
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onSelectToken={onSelectToken}
        />
      ) : (
        <>
          {/* Color + Text Legend */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl px-4 py-2.5 w-fit">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 dark:bg-sky-400" />
              <span>İsim (Mavi)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-400" />
              <span>Fiil (Yeşil)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-600 dark:bg-amber-400" />
              <span>Harf / Edat (Amber)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-600 dark:bg-violet-400" />
              <span>Bitişik Zamir (Mor)</span>
            </span>
          </div>

          <ReaderToolbar settings={settings} onUpdateSettings={onUpdateSettings} />

          {/* Custom Arabic Word / Passage Analyzer */}
          <form
            onSubmit={handleAnalyzeCustom}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3"
          >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="custom-arabic-input"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Kendi Arapça Kelimenizi veya Metninizi Çözümleyin
          </label>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Tek kelime (örn. أفعل، تحتاجون) veya tam cümle yapıştırabilirsiniz
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <textarea
            id="custom-arabic-input"
            dir="rtl"
            lang="ar"
            rows={2}
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="Örn: أفعل veya تحتاجون veya ذهب الطالب إلى المدرسة..."
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-lg font-arabic-scheherazade text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:text-sm placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <button
            type="submit"
            disabled={isAnalyzing || !customInput.trim()}
            className="min-h-[44px] sm:self-stretch inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Çözümleniyor...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Sarf &amp; Nahiv Çözümle</span>
              </>
            )}
          </button>
        </div>

        {/* Optional Auto-Expand Tasrif Toggle */}
        <div className="flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoOpenTasrif}
              onChange={(e) => setAutoOpenTasrif(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>
              Çözümleme sonrası <strong>24 Emsile-i Muhtelife ve 14 şahıs çekim tablosunu</strong> otomatik aç
            </span>
          </label>
        </div>

        {errorMsg && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
        )}
      </form>

      {/* Sentence Cards Grid */}
      <div ref={resultsGridRef} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {allSentences.map((sentence, idx) => {
          const isTranslationHidden = !!hiddenTranslations[sentence.id];
          const isTasrifOpen = !!openTasrifCards[sentence.id];
          const pronounTokens = sentence.tokens.filter((tk) => tk.attachedPronoun);
          const tokensWithAlternatives = sentence.tokens.filter(
            (tk) => tk.alternativeReadings && tk.alternativeReadings.length > 0
          );
          const isCustomCard = customSentences.some((cs) => cs.id === sentence.id);

          const defaultTokenIdx = Math.max(
            0,
            sentence.tokens.findIndex((t) => t.pos === 'fiil' || t.pos === 'isim')
          );
          const currentTokenIdx =
            selectedTasrifTokenIdx[sentence.id] !== undefined
              ? selectedTasrifTokenIdx[sentence.id]
              : defaultTokenIdx;
          const activeTasrifToken =
            sentence.tokens[currentTokenIdx] || sentence.tokens[0] || null;

          return (
            <article
              key={`${sentence.id}-${idx}`}
              className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 ${
                isTasrifOpen ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate font-medium">
                    {sentence.grammarFocus || 'Sarf & Nahiv Çözümlemesi'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isCustomCard && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustom(sentence.id)}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                        title="Bu çözümlemeyi kaldır"
                        aria-label="Bu çözümlemeyi kaldır"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleTranslation(sentence.id)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title={isTranslationHidden ? 'Türkçe anlamı göster' : 'Türkçe anlamı gizle'}
                      aria-label="Türkçe anlamı aç veya gizle"
                    >
                      {isTranslationHidden ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSpeakSentence(sentence)}
                      disabled={speakingId === sentence.id}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-950/50 dark:hover:text-teal-300 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {speakingId === sentence.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>Dinle</span>
                    </button>
                  </div>
                </div>

                {/* Interactive Tokenized Sentence */}
                <div className="py-2">
                  <ArabicTokenView
                    sentence={sentence}
                    settings={settings}
                    selectedTokenId={selectedTokenId}
                    onSelectToken={onSelectToken}
                  />
                </div>

                {/* Attached Pronouns Quick Strip */}
                {pronounTokens.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-violet-700 dark:text-violet-300">
                      Bitişik Zamirler:
                    </span>
                    {pronounTokens.map((pt, pIdx) => (
                      <button
                        key={`${pt.id}-p-${pIdx}`}
                        type="button"
                        onClick={() => onSelectToken(pt, sentence.arabic)}
                        className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                      >
                        <span dir="rtl" className="font-arabic-scheherazade text-base">
                          {pt.stem} +{' '}
                          <span className="text-violet-700 dark:text-violet-300 font-bold">
                            {pt.attachedPronoun}
                          </span>
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          ({pt.attachedPronounMeaning || 'zamir'})
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Alternative Readings / Vecihler Strip directly below primary reading */}
                {tokensWithAlternatives.length > 0 && !isTasrifOpen && (
                  <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-1.5">
                    <div className="text-xs font-bold text-amber-900 dark:text-amber-300">
                      Diğer Okunuş Vecihleri (Alternatif Hareke &amp; Kalıplar):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {tokensWithAlternatives.flatMap((tk) =>
                        (tk.alternativeReadings || []).map((alt, aIdx) => (
                          <button
                            key={`${tk.id}-alt-${aIdx}`}
                            type="button"
                            onClick={() => onSelectToken(tk, sentence.arabic)}
                            className="inline-flex items-center gap-2 rounded-lg border border-amber-200/90 dark:border-amber-800/70 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs hover:border-teal-600 transition-colors cursor-pointer"
                          >
                            <span
                              dir="rtl"
                              className="font-arabic-scheherazade text-lg font-bold text-slate-900 dark:text-slate-100"
                            >
                              {alt.vocalizedAr}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {alt.meaningTr}
                            </span>
                            <span className="text-[11px] text-amber-700 dark:text-amber-400">
                              ({alt.babNameTr})
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {!isTranslationHidden ? (
                    <div className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300 flex-1 min-w-[200px]">
                      <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                      <span>{sentence.translationTr}</span>
                    </div>
                  ) : (
                    <div className="text-xs italic text-slate-400">Türkçe anlam gizlendi</div>
                  )}

                  {/* Optional Tasrif & Kalıplar Toggle Button */}
                  <button
                    type="button"
                    onClick={() => toggleTasrif(sentence)}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      isTasrifOpen
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'bg-teal-50 text-teal-800 border border-teal-200/80 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>24 Emsile &amp; 14 Şahıs Çekimi</span>
                    {isTasrifOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Expanded Optional Tasrif & Kalıplar Section */}
                {isTasrifOpen && activeTasrifToken && (
                  <div className="pt-2 space-y-3">
                    {sentence.tokens.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                          Çekimi gösterilen kelime:
                        </span>
                        {sentence.tokens.map((tk, tIdx) => {
                          const isSelected = tIdx === currentTokenIdx;
                          return (
                            <button
                              key={`${tk.id}-sel-${tIdx}`}
                              type="button"
                              onClick={() =>
                                setSelectedTasrifTokenIdx((prev) => ({
                                  ...prev,
                                  [sentence.id]: tIdx,
                                }))
                              }
                              className={`px-3 py-1 rounded-lg text-base font-arabic-scheherazade transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-teal-700 text-white font-bold'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                              dir="rtl"
                            >
                              {tk.surface}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <WordTasrifPanel
                      key={`${sentence.id}-${activeTasrifToken.id}-${activeTasrifToken.stem || activeTasrifToken.surface}`}
                      word={
                        activeTasrifToken.attachedPronoun && activeTasrifToken.stem
                          ? activeTasrifToken.stem
                          : activeTasrifToken.surface
                      }
                      root={activeTasrifToken.root}
                      context={sentence.arabic}
                      settings={settings}
                      alternativeReadings={activeTasrifToken.alternativeReadings}
                    />
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
};
