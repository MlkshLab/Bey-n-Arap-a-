import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AppSettings, DialogueTopic, LeveledStory, UserStats, VocabularyCard } from '../types/arabic';
import { sanitizeFirestoreId } from '../utils/arabicText';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = logFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function loginWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

function clampString(val: string | undefined, max: number, fallback = ''): string {
  const str = (val ?? fallback).trim();
  return str.slice(0, max);
}

export async function ensureUserProfile(
  user: User,
  defaultSettings: AppSettings,
  defaultStats: UserStats
): Promise<{ settings: AppSettings; stats: UserStats }> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        settings: { ...defaultSettings, ...(data.settings || {}) },
        stats: { ...defaultStats, ...(data.stats || {}) },
      };
    }
    const displayName = clampString(user.displayName || 'Öğrenci', 120, 'Öğrenci');
    await setDoc(ref, {
      uid: user.uid,
      displayName,
      settings: defaultSettings,
      stats: defaultStats,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { settings: defaultSettings, stats: defaultStats };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function syncUserSettings(uid: string, settings: AppSettings): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      settings,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function syncUserStats(uid: string, stats: UserStats): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      stats: {
        ...stats,
        lastActiveDate: clampString(stats.lastActiveDate, 32, new Date().toISOString().slice(0, 10)),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export function subscribeVocabulary(
  uid: string,
  onData: (cards: VocabularyCard[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/vocabulary`;
  const q = query(collection(db, colPath), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: VocabularyCard[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          ownerId: data.ownerId,
          arabic: data.arabic,
          arabicBare: data.arabicBare,
          phonetic: data.phonetic,
          root: data.root,
          pattern: data.pattern,
          pos: data.pos,
          attachedPronoun: data.attachedPronoun || '',
          meaningTr: data.meaningTr,
          exampleSentence: data.exampleSentence || '',
          easeFactor: Number(data.easeFactor ?? 2.5),
          intervalDays: Number(data.intervalDays ?? 0),
          repetitions: Number(data.repetitions ?? 0),
          nextReviewAt: Number(data.nextReviewAt ?? Date.now()),
          lastReviewedAt: Number(data.lastReviewedAt ?? 0),
        };
      });
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function createVocabularyCard(uid: string, card: VocabularyCard): Promise<void> {
  const safeId = sanitizeFirestoreId(card.id);
  const docPath = `users/${uid}/vocabulary/${safeId}`;
  const ref = doc(db, 'users', uid, 'vocabulary', safeId);
  try {
    const existingSnap = await getDoc(ref);
    const meaningTr = clampString(card.meaningTr, 240, 'Anlam') || 'Anlam';
    const exampleSentence = clampString(card.exampleSentence, 400);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        meaningTr,
        exampleSentence,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const validPos = card.pos === 'fiil' || card.pos === 'harf' ? card.pos : 'isim';
    const arabic = clampString(card.arabic, 120, 'كَلِمَة') || 'كَلِمَة';
    const arabicBare = clampString(card.arabicBare, 120, 'كلمة') || arabic;

    await setDoc(ref, {
      id: safeId,
      ownerId: uid,
      arabic,
      arabicBare,
      phonetic: clampString(card.phonetic, 160),
      root: clampString(card.root, 40, '-') || '-',
      pattern: clampString(card.pattern, 80, '-') || '-',
      pos: validPos,
      attachedPronoun: clampString(card.attachedPronoun, 80),
      meaningTr,
      exampleSentence,
      easeFactor: Math.min(5.0, Math.max(1.0, card.easeFactor || 2.5)),
      intervalDays: Math.min(36500, Math.max(0, card.intervalDays || 0)),
      repetitions: Math.min(10000, Math.max(0, card.repetitions || 0)),
      nextReviewAt: Math.max(0, card.nextReviewAt || Date.now()),
      lastReviewedAt: Math.max(0, card.lastReviewedAt || 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateVocabularyReview(
  uid: string,
  wordId: string,
  review: Pick<VocabularyCard, 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt' | 'lastReviewedAt'>
): Promise<void> {
  const safeId = sanitizeFirestoreId(wordId);
  const docPath = `users/${uid}/vocabulary/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'vocabulary', safeId), {
      easeFactor: Math.min(5.0, Math.max(1.0, review.easeFactor)),
      intervalDays: Math.min(36500, Math.max(0, review.intervalDays)),
      repetitions: Math.min(10000, Math.max(0, review.repetitions)),
      nextReviewAt: Math.max(0, review.nextReviewAt),
      lastReviewedAt: Math.max(0, review.lastReviewedAt),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function updateVocabularyDetails(
  uid: string,
  wordId: string,
  details: { meaningTr: string; exampleSentence: string }
): Promise<void> {
  const safeId = sanitizeFirestoreId(wordId);
  const docPath = `users/${uid}/vocabulary/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'vocabulary', safeId), {
      meaningTr: clampString(details.meaningTr, 240, 'Anlam') || 'Anlam',
      exampleSentence: clampString(details.exampleSentence, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteVocabularyCard(uid: string, wordId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(wordId);
  const docPath = `users/${uid}/vocabulary/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'vocabulary', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeCustomStories(
  uid: string,
  onData: (stories: LeveledStory[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/customStories`;
  const q = query(collection(db, colPath), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: LeveledStory[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          title: data.title,
          titleTr: data.titleTr,
          level: data.level,
          topic: data.topic,
          readMinutes: 3,
          isCustom: true,
          sentences: data.sentences || [],
        };
      });
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveCustomStoryToCloud(uid: string, story: LeveledStory): Promise<void> {
  const safeId = sanitizeFirestoreId(story.id);
  const docPath = `users/${uid}/customStories/${safeId}`;
  const ref = doc(db, 'users', uid, 'customStories', safeId);
  try {
    if (!Array.isArray(story.sentences) || story.sentences.length === 0) return;
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) return;

    const validLevel =
      story.level === 'A1' || story.level === 'A2' || story.level === 'B1' || story.level === 'B2'
        ? story.level
        : 'A2';

    await setDoc(ref, {
      id: safeId,
      ownerId: uid,
      title: clampString(story.title, 200, 'قِصَّةٌ') || 'قِصَّةٌ',
      titleTr: clampString(story.titleTr, 200, 'Hikâye') || 'Hikâye',
      level: validLevel,
      topic: clampString(story.topic, 120, 'Genel') || 'Genel',
      sentences: story.sentences.slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export function subscribeCustomExercises(
  uid: string,
  onData: (exercises: import('../types/arabic').SentenceExercise[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/customExercises`;
  const q = query(collection(db, colPath), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: import('../types/arabic').SentenceExercise[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          level: data.level,
          grammarTopic: data.grammarTopic,
          promptTr: data.promptTr,
          correctArabic: data.correctArabic,
          grammarHintTr: data.grammarHintTr,
          words: Array.isArray(data.words) ? data.words : [],
        };
      });
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveCustomExerciseToCloud(
  uid: string,
  exercise: import('../types/arabic').SentenceExercise
): Promise<void> {
  const safeId = sanitizeFirestoreId(exercise.id);
  const docPath = `users/${uid}/customExercises/${safeId}`;
  const ref = doc(db, 'users', uid, 'customExercises', safeId);
  try {
    const cleanWords = (exercise.words || []).slice(0, 24).map((w, idx) => ({
      id: clampString(w.id || `w${idx + 1}`, 40, `w${idx + 1}`),
      text: clampString(w.text, 80, ''),
      pos: w.pos === 'fiil' || w.pos === 'harf' ? w.pos : 'isim',
      phonetic: clampString(w.phonetic, 80, ''),
    }));
    if (cleanWords.length === 0) return;

    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) return;

    const validLevel =
      exercise.level === 'A1' || exercise.level === 'A2' || exercise.level === 'B1' || exercise.level === 'B2'
        ? exercise.level
        : 'A2';

    await setDoc(ref, {
      id: safeId,
      ownerId: uid,
      level: validLevel,
      grammarTopic: clampString(exercise.grammarTopic, 160, 'Cümle Kurma') || 'Cümle Kurma',
      promptTr: clampString(exercise.promptTr, 300, 'Arapça cümle kurunuz') || 'Arapça cümle kurunuz',
      correctArabic:
        clampString(exercise.correctArabic, 400, cleanWords.map((w) => w.text).join(' ')) ||
        cleanWords.map((w) => w.text).join(' '),
      grammarHintTr:
        clampString(exercise.grammarHintTr, 600, 'Kelime sıralamasına dikkat ediniz.') ||
        'Kelime sıralamasına dikkat ediniz.',
      words: cleanWords,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export function subscribeProgress(
  uid: string,
  onData: (completedIds: Set<string>, scores?: Record<string, number>) => void
): Unsubscribe {
  const colPath = `users/${uid}/progress`;
  const q = query(collection(db, colPath), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const ids = new Set<string>();
      const scores: Record<string, number> = {};
      for (const d of snapshot.docs) {
        const data = d.data();
        if (typeof data.itemId === 'string') {
          ids.add(data.itemId);
          scores[data.itemId] = Number(data.score ?? 100);
        }
      }
      onData(ids, scores);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveProgressToCloud(
  uid: string,
  itemType: 'story' | 'dialogue' | 'sentence' | 'lesson',
  itemId: string,
  score = 100
): Promise<void> {
  const safeId = sanitizeFirestoreId(`${itemType}_${itemId}`);
  const docPath = `users/${uid}/progress/${safeId}`;
  try {
    const ref = doc(db, 'users', uid, 'progress', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        score: Math.min(1000, Math.max(0, score)),
        completedAt: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: safeId,
        ownerId: uid,
        itemType,
        itemId: clampString(itemId, 128),
        score: Math.min(1000, Math.max(0, score)),
        completedAt: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteProgressFromCloud(
  uid: string,
  itemType: 'story' | 'dialogue' | 'sentence' | 'lesson',
  itemId: string
): Promise<void> {
  const safeId = sanitizeFirestoreId(`${itemType}_${itemId}`);
  const docPath = `users/${uid}/progress/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'progress', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeCustomDialogues(
  uid: string,
  onData: (dialogues: DialogueTopic[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/customDialogues`;
  const q = query(collection(db, colPath), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DialogueTopic[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          category: data.category || 'Özel',
          level: data.level || 'A2',
          title: data.title || 'Özel Diyalog',
          titleAr: data.titleAr || 'حِوَارٌ',
          subtitle: data.subtitle || '',
          isCustom: true,
          keyExpressions: Array.isArray(data.keyExpressions) ? data.keyExpressions : [],
          lines: Array.isArray(data.lines) ? data.lines : [],
        };
      });
      onData(items);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveCustomDialogueToCloud(
  uid: string,
  dialogue: DialogueTopic
): Promise<void> {
  const safeId = sanitizeFirestoreId(dialogue.id);
  const docPath = `users/${uid}/customDialogues/${safeId}`;
  const ref = doc(db, 'users', uid, 'customDialogues', safeId);
  try {
    if (!Array.isArray(dialogue.lines) || dialogue.lines.length === 0) return;
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) return;

    const validLevel =
      dialogue.level === 'A1' ||
      dialogue.level === 'A2' ||
      dialogue.level === 'B1' ||
      dialogue.level === 'B2'
        ? dialogue.level
        : 'A2';

    const cleanKeyExpressions = Array.isArray(dialogue.keyExpressions)
      ? dialogue.keyExpressions.slice(0, 10).map((expr) => ({
          arabic: clampString(expr.arabic, 200, ''),
          meaningTr: clampString(expr.meaningTr, 240, ''),
        }))
      : [];

    await setDoc(ref, {
      id: safeId,
      ownerId: uid,
      category: clampString(dialogue.category, 80, 'Özel') || 'Özel',
      level: validLevel,
      title: clampString(dialogue.title, 200, 'Özel Diyalog') || 'Özel Diyalog',
      titleAr: clampString(dialogue.titleAr, 200, 'حِوَارٌ') || 'حِوَارٌ',
      subtitle: clampString(dialogue.subtitle, 300),
      keyExpressions: cleanKeyExpressions,
      lines: dialogue.lines.slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteCustomDialogueFromCloud(
  uid: string,
  dialogueId: string
): Promise<void> {
  const safeId = sanitizeFirestoreId(dialogueId);
  const docPath = `users/${uid}/customDialogues/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customDialogues', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
