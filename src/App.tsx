import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpenText,
  Layers,
  MessageSquare,
  Moon,
  ScrollText,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import type {
  ActiveModule,
  AppSettings,
  ArabicToken,
  CEFRLevel,
  ClassicalBookId,
  ClassicalTrack,
  DetectedCollocation,
  DialogueTopic,
  LeveledStory,
  SentenceExercise,
  UserStats,
  VocabularyCard,
} from './types/arabic';
import { CURATED_EXERCISES } from './data/dialoguesAndExercises';
import { CLASSICAL_LESSONS } from './data/classicalLessonsData';
import type { StarterVocabSeed } from './data/starterVocabPacks';
import {
  createVocabularyCard,
  deleteCustomDialogueFromCloud,
  deleteProgressFromCloud,
  deleteVocabularyCard,
  ensureUserProfile,
  loginWithGoogle,
  logoutUser,
  saveCustomDialogueToCloud,
  saveCustomExerciseToCloud,
  saveCustomStoryToCloud,
  saveProgressToCloud,
  subscribeAuth,
  subscribeCustomDialogues,
  subscribeCustomExercises,
  subscribeCustomStories,
  subscribeProgress,
  subscribeVocabulary,
  syncUserSettings,
  syncUserStats,
  updateVocabularyDetails,
  updateVocabularyReview,
} from './services/firebase';
import { loadLocalJson, saveLocalJson } from './services/cacheDb';
import { analyzeArabicWord } from './services/aiApi';
import { normalizeArabicWordId, stripHarakat } from './utils/arabicText';
import { SarfNahivModule } from './modules/SarfNahivModule';
import { StoriesModule } from './modules/StoriesModule';
import { DialoguesModule } from './modules/DialoguesModule';
import {
  ClassicalLessonsModule,
  type ClassicalSubView,
} from './modules/ClassicalLessonsModule';
import { WorkshopModule } from './modules/WorkshopModule';
import { WordInspectorSheet } from './components/WordInspectorSheet';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { stopSpeech } from './services/speechService';
import { scrollToTop } from './utils/scrollNavigation';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  arabicFont: 'scheherazade',
  fontSize: 'lg',
  showColorCoding: true,
  showHarakat: true,
  playbackSpeed: 'normal',
  ttsMode: 'auto',
};

const DEFAULT_STATS: UserStats = {
  storiesCompleted: 0,
  sentencesSolved: 0,
  wordsReviewed: 0,
  streakDays: 1,
  lastActiveDate: new Date().toISOString().slice(0, 10),
};

