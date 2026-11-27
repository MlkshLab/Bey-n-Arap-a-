import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  HelpCircle,
  Keyboard,
  Languages,
  Lightbulb,
  ListChecks,
  Loader2,
  Palette,
  PenTool,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  ArabicToken,
  TashkeelAnalysisDocument,
  TashkeelArchiveItem,
  TashkeelMode,
  TashkeelWordStatus,
} from '../types/arabic';
import { analyzeTashkeelPassage, extractArabicFromFile } from '../services/aiApi';
import { loadLocalJson, saveLocalJson } from '../services/cacheDb';
import { speakArabic, stopSpeech } from '../services/speechService';
import { getPosColorClasses, getPosLabelTr, stripHarakat } from '../utils/arabicText';
import {
  compareVocalizedWord,
  composeWordFromSlots,
  DIACRITIC,
  getGrammaticalEndingIndex,
  HARAKA_OPTIONS,
  hasAnyHaraka,
  splitWordIntoLetterSlots,
  TASHKEEL_PRESETS,
  tokenizeArabicForTashkeel,
  type ParsedTashkeelToken,
  type WordComparisonResult,
} from '../utils/tashkeelUtils';
import { scrollToElement } from '../utils/scrollNavigation';

interface TashkeelPracticeViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectToken: (token: ArabicToken, contextSentence: string) => void;
}

type StageStep = 'setup' | 'practice' | 'review';
type ReviewSubView = 'compare' | 'clean' | 'list';
type ListFilter = 'all' | 'mistakes' | 'correct' | 'skipped';
type SetupDrawer = 'none' | 'presets' | 'archive';

const ARCHIVE_KEY = 'beyan_tashkeel_archive_v1';

const STATUS_META: Record<
  TashkeelWordStatus,
  {
    labelTr: string;
    shortTr: string;
    borderClass: string;
    bgClass: string;
    textClass: string;
  }
