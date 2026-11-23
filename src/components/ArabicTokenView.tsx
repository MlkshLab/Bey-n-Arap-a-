import React, { useRef } from 'react';
import type { ArabicSentence, ArabicToken, AppSettings } from '../types/arabic';
import {
  getPosColorClasses,
  getPosUnderlineClasses,
  stripHarakat,
} from '../utils/arabicText';

interface ArabicTokenViewProps {
  sentence: ArabicSentence | { id: string; arabic: string; tokens: ArabicToken[] };
  settings: AppSettings;
  selectedTokenId?: string | null;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

export const ArabicTokenView: React.FC<ArabicTokenViewProps> = ({
  sentence,
  settings,
  selectedTokenId,
  onSelectToken,
}) => {
  const longPressTimer = useRef<number | null>(null);

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';

  const sizeClass =
    settings.fontSize === 'xl'
      ? 'text-3xl sm:text-4xl leading-[2.3]'
      : settings.fontSize === 'lg'
        ? 'text-2xl sm:text-3xl leading-[2.2]'
        : 'text-xl sm:text-2xl leading-[2.1]';

  const formatText = (txt: string) => (settings.showHarakat ? txt : stripHarakat(txt));

  const handleTouchStart = (token: ArabicToken) => {
    longPressTimer.current = window.setTimeout(() => {
      onSelectToken(token, sentence.arabic);
    }, 360);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <div
      dir="rtl"
      lang="ar"
      className={`${fontClass} ${sizeClass} flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5 select-text`}
    >
      {sentence.tokens.map((token, index) => {
        const isSelected = selectedTokenId === token.id;
        const posColor = getPosColorClasses(token.pos, settings.showColorCoding);
        const posUnderline = getPosUnderlineClasses(token.pos, settings.showColorCoding);

        const hasPronoun =
          Boolean(token.attachedPronoun && token.attachedPronoun.trim().length > 0) &&
          token.stem &&
          stripHarakat(token.surface).startsWith(stripHarakat(token.stem));

        const stemText = hasPronoun ? formatText(token.stem) : formatText(token.surface);
        const pronounText = hasPronoun ? formatText(token.attachedPronoun!) : '';

        return (
          <button
            key={`${token.id}-${index}`}
            type="button"
            onClick={() => onSelectToken(token, sentence.arabic)}
            onTouchStart={() => handleTouchStart(token)}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            title={`${token.meaningTr} (${token.phonetic})`}
            className={`group relative inline-flex items-baseline min-h-[44px] px-1.5 py-0.5 rounded-lg border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${posUnderline} ${
              isSelected
                ? 'bg-teal-500/15 dark:bg-teal-400/20'
                : 'hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className={posColor}>{stemText}</span>
            {hasPronoun && (
              <span
                className={
                  settings.showColorCoding
                    ? 'text-violet-700 dark:text-violet-300 underline decoration-dotted decoration-violet-400/80 underline-offset-8'
                    : 'text-slate-900 dark:text-slate-100'
                }
              >
                {pronounText}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
