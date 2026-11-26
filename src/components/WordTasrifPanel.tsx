import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, Volume2 } from 'lucide-react';
import type { AlternativeReading, AppSettings, WordTasrifResult } from '../types/arabic';
import { fetchWordTasrif } from '../services/aiApi';
import { speakArabic, stopSpeech } from '../services/speechService';
import { stripHarakat } from '../utils/arabicText';

interface WordTasrifPanelProps {
  word: string;
  root?: string;
  context?: string;
  settings: AppSettings;
  alternativeReadings?: AlternativeReading[];
}

type TasrifTab = 'muttaride' | 'muhtelife' | 'derivatives';

export const WordTasrifPanel: React.FC<WordTasrifPanelProps> = ({
  word,
  root = '',
  context = '',
  settings,
  alternativeReadings = [],
}) => {
  const [overrideTarget, setOverrideTarget] = useState<{
    baseWord: string;
    selectedWord: string;
  } | null>(null);
  const activeWord =
    overrideTarget && overrideTarget.baseWord === word ? overrideTarget.selectedWord : word;
  const setActiveWord = (nextWord: string) => {
    setOverrideTarget(nextWord === word ? null : { baseWord: word, selectedWord: nextWord });
  };
  const [activeTab, setActiveTab] = useState<TasrifTab>('muttaride');
  const [showMechulCols, setShowMechulCols] = useState(true);
  const [data, setData] = useState<WordTasrifResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const playTokenRef = useRef(0);

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  const renderAr = (text: string) => (settings.showHarakat ? text : stripHarakat(text));

  useEffect(() => {
    let cancelled = false;
    if (!activeWord.trim()) return;

    setLoading(true);
    setError(null);
    fetchWordTasrif(activeWord, root, context)
      .then((res) => {
        if (!cancelled) {
          setData(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Çekim tablosu alınamadı.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeWord, root, context]);

  useEffect(() => {
    return () => {
      playTokenRef.current += 1;
      stopSpeech();
    };
  }, []);

  const handlePlay = async (arabicText: string) => {
    const clean = arabicText.trim();
    if (!clean || clean === '-') return;
    const token = ++playTokenRef.current;
    setSpeakingText(clean);
    try {
      await speakArabic(clean, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch {
      // Ignore playback error
    } finally {
      if (playTokenRef.current === token) {
        setSpeakingText(null);
      }
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-teal-200/80 dark:border-teal-900/60 bg-teal-50/40 dark:bg-teal-950/20 p-6 flex flex-col items-center justify-center gap-2.5 text-slate-600 dark:text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-teal-600 dark:text-teal-400" />
        <p className="text-xs font-medium text-center">
          <span dir="rtl" className={`${fontClass} text-base font-bold mx-1`}>
            {activeWord}
          </span>{' '}
          kelimesinin 24 Emsile-i Muhtelife kalıbı ve 14 şahıs çekimi hazırlanıyor...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 p-4 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setError(null);
            fetchWordTasrif(activeWord, root, context)
              .then(setData)
              .catch((e) => setError(e instanceof Error ? e.message : 'Hata oluştu'))
              .finally(() => setLoading(false));
          }}
          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer shrink-0"
        >
          Tekrar Dene
        </button>
      </div>
    );
  }

  if (!data) return null;

  const bareTarget = stripHarakat(activeWord).trim();
  const mergedAlternatives =
    alternativeReadings.length > 0 ? alternativeReadings : data.alternativeReadings || [];

  return (
    <div className="rounded-2xl border border-teal-200/80 dark:border-teal-900/60 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-4">
      {/* Top Morphological Summary Banner */}
      <div className="flex flex-col gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-teal-800 dark:text-teal-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{data.babNameTr}</span>
            </span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              {data.aksamTr}
            </span>
            {data.root && (
              <>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  Kök:{' '}
                  <strong dir="rtl" className={`${fontClass} text-sm text-slate-900 dark:text-slate-100`}>
                    {data.root}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        {data.summaryNoteTr && (
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {data.summaryNoteTr}
          </p>
        )}
      </div>

      {/* Alternative Readings / Vecihler Switcher */}
      {mergedAlternatives.length > 0 && (
        <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-300">
              Bu Harf İskeletinin Diğer Okunuş Vecihleri:
            </span>
            {activeWord !== word && (
              <button
                type="button"
                onClick={() => setActiveWord(word)}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
              >
                Asıl Okunuşa Dön ({word})
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {mergedAlternatives.map((alt, idx) => {
              const isSelected = activeWord === alt.vocalizedAr;
              return (
                <div
                  key={`${alt.vocalizedAr}-${idx}`}
                  className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/80 dark:bg-teal-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {alt.meaningTr}
                      </span>
                    </div>
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                      {alt.babNameTr} • {alt.pattern}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {alt.explanationTr}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePlay(alt.vocalizedAr)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                      title="Bu okunuşu sesli dinle"
                    >
                      <Volume2 className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                      <span dir="rtl" className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}>
                        {renderAr(alt.vocalizedAr)}
                      </span>
                    </button>
                    {alt.pos === 'fiil' && !isSelected && (
                      <button
                        type="button"
                        onClick={() => setActiveWord(alt.vocalizedAr)}
                        className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                      >
                        Bu Vechin Çekimini Aç →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3 Sub-Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('muttaride')}
          className={`min-h-[38px] rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
            activeTab === 'muttaride'
              ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          14 Şahıs Çekimi (Muttaride)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('muhtelife')}
          className={`min-h-[38px] rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
            activeTab === 'muhtelife'
              ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          24 Emsile-i Muhtelife
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('derivatives')}
          className={`min-h-[38px] rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
            activeTab === 'derivatives'
              ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Diğer Bâb &amp; Türevler
        </button>
      </div>

      {/* TAB 1: 14 Şahıs Çekimi (Muttaride) */}
      {activeTab === 'muttaride' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Tam 14 şahıs (Gâib, Gâibe, Muhâtab, Muhâtaba, Mütekellim) çekim cetveli
            </span>
            <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showMechulCols}
                onChange={(e) => setShowMechulCols(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Mâzi &amp; Muzâri Meçhûl Sütunlarını Göster</span>
            </label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3 font-semibold"># / Zamir / Sîga</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Mâzi Mâlûm</th>
                  {showMechulCols && (
                    <th className="py-2.5 px-3 font-semibold text-right">Mâzi Meçhûl</th>
                  )}
                  <th className="py-2.5 px-3 font-semibold text-right">Muzâri Mâlûm</th>
                  {showMechulCols && (
                    <th className="py-2.5 px-3 font-semibold text-right">Muzâri Meçhûl</th>
                  )}
                  <th className="py-2.5 px-3 font-semibold text-right">Emir (Gâib/Hâzır)</th>
                  <th className="py-2.5 px-3 font-semibold">Türkçe Anlamı</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {data.muttaride.map((row, idx) => {
                  const isMatchedRow =
                    stripHarakat(row.maziAr).trim() === bareTarget ||
                    stripHarakat(row.muzariAr).trim() === bareTarget ||
                    stripHarakat(row.emirAr).trim() === bareTarget;

                  return (
                    <tr
                      key={`${row.pronounAr}-${idx}`}
                      className={
                        isMatchedRow
                          ? 'bg-teal-50/90 dark:bg-teal-950/40 font-medium'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2.5 px-3 align-middle">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-400 w-4">
                            {idx + 1}.
                          </span>
                          <span
                            dir="rtl"
                            className={`${fontClass} text-lg font-bold text-violet-700 dark:text-violet-300`}
                          >
                            {renderAr(row.pronounAr)}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.sigaLabelTr}
                          </span>
                        </div>
                      </td>

                      {/* Mazi Malum */}
                      <td className="py-2.5 px-3 text-right align-middle">
                        <button
                          type="button"
                          onClick={() => handlePlay(row.maziAr)}
                          className="inline-flex items-center justify-end gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                          title="Mâzi Mâlûm sîgasını dinle"
                        >
                          <span
                            dir="rtl"
                            className={`${fontClass} text-xl font-bold text-slate-900 dark:text-slate-100`}
                          >
                            {renderAr(row.maziAr)}
                          </span>
                          {speakingText === row.maziAr ? (
                            <Loader2 className="w-3 h-3 animate-spin text-teal-600 shrink-0" />
                          ) : (
                            <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </button>
                      </td>

                      {/* Mazi Mechul */}
                      {showMechulCols && (
                        <td className="py-2.5 px-3 text-right align-middle">
                          {row.maziMechulAr && row.maziMechulAr !== '-' ? (
                            <button
                              type="button"
                              onClick={() => handlePlay(row.maziMechulAr!)}
                              className="inline-flex items-center justify-end gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                              title="Mâzi Meçhûl sîgasını dinle"
                            >
                              <span
                                dir="rtl"
                                className={`${fontClass} text-xl font-bold text-slate-600 dark:text-slate-300`}
                              >
                                {renderAr(row.maziMechulAr)}
                              </span>
                              {speakingText === row.maziMechulAr ? (
                                <Loader2 className="w-3 h-3 animate-spin text-teal-600 shrink-0" />
                              ) : (
                                <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                              )}
                            </button>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}

                      {/* Muzari Malum */}
                      <td className="py-2.5 px-3 text-right align-middle">
                        <button
                          type="button"
                          onClick={() => handlePlay(row.muzariAr)}
                          className="inline-flex items-center justify-end gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                          title="Muzâri Mâlûm sîgasını dinle"
                        >
                          <span
                            dir="rtl"
                            className={`${fontClass} text-xl font-bold text-emerald-700 dark:text-emerald-300`}
                          >
                            {renderAr(row.muzariAr)}
                          </span>
                          {speakingText === row.muzariAr ? (
                            <Loader2 className="w-3 h-3 animate-spin text-teal-600 shrink-0" />
                          ) : (
                            <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </button>
                      </td>

                      {/* Muzari Mechul */}
                      {showMechulCols && (
                        <td className="py-2.5 px-3 text-right align-middle">
                          {row.muzariMechulAr && row.muzariMechulAr !== '-' ? (
                            <button
                              type="button"
                              onClick={() => handlePlay(row.muzariMechulAr!)}
                              className="inline-flex items-center justify-end gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                              title="Muzâri Meçhûl sîgasını dinle"
                            >
                              <span
                                dir="rtl"
                                className={`${fontClass} text-xl font-bold text-sky-700 dark:text-sky-300`}
                              >
                                {renderAr(row.muzariMechulAr)}
                              </span>
                              {speakingText === row.muzariMechulAr ? (
                                <Loader2 className="w-3 h-3 animate-spin text-teal-600 shrink-0" />
                              ) : (
                                <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                              )}
                            </button>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}

                      {/* Emir */}
                      <td className="py-2.5 px-3 text-right align-middle">
                        {row.emirAr && row.emirAr !== '-' ? (
                          <button
                            type="button"
                            onClick={() => handlePlay(row.emirAr)}
                            className="inline-flex items-center justify-end gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
                            title="Emir sîgasını dinle"
                          >
                            <span
                              dir="rtl"
                              className={`${fontClass} text-xl font-bold text-amber-700 dark:text-amber-300`}
                            >
                              {renderAr(row.emirAr)}
                            </span>
                            {speakingText === row.emirAr ? (
                              <Loader2 className="w-3 h-3 animate-spin text-teal-600 shrink-0" />
                            ) : (
                              <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                          </button>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 align-middle">
                        {row.meaningTr}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Tam 24 Emsile-i Muhtelife */}
      {activeTab === 'muhtelife' && (
        <div className="space-y-2.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Klasik Medrese tertibiyle tam <strong>24 Emsile-i Muhtelife</strong> sîgası (Mâzi, Muzâri, Masdar, İsm-i Fâil, İsm-i Mef‘ûl, Cahd-ı Mutlak, Cahd-ı Müstağrak, Nefy-i Hâl, Nefy-i İstikbâl, Te’kîd-i Nefy-i İstikbâl, Emr-i Gâib, Nehy-i Gâib, Emr-i Hâzır, Nehy-i Hâzır, İsm-i Zaman/Mekân, İsm-i Âlet, Merre, Nev‘, Tasğîr, Mensûb, Mübâlağa, Tafdîl, Taaccüb-i Evvel ve Sânî):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {data.muhtelife.map((item, idx) => (
              <div
                key={`${item.kalipNameTr}-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-bold text-teal-800 dark:text-teal-300">
                      {item.kalipNameTr}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <span
                      dir="rtl"
                      className={`${fontClass} text-sm font-semibold text-slate-500 dark:text-slate-400`}
                    >
                      {renderAr(item.pattern)}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {item.meaningTr}
                  </div>
                  {item.phonetic && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Okunuş: {item.phonetic}
                    </div>
                  )}
                  {item.usageNoteTr && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300 pt-0.5">
                      Not: {item.usageNoteTr}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handlePlay(item.arabic)}
                  className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 px-3 py-2 hover:border-teal-500 transition-colors cursor-pointer shrink-0"
                  title="Kalıbı sesli dinle"
                >
                  {speakingText === item.arabic ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  )}
                  <span
                    dir="rtl"
                    className={`${fontClass} text-2xl font-bold text-slate-900 dark:text-slate-100`}
                  >
                    {renderAr(item.arabic)}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Kökün Diğer Bâbları & Türevleri */}
      {activeTab === 'derivatives' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {data.derivatives.map((item, idx) => (
            <div
              key={`${item.arabic}-${idx}`}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-amber-800 dark:text-amber-300">
                    {item.babOrFormTr}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">•</span>
                  <span
                    dir="rtl"
                    className={`${fontClass} text-sm font-semibold text-slate-500 dark:text-slate-400`}
                  >
                    {renderAr(item.pattern)}
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {item.meaningTr}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handlePlay(item.arabic)}
                className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 px-3 py-2 hover:border-teal-500 transition-colors cursor-pointer shrink-0"
                title="Türevi sesli dinle"
              >
                {speakingText === item.arabic ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                )}
                <span
                  dir="rtl"
                  className={`${fontClass} text-2xl font-bold text-slate-900 dark:text-slate-100`}
                >
                  {renderAr(item.arabic)}
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
