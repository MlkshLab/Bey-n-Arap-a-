import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Layers,
  Loader2,
  Volume2,
  X,
} from 'lucide-react';
import type { ArabicToken, AppSettings } from '../types/arabic';
import { getPosColorClasses, getPosLabelTr, stripHarakat } from '../utils/arabicText';
import { resolveTokenSiga } from '../data/sarfVerificationEngine';
import { speakArabic, stopSpeech } from '../services/speechService';
import { WordTasrifPanel } from './WordTasrifPanel';

interface WordInspectorSheetProps {
  token: ArabicToken | null;
  contextSentence: string;
  isLoading?: boolean;
  isSaved: boolean;
  settings: AppSettings;
  onClose: () => void;
  onToggleSave: (token: ArabicToken, contextSentence: string) => void;
}

export const WordInspectorSheet: React.FC<WordInspectorSheetProps> = ({
  token,
  contextSentence,
  isLoading,
  isSaved,
  settings,
  onClose,
  onToggleSave,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingAlt, setSpeakingAlt] = useState<string | null>(null);
  const [audioErr, setAudioErr] = useState<string | null>(null);
  const [showTasrif, setShowTasrif] = useState(false);
  const [tasrifTargetWord, setTasrifTargetWord] = useState<string>('');
  const playTokenRef = useRef(0);

  const defaultTasrifWord =
    token?.attachedPronoun && token?.stem ? token.stem : token?.surface || '';

  useEffect(() => {
    playTokenRef.current += 1;
    stopSpeech();
    setIsSpeaking(false);
    setSpeakingAlt(null);
    setShowTasrif(false);
    setAudioErr(null);
    setTasrifTargetWord(
      token?.attachedPronoun && token?.stem ? token.stem : token?.surface || ''
    );
  }, [token?.id, token?.surface, token?.stem, token?.attachedPronoun]);

  useEffect(() => {
    return () => {
      playTokenRef.current += 1;
      stopSpeech();
    };
  }, []);

  if (!token && !isLoading) return null;

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';
  const tokenSiga = token ? resolveTokenSiga(token) : '';

  const handleClose = () => {
    playTokenRef.current += 1;
    stopSpeech();
    setIsSpeaking(false);
    setSpeakingAlt(null);
    onClose();
  };

  const handlePlay = async () => {
    if (!token) return;
    const reqToken = ++playTokenRef.current;
    setAudioErr(null);
    setSpeakingAlt(null);
    setIsSpeaking(true);
    try {
      await speakArabic(token.surface, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === reqToken) {
        setAudioErr(err instanceof Error ? err.message : 'Seslendirme başarısız oldu.');
      }
    } finally {
      if (playTokenRef.current === reqToken) {
        setIsSpeaking(false);
      }
    }
  };

  const handlePlayAlt = async (arabicText: string) => {
    const reqToken = ++playTokenRef.current;
    setAudioErr(null);
    setIsSpeaking(false);
    setSpeakingAlt(arabicText);
    try {
      await speakArabic(arabicText, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === reqToken) {
        setAudioErr(err instanceof Error ? err.message : 'Seslendirme başarısız oldu.');
      }
    } finally {
      if (playTokenRef.current === reqToken) {
        setSpeakingAlt(null);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-sm p-0 md:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lügat ve Kök Penceresi"
        className="w-full md:max-w-3xl rounded-t-3xl md:rounded-2xl bg-white dark:bg-slate-900 border-t md:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Lügat &amp; Kök Penceresi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sarf, vezin, okunuş vecihleri ve çekim cetveli
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Pencereyi kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isLoading || !token ? (
          <div className="p-8 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
            <p className="text-sm">Kelime kökü ve vezni analiz ediliyor...</p>
          </div>
        ) : (
          <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            {/* Hero word + audio */}
            <div className="flex items-center justify-between gap-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200/70 dark:border-slate-700/60">
              <button
                type="button"
                onClick={handlePlay}
                disabled={isSpeaking}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors shrink-0 cursor-pointer disabled:opacity-60"
                aria-label="Kelimeyi sesli dinle"
              >
                {isSpeaking ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>

              <div className="text-right flex-1 min-w-0">
                <div
                  dir="rtl"
                  lang="ar"
                  className={`${fontClass} text-4xl font-bold leading-snug ${getPosColorClasses(
                    token.pos,
                    true
                  )}`}
                >
                  {token.attachedPronoun ? (
                    <>
                      <span>{token.stem}</span>
                      <span className="text-violet-700 dark:text-violet-300">
                        {token.attachedPronoun}
                      </span>
                    </>
                  ) : (
                    token.surface
                  )}
                </div>
                <div className="mt-1 flex items-center justify-end gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{token.phonetic}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="rtl">{stripHarakat(token.surface)}</span>
                </div>
              </div>
            </div>

            {audioErr && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{audioErr}</p>
            )}

            {/* Attached pronoun split detail */}
            {token.attachedPronoun && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/50 px-4 py-3 text-sm">
                <span className="text-slate-700 dark:text-slate-200 font-medium">
                  Bitişik Zamir Ayrımı
                </span>
                <div className="flex items-center gap-2">
                  <span dir="rtl" className={`${fontClass} text-xl text-slate-900 dark:text-slate-100`}>
                    {token.stem} +{' '}
                    <span className="text-violet-700 dark:text-violet-300 font-bold">
                      {token.attachedPronoun}
                    </span>
                  </span>
                  {token.attachedPronounMeaning && (
                    <span className="text-xs text-violet-700 dark:text-violet-300">
                      ({token.attachedPronounMeaning})
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Morphological grid */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Asıl Anlamı</div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {token.meaningTr}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Kelime Türü</div>
                <div className={`mt-1 font-semibold ${getPosColorClasses(token.pos, true)}`}>
                  {getPosLabelTr(token.pos)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Sülâsî Kök (3 Harf)</div>
                <div
                  dir="rtl"
                  className={`${fontClass} mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100`}
                >
                  {token.root || '-'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Vezin / Kalıp</div>
                <div
                  dir="rtl"
                  className={`${fontClass} mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100`}
                >
                  {token.pattern || '-'}
                </div>
              </div>
              <div className="col-span-2 rounded-xl border border-teal-200/80 dark:border-teal-900/50 bg-teal-50/40 dark:bg-teal-950/20 p-3">
                <div className="text-xs text-teal-700 dark:text-teal-400">Sîga (Kip · Şahıs · Tür)</div>
                <div className="mt-1 font-semibold text-teal-950 dark:text-teal-200">
                  {tokenSiga}
                </div>
              </div>
            </div>

            {token.grammarNote && (
              <div className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3 leading-relaxed">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Sarf &amp; Bâb İzahı:{' '}
                </span>
                {token.grammarNote}
              </div>
            )}

            {/* Alternative Readings / Vecihler directly listed below primary reading */}
            {token.alternativeReadings && token.alternativeReadings.length > 0 && (
              <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  Diğer Okunuş Vecihleri (Alternatif Hareke &amp; Kalıplar):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {token.alternativeReadings.map((alt, idx) => (
                    <div
                      key={`${alt.vocalizedAr}-${idx}`}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {alt.meaningTr}
                        </div>
                        <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          {alt.babNameTr} • {alt.pattern}
                        </div>
                        {alt.siga && (
                          <div className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
                            Sîga: {alt.siga}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {alt.explanationTr}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePlayAlt(alt.vocalizedAr)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                          title="Bu okunuşu dinle"
                        >
                          {speakingAlt === alt.vocalizedAr ? (
                            <Loader2 className="w-3 h-3 animate-spin text-teal-600" />
                          ) : (
                            <Volume2 className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                          )}
                          <span
                            dir="rtl"
                            className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}
                          >
                            {alt.vocalizedAr}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTasrifTargetWord(alt.vocalizedAr);
                            setShowTasrif(true);
                          }}
                          className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                        >
                          Çekimini Gör →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Optional Expandable Tasrif & Kalıplar Section */}
            {token.pos === 'harf' && (!token.root || token.root === '-') ? (
              <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-900 dark:text-amber-300">
                Bu kelime <strong>harf / edat (mebnî)</strong> sınıfındadır; fiil veya müştak isim gibi 14 şahıs ve 24 Emsile çekim cetveli bulunmaz.
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTasrifTargetWord(defaultTasrifWord);
                    setShowTasrif((prev) => !prev);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/30 px-4 py-2.5 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100/70 dark:hover:bg-teal-950/50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Layers className="w-4 h-4" />
                    <span>
                      Tam Çekim Cetvelini Göster (24 Emsile-i Muhtelife &amp; 14 Şahıs Muttaride)
                    </span>
                  </span>
                  {showTasrif ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showTasrif && (
                  <WordTasrifPanel
                    key={`${token.id}-${tasrifTargetWord || defaultTasrifWord}`}
                    word={tasrifTargetWord || defaultTasrifWord}
                    root={token.root}
                    context={contextSentence}
                    settings={settings}
                    alternativeReadings={token.alternativeReadings}
                  />
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => onToggleSave(token, contextSentence)}
              className={`w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                isSaved
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
              }`}
            >
              {isSaved ? (
                <>
                  <BookmarkCheck className="w-4 h-4" />
                  <span>Kelime Kumbarasında Kayıtlı (Çıkar)</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-4 h-4" />
                  <span>Kelime Kumbarama Ekle</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
