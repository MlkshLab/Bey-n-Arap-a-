import { getOrFetchCached } from '../utils/smartApiCache';
import type {
  ArabicSentence,
  ArabicToken,
  CEFRLevel,
  DialogueTopic,
  IrabDocument,
  LeveledStory,
  PartOfSpeech,
  SentenceExercise,
  TashkeelAnalysisDocument,
  WordContextExplanation,
  WordTasrifResult,
} from '../types/arabic';
import { getCachedAI, setCachedAI } from './cacheDb';
import { normalizeArabicForCompare, normalizeArabicWordId } from '../utils/arabicText';

// Déduplication des requêtes simultanées identiques avant appel réseau
const inFlightPostRequests = new Map<string, Promise<unknown>>();

async function executePostJson<T>(
  url: string,
  serializedBody: string,
  retries: number,
  timeoutMs: number
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    let nonRetryable = false;
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: serializedBody,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        throw new Error('Sunucu yanıtı zaman aşımına uğradı. Lütfen Tekrar Dene butonuna dokunun.');
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        if (res.status >= 400 && res.status < 500) {
          nonRetryable = true;
          throw new Error(data?.error || 'İstek işlenirken bir hata oluştu.');
        }
        if (res.status >= 500 && attempt < retries) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        throw new Error(data?.error || 'İstek işlenirken bir hata oluştu.');
      }
      return data as T;
    } catch (err) {
      clearTimeout(timeoutId);
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = new Error('İstek zaman aşımına uğradı. Lütfen tekrar deneyin.');
      } else {
        lastError = err instanceof Error ? err : new Error('Bağlantı hatası oluştu.');
      }
      if (nonRetryable) {
        throw lastError;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
    }
  }
  throw lastError || new Error('İstek işlenemedi.');
}