function computeUpdatedStreak(current: UserStats): { streakDays: number; lastActiveDate: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (current.lastActiveDate === today) {
    return { streakDays: Math.max(1, current.streakDays), lastActiveDate: today };
  }
  const prevDate = new Date(`${current.lastActiveDate}T00:00:00Z`);
  const todayDate = new Date(`${today}T00:00:00Z`);
  const diffDays = Math.round((todayDate.getTime() - prevDate.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays === 1) {
    return { streakDays: Math.max(1, current.streakDays) + 1, lastActiveDate: today };
  }
  return { streakDays: 1, lastActiveDate: today };
}

const NAV_ITEMS: Array<{
  id: ActiveModule;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'sarf', label: 'Sarf & Nahiv', shortLabel: 'Sarf', icon: Sparkles },
  { id: 'stories', label: 'Hikâyeler', shortLabel: 'Hikâye', icon: BookOpenText },
  { id: 'dialogues', label: 'Diyaloglar', shortLabel: 'Diyalog', icon: MessageSquare },
  { id: 'classical', label: 'Klasik Dersler', shortLabel: 'Klasik', icon: ScrollText },
  { id: 'workshop', label: 'Atölye', shortLabel: 'Atölye', icon: Layers },
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ActiveModule>(() =>
    loadLocalJson<ActiveModule>('beyan_active_module', 'sarf')
  );
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [settings, setSettings] = useState<AppSettings>(() =>
    loadLocalJson('beyan_settings', DEFAULT_SETTINGS)
  );
  const [stats, setStats] = useState<UserStats>(() =>
    loadLocalJson('beyan_stats', DEFAULT_STATS)
  );
  const [vocabulary, setVocabulary] = useState<VocabularyCard[]>(() =>
    loadLocalJson('beyan_vocab', [])
  );
  const [customStories, setCustomStories] = useState<LeveledStory[]>(() =>
    loadLocalJson('beyan_custom_stories', [])
  );
  const [customDialogues, setCustomDialogues] = useState<DialogueTopic[]>(() =>
    loadLocalJson('beyan_custom_dialogues', [])
  );
  const [customExercises, setCustomExercises] = useState<SentenceExercise[]>(() =>
    loadLocalJson('beyan_custom_exercises', [])
  );
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => {
    const primary = loadLocalJson<string[]>('beyan_completed_ids', []);
    const legacyDialogues = loadLocalJson<string[]>('beyan_completed_dialogues_v1', []);
    return new Set([...primary, ...legacyDialogues]);
  });
  const [progressScores, setProgressScores] = useState<Record<string, number>>(() =>
    loadLocalJson<Record<string, number>>('beyan_progress_scores', {})
  );

  // Lifted Classical Lessons & Books state
  const [classicalSubView, setClassicalSubView] = useState<ClassicalSubView>(() =>
    loadLocalJson<ClassicalSubView>('beyan_classical_subview', 'books')
  );
  const [activeClassicalBookId, setActiveClassicalBookId] = useState<ClassicalBookId>(() =>
    loadLocalJson<ClassicalBookId>('beyan_classical_book_id', 'kitap_emsile')
  );
  const [activeClassicalLessonId, setActiveClassicalLessonId] = useState<string>(() =>
    loadLocalJson<string>('beyan_classical_lesson_id', CLASSICAL_LESSONS[0].id)
  );
  const [classicalTrackFilter, setClassicalTrackFilter] = useState<'all' | ClassicalTrack>(() =>
    loadLocalJson<'all' | ClassicalTrack>('beyan_classical_track', 'all')
  );

  // Lifted Workshop state so tab switches & reloads never reset user's level or question
  const [workshopSubTab, setWorkshopSubTab] = useState<'sentence' | 'flashcards'>(() =>
    loadLocalJson<'sentence' | 'flashcards'>('beyan_workshop_subtab', 'sentence')
  );
  const [workshopLevel, setWorkshopLevel] = useState<'ALL' | CEFRLevel>(() =>
    loadLocalJson<'ALL' | CEFRLevel>('beyan_workshop_level', 'ALL')
  );
  const [workshopGenLevel, setWorkshopGenLevel] = useState<CEFRLevel>(() =>
    loadLocalJson<CEFRLevel>('beyan_workshop_gen_level', 'A2')
  );
  const [activeExerciseId, setActiveExerciseId] = useState<string>(() =>
    loadLocalJson<string>('beyan_workshop_active_id', CURATED_EXERCISES[0].id)
  );

  // Word Inspector state ("Lügat & Kök Penceresi")
  const [inspectedToken, setInspectedToken] = useState<ArabicToken | null>(null);
  const [inspectedContext, setInspectedContext] = useState<string>('');
  const [inspectedTokenIndex, setInspectedTokenIndex] = useState<number | null>(null);
  const [inspectedSentenceTokens, setInspectedSentenceTokens] = useState<ArabicToken[]>([]);
  const [isInspecting, setIsInspecting] = useState(false);
  const inspectTokenReqRef = useRef(0);

  const [isAccountOpen, setIsAccountOpen] = useState(false);

  // Refs to keep latest local settings/stats available inside auth callback without stale closures
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const statsRef = useRef(stats);
  statsRef.current = stats;

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveLocalJson('beyan_settings', settings);
  }, [settings]);

  // Persist local state
  useEffect(() => {
    saveLocalJson('beyan_active_module', activeModule);
  }, [activeModule]);

  useEffect(() => {
    saveLocalJson('beyan_stats', stats);
  }, [stats]);

  useEffect(() => {
    saveLocalJson('beyan_workshop_subtab', workshopSubTab);
  }, [workshopSubTab]);

  useEffect(() => {
    saveLocalJson('beyan_workshop_level', workshopLevel);
  }, [workshopLevel]);

  useEffect(() => {
    saveLocalJson('beyan_workshop_gen_level', workshopGenLevel);
  }, [workshopGenLevel]);

  useEffect(() => {
    saveLocalJson('beyan_workshop_active_id', activeExerciseId);
  }, [activeExerciseId]);

  useEffect(() => {
    saveLocalJson('beyan_classical_subview', classicalSubView);
  }, [classicalSubView]);

  useEffect(() => {
    saveLocalJson('beyan_classical_book_id', activeClassicalBookId);
  }, [activeClassicalBookId]);

  useEffect(() => {
    saveLocalJson('beyan_classical_lesson_id', activeClassicalLessonId);
  }, [activeClassicalLessonId]);

  useEffect(() => {
    saveLocalJson('beyan_classical_track', classicalTrackFilter);
  }, [classicalTrackFilter]);

  useEffect(() => {
    saveLocalJson('beyan_progress_scores', progressScores);
  }, [progressScores]);

  useEffect(() => {
    if (!user) {
      saveLocalJson('beyan_vocab', vocabulary);
    }
  }, [vocabulary, user]);

  useEffect(() => {
    if (!user) {
      saveLocalJson('beyan_custom_stories', customStories);
    }
  }, [customStories, user]);

  useEffect(() => {
    if (!user) {
      saveLocalJson('beyan_custom_dialogues', customDialogues);
    }
  }, [customDialogues, user]);

  useEffect(() => {
    if (!user) {
      saveLocalJson('beyan_custom_exercises', customExercises);
    }
  }, [customExercises, user]);

  // Firebase Auth & Firestore Subscriptions
  useEffect(() => {
    let unsubVocab: (() => void) | null = null;
    let unsubStories: (() => void) | null = null;
    let unsubDialogues: (() => void) | null = null;
    let unsubExercises: (() => void) | null = null;
    let unsubProgress: (() => void) | null = null;

    const unsubAuth = subscribeAuth(async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);

      unsubVocab?.();
      unsubStories?.();
      unsubDialogues?.();
      unsubExercises?.();
      unsubProgress?.();

      if (firebaseUser) {
        try {
          const localSettings = settingsRef.current;
          const localStats = statsRef.current;
          const remote = await ensureUserProfile(
            firebaseUser,
            localSettings,
            localStats
          );
          setSettings(remote.settings);

          const mergedStats: UserStats = {
            storiesCompleted: Math.max(remote.stats.storiesCompleted, localStats.storiesCompleted),
            sentencesSolved: Math.max(remote.stats.sentencesSolved, localStats.sentencesSolved),
            wordsReviewed: Math.max(remote.stats.wordsReviewed, localStats.wordsReviewed),
            streakDays: Math.max(remote.stats.streakDays, localStats.streakDays),
            lastActiveDate:
              localStats.lastActiveDate > remote.stats.lastActiveDate
                ? localStats.lastActiveDate
                : remote.stats.lastActiveDate,
          };
          setStats(mergedStats);
          if (
            mergedStats.storiesCompleted !== remote.stats.storiesCompleted ||
            mergedStats.sentencesSolved !== remote.stats.sentencesSolved ||
            mergedStats.wordsReviewed !== remote.stats.wordsReviewed ||
            mergedStats.streakDays !== remote.stats.streakDays ||
            mergedStats.lastActiveDate !== remote.stats.lastActiveDate
          ) {
            await syncUserStats(firebaseUser.uid, mergedStats);
          }

          // Merge locally saved words into Firestore on sign-in
          const localVocab = loadLocalJson<VocabularyCard[]>('beyan_vocab', []);
          const failedVocab: VocabularyCard[] = [];
          for (const card of localVocab) {
            try {
              await createVocabularyCard(firebaseUser.uid, {
                ...card,
                ownerId: firebaseUser.uid,
              });
            } catch (err) {
              console.error('Firestore merge vocab item error:', err);
              failedVocab.push(card);
            }
          }
          if (localVocab.length > 0) {
            saveLocalJson('beyan_vocab', failedVocab);
          }

          // Merge locally generated stories into Firestore on sign-in
          const localStories = loadLocalJson<LeveledStory[]>('beyan_custom_stories', []);
          const failedStories: LeveledStory[] = [];
          for (const story of localStories) {
            try {
              await saveCustomStoryToCloud(firebaseUser.uid, story);
            } catch (err) {
              console.error('Firestore merge story error:', err);
              failedStories.push(story);
            }
          }
          if (localStories.length > 0) {
            saveLocalJson('beyan_custom_stories', failedStories);
          }

          // Merge locally generated dialogues into Firestore on sign-in
          const localDialogues = loadLocalJson<DialogueTopic[]>('beyan_custom_dialogues', []);
          const failedDialogues: DialogueTopic[] = [];
          for (const dialogue of localDialogues) {
            try {
              await saveCustomDialogueToCloud(firebaseUser.uid, dialogue);
            } catch (err) {
              console.error('Firestore merge dialogue error:', err);
              failedDialogues.push(dialogue);
            }
          }
          if (localDialogues.length > 0) {
            saveLocalJson('beyan_custom_dialogues', failedDialogues);
          }

          // Merge locally generated exercises into Firestore on sign-in
          const localExercises = loadLocalJson<SentenceExercise[]>('beyan_custom_exercises', []);
          const failedExercises: SentenceExercise[] = [];
          for (const ex of localExercises) {
            try {
              await saveCustomExerciseToCloud(firebaseUser.uid, ex);
            } catch (err) {
              console.error('Firestore merge exercise error:', err);
              failedExercises.push(ex);
            }
          }
          if (localExercises.length > 0) {
            saveLocalJson('beyan_custom_exercises', failedExercises);
          }

          // Merge locally completed IDs (including legacy dialogue completions) into Firestore
          const localCompletedPrimary = loadLocalJson<string[]>('beyan_completed_ids', []);
          const localLegacyDialogues = loadLocalJson<string[]>('beyan_completed_dialogues_v1', []);
          const localCompleted = Array.from(
            new Set([...localCompletedPrimary, ...localLegacyDialogues])
          );
          const localScores = loadLocalJson<Record<string, number>>('beyan_progress_scores', {});
          let allLegacySynced = true;
          for (const itemId of localCompleted) {
            const itemType =
              itemId.startsWith('cl-') || itemId.startsWith('kitap_')
                ? 'lesson'
                : itemId.startsWith('ex-') || itemId.startsWith('ex_gen_')
                  ? 'sentence'
                  : itemId.startsWith('dlg-')
                    ? 'dialogue'
                    : 'story';
            try {
              await saveProgressToCloud(
                firebaseUser.uid,
                itemType,
                itemId,
                localScores[itemId] ?? 100
              );
            } catch (err) {
              console.error('Firestore merge progress error:', err);
              if (localLegacyDialogues.includes(itemId)) {
                allLegacySynced = false;
              }
            }
          }
          if (localLegacyDialogues.length > 0 && allLegacySynced) {
            saveLocalJson('beyan_completed_dialogues_v1', []);
          }

          unsubVocab = subscribeVocabulary(firebaseUser.uid, (cards) => {
            setVocabulary(cards);
          });
          unsubStories = subscribeCustomStories(firebaseUser.uid, (stories) => {
            setCustomStories(stories);
          });
          unsubDialogues = subscribeCustomDialogues(firebaseUser.uid, (dialogues) => {
            setCustomDialogues(dialogues);
          });
          unsubExercises = subscribeCustomExercises(firebaseUser.uid, (exercises) => {
            setCustomExercises(exercises);
          });
          unsubProgress = subscribeProgress(firebaseUser.uid, (ids, scores) => {
            setCompletedIds(ids);
            saveLocalJson('beyan_completed_ids', Array.from(ids));
            if (scores) {
              setProgressScores((prev) => ({ ...prev, ...scores }));
            }
          });
        } catch (err) {
          console.error('Firestore sync error:', err);
        }
      }
    });

    return () => {
      unsubAuth();
      unsubVocab?.();
      unsubStories?.();
      unsubDialogues?.();
      unsubExercises?.();
      unsubProgress?.();
    };
  }, []);

  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (user) {
          syncUserSettings(user.uid, next).catch(console.error);
        }
        return next;
      });
    },
    [user]
  );

  const handleSelectToken = useCallback(
    async (
      token: ArabicToken,
      contextSentence: string,
      tokenIndex?: number,
      sentenceTokens?: ArabicToken[]
    ) => {
      const reqId = ++inspectTokenReqRef.current;
      setInspectedContext(contextSentence);
      setInspectedTokenIndex(typeof tokenIndex === 'number' ? tokenIndex : null);
      setInspectedSentenceTokens(Array.isArray(sentenceTokens) ? sentenceTokens : []);
      const isPlaceholderToken =
        !token.root ||
        (token.pos === 'fiil' && token.root === '-') ||
        !token.pattern ||
        !token.meaningTr ||
        token.meaningTr === 'Kelime tahlili' ||
        token.grammarNote === 'Klasik ibare kelimesi.' ||
        !token.phonetic;

      if (!isPlaceholderToken) {
        setIsInspecting(false);
        setInspectedToken(token);
        return;
      }

      setIsInspecting(true);
      setInspectedToken(null);
      try {
        const targetWord =
          token.attachedPronoun && token.stem ? token.stem : token.surface;
        const enriched = await analyzeArabicWord(targetWord, contextSentence);
        if (reqId !== inspectTokenReqRef.current) return;
        const mergedMeaning =
          token.meaningTr && token.meaningTr !== 'Kelime tahlili'
            ? token.meaningTr
            : enriched.meaningTr;
        setInspectedToken({
          ...token,
          ...enriched,
          id: token.id,
          surface: token.surface || enriched.surface,
          meaningTr: mergedMeaning,
        });
      } catch {
        if (reqId !== inspectTokenReqRef.current) return;
        setInspectedToken(token);
      } finally {
        if (reqId === inspectTokenReqRef.current) {
          setIsInspecting(false);
        }
      }
    },
    []
  );

  const isTokenSaved = (token: ArabicToken | null) => {
    if (!token) return false;
    const id = normalizeArabicWordId(token.surface);
    return vocabulary.some((v) => v.id === id);
  };

  const isCollocationSaved = (arabic: string) => {
    if (!arabic.trim()) return false;
    const id = normalizeArabicWordId(arabic);
    return vocabulary.some((v) => v.id === id);
  };

  const handleToggleSaveCollocation = async (
    collocation: DetectedCollocation,
    contextSentence: string
  ) => {
    const cleanArabic = collocation.arabic.trim().slice(0, 120);
    if (!cleanArabic) return;
    const id = normalizeArabicWordId(cleanArabic);
    const exists = vocabulary.some((v) => v.id === id);

    if (exists) {
      setVocabulary((prev) => prev.filter((v) => v.id !== id));
      if (user) {
        try {
          await deleteVocabularyCard(user.uid, id);
        } catch (err) {
          console.error('Firestore deleteVocabularyCard (collocation) error:', err);
        }
      }
      return;
    }

    const newCard: VocabularyCard = {
      id,
      ownerId: user?.uid || 'local',
      arabic: cleanArabic,
      arabicBare: stripHarakat(cleanArabic).slice(0, 120) || cleanArabic,
      phonetic: (collocation.phonetic || '').trim().slice(0, 160),
      root: '-',
      pattern: collocation.kind === 'harf_i_cer' ? 'Harf-i Cerli Fiil' : 'Kalıp İfade',
      pos: collocation.pos,
      attachedPronoun: '',
      meaningTr: (collocation.meaningTr || 'Kalıp ifade').trim().slice(0, 240),
      exampleSentence: (contextSentence || '').trim().slice(0, 400),
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: Date.now(),
      lastReviewedAt: 0,
    };

    setVocabulary((prev) => [newCard, ...prev]);
    if (user) {
      try {
        await createVocabularyCard(user.uid, newCard);
      } catch (err) {
        console.error('Firestore createVocabularyCard (collocation) error:', err);
      }
    }
  };

  const handleToggleSaveWord = async (token: ArabicToken, contextSentence: string) => {
    const id = normalizeArabicWordId(token.surface);
    const exists = vocabulary.some((v) => v.id === id);

    if (exists) {
      setVocabulary((prev) => prev.filter((v) => v.id !== id));
      if (user) {
        try {
          await deleteVocabularyCard(user.uid, id);
        } catch (err) {
          console.error('Firestore deleteVocabularyCard error:', err);
        }
      }
      return;
    }

    const newCard: VocabularyCard = {
      id,
      ownerId: user?.uid || 'local',
      arabic: token.surface,
      arabicBare: stripHarakat(token.surface),
      phonetic: token.phonetic || '',
      root: token.root || '-',
      pattern: token.pattern || '-',
      pos: token.pos,
      attachedPronoun: token.attachedPronoun || '',
      meaningTr: token.meaningTr && token.meaningTr !== 'Kelime tahlili' ? token.meaningTr : 'Kelime anlamı',
      exampleSentence: contextSentence,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: Date.now(),
      lastReviewedAt: 0,
    };

    setVocabulary((prev) => [newCard, ...prev]);
    if (user) {
      try {
        await createVocabularyCard(user.uid, newCard);
      } catch (err) {
        console.error('Firestore createVocabularyCard error:', err);
      }
    }
  };

  const handleAddVocabularyCards = async (seeds: StarterVocabSeed[]): Promise<number> => {
    const existingIds = new Set(vocabulary.map((v) => v.id));
    const now = Date.now();
    const freshCards: VocabularyCard[] = [];

    for (const seed of seeds) {
      const id = normalizeArabicWordId(seed.arabic);
      if (existingIds.has(id)) continue;
      existingIds.add(id);
      freshCards.push({
        id,
        ownerId: user?.uid || 'local',
        arabic: seed.arabic,
        arabicBare: stripHarakat(seed.arabic),
        phonetic: seed.phonetic || '',
        root: seed.root || '-',
        pattern: seed.pattern || '-',
        pos: seed.pos,
        attachedPronoun: '',
        meaningTr: seed.meaningTr,
        exampleSentence: seed.exampleSentence || '',
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        nextReviewAt: now,
        lastReviewedAt: 0,
      });
    }

    if (freshCards.length === 0) return 0;

    setVocabulary((prev) => [...freshCards, ...prev]);
    if (user) {
      for (const card of freshCards) {
        try {
          await createVocabularyCard(user.uid, card);
        } catch (err) {
          console.error('Firestore batch createVocabularyCard error:', err);
        }
      }
    }
    return freshCards.length;
  };

  const handleUpdateVocabularyDetails = async (
    wordId: string,
    details: { meaningTr: string; exampleSentence: string }
  ) => {
    setVocabulary((prev) =>
      prev.map((c) =>
        c.id === wordId
          ? {
              ...c,
              meaningTr: details.meaningTr,
              exampleSentence: details.exampleSentence,
            }
          : c
      )
    );
    if (user) {
      try {
        await updateVocabularyDetails(user.uid, wordId, details);
      } catch (err) {
        console.error('Firestore updateVocabularyDetails error:', err);
      }
    }
  };

  const handleReviewCard = async (
    wordId: string,
    review: Pick<
      VocabularyCard,
      'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt' | 'lastReviewedAt'
    >
  ) => {
    setVocabulary((prev) =>
      prev.map((c) => (c.id === wordId ? { ...c, ...review } : c))
    );
    const streak = computeUpdatedStreak(stats);
    const nextStats: UserStats = {
      ...stats,
      wordsReviewed: stats.wordsReviewed + 1,
      streakDays: streak.streakDays,
      lastActiveDate: streak.lastActiveDate,
    };
    setStats(nextStats);
    if (user) {
      try {
        await updateVocabularyReview(user.uid, wordId, review);
        await syncUserStats(user.uid, nextStats);
      } catch (err) {
        console.error('Firestore review sync error:', err);
      }
    }
  };

  const handleDeleteCard = async (wordId: string) => {
    setVocabulary((prev) => prev.filter((c) => c.id !== wordId));
    if (user) {
      try {
        await deleteVocabularyCard(user.uid, wordId);
      } catch (err) {
        console.error('Firestore deleteVocabularyCard error:', err);
      }
    }
  };

  const handleSaveCustomStory = async (story: LeveledStory) => {
    setCustomStories((prev) => [story, ...prev.filter((s) => s.id !== story.id)]);
    if (user) {
      try {
        await saveCustomStoryToCloud(user.uid, story);
      } catch (err) {
        console.error('Firestore saveCustomStoryToCloud error:', err);
      }
    }
  };

  const handleCompleteStory = async (storyId: string) => {
    if (completedIds.has(storyId)) return;
    const nextIds = new Set(completedIds);
    nextIds.add(storyId);
    setCompletedIds(nextIds);
    saveLocalJson('beyan_completed_ids', Array.from(nextIds));

    const streak = computeUpdatedStreak(stats);
    const nextStats: UserStats = {
      ...stats,
      storiesCompleted: stats.storiesCompleted + 1,
      streakDays: streak.streakDays,
      lastActiveDate: streak.lastActiveDate,
    };
    setStats(nextStats);
    if (user) {
      try {
        await saveProgressToCloud(user.uid, 'story', storyId, 100);
        await syncUserStats(user.uid, nextStats);
      } catch (err) {
        console.error('Firestore completeStory sync error:', err);
      }
    }
  };

  const handleSaveCustomDialogue = async (dialogue: DialogueTopic) => {
    setCustomDialogues((prev) => [dialogue, ...prev.filter((d) => d.id !== dialogue.id)]);
    if (user) {
      try {
        await saveCustomDialogueToCloud(user.uid, dialogue);
      } catch (err) {
        console.error('Firestore saveCustomDialogueToCloud error:', err);
      }
    }
  };

  const handleDeleteCustomDialogue = async (dialogueId: string) => {
    setCustomDialogues((prev) => prev.filter((d) => d.id !== dialogueId));
    if (completedIds.has(dialogueId)) {
      const nextIds = new Set(completedIds);
      nextIds.delete(dialogueId);
      setCompletedIds(nextIds);
      saveLocalJson('beyan_completed_ids', Array.from(nextIds));
    }
    if (user) {
      try {
        await deleteCustomDialogueFromCloud(user.uid, dialogueId);
        await deleteProgressFromCloud(user.uid, 'dialogue', dialogueId);
      } catch (err) {
        console.error('Firestore deleteCustomDialogue error:', err);
      }
    }
  };

  const handleCompleteDialogue = async (dialogueId: string, score = 100) => {
    const nextIds = new Set(completedIds);
    nextIds.add(dialogueId);
    setCompletedIds(nextIds);
    saveLocalJson('beyan_completed_ids', Array.from(nextIds));

    const bestScore = Math.max(progressScores[dialogueId] ?? 0, score);
    setProgressScores((prev) => {
      const best = Math.max(prev[dialogueId] ?? 0, score);
      const next = { ...prev, [dialogueId]: best };
      saveLocalJson('beyan_progress_scores', next);
      return next;
    });

    const streak = computeUpdatedStreak(stats);
    const streakChanged =
      streak.streakDays !== stats.streakDays || streak.lastActiveDate !== stats.lastActiveDate;
    const nextStats: UserStats = {
      ...stats,
      streakDays: streak.streakDays,
      lastActiveDate: streak.lastActiveDate,
    };
    if (streakChanged) {
      setStats(nextStats);
    }

    if (user) {
      try {
        await saveProgressToCloud(user.uid, 'dialogue', dialogueId, bestScore);
        if (streakChanged) {
          await syncUserStats(user.uid, nextStats);
        }
      } catch (err) {
        console.error('Firestore completeDialogue sync error:', err);
      }
    }
  };

  const handleToggleDialogueComplete = async (dialogueId: string) => {
    if (completedIds.has(dialogueId)) {
      const nextIds = new Set(completedIds);
      nextIds.delete(dialogueId);
      setCompletedIds(nextIds);
      saveLocalJson('beyan_completed_ids', Array.from(nextIds));
      if (user) {
        try {
          await deleteProgressFromCloud(user.uid, 'dialogue', dialogueId);
        } catch (err) {
          console.error('Firestore deleteDialogueProgress error:', err);
        }
      }
      return;
    }
    await handleCompleteDialogue(dialogueId, 100);
  };

  const handleSaveCustomExercises = async (exercises: SentenceExercise[]) => {
    setCustomExercises((prev) => {
      const existingIds = new Set(prev.map((e) => e.id));
      const fresh = exercises.filter((e) => !existingIds.has(e.id));
      const next = [...fresh, ...prev];
      if (!user) {
        saveLocalJson('beyan_custom_exercises', next);
      }
      return next;
    });
    if (user) {
      for (const ex of exercises) {
        try {
          await saveCustomExerciseToCloud(user.uid, ex);
        } catch (err) {
          console.error('Firestore saveCustomExerciseToCloud error:', err);
        }
      }
    }
  };

  const handleSentenceSolved = async (exerciseId: string) => {
    const alreadySolved = completedIds.has(exerciseId);
    const nextIds = new Set(completedIds);
    nextIds.add(exerciseId);
    setCompletedIds(nextIds);
    saveLocalJson('beyan_completed_ids', Array.from(nextIds));

    const streak = computeUpdatedStreak(stats);
    const streakChanged =
      streak.streakDays !== stats.streakDays || streak.lastActiveDate !== stats.lastActiveDate;
    const nextStats: UserStats = {
      ...stats,
      sentencesSolved: alreadySolved ? stats.sentencesSolved : stats.sentencesSolved + 1,
      streakDays: streak.streakDays,
      lastActiveDate: streak.lastActiveDate,
    };
    if (!alreadySolved || streakChanged) {
      setStats(nextStats);
    }
    if (user) {
      try {
        await saveProgressToCloud(user.uid, 'sentence', exerciseId, 100);
        if (!alreadySolved || streakChanged) {
          await syncUserStats(user.uid, nextStats);
        }
      } catch (err) {
        console.error('Firestore sentenceSolved sync error:', err);
      }
    }
  };

  const handleCompleteLesson = async (lessonId: string, score: number) => {
    const nextIds = new Set(completedIds);
    nextIds.add(lessonId);
    setCompletedIds(nextIds);
    saveLocalJson('beyan_completed_ids', Array.from(nextIds));

    const bestScore = Math.max(progressScores[lessonId] ?? 0, score);
    setProgressScores((prev) => {
      const best = Math.max(prev[lessonId] ?? 0, score);
      const next = { ...prev, [lessonId]: best };
      saveLocalJson('beyan_progress_scores', next);
      return next;
    });

    const streak = computeUpdatedStreak(stats);
    const streakChanged =
      streak.streakDays !== stats.streakDays || streak.lastActiveDate !== stats.lastActiveDate;
    const nextStats: UserStats = {
      ...stats,
      streakDays: streak.streakDays,
      lastActiveDate: streak.lastActiveDate,
    };
    if (streakChanged) {
      setStats(nextStats);
    }

    if (user) {
      try {
        await saveProgressToCloud(user.uid, 'lesson', lessonId, bestScore);
        if (streakChanged) {
          await syncUserStats(user.uid, nextStats);
        }
      } catch (err) {
        console.error('Firestore completeLesson sync error:', err);
      }
    }
  };

  const lessonsCompletedCount = CLASSICAL_LESSONS.filter((l) =>
    completedIds.has(l.id)
  ).length;

  const handleNavigateModule = useCallback((mod: ActiveModule) => {
    stopSpeech();
    setActiveModule(mod);
    scrollToTop();
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF9] text-slate-900 dark:bg-[#0B111B] dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element wordmark */}
          <button
            type="button"
            onClick={() => handleNavigateModule('sarf')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Beyân Arapça
          </button>

          {/* Zone 2: Desktop Single-Line Text Navigation */}
          <nav
            aria-label="Ana Modüller"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleNavigateModule(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsAccountOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserIcon className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span className="max-w-[120px] truncate">
                {user ? user.displayName || 'Hesabım' : 'Hesap & Tema'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {/* Compact Inline Studio Strip: Quick Night Mode + PWA Install */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Fasîh Arapça Çalışma Alanı</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{vocabulary.length} kayıtlı kelime</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>Açık Tema</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  <span>Gece Okuma Modu</span>
                </>
              )}
            </button>
            <PWAInstallButton />
          </div>
        </div>

        {activeModule === 'sarf' && (
          <SarfNahivModule
            settings={settings}
            selectedTokenId={inspectedToken?.id ?? null}
            onUpdateSettings={handleUpdateSettings}
            onSelectToken={handleSelectToken}
          />
        )}

        {activeModule === 'stories' && (
          <StoriesModule
            settings={settings}
            customStories={customStories}
            completedStoryIds={completedIds}
            selectedTokenId={inspectedToken?.id ?? null}
            onUpdateSettings={handleUpdateSettings}
            onSelectToken={handleSelectToken}
            onSaveCustomStory={handleSaveCustomStory}
            onCompleteStory={handleCompleteStory}
          />
        )}

        {activeModule === 'dialogues' && (
          <DialoguesModule
            settings={settings}
            customDialogues={customDialogues}
            completedDialogueIds={completedIds}
            selectedTokenId={inspectedToken?.id ?? null}
            onUpdateSettings={handleUpdateSettings}
            onSelectToken={handleSelectToken}
            onSaveCustomDialogue={handleSaveCustomDialogue}
            onDeleteCustomDialogue={handleDeleteCustomDialogue}
            onCompleteDialogue={handleCompleteDialogue}
            onToggleDialogueComplete={handleToggleDialogueComplete}
          />
        )}

        {activeModule === 'classical' && (
          <ClassicalLessonsModule
            settings={settings}
            completedIds={completedIds}
            progressScores={progressScores}
            subView={classicalSubView}
            activeBookId={activeClassicalBookId}
            activeLessonId={activeClassicalLessonId}
            trackFilter={classicalTrackFilter}
            selectedTokenId={inspectedToken?.id ?? null}
            onChangeSubView={setClassicalSubView}
            onChangeActiveBookId={setActiveClassicalBookId}
            onChangeActiveLessonId={setActiveClassicalLessonId}
            onChangeTrackFilter={setClassicalTrackFilter}
            onUpdateSettings={handleUpdateSettings}
            onSelectToken={handleSelectToken}
            onCompleteLesson={handleCompleteLesson}
          />
        )}

        {activeModule === 'workshop' && (
          <WorkshopModule
            settings={settings}
            stats={stats}
            vocabulary={vocabulary}
            customExercises={customExercises}
            completedIds={completedIds}
            subTab={workshopSubTab}
            levelFilter={workshopLevel}
            genLevel={workshopGenLevel}
            activeExerciseId={activeExerciseId}
            onChangeSubTab={setWorkshopSubTab}
            onChangeLevelFilter={setWorkshopLevel}
            onChangeGenLevel={setWorkshopGenLevel}
            onChangeActiveExerciseId={setActiveExerciseId}
            onSaveCustomExercises={handleSaveCustomExercises}
            onReviewCard={handleReviewCard}
            onAddVocabularyCards={handleAddVocabularyCards}
            onUpdateVocabularyDetails={handleUpdateVocabularyDetails}
            onDeleteCard={handleDeleteCard}
            onSentenceSolved={handleSentenceSolved}
            onSelectToken={handleSelectToken}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (5 Modules, Single-Tap) */}
      <nav
        aria-label="Mobil Modül Geçişi"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNavigateModule(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-teal-700 dark:text-teal-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Lügat & Kök Penceresi */}
      <WordInspectorSheet
        token={inspectedToken}
        contextSentence={inspectedContext}
        tokenIndex={inspectedTokenIndex}
        sentenceTokens={inspectedSentenceTokens}
        isLoading={isInspecting}
        isSaved={isTokenSaved(inspectedToken)}
        isCollocationSaved={isCollocationSaved}
        settings={settings}
        onClose={() => {
          inspectTokenReqRef.current += 1;
          setInspectedToken(null);
          setInspectedTokenIndex(null);
          setInspectedSentenceTokens([]);
          setIsInspecting(false);
        }}
        onToggleSave={handleToggleSaveWord}
        onToggleSaveCollocation={handleToggleSaveCollocation}
      />

      {/* Hesap Eşitleme & Ayarlar Modalı */}
      <AccountSettingsModal
        isOpen={isAccountOpen}
        user={user}
        authLoading={authLoading}
        settings={settings}
        stats={stats}
        vocabCount={vocabulary.length}
        lessonsCompleted={lessonsCompletedCount}
        totalLessons={CLASSICAL_LESSONS.length}
        onClose={() => setIsAccountOpen(false)}
        onLogin={async () => {
          await loginWithGoogle();
        }}
        onLogout={async () => {
          await logoutUser();
        }}
        onUpdateSettings={handleUpdateSettings}
      />

      <ScrollToTopButton />
      <OfflineIndicator />
    </div>
  );
}