> = {
  correct: {
    labelTr: 'Doğru',
    shortTr: 'Doğru',
    borderClass: 'border-b-2 border-emerald-500 dark:border-emerald-400',
    bgClass: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  partial: {
    labelTr: 'Kısmen Doğru',
    shortTr: 'Kısmen',
    borderClass: 'border-b-2 border-amber-500 dark:border-amber-400',
    bgClass: 'bg-amber-50/70 dark:bg-amber-950/30',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  wrong: {
    labelTr: 'Hatalı',
    shortTr: 'Hatalı',
    borderClass: 'border-b-2 border-rose-500 dark:border-rose-400',
    bgClass: 'bg-rose-50/70 dark:bg-rose-950/30',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  skipped: {
    labelTr: 'Boş Bırakıldı',
    shortTr: 'Boş',
    borderClass: 'border-b-2 border-slate-300 dark:border-slate-600',
    bgClass: 'bg-slate-100/70 dark:bg-slate-800/50',
    textClass: 'text-slate-600 dark:text-slate-400',
  },
};

function getArabicSizeClass(size: AppSettings['fontSize']): string {
  switch (size) {
    case 'md':
      return 'text-2xl sm:text-3xl';
    case 'xl':
      return 'text-4xl sm:text-5xl';
    default:
      return 'text-3xl sm:text-4xl';
  }
}

function formatDateTr(ts: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

/**
 * Compresses large uploaded images client-side so OCR stays fast and within size bounds.
 */
async function prepareImageForUpload(file: File): Promise<{ base64Data: string; mimeType: string; previewUrl: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'application/pdf') {
    return { base64Data: dataUrl, mimeType: 'application/pdf', previewUrl: '' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let { width, height } = img;
      if (width <= maxDim && height <= maxDim && file.size <= 2.2 * 1024 * 1024) {
        resolve({ base64Data: dataUrl, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
        return;
      }
      if (width > height && width > maxDim) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else if (height > maxDim) {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ base64Data: dataUrl, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', 0.88);
      resolve({ base64Data: compressed, mimeType: 'image/jpeg', previewUrl: compressed });
    };
    img.onerror = () => {
      resolve({ base64Data: dataUrl, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
    };
    img.src = dataUrl;
  });
}

export const TashkeelPracticeView: React.FC<TashkeelPracticeViewProps> = ({
  settings,
  onSelectToken,
}) => {
  const [archive, setArchive] = useState<TashkeelArchiveItem[]>(() =>
    loadLocalJson<TashkeelArchiveItem[]>(ARCHIVE_KEY, [])
  );
  const [stage, setStage] = useState<StageStep>('setup');
  const [openDrawer, setOpenDrawer] = useState<SetupDrawer>('none');

  // Setup input state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftText, setDraftText] = useState('');
  const [stripOnStart, setStripOnStart] = useState(true);
  const [practiceMode, setPracticeMode] = useState<TashkeelMode>('full');
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string>('');
  const [showSourceImage, setShowSourceImage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractNote, setExtractNote] = useState<string | null>(null);

  // Active practice state
  const [sessionTitle, setSessionTitle] = useState('Harekeleme Çalışması');
  const [sessionRawText, setSessionRawText] = useState('');
  const [tokens, setTokens] = useState<ParsedTashkeelToken[]>([]);
  const [userWords, setUserWords] = useState<string[]>([]);
  const [selectedWordIdx, setSelectedWordIdx] = useState(0);
  const [selectedLetterIdx, setSelectedLetterIdx] = useState(0);
  const [autoAdvanceLetter, setAutoAdvanceLetter] = useState(true);
  const [showDirectInput, setShowDirectInput] = useState(false);

  // Study aids & progressive hint state during practice
  const [hintDoc, setHintDoc] = useState<TashkeelAnalysisDocument | null>(null);
  const [isLoadingHints, setIsLoadingHints] = useState(false);
  const [wordHintLevel, setWordHintLevel] = useState<Record<number, number>>({});
  const [wordSpotCheck, setWordSpotCheck] = useState<
    Record<number, { status: TashkeelWordStatus; detailTr: string }>
  >({});
  const [showTranslationHint, setShowTranslationHint] = useState(false);
  const [showPosColors, setShowPosColors] = useState(false);
  const [showGrammarGuide, setShowGrammarGuide] = useState(false);
  const [hintsUsedCount, setHintsUsedCount] = useState(0);

  // Review / verification state
  const [isChecking, setIsChecking] = useState(false);
  const [analysisDoc, setAnalysisDoc] = useState<TashkeelAnalysisDocument | null>(null);
  const [reviewSubView, setReviewSubView] = useState<ReviewSubView>('compare');
  const [listFilter, setListFilter] = useState<ListFilter>('all');
  const [copiedClean, setCopiedClean] = useState(false);

  // Shared UI & audio state
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const playTokenRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workbenchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveLocalJson(ARCHIVE_KEY, archive);
  }, [archive]);

  useEffect(() => {
    return () => {
      playTokenRef.current += 1;
      stopSpeech();
    };
  }, []);

  const fontClass =
    settings.arabicFont === 'amiri' ? 'font-arabic-amiri' : 'font-arabic-scheherazade';
  const sizeClass = getArabicSizeClass(settings.fontSize);

  const currentUserWord = userWords[selectedWordIdx] ?? tokens[selectedWordIdx]?.bare ?? '';
  const currentLetterSlots = useMemo(
    () => splitWordIntoLetterSlots(currentUserWord),
    [currentUserWord]
  );

  // Clamp selectedLetterIdx when switching words or modes
  useEffect(() => {
    if (currentLetterSlots.length === 0) {
      setSelectedLetterIdx(0);
      return;
    }
    if (practiceMode === 'ending') {
      const endIdx = getGrammaticalEndingIndex(currentLetterSlots);
      setSelectedLetterIdx(Math.max(0, endIdx));
    } else if (selectedLetterIdx >= currentLetterSlots.length) {
      setSelectedLetterIdx(0);
    }
  }, [selectedWordIdx, practiceMode, currentLetterSlots.length]);

  const vocalizedWordCount = useMemo(
    () => userWords.filter((w) => hasAnyHaraka(w)).length,
    [userWords]
  );

  const comparisons = useMemo<WordComparisonResult[]>(() => {
    if (!analysisDoc) return [];
    return analysisDoc.words.map((w, idx) =>
      compareVocalizedWord(
        userWords[idx] ?? w.bare,
        w.correctVocalized,
        practiceMode,
        w.alternativeVocalized
      )
    );
  }, [analysisDoc, userWords, practiceMode]);

  const scoreSummary = useMemo(() => {
    let correct = 0;
    let partial = 0;
    let wrong = 0;
    let skipped = 0;
    comparisons.forEach((c) => {
      if (c.status === 'correct') correct += 1;
      else if (c.status === 'partial') partial += 1;
      else if (c.status === 'wrong') wrong += 1;
      else skipped += 1;
    });
    const total = comparisons.length;
    const attempted = total - skipped;
    const weightedPoints = correct + partial * 0.5;
    const pct = total > 0 ? Math.round((weightedPoints / total) * 100) : 0;
    return { total, attempted, correct, partial, wrong, skipped, pct };
  }, [comparisons]);

  const startSessionWithText = (
    raw: string,
    title: string,
    modeOverride?: TashkeelMode,
    stripMarks = stripOnStart,
    preloadedAnalysis?: TashkeelAnalysisDocument | null,
    preloadedUserWords?: string[]
  ) => {
    const clean = raw.trim();
    const parsed = tokenizeArabicForTashkeel(clean, stripMarks);
    if (parsed.length === 0) {
      setErrorMsg('Metinde harekelenecek geçerli Arapça kelime bulunamadı.');
      return;
    }
    if (parsed.length > 220) {
      setErrorMsg(
        `Metin çok uzun (${parsed.length} kelime). En iyi sonuç için tek seferde en fazla 220 kelime (yaklaşık 1 sayfa) yükleyin.`
      );
      return;
    }
    playTokenRef.current += 1;
    stopSpeech();
    setSpeakingKey(null);
    setErrorMsg(null);
    setSessionTitle(title.trim() || 'Harekeleme Çalışması');
    setSessionRawText(clean);
    setTokens(parsed);
    const initialUserWords =
      preloadedUserWords && preloadedUserWords.length === parsed.length
        ? preloadedUserWords
        : parsed.map((t) => t.initialText);
    setUserWords(initialUserWords);
    setSelectedWordIdx(0);
    const activeMode = modeOverride ?? practiceMode;
    if (modeOverride) setPracticeMode(modeOverride);
    const firstSlots = splitWordIntoLetterSlots(initialUserWords[0] || '');
    setSelectedLetterIdx(
      activeMode === 'ending' ? Math.max(0, getGrammaticalEndingIndex(firstSlots)) : 0
    );
    setAnalysisDoc(preloadedAnalysis || null);
    setHintDoc(preloadedAnalysis || null);
    setWordHintLevel({});
    setWordSpotCheck({});
    setShowTranslationHint(false);
    setShowPosColors(false);
    setHintsUsedCount(0);
    setStage(preloadedAnalysis ? 'review' : 'practice');
    setReviewSubView('compare');
    setListFilter('all');
    setOpenDrawer('none');
    scrollToElement(workbenchRef.current);
  };

  const handleFileUpload = async (file: File) => {
    setErrorMsg(null);
    setExtractNote(null);

    const lowerName = file.name.toLowerCase();
    const isTextFile =
      file.type.startsWith('text/') || lowerName.endsWith('.txt') || lowerName.endsWith('.md');

    if (isTextFile) {
      if (file.size > 1024 * 1024) {
        setErrorMsg('Metin dosyası en fazla 1 MB olabilir.');
        return;
      }
      try {
        const text = (await file.text()).trim();
        if (!text) {
          setErrorMsg('Seçilen metin dosyası boş.');
          return;
        }
        setUploadedPreviewUrl('');
        setDraftText(text.slice(0, 2500));
        setDraftTitle(file.name.replace(/\.[^.]+$/, ''));
        setExtractNote('Metin dosyası yüklendi. İsterseniz düzenleyip harekelemeye başlayabilirsiniz.');
      } catch {
        setErrorMsg('Metin dosyası okunamadı.');
      }
      return;
    }

    const allowedImageOrPdf = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedImageOrPdf.includes(file.type)) {
      setErrorMsg('Desteklenen dosya türleri: JPG, PNG, WebP fotoğraf, PDF veya TXT metin dosyası.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Dosya boyutu çok büyük (en fazla 10 MB).');
      return;
    }

    setIsExtracting(true);
    try {
      const prepared = await prepareImageForUpload(file);
      if (prepared.previewUrl) {
        setUploadedPreviewUrl(prepared.previewUrl);
      } else {
        setUploadedPreviewUrl('');
      }
      const res = await extractArabicFromFile(prepared.base64Data, prepared.mimeType);
      setDraftText(res.extractedText);
      if (!draftTitle.trim() && res.titleSuggestionTr) {
        setDraftTitle(res.titleSuggestionTr);
      }
      setExtractNote(
        res.notesTr ||
          'Görseldeki Arapça metin başarıyla aktarıldı. Harfleri kontrol edip harekelemeye geçebilirsiniz.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Görseldeki metin okunurken bir hata oluştu.'
      );
    } finally {
      setIsExtracting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const applyHarakaToSelectedLetter = (char: string, isShadda = false) => {
    if (stage !== 'practice') return;
    const slots = splitWordIntoLetterSlots(currentUserWord);
    if (slots.length === 0) return;
    const targetIdx = Math.min(Math.max(0, selectedLetterIdx), slots.length - 1);
    const nextSlots = slots.map((s) => ({ ...s }));
    const target = nextSlots[targetIdx];

    if (isShadda) {
      target.shadda = !target.shadda;
    } else if (char === '') {
      target.shadda = false;
      target.vowel = '';
    } else {
      target.vowel = target.vowel === char ? '' : char;
    }

    const composed = composeWordFromSlots(nextSlots);
    setUserWords((prev) => {
      const copy = [...prev];
      copy[selectedWordIdx] = composed;
      return copy;
    });
    setWordSpotCheck((prev) => {
      if (!prev[selectedWordIdx]) return prev;
      const copy = { ...prev };
      delete copy[selectedWordIdx];
      return copy;
    });

    // Auto-advance after applying a vowel mark (not shadda toggle, since user usually adds a vowel after shadda)
    if (!isShadda && char !== '' && autoAdvanceLetter) {
      if (practiceMode === 'ending') {
        if (selectedWordIdx + 1 < tokens.length) {
          setSelectedWordIdx(selectedWordIdx + 1);
        }
      } else if (targetIdx + 1 < slots.length) {
        setSelectedLetterIdx(targetIdx + 1);
      } else if (selectedWordIdx + 1 < tokens.length) {
        setSelectedWordIdx(selectedWordIdx + 1);
        setSelectedLetterIdx(0);
      }
    }
  };

  const handleClearCurrentWord = () => {
    const bare = tokens[selectedWordIdx]?.bare;
    if (!bare) return;
    setUserWords((prev) => {
      const copy = [...prev];
      copy[selectedWordIdx] = bare;
      return copy;
    });
    setWordSpotCheck((prev) => {
      if (!prev[selectedWordIdx]) return prev;
      const copy = { ...prev };
      delete copy[selectedWordIdx];
      return copy;
    });
    const slots = splitWordIntoLetterSlots(bare);
    setSelectedLetterIdx(
      practiceMode === 'ending' ? Math.max(0, getGrammaticalEndingIndex(slots)) : 0
    );
  };

  const handleSelectWord = (idx: number) => {
    if (idx < 0 || idx >= tokens.length) return;
    setSelectedWordIdx(idx);
    const slots = splitWordIntoLetterSlots(userWords[idx] ?? tokens[idx].bare);
    setSelectedLetterIdx(
      practiceMode === 'ending' ? Math.max(0, getGrammaticalEndingIndex(slots)) : 0
    );
  };

  const handleJumpNextBlank = () => {
    if (tokens.length === 0) return;
    for (let offset = 1; offset <= tokens.length; offset++) {
      const candidate = (selectedWordIdx + offset) % tokens.length;
      if (!hasAnyHaraka(userWords[candidate] ?? '')) {
        handleSelectWord(candidate);
        return;
      }
    }
  };

  const ensureHintDocument = async (): Promise<TashkeelAnalysisDocument | null> => {
    if (hintDoc && hintDoc.words.length === tokens.length) {
      return hintDoc;
    }
    if (analysisDoc && analysisDoc.words.length === tokens.length) {
      setHintDoc(analysisDoc);
      return analysisDoc;
    }
    if (tokens.length === 0) return null;

    setIsLoadingHints(true);
    setErrorMsg(null);
    try {
      const payloadTokens = tokens.map((t) => ({
        index: t.index,
        bare: t.bare,
        punctuationBefore: t.punctuationBefore,
        punctuationAfter: t.punctuationAfter,
      }));
      const doc = await analyzeTashkeelPassage(sessionRawText, payloadTokens);
      setHintDoc(doc);
      return doc;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'İpucu verileri hazırlanırken bir hata oluştu.'
      );
      return null;
    } finally {
      setIsLoadingHints(false);
    }
  };

  const handleToggleTranslationHint = async () => {
    if (showTranslationHint) {
      setShowTranslationHint(false);
      return;
    }
    const doc = await ensureHintDocument();
    if (doc) {
      setShowTranslationHint(true);
    }
  };

  const handleTogglePosColors = async () => {
    if (showPosColors) {
      setShowPosColors(false);
      return;
    }
    const doc = await ensureHintDocument();
    if (doc) {
      setShowPosColors(true);
    }
  };

  const handleRevealNextHintLevel = async () => {
    const doc = await ensureHintDocument();
    if (!doc) return;
    const currentLvl = wordHintLevel[selectedWordIdx] ?? 0;
    const nextLvl = Math.min(2, currentLvl + 1);
    if (nextLvl > currentLvl) {
      setWordHintLevel((prev) => ({ ...prev, [selectedWordIdx]: nextLvl }));
      setHintsUsedCount((c) => c + 1);
    }
  };

  const handleRevealSelectedLetterHint = async () => {
    const doc = await ensureHintDocument();
    const targetWordInfo = doc?.words[selectedWordIdx];
    if (!targetWordInfo) return;

    const correctSlots = splitWordIntoLetterSlots(targetWordInfo.correctVocalized);
    const userSlots = splitWordIntoLetterSlots(currentUserWord);
    if (correctSlots.length === 0 || userSlots.length === 0) return;

    const targetIdx = Math.min(
      Math.max(0, selectedLetterIdx),
      Math.min(correctSlots.length, userSlots.length) - 1
    );
    const nextSlots = userSlots.map((s) => ({ ...s }));
    nextSlots[targetIdx] = {
      base: nextSlots[targetIdx].base,
      shadda: correctSlots[targetIdx].shadda,
      vowel: correctSlots[targetIdx].vowel,
    };

    const composed = composeWordFromSlots(nextSlots);
    setUserWords((prev) => {
      const copy = [...prev];
      copy[selectedWordIdx] = composed;
      return copy;
    });
    setHintsUsedCount((c) => c + 1);

    if (autoAdvanceLetter && practiceMode === 'full' && targetIdx + 1 < nextSlots.length) {
      setSelectedLetterIdx(targetIdx + 1);
    }
  };

  const handleRevealWholeWordHint = async () => {
    const doc = await ensureHintDocument();
    const targetWordInfo = doc?.words[selectedWordIdx];
    if (!targetWordInfo) return;

    setUserWords((prev) => {
      const copy = [...prev];
      copy[selectedWordIdx] = targetWordInfo.correctVocalized;
      return copy;
    });
    setWordHintLevel((prev) => ({ ...prev, [selectedWordIdx]: 2 }));
    setWordSpotCheck((prev) => ({
      ...prev,
      [selectedWordIdx]: {
        status: 'correct',
        detailTr: 'Doğru hareke uygulandı.',
      },
    }));
    setHintsUsedCount((c) => c + 1);
  };

  const handleSpotCheckCurrentWord = async () => {
    const doc = await ensureHintDocument();
    const targetWordInfo = doc?.words[selectedWordIdx];
    if (!targetWordInfo) return;

    const result = compareVocalizedWord(
      currentUserWord,
      targetWordInfo.correctVocalized,
      practiceMode,
      targetWordInfo.alternativeVocalized
    );

    let detailTr = '';
    if (result.status === 'correct') {
      detailTr = 'Harika! Bu kelimenin harekesi doğru.';
    } else if (result.status === 'skipped') {
      detailTr = 'Önce bu kelimeye en az bir hareke ekleyin.';
    } else {
      const endingDiff = result.letterDiffs.find((d) => d.isEndingLetter);
      const internalWrong = result.letterDiffs.some((d) => !d.isEndingLetter && !d.match);
      if (endingDiff && !endingDiff.match && !internalWrong) {
        detailTr = 'İç harekeler doğru, yalnızca son i‘râb harekesini tekrar kontrol et.';
      } else if (endingDiff && endingDiff.match && internalWrong) {
        detailTr = 'Son i‘râb harekesi doğru; kelime içi sarf harekelerine tekrar bak.';
      } else {
        detailTr = 'Harekeleme henüz tam uyuşmuyor; İpucu Al ile adım adım destek alabilirsin.';
      }
    }

    setWordSpotCheck((prev) => ({
      ...prev,
      [selectedWordIdx]: { status: result.status, detailTr },
    }));
  };

  /**
   * Masks any exact vocalized quote of the target word inside an explanation hint
   * so level-2 hints stay genuine clues without giving away the vocalized spelling.
   */
  const sanitizeHintExplanation = (explanation: string, vocalizedWord: string, bareWord: string) => {
    if (!explanation || !vocalizedWord) return explanation;
    return explanation.split(vocalizedWord).join(bareWord);
  };

  // Keyboard shortcuts during practice mode (when not typing in an input/textarea)
  useEffect(() => {
    if (stage !== 'practice' || tokens.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'a' || key === 'e') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.FATHA);
      } else if (key === 'i') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.KASRA);
      } else if (key === 'u' || key === 'o') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.DAMMA);
      } else if (key === 's') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.SUKUN);
      } else if (key === 'w') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.SHADDA, true);
      } else if (key === '1') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.TANWIN_FATH);
      } else if (key === '2') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.TANWIN_KASR);
      } else if (key === '3') {
        e.preventDefault();
        applyHarakaToSelectedLetter(DIACRITIC.TANWIN_DAMM);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        applyHarakaToSelectedLetter('');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (practiceMode === 'full' && selectedLetterIdx + 1 < currentLetterSlots.length) {
          setSelectedLetterIdx((i) => i + 1);
        } else if (selectedWordIdx + 1 < tokens.length) {
          handleSelectWord(selectedWordIdx + 1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (practiceMode === 'full' && selectedLetterIdx > 0) {
          setSelectedLetterIdx((i) => i - 1);
        } else if (selectedWordIdx > 0) {
          handleSelectWord(selectedWordIdx - 1);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (selectedWordIdx + 1 < tokens.length) {
          handleSelectWord(selectedWordIdx + 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleCheckAndExplain = async () => {
    if (tokens.length === 0) return;
    setErrorMsg(null);
    setIsChecking(true);
    try {
      let doc = hintDoc && hintDoc.words.length === tokens.length ? hintDoc : null;
      if (!doc) {
        const payloadTokens = tokens.map((t) => ({
          index: t.index,
          bare: t.bare,
          punctuationBefore: t.punctuationBefore,
          punctuationAfter: t.punctuationAfter,
        }));
        doc = await analyzeTashkeelPassage(sessionRawText, payloadTokens);
        setHintDoc(doc);
      }
      setAnalysisDoc(doc);
      setStage('review');
      setReviewSubView('compare');

      // Compute score for archive entry
      const results = doc.words.map((w, idx) =>
        compareVocalizedWord(
          userWords[idx] ?? w.bare,
          w.correctVocalized,
          practiceMode,
          w.alternativeVocalized
        )
      );
      const pts = results.reduce(
        (acc, r) => acc + (r.status === 'correct' ? 1 : r.status === 'partial' ? 0.5 : 0),
        0
      );
      const pct = results.length > 0 ? Math.round((pts / results.length) * 100) : 0;

      const archiveEntry: TashkeelArchiveItem = {
        id: doc.id,
        titleTr: sessionTitle || doc.titleTr,
        rawText: sessionRawText,
        mode: practiceMode,
        scorePct: pct,
        createdAt: Date.now(),
        userWords: [...userWords],
        analysis: doc,
      };
      setArchive((prev) => {
        const deduped = prev.filter(
          (item) => stripHarakat(item.rawText).trim() !== stripHarakat(sessionRawText).trim()
        );
        return [archiveEntry, ...deduped].slice(0, 25);
      });

      // Jump inspector to first non-correct word if any, otherwise word 0
      const firstIssueIdx = results.findIndex((r) => r.status !== 'correct');
      setSelectedWordIdx(firstIssueIdx >= 0 ? firstIssueIdx : 0);
      scrollToElement(workbenchRef.current);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Hareke kontrolü yapılırken bir hata oluştu.'
      );
    } finally {
      setIsChecking(false);
    }
  };

  const handleRetryMistakesOnly = () => {
    if (!analysisDoc) return;
    const nextWords = userWords.map((w, idx) => {
      const comp = comparisons[idx];
      if (comp && comp.status === 'correct') {
        return w;
      }
      return tokens[idx]?.bare || stripHarakat(w);
    });
    const firstMistakeIdx = comparisons.findIndex((c) => c.status !== 'correct');
    setUserWords(nextWords);
    setWordSpotCheck({});
    setStage('practice');
    setSelectedWordIdx(firstMistakeIdx >= 0 ? firstMistakeIdx : 0);
    scrollToElement(workbenchRef.current);
  };

  const handleRetryAllFromScratch = () => {
    setUserWords(tokens.map((t) => t.bare));
    setWordSpotCheck({});
    setWordHintLevel({});
    setHintsUsedCount(0);
    setStage('practice');
    setSelectedWordIdx(0);
    setSelectedLetterIdx(0);
    scrollToElement(workbenchRef.current);
  };

  const handleSpeak = async (key: string, text: string) => {
    const reqToken = ++playTokenRef.current;
    setSpeakingKey(key);
    setErrorMsg(null);
    try {
      await speakArabic(text, {
        speed: settings.playbackSpeed,
        mode: settings.ttsMode,
      });
    } catch (err) {
      if (playTokenRef.current === reqToken) {
        setErrorMsg(err instanceof Error ? err.message : 'Seslendirme başlatılamadı.');
      }
    } finally {
      if (playTokenRef.current === reqToken) {
        setSpeakingKey(null);
      }
    }
  };

  const handleCopyVocalized = async () => {
    if (!analysisDoc?.vocalizedText) return;
    try {
      await navigator.clipboard.writeText(analysisDoc.vocalizedText);
      setCopiedClean(true);
      setTimeout(() => setCopiedClean(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleOpenInspectorForWord = (idx: number) => {
    const wordAnalysis = analysisDoc?.words[idx];
    if (!wordAnalysis) return;
    const bridged: ArabicToken = {
      id: `tashkeel_${analysisDoc.id}_${idx}`,
      surface: wordAnalysis.correctVocalized,
      stem: wordAnalysis.correctVocalized,
      pos: wordAnalysis.pos,
      phonetic: '',
      root: wordAnalysis.root || '-',
      pattern: wordAnalysis.pattern || '',
      siga: wordAnalysis.irabRoleTr,
      meaningTr: wordAnalysis.meaningTr,
      grammarNote: `${wordAnalysis.irabRoleTr} · ${wordAnalysis.sarfNoteTr}. ${wordAnalysis.explanationTr}`,
    };
    onSelectToken(bridged, analysisDoc.vocalizedText);
  };

  const selectedWordAnalysis = analysisDoc?.words[selectedWordIdx] ?? null;
  const selectedComparison = comparisons[selectedWordIdx] ?? null;

  const filteredListEntries = useMemo(() => {
    if (!analysisDoc) return [];
    return analysisDoc.words
      .map((word, idx) => ({
        word,
        idx,
        userWord: userWords[idx] ?? word.bare,
        comparison: comparisons[idx],
      }))
      .filter((entry) => {
        if (!entry.comparison) return true;
        if (listFilter === 'all') return true;
        if (listFilter === 'mistakes') {
          return entry.comparison.status === 'wrong' || entry.comparison.status === 'partial';
        }
        return entry.comparison.status === listFilter;
      });
  }, [analysisDoc, userWords, comparisons, listFilter]);

  return (
    <div ref={workbenchRef} className="space-y-5">
      {/* Top Action Bar: Stage Progress & Quick Switching */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs font-medium text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={() => {
              playTokenRef.current += 1;
              stopSpeech();
              setStage('setup');
            }}
            className={`whitespace-nowrap transition-colors cursor-pointer ${
              stage === 'setup'
                ? 'font-semibold text-teal-700 dark:text-teal-300'
                : 'hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            1. Metin Yükle
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            disabled={tokens.length === 0}
            onClick={() => setStage('practice')}
            className={`whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              stage === 'practice'
                ? 'font-semibold text-teal-700 dark:text-teal-300'
                : 'hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            2. Kendin Harekele
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            disabled={!analysisDoc}
            onClick={() => setStage('review')}
            className={`whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              stage === 'review'
                ? 'font-semibold text-teal-700 dark:text-teal-300'
                : 'hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            3. Kontrol &amp; Açıklama
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpenDrawer((d) => (d === 'presets' ? 'none' : 'presets'))}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openDrawer === 'presets'
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-500'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>Hazır Metinler</span>
          </button>
          <button
            type="button"
            onClick={() => setOpenDrawer((d) => (d === 'archive' ? 'none' : 'archive'))}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openDrawer === 'archive'
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-500'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span className="tabular-nums">Arşiv ({archive.length})</span>
          </button>
        </div>
      </div>

      {/* Drawers: Presets or Archive */}
      {openDrawer === 'presets' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Harekesiz Klasik Metin Örnekleri
            </h2>
            <button
              type="button"
              onClick={() => setOpenDrawer('none')}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {TASHKEEL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setUploadedPreviewUrl('');
                  setDraftTitle(preset.titleTr);
                  setDraftText(preset.rawArabic);
                  startSessionWithText(preset.rawArabic, preset.titleTr, practiceMode, true);
                }}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-teal-600 dark:hover:border-teal-500 p-3.5 transition-colors space-y-2 cursor-pointer"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span>{preset.levelTr}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{preset.sourceTr}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {preset.titleTr}
                </div>
                <p
                  dir="rtl"
                  lang="ar"
                  className={`${fontClass} text-lg text-slate-700 dark:text-slate-300 line-clamp-2 leading-relaxed`}
                >
                  {preset.rawArabic}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {openDrawer === 'archive' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Önceki Harekeleme Çalışmalarım
            </h2>
            <button
              type="button"
              onClick={() => setOpenDrawer('none')}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {archive.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Henüz kontrol edilmiş bir harekeleme çalışması yok. Bir metin yükleyip kontrol ettiğinizde burada saklanır.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {archive.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 px-3.5 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedPreviewUrl('');
                      setDraftTitle(item.titleTr);
                      setDraftText(item.rawText);
                      startSessionWithText(
                        item.rawText,
                        item.titleTr,
                        item.mode,
                        true,
                        item.analysis || null,
                        item.userWords
                      );
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.titleTr}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{item.mode === 'full' ? 'Tam Hareke' : 'Son Hareke'}</span>
                      {typeof item.scorePct === 'number' && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            %{item.scorePct} başarı
                          </span>
                        </>
                      )}
                      <span aria-hidden="true"> · </span>
                      <span>{formatDateTr(item.createdAt)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchive((prev) => prev.filter((a) => a.id !== item.id))}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                    aria-label="Arşivden sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STAGE 1: SETUP (UPLOAD IMAGE/FILE OR PASTE ARABIC TEXT)               */}
      {/* ===================================================================== */}
      {stage === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: File / Photo Upload Dropzone */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Fotoğraf veya Dosyadan Metin Aktar
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Kitap sayfası fotoğrafı, ekran görüntüsü, PDF veya .txt dosyası yükleyin; Arapça metin otomatik olarak harekeleme alanına aktarılır.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf,.txt,.md,text/plain"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                className="hidden"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                onClick={() => !isExtracting && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isExtracting) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-teal-500 bg-slate-50/60 dark:bg-slate-950/40'
                }`}
              >
                {isExtracting ? (
                  <div className="flex flex-col items-center gap-2.5 py-4">
                    <Loader2 className="w-7 h-7 animate-spin text-teal-600 dark:text-teal-400" />
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Görseldeki Arapça metin okunuyor...
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Sayfa numaraları temizlenip harfler aktarılıyor
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Dosya seçin veya buraya sürükleyin
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      JPG · PNG · WebP · PDF · TXT (en fazla 5 MB)
                    </div>
                  </div>
                )}
              </div>

              {uploadedPreviewUrl && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <FileImage className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>Yüklenen sayfa önizlemesi</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setUploadedPreviewUrl('')}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      Kaldır
                    </button>
                  </div>
                  <img
                    src={uploadedPreviewUrl}
                    alt="Yüklenen Arapça metin görseli"
                    className="w-full max-h-48 object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              )}

              {extractNote && (
                <p className="text-xs text-teal-700 dark:text-teal-300 font-medium">
                  {extractNote}
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Hemen denemek ister misiniz?</span>
              <button
                type="button"
                onClick={() => {
                  const preset = TASHKEEL_PRESETS[0];
                  setUploadedPreviewUrl('');
                  setDraftTitle(preset.titleTr);
                  setDraftText(preset.rawArabic);
                  setExtractNote('İbn Hazm · Tavku’l-Hamâme metni yüklendi.');
                }}
                className="font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                İbn Hazm Örneğini Yükle
              </button>
            </div>
          </section>

          {/* Right: Paste / Edit Text & Launch Practice */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Kopyalanmış Metni Yapıştır &amp; Ayarlar
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Metni doğrudan yapıştırabilir veya fotoğraftan çıkarılan metni burada düzeltebilirsiniz.
                  </p>
                </div>
                {draftText.trim() && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {tokenizeArabicForTashkeel(draftText, true).length} kelime
                  </span>
                )}
              </div>

              <div>
                <label
                  htmlFor="tashkeel-title-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Çalışma Başlığı (İsteğe bağlı)
                </label>
                <input
                  id="tashkeel-title-input"
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Örn: Tavku'l-Hamâme s. 271, Ders Metni..."
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="tashkeel-raw-textarea"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Harekesiz Arapça Metin
                </label>
                <textarea
                  id="tashkeel-raw-textarea"
                  dir="rtl"
                  lang="ar"
                  rows={6}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="ما رأيت قط امرأة في مكان تحس أن رجلاً يراها..."
                  className={`w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 ${fontClass} text-2xl leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600`}
                />
              </div>

              {/* Mode & Strip Options */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div
                  className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
                  role="radiogroup"
                  aria-label="Harekeleme modu"
                >
                  <button
                    type="button"
                    onClick={() => setPracticeMode('full')}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      practiceMode === 'full'
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Tam Hareke (Sarf + İ‘râb)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPracticeMode('ending')}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      practiceMode === 'ending'
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Son Hareke (İ‘râb Odaklı)
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={stripOnStart}
                    onChange={(e) => setStripOnStart(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Mevcut harekeleri temizleyerek başla</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              {draftText.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftText('');
                    setDraftTitle('');
                    setUploadedPreviewUrl('');
                    setExtractNote(null);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Temizle</span>
                </button>
              )}
              <button
                type="button"
                disabled={!draftText.trim() || isExtracting}
                onClick={() =>
                  startSessionWithText(
                    draftText,
                    draftTitle || 'Harekeleme Çalışması',
                    practiceMode,
                    stripOnStart
                  )
                }
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <PenTool className="w-4 h-4" />
                <span>Harekelemeye Başla</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STAGE 2: INTERACTIVE VOCALIZATION WORKBENCH                           */}
      {/* ===================================================================== */}
      {stage === 'practice' && tokens.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {/* Workbench Top Bar */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                {sessionTitle}
              </h2>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {practiceMode === 'full' ? 'Tam Hareke Modu' : 'Son Hareke (İ‘râb) Modu'}
                </span>
                <span aria-hidden="true"> · </span>
                <span>
                  {vocalizedWordCount} / {tokens.length} kelime harekelendi
                </span>
                {hintsUsedCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{hintsUsedCount} ipucu kullanıldı</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {uploadedPreviewUrl && (
                <button
                  type="button"
                  onClick={() => setShowSourceImage((v) => !v)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {showSourceImage ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showSourceImage ? 'Görseli Gizle' : 'Orijinal Görsel'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRetryAllFromScratch}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                title="Tüm harekeleri sıfırla"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Sıfırla</span>
              </button>

              <button
                type="button"
                disabled={isChecking}
                onClick={handleCheckAndExplain}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {isChecking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Kontrol Ediliyor...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Kontrol Et ve Açıkla</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Study Aids Strip (Translation Peek, POS Color Clues, Quick Grammar Guide) */}
          <div className="px-4 sm:px-6 py-2.5 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                Yardımcılar:
              </span>

              <button
                type="button"
                disabled={isLoadingHints}
                onClick={handleToggleTranslationHint}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  showTranslationHint
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-500'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {isLoadingHints && !hintDoc ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Languages className="w-3.5 h-3.5" />
                )}
                <span>{showTranslationHint ? 'Tercümeyi Gizle' : 'Tercüme İpucu'}</span>
              </button>

              <button
                type="button"
                disabled={isLoadingHints}
                onClick={handleTogglePosColors}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  showPosColors
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-500'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>{showPosColors ? 'Tür Renkleri Açık' : 'İsim · Fiil · Harf Renkleri'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowGrammarGuide((v) => !v)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  showGrammarGuide
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-500'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Hızlı Hareke Rehberi</span>
              </button>
            </div>

            {showPosColors && (
              <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span className="text-sky-700 dark:text-sky-300">İsim</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 dark:text-emerald-300">Fiil</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-300">Harf / Edat</span>
              </div>
            )}
          </div>

          {/* Collapsible Context Translation Hint */}
          {showTranslationHint && hintDoc?.translationTr && (
            <div className="px-5 py-3 bg-teal-50/40 dark:bg-teal-950/20 border-b border-teal-200/60 dark:border-teal-900/50 flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                  Bağlam İçin Türkçe Tercüme
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {hintDoc.translationTr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTranslationHint(false)}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                aria-label="Tercüme ipucunu kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Collapsible Quick Offline Arabic Vocalization & Irab Cheat Sheet */}
          {showGrammarGuide && (
            <div className="px-5 py-4 bg-slate-50/80 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Hızlı Harekeleme &amp; İ‘râb Rehberi
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGrammarGuide(false)}
                  className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Rehberi kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    1. Son Hareke (İ‘râb Hâlleri)
                  </div>
                  <p>
                    <strong className="text-emerald-700 dark:text-emerald-400">Merfû‘ (ـُ / ـٌ):</strong>{' '}
                    Fâil (özne), Mübtedâ, Haber ve muzârî fiilin yalın hâli.
                  </p>
                  <p>
                    <strong className="text-amber-700 dark:text-amber-400">Mansûb (ـَ / ـً):</strong>{' '}
                    Mef‘ûlün bih (nesne), Hâl, Zarf, İnne’nin ismi, Kâne’nin haberi.
                  </p>
                  <p>
                    <strong className="text-sky-700 dark:text-sky-400">Mecrûr (ـِ / ـٍ):</strong>{' '}
                    Harf-i cerden sonraki isim ve Muzâfün ileyh (tamlayan).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    2. En Sık Âmiller &amp; Edatlar
                  </div>
                  <p>
                    <span dir="rtl" className={`${fontClass} text-base font-bold`}>
                      فِي، مِنْ، إِلَى، عَلَى، عَنْ، بِـ، لِـ
                    </span>{' '}
                    → kendisinden gelen ismi <strong>mecrûr (kesre)</strong> yapar.
                  </p>
                  <p>
                    <span dir="rtl" className={`${fontClass} text-base font-bold`}>
                      إِنَّ / أَنَّ
                    </span>{' '}
                    → ismini <strong>mansûb (fetha)</strong>, haberini merfû‘ yapar.
                  </p>
                  <p>
                    <span dir="rtl" className={`${fontClass} text-base font-bold`}>
                      كَانَ / كَانَتْ
                    </span>{' '}
                    → ismini merfû‘, haberini <strong>mansûb</strong> yapar.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    3. Tenvîn, Takı ve Bitişik Zamir
                  </div>
                  <p>
                    <strong>الـ</strong> takılı isim veya <strong>Muzâf</strong> (tamlanan) asla tenvîn almaz (tek hareke alır).
                  </p>
                  <p>
                    Sıfat, mevsûfuna i‘râb bakımından uyar (ör. mansûb isim + mansûb sıfat:{' '}
                    <span dir="rtl" className={`${fontClass} text-base font-bold`}>
                      حَرَكَةً فَاضِلَةً
                    </span>
                    ).
                  </p>
                  <p>
                    Bitişik zamirden (<strong>ـهُ، ـهَا، ـكَ</strong>) önceki harf kelimenin gerçek i‘râb harekesini taşır.
                  </p>
                </div>
              </div>
            </div>
          )}

          {showSourceImage && uploadedPreviewUrl && (
            <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-100 dark:border-slate-800">
              <img
                src={uploadedPreviewUrl}
                alt="Yüklenen kaynak sayfa"
                className="max-h-56 mx-auto object-contain rounded-xl border border-slate-200 dark:border-slate-800"
              />
            </div>
          )}

          {/* Two-Zone Interactive Sandbox */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
            {/* ZONE A: Clickable RTL Passage Stage */}
            <section className="lg:col-span-7 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Harekelemek istediğiniz kelimeye dokunun</span>
                <span className="tabular-nums">
                  Kelime {selectedWordIdx + 1} / {tokens.length}
                </span>
              </div>

              <div
                dir="rtl"
                lang="ar"
                className="py-3 px-2 flex flex-wrap items-baseline justify-start gap-x-2.5 gap-y-5 leading-loose"
              >
                {tokens.map((tok, idx) => {
                  const uWord = userWords[idx] ?? tok.bare;
                  const isSelected = idx === selectedWordIdx;
                  const isEdited = hasAnyHaraka(uWord);
                  const spot = wordSpotCheck[idx];
                  const posHint = showPosColors ? hintDoc?.words[idx]?.pos : undefined;
                  const posColorClass = posHint ? getPosColorClasses(posHint, true) : '';

                  return (
                    <React.Fragment key={`tok_${idx}`}>
                      <button
                        type="button"
                        onClick={() => handleSelectWord(idx)}
                        className={`inline-flex items-baseline rounded-xl px-2 py-1 transition-all cursor-pointer ${fontClass} ${sizeClass} ${
                          isSelected
                            ? `bg-teal-50 dark:bg-teal-950/50 ring-2 ring-teal-600 dark:ring-teal-400 ${
                                posColorClass || 'text-teal-900 dark:text-teal-200'
                              }`
                            : spot?.status === 'correct'
                              ? 'text-emerald-800 dark:text-emerald-300 border-b-2 border-emerald-500/80 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                              : spot && (spot.status === 'wrong' || spot.status === 'partial')
                                ? 'text-rose-800 dark:text-rose-300 border-b-2 border-rose-500/80 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                : isEdited
                                  ? `${posColorClass || 'text-slate-900 dark:text-slate-100'} border-b-2 border-teal-500/70 hover:bg-slate-50 dark:hover:bg-slate-800/60`
                                  : `${posColorClass || 'text-slate-700 dark:text-slate-300'} border-b-2 border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60`
                        }`}
                      >
                        {tok.punctuationBefore && (
                          <span className="text-slate-400 ml-0.5">{tok.punctuationBefore}</span>
                        )}
                        <span>{uWord}</span>
                        {tok.punctuationAfter && (
                          <span className="text-slate-400 mr-0.5">{tok.punctuationAfter}</span>
                        )}
                      </button>
                      {tok.lineBreakAfter && <span className="w-full h-0" aria-hidden="true" />}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Word Navigation Footer */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedWordIdx <= 0}
                    onClick={() => handleSelectWord(selectedWordIdx - 1)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                    <span>Önceki</span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedWordIdx >= tokens.length - 1}
                    onClick={() => handleSelectWord(selectedWordIdx + 1)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Sonraki</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  {vocalizedWordCount < tokens.length && (
                    <button
                      type="button"
                      onClick={handleJumpNextBlank}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      <span>Sonraki Boş</span>
                    </button>
                  )}
                </div>

                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  Kısayollar: A (Fetha) · I (Kesre) · U (Damme) · S (Sükûn) · W (Şedde)
                </span>
              </div>
            </section>

            {/* ZONE B: Tactile Letter-by-Letter Diacritic Pad + Progressive Word Hints */}
            <aside className="lg:col-span-5 p-5 sm:p-6 bg-slate-50/40 dark:bg-slate-950/30 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Kelime Harekeleme Paneli
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {practiceMode === 'ending'
                      ? 'İ‘râb son harfi seçili; harekeyi seçin.'
                      : 'Harfe dokunup aşağıdan harekesini ekleyin.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearCurrentWord}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Temizle</span>
                </button>
              </div>

              {/* Large Live Preview of Active Word */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-center space-y-2">
                <div
                  dir="rtl"
                  lang="ar"
                  className={`${fontClass} text-4xl sm:text-5xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed`}
                >
                  {currentUserWord}
                </div>

                {/* Instant Word Spot-Check Feedback */}
                {wordSpotCheck[selectedWordIdx] && (
                  <div
                    className={`text-xs font-medium flex items-center justify-center gap-1.5 pt-1 ${
                      wordSpotCheck[selectedWordIdx].status === 'correct'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : wordSpotCheck[selectedWordIdx].status === 'skipped'
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {wordSpotCheck[selectedWordIdx].status === 'correct' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{wordSpotCheck[selectedWordIdx].detailTr}</span>
                  </div>
                )}
              </div>

              {/* Letter-by-Letter Tile Selector (RTL) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Harf Seçimi (Sağdan Sola)</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoAdvanceLetter}
                      onChange={(e) => setAutoAdvanceLetter(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <span>Otomatik ilerle</span>
                  </label>
                </div>

                <div
                  dir="rtl"
                  lang="ar"
                  className="flex flex-wrap items-center justify-center gap-2"
                >
                  {currentLetterSlots.map((slot, lIdx) => {
                    const isActive = lIdx === selectedLetterIdx;
                    const rendered = `${slot.base}${slot.shadda ? DIACRITIC.SHADDA : ''}${slot.vowel}`;
                    const hasMark = slot.shadda || Boolean(slot.vowel);
                    return (
                      <button
                        key={`slot_${selectedWordIdx}_${lIdx}`}
                        type="button"
                        onClick={() => setSelectedLetterIdx(lIdx)}
                        className={`min-w-[48px] min-h-[56px] px-2.5 py-1.5 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer ${
                          isActive
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 ring-2 ring-teal-500/40'
                            : hasMark
                              ? 'border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                        }`}
                      >
                        <span className={`${fontClass} text-3xl leading-none`}>{rendered}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Diacritic Pad (8 core harakat + clear) */}
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-2">
                  {HARAKA_OPTIONS.map((opt) => {
                    const activeSlot = currentLetterSlots[selectedLetterIdx];
                    const isApplied = opt.isShadda
                      ? Boolean(activeSlot?.shadda)
                      : activeSlot?.vowel === opt.char;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => applyHarakaToSelectedLetter(opt.char, opt.isShadda)}
                        className={`min-h-[56px] rounded-xl border p-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                          isApplied
                            ? 'border-teal-600 bg-teal-700 text-white dark:bg-teal-600'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-teal-950/30'
                        }`}
                        title={`${opt.labelTr} (Kısayol: ${opt.keyHint})`}
                      >
                        <span
                          dir="rtl"
                          className={`${fontClass} text-2xl leading-none font-bold`}
                        >
                          {opt.display}
                        </span>
                        <span
                          className={`text-[11px] font-medium whitespace-nowrap ${
                            isApplied ? 'text-teal-50' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {opt.shortTr}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => applyHarakaToSelectedLetter('')}
                    className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Harfi Temizle</span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoadingHints}
                    onClick={handleSpotCheckCurrentWord}
                    className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 px-3 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100/70 dark:hover:bg-teal-950/50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Kelimeyi Dene</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDirectInput((v) => !v)}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      showDirectInput
                        ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                    title="Doğrudan klavyeyle yaz"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                  </button>
                </div>

                {showDirectInput && (
                  <div className="pt-1">
                    <input
                      type="text"
                      dir="rtl"
                      lang="ar"
                      value={currentUserWord}
                      onChange={(e) => {
                        const val = e.target.value;
                        setUserWords((prev) => {
                          const copy = [...prev];
                          copy[selectedWordIdx] = val;
                          return copy;
                        });
                      }}
                      className={`w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-center ${fontClass} text-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600`}
                      aria-label="Seçili kelimeyi klavye ile doğrudan düzenle"
                    />
                  </div>
                )}
              </div>

              {/* Progressive Word Hint Deck (3-Step Guided Support) */}
              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Kelime İpucu (Kademeli)</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {(wordHintLevel[selectedWordIdx] ?? 0)} / 2 ipucu açıldı
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoadingHints || (wordHintLevel[selectedWordIdx] ?? 0) >= 2}
                    onClick={handleRevealNextHintLevel}
                    className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 text-xs font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isLoadingHints ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Lightbulb className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {(wordHintLevel[selectedWordIdx] ?? 0) === 0
                        ? '1. İpucu: Anlam & Sarf'
                        : (wordHintLevel[selectedWordIdx] ?? 0) === 1
                          ? '2. İpucu: İ‘râb & Sebep'
                          : 'Tüm İpuçları Açık'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoadingHints}
                    onClick={handleRevealSelectedLetterHint}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    title="Yalnızca seçili harfin doğru harekesini yerleştirir"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Harfi Göster</span>
                  </button>
                </div>

                {/* Revealed Progressive Hint Content */}
                {hintDoc?.words[selectedWordIdx] && (wordHintLevel[selectedWordIdx] ?? 0) >= 1 && (
                  <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Anlam &amp; Tür</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {hintDoc.words[selectedWordIdx].meaningTr}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            · {getPosLabelTr(hintDoc.words[selectedWordIdx].pos)}
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Sarf &amp; Kalıp</div>
                        <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                          {hintDoc.words[selectedWordIdx].sarfNoteTr}
                        </div>
                      </div>
                    </div>

                    {(wordHintLevel[selectedWordIdx] ?? 0) >= 2 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                        <div className="font-semibold text-teal-800 dark:text-teal-300">
                          İ‘râb Ögesi: {hintDoc.words[selectedWordIdx].irabRoleTr}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          {sanitizeHintExplanation(
                            hintDoc.words[selectedWordIdx].explanationTr,
                            hintDoc.words[selectedWordIdx].correctVocalized,
                            hintDoc.words[selectedWordIdx].bare
                          )}
                        </p>
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={handleRevealWholeWordHint}
                            className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                          >
                            Bu kelimenin tüm harekelerini doldur →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STAGE 3: VERIFICATION, CORRECT VOCALIZATION & EXPLANATIONS            */}
      {/* ===================================================================== */}
      {stage === 'review' && analysisDoc && (
        <div className="space-y-5">
          {/* Score & Pedagogical Summary Bar */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span>{practiceMode === 'full' ? 'Tam Hareke Kontrolü' : 'Son Hareke (İ‘râb) Kontrolü'}</span>
                  {analysisDoc.sourceNoteTr && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>{analysisDoc.sourceNoteTr}</span>
                    </>
                  )}
                </div>
                <h2 className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {sessionTitle || analysisDoc.titleTr}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {scoreSummary.correct < scoreSummary.total && (
                  <button
                    type="button"
                    onClick={handleRetryMistakesOnly}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Hatalıları Tekrar Çalış</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRetryAllFromScratch}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Baştan Dene</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStage('setup')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Yeni Metin</span>
                </button>
              </div>
            </div>

            {/* Quantitative Breakdown (Tabular Numerals, Unboxed Clean Metrics) */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">Genel Başarı</div>
                <div className="text-2xl font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                  %{scoreSummary.pct}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Doğru</span>
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {scoreSummary.correct}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Kısmen</span>
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {scoreSummary.partial}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-xs text-rose-700 dark:text-rose-400 flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Hatalı</span>
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {scoreSummary.wrong}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">Boş Bırakılan</div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {scoreSummary.skipped}
                </div>
              </div>
            </div>

            {analysisDoc.grammarSummaryTr && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Metnin Öne Çıkan Sarf &amp; Nahiv Noktaları:{' '}
                </span>
                {analysisDoc.grammarSummaryTr}
              </div>
            )}
          </section>

          {/* Review Workbench Container */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {/* Sub-view Switcher */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5"
                role="tablist"
                aria-label="Kontrol görünüm modu"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={reviewSubView === 'compare'}
                  onClick={() => setReviewSubView('compare')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    reviewSubView === 'compare'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Karşılaştırma &amp; Açıklama</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={reviewSubView === 'clean'}
                  onClick={() => setReviewSubView('clean')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    reviewSubView === 'clean'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Doğru Harekeli Metin</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={reviewSubView === 'list'}
                  onClick={() => setReviewSubView('list')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    reviewSubView === 'list'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Kelime Kelime Liste</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSpeak('full_passage', analysisDoc.vocalizedText)}
                  disabled={speakingKey === 'full_passage'}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {speakingKey === 'full_passage' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>Tam Metni Dinle</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyVocalized}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {copiedClean ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Kopyalandı</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Harekeli Kopyala</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* SUB-VIEW 1: INTERACTIVE COMPARISON + WORD EXPLANATION INSPECTOR */}
            {reviewSubView === 'compare' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
                {/* Left: Clickable Graded Passage */}
                <section className="lg:col-span-7 p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Detaylı sebebini ve harf farkını görmek için kelimeye dokunun</span>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Doğru
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                        <AlertCircle className="w-3.5 h-3.5" /> Kısmen
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                        <XCircle className="w-3.5 h-3.5" /> Hatalı
                      </span>
                    </div>
                  </div>

                  <div
                    dir="rtl"
                    lang="ar"
                    className="py-2 px-1 flex flex-wrap items-start justify-start gap-x-2.5 gap-y-5 leading-loose"
                  >
                    {analysisDoc.words.map((word, idx) => {
                      const comp = comparisons[idx];
                      const status = comp?.status || 'skipped';
                      const meta = STATUS_META[status];
                      const isSelected = idx === selectedWordIdx;
                      const tokMeta = tokens[idx];

                      return (
                        <React.Fragment key={`rev_word_${idx}`}>
                          <button
                            type="button"
                            onClick={() => setSelectedWordIdx(idx)}
                            className={`inline-flex flex-col items-center rounded-xl px-2 py-1 transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-teal-50 dark:bg-teal-950/50 ring-2 ring-teal-600 dark:ring-teal-400'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <span
                              className={`${fontClass} ${sizeClass} leading-snug ${meta.borderClass} text-slate-900 dark:text-slate-100`}
                            >
                              {word.punctuationBefore && (
                                <span className="text-slate-400 ml-0.5">
                                  {word.punctuationBefore}
                                </span>
                              )}
                              {word.correctVocalized}
                              {word.punctuationAfter && (
                                <span className="text-slate-400 mr-0.5">
                                  {word.punctuationAfter}
                                </span>
                              )}
                            </span>
                            {status !== 'correct' && status !== 'skipped' && (
                              <span
                                className={`${fontClass} text-base leading-none mt-1 text-rose-600/80 dark:text-rose-400/80 line-through`}
                              >
                                {userWords[idx]}
                              </span>
                            )}
                          </button>
                          {tokMeta?.lineBreakAfter && (
                            <span className="w-full h-0" aria-hidden="true" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {analysisDoc.translationTr && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Türkçe Tercüme
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {analysisDoc.translationTr}
                      </p>
                    </div>
                  )}
                </section>

                {/* Right: Selected Word Detailed Explanation & Letter Diff */}
                {selectedWordAnalysis && selectedComparison && (
                  <aside className="lg:col-span-5 p-5 sm:p-6 bg-slate-50/40 dark:bg-slate-950/30 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <span className={STATUS_META[selectedComparison.status].textClass}>
                          {STATUS_META[selectedComparison.status].labelTr}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {getPosLabelTr(selectedWordAnalysis.pos)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={selectedWordIdx <= 0}
                          onClick={() => setSelectedWordIdx((i) => Math.max(0, i - 1))}
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                          aria-label="Önceki kelime"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={selectedWordIdx >= analysisDoc.words.length - 1}
                          onClick={() =>
                            setSelectedWordIdx((i) =>
                              Math.min(analysisDoc.words.length - 1, i + 1)
                            )
                          }
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                          aria-label="Sonraki kelime"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Side-by-Side Comparison: Correct vs User */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-3 text-center space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Doğru Hareke
                        </div>
                        <div
                          dir="rtl"
                          lang="ar"
                          className={`${fontClass} text-3xl font-bold text-slate-900 dark:text-slate-100`}
                        >
                          {selectedWordAnalysis.correctVocalized}
                        </div>
                        {selectedWordAnalysis.alternativeVocalized && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Diğer vecih:{' '}
                            <span dir="rtl" className={`${fontClass} text-base font-semibold`}>
                              {selectedWordAnalysis.alternativeVocalized}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-center space-y-1">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Senin Hareken
                        </div>
                        <div
                          dir="rtl"
                          lang="ar"
                          className={`${fontClass} text-3xl font-bold ${
                            selectedComparison.status === 'correct'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : selectedComparison.status === 'skipped'
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {userWords[selectedWordIdx] || selectedWordAnalysis.bare}
                        </div>
                        {selectedComparison.status === 'skipped' && (
                          <div className="text-[11px] text-slate-400">Hareke girilmedi</div>
                        )}
                      </div>
                    </div>

                    {/* Letter-Level Diff Strip */}
                    {selectedComparison.letterDiffs.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Harf Harf Karşılaştırma (Doğru / Senin)
                        </div>
                        <div dir="rtl" className="flex flex-wrap items-center justify-center gap-1.5">
                          {selectedComparison.letterDiffs.map((d, dIdx) => (
                            <div
                              key={`diff_${selectedWordIdx}_${dIdx}`}
                              className={`min-w-[40px] rounded-lg border px-2 py-1 text-center ${
                                d.match
                                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20'
                                  : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25'
                              }`}
                            >
                              <div className={`${fontClass} text-2xl leading-none font-bold text-slate-900 dark:text-slate-100`}>
                                {d.correctRendered}
                              </div>
                              {!d.match && (
                                <div className={`${fontClass} text-lg leading-none mt-1 text-rose-600 dark:text-rose-400`}>
                                  {d.userRendered}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Grammatical Metadata & Explanation */}
                    <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">Anlam</div>
                          <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                            {selectedWordAnalysis.meaningTr}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">İ‘râb &amp; Öge</div>
                          <div className="mt-0.5 font-semibold text-teal-800 dark:text-teal-300">
                            {selectedWordAnalysis.irabRoleTr}
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Sarf &amp; Kök</div>
                        <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                          {selectedWordAnalysis.sarfNoteTr}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                          Neden Bu Harekeyi Alır?
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                          {selectedWordAnalysis.explanationTr}
                        </p>
                      </div>
                    </div>

                    {/* Word Actions: Audio & Open Word Inspector */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleSpeak(
                            `word_${selectedWordIdx}`,
                            selectedWordAnalysis.correctVocalized
                          )
                        }
                        disabled={speakingKey === `word_${selectedWordIdx}`}
                        className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {speakingKey === `word_${selectedWordIdx}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>Kelimeyi Dinle</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenInspectorForWord(selectedWordIdx)}
                        className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Lügat &amp; Çekim</span>
                      </button>
                    </div>
                  </aside>
                )}
              </div>
            )}

            {/* SUB-VIEW 2: CLEAN CORRECT VOCALIZED PASSAGE */}
            {reviewSubView === 'clean' && (
              <div className="p-5 sm:p-7 space-y-6">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    Tam Harekeli Doğru Metin
                  </div>
                  <p
                    dir="rtl"
                    lang="ar"
                    className={`${fontClass} ${sizeClass} leading-[2.3] text-slate-900 dark:text-slate-100 select-text`}
                  >
                    {analysisDoc.vocalizedText}
                  </p>
                </div>

                {analysisDoc.translationTr && (
                  <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Türkçe Tercüme
                    </div>
                    <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
                      {analysisDoc.translationTr}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* SUB-VIEW 3: FILTERABLE WORD-BY-WORD EXPLANATION LIST */}
            {reviewSubView === 'list' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-5 py-3 bg-slate-50/50 dark:bg-slate-950/30 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `Tümü (${scoreSummary.total})` },
                        {
                          id: 'mistakes',
                          label: `Hatalı & Kısmen (${scoreSummary.wrong + scoreSummary.partial})`,
                        },
                        { id: 'correct', label: `Doğru (${scoreSummary.correct})` },
                        { id: 'skipped', label: `Boş (${scoreSummary.skipped})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setListFilter(tab.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                          listFilter === tab.id
                            ? 'bg-teal-700 text-white dark:bg-teal-600'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">Doğru Hareke</th>
                        <th className="py-2.5 px-4">Senin Hareken</th>
                        <th className="py-2.5 px-4">Durum</th>
                        <th className="py-2.5 px-4">İ‘râb &amp; Sarf</th>
                        <th className="py-2.5 px-4">Hareke Açıklaması</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {filteredListEntries.map(({ word, idx, userWord, comparison }) => {
                        const status = comparison?.status || 'skipped';
                        const meta = STATUS_META[status];
                        return (
                          <tr
                            key={`list_row_${idx}`}
                            onClick={() => {
                              setSelectedWordIdx(idx);
                              setReviewSubView('compare');
                            }}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-2xl font-bold text-slate-900 dark:text-slate-100`}
                              >
                                {word.correctVocalized}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                dir="rtl"
                                lang="ar"
                                className={`${fontClass} text-2xl ${
                                  status === 'correct'
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : status === 'skipped'
                                      ? 'text-slate-400'
                                      : 'text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {status === 'skipped' ? '—' : userWord}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className={`font-semibold ${meta.textClass}`}>
                                {meta.shortTr}
                              </span>
                            </td>
                            <td className="py-3 px-4 min-w-[160px]">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {word.irabRoleTr}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {word.sarfNoteTr} · {word.meaningTr}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 min-w-[240px] leading-relaxed">
                              {word.explanationTr}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredListEntries.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            Bu filtrede gösterilecek kelime bulunmuyor.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
