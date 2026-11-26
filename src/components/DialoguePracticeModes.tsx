import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, RotateCcw, Volume2, XCircle } from 'lucide-react';
import type { AppSettings, ArabicToken, DialogueLine, DialogueTopic } from '../types/arabic';
import { ArabicTokenView } from './ArabicTokenView';
import { stripHarakat } from '../utils/arabicText';

interface DialogueQuizQuestion {
  id: string;
  kind: 'reply' | 'meaning';
  speakerTr: string;
  promptArabic: string;
  promptTr: string;
  options: Array<{ text: string; isArabic: boolean }>;
  correctIndex: number;
  explanationTr: string;
}

function shuffleWithSeed<T>(items: T[], seedStr: string): T[] {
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

function buildDialogueQuiz(
  topic: DialogueTopic,
  allTopics: DialogueTopic[],
  seed: number
): DialogueQuizQuestion[] {
  const questions: DialogueQuizQuestion[] = [];
  const otherLines: DialogueLine[] = allTopics
    .filter((t) => t.id !== topic.id)
    .flatMap((t) => t.lines);

  const localLines = topic.lines;
  const arPool = [...localLines, ...otherLines].map((l) => l.arabic);
  const trPool = [...localLines, ...otherLines].map((l) => l.translationTr);

  for (let i = 0; i < localLines.length - 1 && questions.length < 3; i += 2) {
    const promptLine = localLines[i];
    const replyLine = localLines[i + 1];
    const distractors: string[] = [];
    for (const c of shuffleWithSeed(arPool, `${topic.id}_r_${i}_${seed}`)) {
      if (distractors.length >= 3) break;
      if (c !== replyLine.arabic && c !== promptLine.arabic && !distractors.includes(c)) {
        distractors.push(c);
      }
    }
    const ordered = shuffleWithSeed(
      [replyLine.arabic, ...distractors],
      `${topic.id}_ro_${i}_${seed}`
    );
    questions.push({
      id: `${topic.id}_qr_${i}_${seed}`,
      kind: 'reply',
      speakerTr: promptLine.speakerTr,
      promptArabic: promptLine.arabic,
      promptTr: `${promptLine.speakerTr} şöyle dediğinde en uygun karşılık hangisidir?`,
      options: ordered.map((text) => ({ text, isArabic: true })),
      correctIndex: ordered.indexOf(replyLine.arabic),
      explanationTr: `Doğru cevap (${replyLine.speakerTr}): ${replyLine.translationTr}`,
    });
  }

  for (let i = 0; i < localLines.length && questions.length < 5; i++) {
    const line = localLines[i];
    if (i % 2 === 0 && localLines.length >= 4 && questions.length >= 3) continue;
    const distractors: string[] = [];
    for (const c of shuffleWithSeed(trPool, `${topic.id}_m_${i}_${seed}`)) {
      if (distractors.length >= 3) break;
      if (c !== line.translationTr && !distractors.includes(c)) distractors.push(c);
    }
    const ordered = shuffleWithSeed(
      [line.translationTr, ...distractors],
      `${topic.id}_mo_${i}_${seed}`
    );
    questions.push({
      id: `${topic.id}_qm_${i}_${seed}`,
      kind: 'meaning',
      speakerTr: line.speakerTr,
      promptArabic: line.arabic,
      promptTr: 'Bu cümlenin doğru Türkçe karşılığı hangisidir?',
      options: ordered.map((text) => ({ text, isArabic: false })),
      correctIndex: ordered.indexOf(line.translationTr),
      explanationTr: `${line.speakerTr}: «${line.translationTr}»`,
    });
  }

  return questions;
}

interface DialogueRoleplayViewProps {
  topic: DialogueTopic;
  settings: AppSettings;
  selectedTokenId: string | null;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
  onPlayLine: (arabic: string, idx: number) => void;
  onComplete: () => void;
}

export const DialogueRoleplayView: React.FC<DialogueRoleplayViewProps> = ({
  topic,
  settings,
  selectedTokenId,
  onSelectToken,
  onPlayLine,
  onComplete,
}) => {
  const [userRoleParity, setUserRoleParity] = useState<0 | 1>(1);
  const [step, setStep] = useState(0);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  const speakerNames = useMemo(() => {
    const first = topic.lines[0]?.speakerTr || '1. Konuşmacı';
    const second =
      topic.lines.find((l) => l.speakerTr !== first)?.speakerTr ||
      topic.lines[1]?.speakerTr ||
      '2. Konuşmacı';
    return [first, second] as const;
  }, [topic]);

  const restart = (parity: 0 | 1) => {
    setUserRoleParity(parity);
    setStep(0);
    setRevealed({});
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-400">Seçtiğin Rol:</span>
          {([0, 1] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => restart(p)}
              className={`min-h-[32px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                userRoleParity === p
                  ? 'bg-teal-700 text-white dark:bg-teal-600'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {speakerNames[p]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => restart(userRoleParity)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Baştan Başla</span>
        </button>
      </div>

      <div className="space-y-3">
        {topic.lines.slice(0, step + 1).map((line, idx) => {
          const isUserTurn = idx % 2 === userRoleParity;
          const isRevealed = !isUserTurn || !!revealed[idx];
          const isCurrentTurn = idx === step;

          return (
            <div
              key={`rp_${line.id}`}
              className={`flex flex-col ${isUserTurn ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`w-full sm:w-[92%] rounded-2xl border p-4 space-y-2.5 ${
                  isUserTurn
                    ? 'border-teal-500/70 bg-teal-50/40 dark:border-teal-600/70 dark:bg-teal-950/25'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {line.speakerTr}{' '}
                    <span className="font-medium text-teal-700 dark:text-teal-400">
                      ({isUserTurn ? 'Senin Sıran' : 'Karşı Taraf'})
                    </span>
                  </span>
                  {isRevealed && (
                    <button
                      type="button"
                      onClick={() => onPlayLine(line.arabic, idx)}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Dinle</span>
                    </button>
                  )}
                </div>

                {isRevealed ? (
                  <>
                    <ArabicTokenView
                      sentence={line}
                      settings={settings}
                      selectedTokenId={selectedTokenId}
                      onSelectToken={onSelectToken}
                    />
                    <p className="text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200/60 dark:border-slate-800">
                      {line.translationTr}
                    </p>
                  </>
                ) : (
                  <div className="space-y-3 py-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Arapça söylemeye çalış: «{line.translationTr}»
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRevealed((prev) => ({ ...prev, [idx]: true }));
                        onPlayLine(line.arabic, idx);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 transition-colors cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Cevabı Göster ve Dinle</span>
                    </button>
                  </div>
                )}

                {isCurrentTurn && isRevealed && (
                  <div className="pt-1 flex justify-end">
                    {step + 1 < topic.lines.length ? (
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = step + 1;
                          setStep(nextIdx);
                          if (nextIdx % 2 !== userRoleParity) {
                            onPlayLine(topic.lines[nextIdx].arabic, nextIdx);
                          }
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-1.5 text-xs font-semibold hover:opacity-90 cursor-pointer"
                      >
                        <span>Sonraki Replik</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onComplete}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 text-white px-4 py-1.5 text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Pratiği Tamamla</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface DialogueQuizViewProps {
  topic: DialogueTopic;
  allTopics: DialogueTopic[];
  settings: AppSettings;
  onSpeakText: (key: string, arabic: string) => void;
  onComplete: (scorePct: number) => void;
  onBackToRead: () => void;
}

export const DialogueQuizView: React.FC<DialogueQuizViewProps> = ({
  topic,
  allTopics,
  settings,
  onSpeakText,
  onComplete,
  onBackToRead,
}) => {
  const [seed, setSeed] = useState(0);
  const [idx, setIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const questions = useMemo(
    () => buildDialogueQuiz(topic, allTopics, seed),
    [topic, allTopics, seed]
  );
  const current = questions[idx] || null;
  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  const restart = () => {
    setSeed((s) => s + 1);
    setIdx(0);
    setSelectedOpt(null);
    setScore(0);
    setFinished(false);
  };

  if (finished) {
    const scorePct = Math.round((score / Math.max(1, questions.length)) * 100);
    const passed = scorePct >= 60;
    return (
      <div className="py-6 text-center space-y-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {passed ? 'Diyalog Testi Tamamlandı' : 'Biraz Daha Pratik Yapalım'}
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {questions.length} sorudan{' '}
            <strong className="text-teal-700 dark:text-teal-300 tabular-nums">{score}</strong> doğru
            cevap verdiniz (<span className="tabular-nums">%{scorePct}</span>).
          </p>
          {!passed && (
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
              Diyaloğun otomatik olarak tamamlandı işaretlenmesi için en az %60 başarı gereklidir.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={restart}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Tekrar Dene</span>
          </button>
          <button
            type="button"
            onClick={onBackToRead}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <span>Diyaloğa Dön</span>
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Soru {idx + 1} / {questions.length} ·{' '}
            {current.kind === 'reply' ? 'Karşılık Bulma' : 'Anlam Kavrama'}
          </span>
          <span className="font-semibold">Doğru: {score}</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-teal-600 dark:bg-teal-500 transition-all"
            style={{ width: `${((idx + 1) / Math.max(1, questions.length)) * 100}%` }}
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-teal-800 dark:text-teal-300">
            {current.speakerTr}
          </span>
          <button
            type="button"
            onClick={() => onSpeakText(`quiz_${current.id}`, current.promptArabic)}
            className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Dinle</span>
          </button>
        </div>
        <p
          dir="rtl"
          lang="ar"
          className={`${fontClass} text-2xl sm:text-3xl leading-loose text-slate-900 dark:text-slate-100`}
        >
          {settings.showHarakat ? current.promptArabic : stripHarakat(current.promptArabic)}
        </p>
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
          {current.promptTr}
        </p>
      </div>

      <div className="space-y-2">
        {current.options.map((opt, oIdx) => {
          const isAnswered = selectedOpt !== null;
          const isChosen = selectedOpt === oIdx;
          const isCorrect = oIdx === current.correctIndex;

          let style =
            'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-teal-500 hover:bg-teal-50/30 dark:hover:bg-teal-950/30';
          if (isAnswered) {
            if (isCorrect) {
              style =
                'border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-100';
            } else if (isChosen) {
              style =
                'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-100';
            } else {
              style = 'border-slate-200/60 dark:border-slate-800 text-slate-400 opacity-65';
            }
          }

          return (
            <button
              key={`${current.id}_o_${oIdx}`}
              type="button"
              disabled={isAnswered}
              onClick={() => {
                if (selectedOpt !== null) return;
                setSelectedOpt(oIdx);
                if (oIdx === current.correctIndex) setScore((s) => s + 1);
              }}
              className={`w-full min-h-[46px] flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 transition-colors cursor-pointer disabled:cursor-default ${style}`}
            >
              <span
                dir={opt.isArabic ? 'rtl' : 'ltr'}
                lang={opt.isArabic ? 'ar' : 'tr'}
                className={
                  opt.isArabic
                    ? `${fontClass} text-xl leading-relaxed text-right flex-1`
                    : 'text-xs sm:text-sm font-medium text-left flex-1'
                }
              >
                {opt.isArabic && !settings.showHarakat ? stripHarakat(opt.text) : opt.text}
              </span>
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

      {selectedOpt !== null && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">{current.explanationTr}</p>
          <button
            type="button"
            onClick={() => {
              if (idx + 1 >= questions.length) {
                const scorePct = Math.round((score / Math.max(1, questions.length)) * 100);
                setFinished(true);
                if (scorePct >= 60) {
                  onComplete(scorePct);
                }
              } else {
                setIdx((i) => i + 1);
                setSelectedOpt(null);
              }
            }}
            className="min-h-[40px] rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 transition-colors shrink-0 cursor-pointer"
          >
            {idx + 1 >= questions.length ? 'Sonucu Gör' : 'Sonraki Soru'}
          </button>
        </div>
      )}
    </div>
  );
};
