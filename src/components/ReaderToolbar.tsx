import React from 'react';
import { Eye, EyeOff, Gauge, Palette, Type as TypeIcon } from 'lucide-react';
import type { AppSettings } from '../types/arabic';

interface ReaderToolbarProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const ReaderToolbar: React.FC<ReaderToolbarProps> = ({ settings, onUpdateSettings }) => {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
      {/* Renk kodlu Sarf & Nahiv toggle */}
      <button
        type="button"
        onClick={() => onUpdateSettings({ showColorCoding: !settings.showColorCoding })}
        className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          settings.showColorCoding
            ? 'bg-teal-700 text-white dark:bg-teal-600'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
        }`}
      >
        <Palette className="w-3.5 h-3.5" />
        <span>Sarf Renkleri: {settings.showColorCoding ? 'Açık' : 'Kapalı'}</span>
      </button>

      {/* Tek tuşla Harekesiz Okuma Modu */}
      <button
        type="button"
        onClick={() => onUpdateSettings({ showHarakat: !settings.showHarakat })}
        className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          !settings.showHarakat
            ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
        }`}
      >
        {settings.showHarakat ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        <span>{settings.showHarakat ? 'Harekeli Görünüm' : 'Harekesiz Pratik'}</span>
      </button>

      {/* Okuma hızı: Normal / Yavaş */}
      <button
        type="button"
        onClick={() =>
          onUpdateSettings({
            playbackSpeed: settings.playbackSpeed === 'normal' ? 'slow' : 'normal',
          })
        }
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Gauge className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
        <span>Ses Hızı: {settings.playbackSpeed === 'slow' ? 'Yavaş (0.7x)' : 'Normal (1x)'}</span>
      </button>

      {/* Yazı tipi & Boyutu */}
      <div className="flex items-center gap-1 ml-auto">
        <button
          type="button"
          onClick={() =>
            onUpdateSettings({
              arabicFont: settings.arabicFont === 'scheherazade' ? 'amiri' : 'scheherazade',
            })
          }
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Arapça yazı tipini değiştir"
        >
          <TypeIcon className="w-3.5 h-3.5" />
          <span>{settings.arabicFont === 'scheherazade' ? 'Scheherazade' : 'Amiri'}</span>
        </button>

        <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
          {(['md', 'lg', 'xl'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => onUpdateSettings({ fontSize: sz })}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                settings.fontSize === sz
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              aria-label={`Yazı boyutu ${sz}`}
            >
              {sz === 'md' ? 'A' : sz === 'lg' ? 'A+' : 'A++'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