async function postJson<T>(
  url: string,
  body: unknown,
  retries = 1,
  timeoutMs = 65000
): Promise<T> {
  const serializedBody = JSON.stringify(body ?? {});
  const dedupKey = `${url}::${serializedBody}`;

  const existing = inFlightPostRequests.get(dedupKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const requestPromise = getOrFetchCached<T>(
    {
      model: 'fetch-http',
      prompt: url,
      params: { body: serializedBody },
      contextScope: 'src/services/aiApi.ts:module_scope',
      ttlMs: 30 * 60 * 1000,
    },
    () => executePostJson<T>(url, serializedBody, retries, timeoutMs)
  ).finally(() => {
    inFlightPostRequests.delete(dedupKey);
  });

  inFlightPostRequests.set(dedupKey, requestPromise);
  return requestPromise;
}

export async function analyzeArabicPassage(text: string): Promise<ArabicSentence[]> {
  const clean = text.trim();
  const key = `passage_v5:${clean}`;
  const cached = await getCachedAI<ArabicSentence[]>(key);
  if (cached) return cached;

  const data = await postJson<{ sentences: ArabicSentence[] }>('/api/passage/analyze', { text: clean });
  if (data.sentences?.length) {
    await setCachedAI(key, data.sentences);
  }
  return data.sentences || [];
}

const inFlightWordRequests = new Map<string, Promise<ArabicToken>>();
const inFlightTasrifRequests = new Map<string, Promise<WordTasrifResult>>();

export async function analyzeArabicWord(word: string, context = ''): Promise<ArabicToken> {
  const cleanWord = word.trim();
  const cleanContext = context.trim().slice(0, 120);
  const key = `word_v6:${cleanWord}:${cleanContext}`;

  const cached = await getCachedAI<ArabicToken>(key);
  if (
    cached &&
    cached.surface &&
    cached.pattern &&
    cached.siga &&
    cached.meaningTr &&
    cached.meaningTr !== 'Kelime tahlili' &&
    (cached.pos === 'harf' || (cached.root && cached.root !== '-'))
  ) {
    return cached;
  }

  const existing = inFlightWordRequests.get(key);
  if (existing) return existing;

  const requestPromise = (async () => {
    const data = await postJson<{ token: ArabicToken; crossVerified?: boolean }>('/api/word/analyze', {
      word: cleanWord,
      context: cleanContext,
    });
    if (
      data.token &&
      data.crossVerified !== false &&
      data.token.surface &&
      data.token.pattern &&
      data.token.siga &&
      data.token.meaningTr &&
      data.token.meaningTr !== 'Kelime tahlili' &&
      (data.token.pos === 'harf' || (data.token.root && data.token.root !== '-'))
    ) {
      await setCachedAI(key, data.token);
    }
    return data.token;
  })().finally(() => {
    inFlightWordRequests.delete(key);
  });

  inFlightWordRequests.set(key, requestPromise);
  return requestPromise;
}

export async function fetchWordTasrif(
  word: string,
  root = '',
  context = ''
): Promise<WordTasrifResult> {
  const cleanWord = word.trim();
  const cleanRoot = root.trim();
  const key = `tasrif_v5:${cleanWord}:${cleanRoot}`;

  const cached = await getCachedAI<WordTasrifResult>(key);
  if (
    cached &&
    Array.isArray(cached.muttaride) &&
    cached.muttaride.length === 14 &&
    Array.isArray(cached.muhtelife) &&
    cached.muhtelife.length === 24
  ) {
    return cached;
  }

  const existing = inFlightTasrifRequests.get(key);
  if (existing) return existing;

  const requestPromise = (async () => {
    const data = await postJson<{ tasrif: WordTasrifResult }>('/api/word/tasrif', {
      word: cleanWord,
      root: cleanRoot,
      context: context.trim(),
    });
    if (data.tasrif) {
      await setCachedAI(key, data.tasrif);
      if (data.tasrif.root && data.tasrif.root !== '-' && data.tasrif.root !== cleanRoot) {
        await setCachedAI(`tasrif_v5:${cleanWord}:${data.tasrif.root}`, data.tasrif);
      }
    }
    return data.tasrif;
  })().finally(() => {
    inFlightTasrifRequests.delete(key);
  });

  inFlightTasrifRequests.set(key, requestPromise);
  return requestPromise;
}

export async function generateLeveledStory(level: CEFRLevel, topic: string): Promise<LeveledStory> {
  const cleanTopic = topic.trim() || 'Günlük Hayat';
  const key = `story:${level}:${cleanTopic.toLowerCase()}`;
  const cached = await getCachedAI<LeveledStory>(key);
  if (cached) return cached;

  const data = await postJson<{ story: LeveledStory }>('/api/stories/generate', {
    level,
    topic: cleanTopic,
  });
  if (data.story) {
    await setCachedAI(key, data.story);
  }
  return data.story;
}

export async function generateDialogue(
  topic: string,
  level: CEFRLevel = 'A2'
): Promise<DialogueTopic> {
  const cleanTopic = topic.trim() || 'Kütüphane Sohbeti';
  const key = `dialogue_v2:${level}:${cleanTopic.toLowerCase()}`;
  const cached = await getCachedAI<DialogueTopic>(key);
  if (cached) return cached;

  const data = await postJson<{ dialogue: DialogueTopic }>('/api/dialogues/generate', {
    topic: cleanTopic,
    level,
  });
  if (data.dialogue) {
    await setCachedAI(key, data.dialogue);
  }
  return data.dialogue;
}

export async function generateSentenceExercises(
  level: CEFRLevel,
  grammarTopic: string
): Promise<SentenceExercise[]> {
  const key = `sentences_v2:${level}:${grammarTopic.toLowerCase()}:${Math.floor(Date.now() / (1000 * 60 * 30))}`;
  const cached = await getCachedAI<SentenceExercise[]>(key);
  if (cached) return cached;

  const data = await postJson<{ exercises: SentenceExercise[] }>('/api/sentences/generate', {
    level,
    grammarTopic,
  });
  if (data.exercises?.length) {
    await setCachedAI(key, data.exercises);
  }
  return data.exercises || [];
}

export async function generateClassicalDrill(
  lessonId: string,
  lessonTitle: string,
  bookRef: string,
  variation = 0
): Promise<import('../types/arabic').ClassicalSentenceExample> {
  const key = `classical_drill:${lessonId}:${variation % 5}`;
  const cached = await getCachedAI<import('../types/arabic').ClassicalSentenceExample>(key);
  if (cached) return cached;

  const data = await postJson<{ example: import('../types/arabic').ClassicalSentenceExample }>(
    '/api/classical/drill',
    { lessonId, lessonTitle, bookRef, variation }
  );
  if (data.example) {
    await setCachedAI(key, data.example);
  }
  return data.example;
}

export interface HocaDeepResponse {
  kirikMana: string;
  detailedExplanation: string;
  examples: Array<{
    arabic: string;
    meaningTr: string;
  }>;
}

export async function askClassicalHoca(
  bookTitle: string,
  sectionTitle: string,
  arabicMatn: string,
  question: string
): Promise<HocaDeepResponse> {
  const cleanQ = question.trim();
  const key = `ask_hoca:${bookTitle}:${arabicMatn.slice(0, 60)}:${cleanQ.toLowerCase()}`;
  const cached = await getCachedAI<HocaDeepResponse>(key);
  if (cached) return cached;

  const data = await postJson<{ response: HocaDeepResponse }>('/api/classical/ask-hoca', {
    bookTitle,
    sectionTitle,
    arabicMatn,
    question: cleanQ,
  });
  if (data.response) {
    await setCachedAI(key, data.response);
  }
  return data.response;
}

const inFlightIrabRequests = new Map<string, Promise<IrabDocument>>();

export async function analyzeArabicIrab(text: string): Promise<IrabDocument> {
  const clean = text.trim();
  const key = `irab_v1:${clean}`;
  const cached = await getCachedAI<IrabDocument>(key);
  if (cached && Array.isArray(cached.sentences) && cached.sentences.length > 0) {
    return cached;
  }

  const existing = inFlightIrabRequests.get(key);
  if (existing) return existing;

  const requestPromise = (async () => {
    const data = await postJson<{ document: IrabDocument }>('/api/irab/analyze', {
      text: clean,
    });
    if (data.document && Array.isArray(data.document.sentences) && data.document.sentences.length > 0) {
      await setCachedAI(key, data.document);
    }
    return data.document;
  })().finally(() => {
    inFlightIrabRequests.delete(key);
  });

  inFlightIrabRequests.set(key, requestPromise);
  return requestPromise;
}

export interface ExtractedArabicFileResult {
  extractedText: string;
  titleSuggestionTr: string;
  notesTr: string;
}

export async function extractArabicFromFile(
  base64Data: string,
  mimeType: string
): Promise<ExtractedArabicFileResult> {
  return postJson<ExtractedArabicFileResult>(
    '/api/tashkeel/extract',
    { base64Data, mimeType },
    0,
    55000
  );
}

const inFlightTashkeelRequests = new Map<string, Promise<TashkeelAnalysisDocument>>();

export async function analyzeTashkeelPassage(
  rawText: string,
  tokens: Array<{
    index: number;
    bare: string;
    punctuationBefore?: string;
    punctuationAfter?: string;
  }>
): Promise<TashkeelAnalysisDocument> {
  const clean = rawText.trim();
  const key = `tashkeel_v1:${tokens.map((t) => t.bare).join('|')}`;
  const cached = await getCachedAI<TashkeelAnalysisDocument>(key);
  if (cached && Array.isArray(cached.words) && cached.words.length === tokens.length) {
    return cached;
  }

  const existing = inFlightTashkeelRequests.get(key);
  if (existing) return existing;

  const requestPromise = (async () => {
    const data = await postJson<{ document: TashkeelAnalysisDocument }>(
      '/api/tashkeel/analyze',
      { rawText: clean, tokens },
      1,
      115000
    );
    if (
      data.document &&
      Array.isArray(data.document.words) &&
      data.document.words.length === tokens.length
    ) {
      await setCachedAI(key, data.document);
    }
    return data.document;
  })().finally(() => {
    inFlightTashkeelRequests.delete(key);
  });

  inFlightTashkeelRequests.set(key, requestPromise);
  return requestPromise;
}

interface RawServerWordContext {
  source: 'ai';
  whyHereTr: string;
  irabRoleTr: string;
  harakaReasonTr: string;
  governorAr?: string;
  governorRelationTr?: string;
  collocation?: {
    arabic: string;
    phonetic: string;
    meaningTr: string;
    kind: 'kalip' | 'harf_i_cer';
    pos: PartOfSpeech;
    usageTemplateTr: string;
    noteTr: string;
    matchedWordsAr?: string[];
  } | null;
}

const inFlightContextRequests = new Map<string, Promise<WordContextExplanation>>();

function mapMatchedWordsToIndices(
  matchedWordsAr: string[] | undefined,
  sentenceTokens: ArabicToken[] | undefined,
  activeIndex: number | undefined
): number[] {
  if (!sentenceTokens || sentenceTokens.length === 0) return [];
  const normTargets = (matchedWordsAr || [])
    .map((w) => normalizeArabicForCompare(w))
    .filter(Boolean);
  if (normTargets.length === 0) {
    return typeof activeIndex === 'number' && activeIndex >= 0 ? [activeIndex] : [];
  }

  const indices: number[] = [];
  const used = new Set<number>();
  for (const target of normTargets) {
    // Prefer closest occurrence to activeIndex when repeated
    let bestIdx = -1;
    let bestDist = Infinity;
    sentenceTokens.forEach((tok, idx) => {
      if (used.has(idx)) return;
      const normTok = normalizeArabicForCompare(tok.surface);
      if (normTok === target || (target.length >= 2 && normTok.includes(target))) {
        const dist = typeof activeIndex === 'number' && activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
    });
    if (bestIdx >= 0) {
      used.add(bestIdx);
      indices.push(bestIdx);
    }
  }
  if (typeof activeIndex === 'number' && activeIndex >= 0 && !indices.includes(activeIndex)) {
    indices.push(activeIndex);
  }
  return indices.sort((a, b) => a - b);
}

function buildWordContextCacheKey(
  word: string,
  sentence: string,
  tokenIndex?: number
): string {
  const cleanWord = word.trim();
  const cleanSentence = sentence.trim().slice(0, 600);
  const tokenIdx =
    typeof tokenIndex === 'number' && tokenIndex >= 0 ? tokenIndex : -1;
  return `word_ctx_v1:${cleanWord}:${tokenIdx}:${cleanSentence}`;
}

function hydrateWordContext(
  raw: RawServerWordContext,
  options?: {
    tokenIndex?: number;
    sentenceTokens?: ArabicToken[];
  }
): WordContextExplanation {
  return {
    source: 'ai',
    whyHereTr: raw.whyHereTr,
    irabRoleTr: raw.irabRoleTr,
    harakaReasonTr: raw.harakaReasonTr,
    governorAr: raw.governorAr,
    governorRelationTr: raw.governorRelationTr,
    collocation: raw.collocation
      ? {
          id: `ai_col_${normalizeArabicWordId(raw.collocation.arabic)}`,
          arabic: raw.collocation.arabic,
          phonetic: raw.collocation.phonetic,
          meaningTr: raw.collocation.meaningTr,
          kind: raw.collocation.kind,
          pos: raw.collocation.pos,
          usageTemplateTr: raw.collocation.usageTemplateTr,
          noteTr: raw.collocation.noteTr,
          matchedTokenIndices: mapMatchedWordsToIndices(
            raw.collocation.matchedWordsAr,
            options?.sentenceTokens,
            options?.tokenIndex
          ),
        }
      : null,
  };
}

export async function getCachedWordContextExplanation(
  word: string,
  sentence: string,
  options?: {
    tokenIndex?: number;
    sentenceTokens?: ArabicToken[];
  }
): Promise<WordContextExplanation | null> {
  const key = buildWordContextCacheKey(word, sentence, options?.tokenIndex);
  const cached = await getCachedAI<RawServerWordContext>(key);
  if (cached && cached.whyHereTr) {
    return hydrateWordContext(cached, options);
  }
  return null;
}

export async function fetchWordContextExplanation(
  word: string,
  sentence: string,
  options?: {
    pos?: PartOfSpeech;
    tokenIndex?: number;
    sentenceTokens?: ArabicToken[];
  }
): Promise<WordContextExplanation> {
  const cleanWord = word.trim();
  const cleanSentence = sentence.trim().slice(0, 600);
  const tokenIdx =
    typeof options?.tokenIndex === 'number' && options.tokenIndex >= 0
      ? options.tokenIndex
      : -1;
  const key = buildWordContextCacheKey(cleanWord, cleanSentence, tokenIdx);

  const cached = await getCachedAI<RawServerWordContext>(key);
  if (cached && cached.whyHereTr) {
    return hydrateWordContext(cached, options);
  }

  const existing = inFlightContextRequests.get(key);
  if (existing) return existing;

  const requestPromise = (async () => {
    const data = await postJson<{ context: RawServerWordContext }>(
      '/api/word/context',
      {
        word: cleanWord,
        sentence: cleanSentence,
        pos: options?.pos,
        tokenIndex: tokenIdx >= 0 ? tokenIdx : undefined,
      },
      1,
      35000
    );
    if (data.context && data.context.whyHereTr) {
      await setCachedAI(key, data.context);
      return hydrateWordContext(data.context, options);
    }
    throw new Error('Bağlam açıklaması alınamadı.');
  })().finally(() => {
    inFlightContextRequests.delete(key);
  });

  inFlightContextRequests.set(key, requestPromise);
  return requestPromise;
}



