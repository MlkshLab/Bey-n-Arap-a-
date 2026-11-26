import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  auditAndNormalizeTasrif,
  auditAndNormalizeToken,
  EMSILE_24_SCHEMA,
  findCanonicalWordOverride,
  MUTTARIDE_14_SCHEMA,
} from './src/data/sarfVerificationEngine.ts';
import type { WordTasrifResult } from './src/types/arabic.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction =
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start';

// Persistent disk + in-memory cache so repeated Gemini requests resolve instantaneously
const CACHE_DIR = path.resolve(process.cwd(), '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'gemini-cache.json');
const MAX_CACHE_ENTRIES = 400;

interface CacheEntry {
  createdAt: number;
  value: unknown;
}

const memoryCache = new Map<string, CacheEntry>();

function loadDiskCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
      for (const [k, v] of Object.entries(parsed)) {
        memoryCache.set(k, v);
      }
    }
  } catch (err) {
    console.warn('Cache load skipped:', err instanceof Error ? err.message : String(err));
  }
}

let flushTimer: NodeJS.Timeout | null = null;
function scheduleDiskFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      const obj: Record<string, CacheEntry> = {};
      const entries = Array.from(memoryCache.entries()).slice(-MAX_CACHE_ENTRIES);
      for (const [k, v] of entries) {
        obj[k] = v;
      }
      fs.writeFileSync(CACHE_FILE, JSON.stringify(obj), 'utf-8');
    } catch (err) {
      console.warn('Cache write skipped:', err instanceof Error ? err.message : String(err));
    }
  }, 500);
}

function getCacheKey(prefix: string, payload: unknown): string {
  const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24);
  return `${prefix}:${hash}`;
}

function getCached<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  return hit.value as T;
}

function setCached(key: string, value: unknown) {
  if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { createdAt: Date.now(), value });
  scheduleDiskFlush();
}

loadDiskCache();

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY sunucu ortamında tanımlı değil.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ALTERNATIVE_READING_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    vocalizedAr: { type: Type.STRING, description: 'Aynı harf iskeletinin alternatif tam harekeli okunuşu' },
    phonetic: { type: Type.STRING, description: 'Türkçe fonetik okunuşu' },
    pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
    pattern: { type: Type.STRING, description: 'Sarf vezni/kalıbı' },
    babNameTr: { type: Type.STRING, description: 'Ait olduğu bâb veya sîga adı' },
    siga: { type: Type.STRING, description: 'Bu alternatif okunuşun kesin Sarf sîgası (ör: Fi‘l-i Muzâri Binâ-i Mâlûm · Nefs-i Mütekellim Vahde)' },
    meaningTr: { type: Type.STRING, description: 'Bu okunuş vecihinin dakik Türkçe anlamı' },
    explanationTr: { type: Type.STRING, description: 'Kısa sarf/nahiv izahı' },
  },
  required: ['vocalizedAr', 'phonetic', 'pos', 'pattern', 'babNameTr', 'meaningTr', 'explanationTr'],
};

const TOKEN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    surface: { type: Type.STRING, description: 'Tam harekeli Arapça kelime' },
    stem: { type: Type.STRING, description: 'Bitişik zamir varsa ayrılmış kök/gövde kısmı (harekeli), yoksa surface ile aynı' },
    attachedPronoun: { type: Type.STRING, description: 'Varsa bitişik zamir eki (ör: هُ, هَا, كَ, نَا, هُمْ), yoksa boş string' },
    attachedPronounMeaning: { type: Type.STRING, description: 'Varsa bitişik zamirin Türkçe açıklaması (ör: -hu / onun), yoksa boş string' },
    pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
    phonetic: { type: Type.STRING, description: 'Türkçe okunuşa uygun latinize fonetik telaffuz' },
    root: { type: Type.STRING, description: 'Yalnızca ARAPÇA harflerle 3 harfli sülâsî kökü boşluklu tire ile (ör: ك - ت - ب, ش - ر - ف). Asla Latin harfi yazma; harfler için -' },
    pattern: { type: Type.STRING, description: 'Sarf vezni/kalıbı (ör: فِعَالٌ, يَفْعَلُ, أَفْعَلَ, حَرْفُ جَرٍّ)' },
    siga: {
      type: Type.STRING,
      description:
        "Kelimenin klasik Medrese usulü kesin Sarf sîgası. Fiillerde kip/zaman + binâ + 14 şahıstan hangisi olduğu (ör: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Nefs-i Mütekellim Vahde (1. Tekil)', 'Fi‘l-i Muzâri Binâ-i Mâlûm · Cemi Müzekker Gâib (3. Çoğul Eril)', 'Emr-i Hâzır Binâ-i Mâlûm · Müfred Müzekker Muhâtab (2. Tekil Eril)'); isimlerde türev/sîga türü (ör: 'İsm-i Fâil · Müfred Müzekker', 'İsm-i Mef‘ûl · Müfred Müzekker', 'Masdar-ı Gayr-i Mîmî', 'İsim · Cem‘-i Teksîr', 'Zamir-i Munfasıl (Mebnî)'); harflerde edat türü (ör: 'Harf-i Cer (Mebnî)', 'Harf-i Atıf (Mebnî)').",
    },
    meaningTr: { type: Type.STRING, description: 'Kelimenin bu bâb/vezin ve bağlamdaki dakik Türkçe anlamı' },
    grammarNote: { type: Type.STRING, description: 'Kapsamlı Sarf/Nahiv, bâb binâsı ve i‘lâl/idğâm notu (Türkçe)' },
    alternativeReadings: {
      type: Type.ARRAY,
      description: 'Özellikle tek kelime veya harekesiz/çok vecihli kelimelerde diğer sahih harekeli okunuş vecihleri (2-4 adet)',
      items: ALTERNATIVE_READING_SCHEMA,
    },
  },
  required: ['id', 'surface', 'stem', 'pos', 'phonetic', 'root', 'pattern', 'siga', 'meaningTr', 'grammarNote'],
};

const SENTENCE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    arabic: { type: Type.STRING, description: 'Tam harekeli Fasîh Arapça cümle veya kelime' },
    translationTr: { type: Type.STRING, description: 'Doğal ve dakik Türkçe çevirisi' },
    grammarFocus: { type: Type.STRING, description: 'Öne çıkan Sarf/Nahiv ve Bâb kuralı (Türkçe)' },
    tokens: {
      type: Type.ARRAY,
      items: TOKEN_SCHEMA,
    },
  },
  required: ['id', 'arabic', 'translationTr', 'tokens'],
};

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const firstObj = unfenced.indexOf('{');
    const lastObj = unfenced.lastIndexOf('}');
    if (firstObj >= 0 && lastObj > firstObj) {
      try {
        return JSON.parse(unfenced.slice(firstObj, lastObj + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function sendApiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[API Error]', message);
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
    return res.status(429).json({ error: 'API kullanım kotası geçici olarak doldu. Lütfen biraz sonra tekrar deneyin.' });
  }
  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('API key not valid') ||
    message.includes('GEMINI_API_KEY') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('UNAUTHENTICATED')
  ) {
    return res.status(400).json({ error: 'Yapay zekâ servisi anahtarı geçersiz veya eksik. Ayarlar > Secrets bölümünü kontrol edin.' });
  }
  return res.status(500).json({ error: 'İstek işlenirken geçici bir sunucu hatası oluştu.' });
}

async function startServer() {
  const app = express();

  const ALLOWED_OCR_MIMES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ]);
  const MAX_OCR_BYTES = 5 * 1024 * 1024;

  // Multimodal Arabic text extraction (image / PDF -> clean Arabic text) with route-scoped payload limit
  app.post('/api/tashkeel/extract', express.json({ limit: '8mb' }), async (req, res) => {
    try {
      const mimeType = String(req.body?.mimeType || '').trim().toLowerCase();
      const rawData = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';

      if (!ALLOWED_OCR_MIMES.has(mimeType)) {
        return res.status(400).json({
          error: 'Desteklenmeyen dosya türü. Lütfen JPG, PNG, WebP veya PDF yükleyin.',
        });
      }
      if (!rawData) {
        return res.status(400).json({ error: 'Dosya içeriği boş.' });
      }

      const cleanBase64 = rawData.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
        return res.status(400).json({ error: 'Geçersiz dosya verisi.' });
      }
      const byteLength = Buffer.from(cleanBase64, 'base64').length;
      if (byteLength === 0 || byteLength > MAX_OCR_BYTES) {
        return res.status(413).json({
          error: 'Dosya boyutu en fazla 5 MB olabilir.',
        });
      }

      const cacheKey = getCacheKey('tashkeel_ocr_v1', {
        mimeType,
        hash: crypto.createHash('sha256').update(cleanBase64).digest('hex'),
      });
      const cached = getCached<{
        extractedText: string;
        titleSuggestionTr: string;
        notesTr: string;
      }>(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const ai = getGenAIClient();
      const ocrPrompt = `Bu görseldeki veya belgedeki ARAPÇA metni harfiyen ve hatasız şekilde dijital metne aktar.
Kurallar:
- Yalnızca ana Arapça metni çıkar; sayfa numaralarını (ör. 271), süsleme yıldızlarını (* * * * *), üst/alt bilgi başlıklarını çıkarıp at.
- Harfleri, hemzeleri (أ إ آ ء) ve noktalama işaretlerini (، ؛ . ؟) aslına tam sadık koru.
- Görselde hareke yoksa kendin yeni hareke EKLEME; görselde ne yazıyorsa aynen aktar.
- Metin için kısa ve anlamlı bir Türkçe başlık önerisi (titleSuggestionTr) yaz.
- Görselde Arapça metin yoksa extractedText alanını boş bırak ve notesTr alanında Türkçe açıkla.`;

      const response = await withTimeout(
        withRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: cleanBase64,
                    },
                  },
                  { text: ocrPrompt },
                ],
              },
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    extractedText: {
                      type: Type.STRING,
                      description: 'Belgeden çıkarılan temiz Arapça metin',
                    },
                    titleSuggestionTr: {
                      type: Type.STRING,
                      description: 'Metnin içeriğine uygun kısa Türkçe başlık',
                    },
                    notesTr: {
                      type: Type.STRING,
                      description: 'Kısa çıkarım notu (Türkçe)',
                    },
                  },
                  required: ['extractedText', 'titleSuggestionTr', 'notesTr'],
                },
              },
            }),
          1
        ),
        45000
      );

      const parsed = safeParseJson<{
        extractedText?: string;
        titleSuggestionTr?: string;
        notesTr?: string;
      }>(response.text, {});

      const extractedText = String(parsed.extractedText || '').trim();
      if (!extractedText) {
        return res.status(422).json({
          error:
            String(parsed.notesTr || '').trim() ||
            'Görselde okunabilir Arapça metin bulunamadı. Daha net bir görsel deneyin.',
        });
      }

      const payload = {
        extractedText: extractedText.slice(0, 2500),
        titleSuggestionTr: String(parsed.titleSuggestionTr || '').trim() || 'Yüklenen Arapça Metin',
        notesTr: String(parsed.notesTr || '').trim(),
      };
      setCached(cacheKey, payload);
      return res.json({ ...payload, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: 'gemini-4-hydrogen', cacheSize: memoryCache.size });
  });

  // 1. Analyze arbitrary Arabic passage or single word for Sarf & Nahiv reading mode (Two-Stage Cross-Verification)
  app.post('/api/passage/analyze', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text || text.length > 1500) {
        return res.status(400).json({ error: 'Lütfen 1 ile 1500 karakter arasında Arapça bir metin girin.' });
      }
      const cacheKey = getCacheKey('passage_v5', { text });
      const cached = getCached<{ sentences: unknown[] }>(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      // Instant zero-error canonical override if user entered a single foundational pattern word
      const singleWordCheck = !text.includes(' ') ? findCanonicalWordOverride(text) : null;
      if (singleWordCheck) {
        const canonicalPayload = {
          sentences: [
            {
              id: `s_canon_${Date.now().toString(36)}`,
              arabic: singleWordCheck.surface,
              translationTr: singleWordCheck.meaningTr,
              grammarFocus: singleWordCheck.pattern,
              tokens: [
                {
                  id: '1',
                  ...singleWordCheck,
                },
              ],
            },
          ],
        };
        setCached(cacheKey, canonicalPayload);
        return res.json({ ...canonicalPayload, cached: false });
      }

      const ai = getGenAIClient();

      // STAGE 1: Initial Generation
      const stage1Response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Aşağıdaki Arapça metni veya tek kelimeyi cümlelere ayır, eksik harekeleri tam Fasîh Arapça kurallarına göre tamamla ve her kelimeyi Sarf & Nahiv açısından ayrıştır.
KESİN SARF VE LÜGAT KURALLARI:
1. Bitişik zamirleri (هُ, هَا, هُمْ, كَ, كِ, كُمْ, نَا, ي, نِي, وَاوُ الجَمَاعَةِ ونَ vb.) mutlaka stem ve attachedPronoun alanlarına böl.
2. Sülâsî mücerred (فَعَلَ = yaptı, işledi) ile mezîd bâbları (أَفْعَلَ = yaptırdı/kıldı; فَعَّلَ = çokça yaptı/yaptırdı; فَاعَلَ = karşılıklı yaptı; اِنْفَعَلَ = yapıldı/etkilendi; اِفْتَعَلَ = özenle yaptı/edindi; تَفَعَّلَ = külfetle kabul etti; تَفَاعَلَ = karşılıklı yaptı/yapar göründü; اِسْتَفْعَلَ = yapılmasını istedi/öyle buldu) ASLA birbirine karıştırma!
3. Her kelimenin klasik Sarf Sîgasını (siga) kesin doğru belirt: fiillerde kip/zaman + binâ (mâlûm/meçhûl) + 14 şahıstan hangisi olduğu (ör. "Fi‘l-i Mâzî Binâ-i Mâlûm · Nefs-i Mütekellim Vahde (1. Tekil)"), isimlerde türev/tür (ör. "İsm-i Fâil · Müfred Müzekker", "Masdar-ı Gayr-i Mîmî"), harflerde edat türü (ör. "Harf-i Cer (Mebnî)").
4. Eğer girilen kelime harekesizse veya aynı harf iskeletiyle birden fazla yaygın okunuşu (mâzi mâlûm, mâzi meçhûl, muzâri, emir, masdar, ism-i fâil, ism-i tafdîl, mezîd bâb vb.) varsa, en yaygın okunuşu ana token olarak ver ve diğer tüm sahih okunuşları "alternativeReadings" dizisine eksiksiz ekle.
Metin:\n\n${text}`,
          config: {
            systemInstruction:
              'Sen Emsile, Binâ, Maksûd ve İzzî ilimlerinde mütehassıs bir medrese müderrisisin. Lügat manalarında, bâbların binâlarında ve fiil çekimlerinde asla hata yapmazsın.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                sentences: {
                  type: Type.ARRAY,
                  items: SENTENCE_SCHEMA,
                },
              },
              required: ['sentences'],
            },
          },
        })
      );

      const stage1Data = safeParseJson<{
        sentences?: Array<{
          id?: string;
          arabic?: string;
          translationTr?: string;
          grammarFocus?: string;
          tokens?: Array<Record<string, unknown>>;
        }>;
      }>(stage1Response.text, { sentences: [] });

      // STAGE 2: Surgical Cross-Verification & Patching with gemini-4-hydrogen
      try {
        const stage2Response = await withTimeout(
          withRetry(
            () =>
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Kullanıcının Girdiği Arapça İbare: "${text}"
1. Aşama Taslak Analiz JSON:
${JSON.stringify(stage1Data)}

GÖREVİN (HIZLI ÇAPRAZ DENETİM VE DÜZELTME YAMA ÜRETİMİ):
Yukarıdaki taslak analizi Emsile, Binâ, Maksûd, İzzî ve Kamus ölçütleriyle denetle. SADECE hatalı veya eksik olan alanlar için düzeltme yaması (sentencePatches) döndür; her şey doğruysa isAccurate: true ve boş dizi döndür:
1. Bâb ve Ta‘diye Denetimi: Mezîd bir bâbın manası sülâsî mücerred manasıyla karışmışsa düzelt.
2. Kök ve İ‘lâl Denetimi: Ecvef (اِحْتَاجَ -> ح - و - ج), Mudâaf (أَحَبَّ -> ح - ب - ب), Nâkıs, Misâl, Lefîf ve Mehmûz kelimelerin kök/vezin hatası varsa düzelt.
3. Sîga Denetimi: Her kelimenin siga alanı (kip, binâ-i mâlûm/meçhûl, şahıs/sayı/cinsiyet veya müştak isim/harf türü) kelime ve bağlamla %100 uyumlu mu? Hatalıysa düzelt.
4. Çok Vecihli Kelimeler: Tek kelime/harekesiz girdilerde eksik alternativeReadings varsa ekle.`,
                config: {
                  thinkingConfig: {
                    thinkingLevel: ThinkingLevel.LOW,
                  },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      isAccurate: { type: Type.BOOLEAN },
                      sentencePatches: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            sentenceIndex: { type: Type.INTEGER },
                            arabic: { type: Type.STRING },
                            translationTr: { type: Type.STRING },
                            grammarFocus: { type: Type.STRING },
                            tokenPatches: {
                              type: Type.ARRAY,
                              items: {
                                type: Type.OBJECT,
                                properties: {
                                  tokenIndex: { type: Type.INTEGER },
                                  surface: { type: Type.STRING },
                                  stem: { type: Type.STRING },
                                  attachedPronoun: { type: Type.STRING },
                                  attachedPronounMeaning: { type: Type.STRING },
                                  pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
                                  phonetic: { type: Type.STRING },
                                  root: { type: Type.STRING },
                                  pattern: { type: Type.STRING },
                                  siga: { type: Type.STRING },
                                  meaningTr: { type: Type.STRING },
                                  grammarNote: { type: Type.STRING },
                                  alternativeReadings: {
                                    type: Type.ARRAY,
                                    items: ALTERNATIVE_READING_SCHEMA,
                                  },
                                },
                                required: ['tokenIndex'],
                              },
                            },
                          },
                          required: ['sentenceIndex'],
                        },
                      },
                    },
                    required: ['isAccurate', 'sentencePatches'],
                  },
                },
              }),
            1
          ),
          25000
        );

        const auditPatch = safeParseJson<{
          isAccurate?: boolean;
          sentencePatches?: Array<{
            sentenceIndex: number;
            arabic?: string;
            translationTr?: string;
            grammarFocus?: string;
            tokenPatches?: Array<Record<string, unknown> & { tokenIndex: number }>;
          }>;
        }>(stage2Response.text, {});

        if (Array.isArray(auditPatch.sentencePatches) && Array.isArray(stage1Data.sentences)) {
          for (const sp of auditPatch.sentencePatches) {
            const targetSentence = stage1Data.sentences[sp.sentenceIndex];
            if (!targetSentence) continue;
            if (sp.arabic) targetSentence.arabic = sp.arabic;
            if (sp.translationTr) targetSentence.translationTr = sp.translationTr;
            if (sp.grammarFocus) targetSentence.grammarFocus = sp.grammarFocus;
            if (Array.isArray(sp.tokenPatches) && Array.isArray(targetSentence.tokens)) {
              for (const tp of sp.tokenPatches) {
                const targetToken = targetSentence.tokens[tp.tokenIndex];
                if (!targetToken) continue;
                const { tokenIndex: _ignored, ...patchFields } = tp;
                for (const [k, v] of Object.entries(patchFields)) {
                  if (v !== undefined && v !== null && v !== '') {
                    targetToken[k] = v;
                  }
                }
              }
            }
          }
        }
      } catch (auditErr) {
        console.warn('[Passage Audit fallback to Stage 1]:', auditErr instanceof Error ? auditErr.message : String(auditErr));
      }

      const normalizedSentences = (stage1Data.sentences || []).map((s, sIdx) => ({
        id: s.id || `s_${Date.now().toString(36)}_${sIdx}`,
        arabic: s.arabic || text,
        translationTr: s.translationTr || '',
        grammarFocus: s.grammarFocus || 'Sarf & Nahiv Çözümlemesi',
        tokens: (s.tokens || []).map((tk) => auditAndNormalizeToken(tk, String(tk.surface || text))),
      }));

      const finalPayload = { sentences: normalizedSentences };
      setCached(cacheKey, finalPayload);
      return res.json({ ...finalPayload, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 2. Analyze single word for Lügat & Kök Penceresi (Two-Stage Cross-Verification)
  app.post('/api/word/analyze', async (req, res) => {
    try {
      const word = String(req.body?.word || '').trim();
      const context = String(req.body?.context || '').trim();
      if (!word || word.length > 80) {
        return res.status(400).json({ error: 'Geçerli bir Arapça kelime girin.' });
      }
      const cacheKey = getCacheKey('word_v6', { word, context });
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json({ token: cached, cached: true });
      }

      if (!context || context === word) {
        const canonical = findCanonicalWordOverride(word);
        if (canonical) {
          const token = { id: '1', ...canonical };
          setCached(cacheKey, token);
          return res.json({ token, cached: false });
        }
      }

      const ai = getGenAIClient();

      // Stage 1: Initial lexical & morphological extraction
      const stage1Response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Kelime: "${word}"\nBağlam cümlesi: "${context || word}"\nBu Arapça kelimenin tam harekeli okunuşunu, Türkçe fonetik telaffuzunu, 3 harfli sülâsî kökünü (fiil ve müştak isimlerde mutlaka ARAPÇA harflerle "ش - ر - ف" gibi boşluklu tire ile ver, ASLA Latin harfi yazma ve asla "-" bırakma; yalnız harf/zamirlerde "-"), veznini, dilbilgisi türünü (isim/fiil/harf), klasik Sarf Sîgasını (siga: fiillerde zaman/kip + binâ + 14 şahıstan hangisi olduğu; isimlerde müştak/tür/sayı; harflerde edat türü), varsa başındaki atıf/cer ekini veya sonundaki bitişik zamiri ayırarak stem/attachedPronoun alanlarını, dakik Türkçe anlamını ve aynı harf iskeletiyle okunabilecek diğer sahih vecihlerini (alternativeReadings) çıkar.`,
          config: {
            systemInstruction:
              'Sen Emsile, Binâ, Maksûd ve İzzî ilimlerine tam vâkıf, lügat manası, bâb binâları ve sîga tayininde sıfır hata ile çalışan bir Arapça sarf müderrisisin.',
            responseMimeType: 'application/json',
            responseSchema: TOKEN_SCHEMA,
          },
        })
      );

      const stage1Token = safeParseJson<Record<string, unknown>>(stage1Response.text, {});

      // Stage 2: Surgical Cross-Verification & Patching with gemini-4-hydrogen (30s cap)
      let verifiedRaw: Record<string, unknown> = { ...stage1Token };
      let stage2Verified = false;
      try {
        const stage2Response = await withTimeout(
          withRetry(
            () =>
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Kelime: "${word}" (Bağlam: "${context || word}")
1. Aşama Taslak Analiz JSON:
${JSON.stringify(stage1Token)}

GÖREVİN (ÇAPRAZ DENETİM VE SADECE HATALI ALANLAR İÇİN DÜZELTME):
Taslağı Emsile, Binâ, Maksûd ve Kamus ölçütleriyle denetle. Tüm alanlar doğruysa yalnızca { "isAccurate": true } döndür; hata veya eksiklik varsa YALNIZCA düzeltilmesi gereken alanları doldur:
1. Sülâsî Kök & Anlam Ayrımı: Fiil ve isimlerin (Ecvef اِحْتَاجَ -> ح - و - ج, Mudâaf أَحَبَّ -> ح - ب - ب, başı وَ/فَ/بِ/لِ ekli وَلَيْسَ -> ل - ي - س gibi) 3 harfli sülâsî kökü mutlaka ARAPÇA harflerle (ör: ش - ر - ف) yazılmış ve doğru mu? Benzer harfli farklı köklerin anlamlarını asla karıştırma (ör. ح - و - ج: حَاجَ/اِحْتَاجَ = ihtiyaç duymak; ح - ج - ج: حَجَّ = kastetmek/hacca gitmek, حَاجَّ = delille tartışmak).
2. Bâb, Ta‘diye & Vasıl Hemzesi: Mücerred (فَعَلَ) ile mezîd bâbların (أَفْعَلَ, فَعَّلَ, فَاعَلَ, تَفَعَّلَ, اِفْتَعَلَ, اِسْتَفْعَلَ) vezin ve Türkçe lügat manaları doğru mu? 7/8/10. bâblarda (اِنْفَعَلَ, اِفْتَعَلَ, اِسْتَفْعَلَ) hemze kat‘ (إِ) değil vasıl hemzesi (اِ) ile yazılmalıdır (اِحْتَاجَ - اِحْتِيَاجًا).
3. Sîga (Kip · Binâ · Şahıs/Tür): siga alanı kelimenin gerçek sîgasıyla %100 örtüşüyor mu? (Örn: تَشَرَّفْتُ -> Fi‘l-i Mâzî Binâ-i Mâlûm · Nefs-i Mütekellim Vahde (1. Tekil); يَسْتَقْبِلُونَ -> Fi‘l-i Muzâri Binâ-i Mâlûm · Cemi Müzekker Gâib (3. Çoğul Eril); رِسَالَةٌ/كِتَابَةٌ gibi فِعَالَةٌ vezinleri Binâ-i Merre/Nev‘ değildir, İsim / Masdar-ı Semâîdir). Yanlış veya eksikse düzelt.
4. Okunuş Vecihleri: Eksik veya hatalı alternativeReadings varsa sadece o diziyi düzelt.`,
                config: {
                  thinkingConfig: {
                    thinkingLevel: ThinkingLevel.LOW,
                  },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      isAccurate: { type: Type.BOOLEAN },
                      surface: { type: Type.STRING },
                      stem: { type: Type.STRING },
                      attachedPronoun: { type: Type.STRING },
                      attachedPronounMeaning: { type: Type.STRING },
                      pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
                      phonetic: { type: Type.STRING },
                      root: { type: Type.STRING },
                      pattern: { type: Type.STRING },
                      siga: { type: Type.STRING },
                      meaningTr: { type: Type.STRING },
                      grammarNote: { type: Type.STRING },
                      alternativeReadings: {
                        type: Type.ARRAY,
                        items: ALTERNATIVE_READING_SCHEMA,
                      },
                    },
                    required: ['isAccurate'],
                  },
                },
              }),
            2
          ),
          35000
        );

        const parsedStage2 = safeParseJson<Record<string, unknown>>(stage2Response.text, {});
        if (parsedStage2 && typeof parsedStage2 === 'object' && typeof parsedStage2.isAccurate === 'boolean') {
          stage2Verified = true;
          const { isAccurate: _ignored, ...patchFields } = parsedStage2;
          for (const [k, v] of Object.entries(patchFields)) {
            if (v !== undefined && v !== null && v !== '') {
              if (k === 'alternativeReadings' && Array.isArray(v) && v.length === 0) {
                continue;
              }
              verifiedRaw[k] = v;
            }
          }
        }
      } catch (auditErr) {
        console.warn('[Word Analyze Stage 2 fallback to Stage 1]:', auditErr instanceof Error ? auditErr.message : String(auditErr));
      }

      const finalToken = auditAndNormalizeToken(verifiedRaw, word);
      const hasValidArabicRoot =
        finalToken.pos === 'harf' ||
        (finalToken.root !== '-' && !/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(finalToken.root));

      if (stage2Verified && hasValidArabicRoot) {
        setCached(cacheKey, finalToken);
      }
      return res.json({ token: finalToken, cached: false, crossVerified: stage2Verified && hasValidArabicRoot });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 2b. Generate full Sarf Tasrif (14 Muttaride + Full 24 Emsile-i Muhtelife + Root derivatives) with Two-Stage Cross-Verification
  app.post('/api/word/tasrif', async (req, res) => {
    try {
      const word = String(req.body?.word || '').trim().slice(0, 80);
      const root = String(req.body?.root || '').trim().slice(0, 40);
      const context = String(req.body?.context || '').trim().slice(0, 200);
      if (!word) {
        return res.status(400).json({ error: 'Çekimi yapılacak kelime gerekli.' });
      }
      const cacheKey = getCacheKey('tasrif_v5', { word, root });
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json({ tasrif: cached, cached: true });
      }

      const ai = getGenAIClient();

      const muttarideListPrompt = MUTTARIDE_14_SCHEMA.map(
        (m) => `${m.order}. ${m.pronounAr} (${m.sigaLabelTr})`
      ).join('\n');

      const emsile24Prompt = EMSILE_24_SCHEMA.map(
        (e) => `${e.order}. ${e.kalipNameTr} (Klasik vezin ölçüsü: ${e.defaultPattern})`
      ).join('\n');

      const TASRIF_SCHEMA = {
        type: Type.OBJECT,
        properties: {
          word: { type: Type.STRING },
          root: { type: Type.STRING, description: 'Örn: ح - و - ج veya ف - ع - ل' },
          babNameTr: { type: Type.STRING, description: 'Örn: İfti‘âl Bâbı (اِحْتَاجَ - يَحْتَاجُ - اِحْتِيَاجًا)' },
          aksamTr: { type: Type.STRING, description: 'Aksâm-ı Seb‘a türü, örn: Ecvef-i Vâvî, Sahîh-i Sâlim, Mudâaf' },
          summaryNoteTr: { type: Type.STRING, description: 'Bu kelimenin sarf, bâb binâsı ve varsa i‘lâl/idğâm açıklaması' },
          alternativeReadings: {
            type: Type.ARRAY,
            items: ALTERNATIVE_READING_SCHEMA,
          },
          muttaride: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pronounAr: { type: Type.STRING },
                sigaLabelTr: { type: Type.STRING },
                maziAr: { type: Type.STRING, description: 'Tam harekeli Mâzi Mâlûm' },
                maziMechulAr: { type: Type.STRING, description: 'Tam harekeli Mâzi Meçhûl' },
                muzariAr: { type: Type.STRING, description: 'Tam harekeli Muzâri Mâlûm' },
                muzariMechulAr: { type: Type.STRING, description: 'Tam harekeli Muzâri Meçhûl' },
                emirAr: { type: Type.STRING, description: 'Gâiblerde Emr-i Gâib (لِـ...), Muhataplarda Emr-i Hâzır, Mütekellimde -' },
                meaningTr: { type: Type.STRING, description: 'Mâzi ve Muzâri Türkçe anlamı' },
              },
              required: [
                'pronounAr',
                'sigaLabelTr',
                'maziAr',
                'maziMechulAr',
                'muzariAr',
                'muzariMechulAr',
                'emirAr',
                'meaningTr',
              ],
            },
          },
          muhtelife: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                order: { type: Type.INTEGER, description: '1 ile 24 arası Emsile-i Muhtelife sıra numarası' },
                kalipNameTr: { type: Type.STRING },
                arabic: { type: Type.STRING, description: 'Tam harekeli Arapça sîga' },
                phonetic: { type: Type.STRING },
                pattern: { type: Type.STRING },
                meaningTr: { type: Type.STRING },
                usageNoteTr: {
                  type: Type.STRING,
                  description: 'Mezîd fiillerde sülâsîye mahsus kalıplar için dolaylı türetim veya sarf açıklaması',
                },
              },
              required: ['order', 'kalipNameTr', 'arabic', 'phonetic', 'pattern', 'meaningTr'],
            },
          },
          derivatives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                babOrFormTr: { type: Type.STRING },
                arabic: { type: Type.STRING },
                pattern: { type: Type.STRING },
                meaningTr: { type: Type.STRING },
              },
              required: ['babOrFormTr', 'arabic', 'pattern', 'meaningTr'],
            },
          },
        },
        required: [
          'word',
          'root',
          'babNameTr',
          'aksamTr',
          'summaryNoteTr',
          'muttaride',
          'muhtelife',
          'derivatives',
        ],
      };

      // STAGE 1: Generate complete 14 Muttaride + 24 Muhtelife + Derivatives
      const stage1Response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Arapça Kelime: "${word}" ${root && root !== '-' ? `(Kök: ${root})` : ''} ${context ? `\nBağlam: "${context}"` : ''}

NOT: Kelimenin başında وَ / فَ / بِ / لِ / ال gibi ekler veya sonunda هُ / هَا / كَ / نَا / نِي / هُمْ gibi bitişik zamirler varsa bunları ayırıp asıl fiil/isim gövdesinin 3 harfli sülâsî kökünü ve bâbını tespit ederek onun çekimini üret.
Bu kelimenin (fiil ise bizzat bulunduğu bâbın; isim veya harf ise kökündeki esas fiilin; mebnî harf/zamir ise kökündeki en yakın anlamlı fiilin veya sülâsî ölçüsünün) TAM ve EKSİKSİZ Medrese Tasrîfini hazırla:

1. MUTTARİDE (TAM 14 ŞAHIS ÇEKİMİ - Eksiksiz 14 satır, sırasıyla):
${muttarideListPrompt}
Her satırda Mâzi Mâlûm (maziAr), Mâzi Meçhûl (maziMechulAr), Muzâri Mâlûm (muzariAr), Muzâri Meçhûl (muzariMechulAr) ve Emir (emirAr: Gâiblerde Emr-i Gâib لِـ..., Muhataplarda Emr-i Hâzır, Mütekellimlerde "-") tam harekeli yazılsın.

2. MUHTELİFE (TAM 24 EMSİLE-İ MUHTELİFE SÎGASI - Eksiksiz 24 satır, 1'den 24'e sırasıyla):
${emsile24Prompt}
DİKKAT:
- 6. Cahd-ı Mutlak (لَمْ...), 7. Cahd-ı Müstağrak (لَمَّا...), 8. Nefy-i Hâl (مَا...), 9. Nefy-i İstikbâl (لَا...), 10. Te’kîd-i Nefy-i İstikbâl (لَنْ...) edatlarını ve son harekelerini (cezm/ref/nasb) asla şaşırma!
- Eğer incelenen fiil Mezîd bir bâbdan ise (örn. İf‘âl, Tef‘îl, Mufâ‘ale, İfti‘âl, Tef‘âl/Tefe‘‘ul, İstif‘âl), doğrudan sadece sülâsî mücerredden gelen sîgalarda (16. İsm-i Âlet, 21. Mübâlağa, 22. İsm-i Tafdîl, 23-24. Taaccüb) ya sülâsî kök karşılığını ya da kurallı dolaylı yapısını göster ve usageNoteTr alanında bu kaideyi kısaca açıkla.

3. ALTERNATİF OKUNUŞLAR (alternativeReadings): Aynı harf iskeletinin diğer sahih harekeli okunuşlarını (varsa 2-4 adet) ekle.
4. TÜREVLER (derivatives): Aynı 3 harfli sülâsî kökten türeyen diğer bâblar ve önemli isim/sıfat/masdar türevleri (6 adet). Farklı köklerin anlamlarını asla karıştırma (ör. ح - و - ج: حَاجَ/اِحْتَاجَ = ihtiyaç duymak, muhtaç olmak; “kastetmek” anlamı ح - ج - ج kökündeki حَجَّ fiiline aittir).
5. İMLÂ & İ‘LÂL HASSASİYETİ:
- İnf‘iâl (اِنْفَعَلَ), İfti‘âl (اِفْتَعَلَ — ör. اِحْتَاجَ - يَحْتَاجُ - اِحْتِيَاجًا) ve İstif‘âl (اِسْتَفْعَلَ) mâzî/emir/masdarları daima vasıl hemzesi (اِ) ile yazılır, kat‘ hemzesi (إِ) ile yazılmaz.
- Ecvef mâzîde (قَوَلَ -> قَالَ, حَوَجَ -> حَاجَ) hareke nakli değil, doğrudan i‘lâl bi’l-kalb (vâv/yâ harekeli, mâkabli fethalı olduğu için elife kalb) vardır; hareke nakli muzâride (يَقْوُلُ -> يَقُولُ, يَحْوُجُ -> يَحُوجُ) olur.`,
          config: {
            systemInstruction:
              'Sen Emsile, Binâ, Maksûd ve İzzî ilimlerinde otorite bir medrese müderrisisin. İlletli (misâl, ecvef, nâkıs, lefîf), mudâaf ve mehmûz fiillerin i‘lâl, idğâm ve vasıl/kat‘ hemzesi kaidelerinde sıfır hata ile çalışırsın.',
            responseMimeType: 'application/json',
            responseSchema: TASRIF_SCHEMA,
          },
        })
      );

      const stage1Tasrif = safeParseJson<{
        word?: string;
        root?: string;
        babNameTr?: string;
        aksamTr?: string;
        summaryNoteTr?: string;
        muttaride?: Array<Record<string, unknown>>;
        muhtelife?: Array<Record<string, unknown>>;
        derivatives?: Array<Record<string, unknown>>;
        alternativeReadings?: Array<Record<string, unknown>>;
      }>(stage1Response.text, {});

      // STAGE 2: Surgical Cross-Verification & Patching with gemini-4-hydrogen (25s cap)
      try {
        const stage2Response = await withTimeout(
          withRetry(
            () =>
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `İncelenen Arapça Kelime: "${word}" (Kök: "${root}")
1. Aşama Taslak Tasrîf JSON:
${JSON.stringify(stage1Tasrif)}

GÖREVİN (SARF & İ‘LÂL DENETİMİ — SADECE YAMA ÜRET):
Taslağı satır satır kontrol et. Her satır doğruysa isAccurate: true ve boş yamalar döndür. Yalnızca hata bulduğun satırlar için yama döndür:
1. Muttaride (index 0..13): Ecvef (حاج/قال -> قُلْتَ/قُلْنَ), Mudâaf (مدّ/أحبّ -> مَدَدْتَ/أَحْبَبْنَ), Nâkıs (لَمْ يَرْمِ/اِرْمِ), lâzım/müteaddî meçhûl harekeleri ve anlamlar.
2. Muhtelife (order 1..24): 6 (لَمْ), 7 (لَمَّا), 8 (مَا), 9 (لَا), 10 (لَنْ), 11 (لِـ), 12 (لَا), 13 (Emr-i Hâzır), 14 (لَا تَـ...) edat/hareke/anlamları.
3. Bâb, İ‘lâl, Vasıl Hemzesi ve Lügat Manası: Mezîd bâb manaları mücerred ile ve yakın harfli başka köklerle (ör. ح-و-ج vs ح-ج-ج) karışmamalı; 7/8/10. bâblarda vasıl hemzesi (اِ) korunmalı; Ecvef mâzî (حَوَجَ->حَاجَ) açıklaması nakil değil i‘lâl bi’l-kalb olarak yazılmalı.`,
                config: {
                  thinkingConfig: {
                    thinkingLevel: ThinkingLevel.LOW,
                  },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      isAccurate: { type: Type.BOOLEAN },
                      babNameTr: { type: Type.STRING },
                      aksamTr: { type: Type.STRING },
                      summaryNoteTr: { type: Type.STRING },
                      muttaridePatches: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            index: { type: Type.INTEGER, description: '0 ile 13 arası muttaride satır indeksi' },
                            maziAr: { type: Type.STRING },
                            maziMechulAr: { type: Type.STRING },
                            muzariAr: { type: Type.STRING },
                            muzariMechulAr: { type: Type.STRING },
                            emirAr: { type: Type.STRING },
                            meaningTr: { type: Type.STRING },
                          },
                          required: ['index'],
                        },
                      },
                      muhtelifePatches: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            order: { type: Type.INTEGER, description: '1 ile 24 arası Emsile sıra numarası' },
                            arabic: { type: Type.STRING },
                            phonetic: { type: Type.STRING },
                            pattern: { type: Type.STRING },
                            meaningTr: { type: Type.STRING },
                            usageNoteTr: { type: Type.STRING },
                          },
                          required: ['order'],
                        },
                      },
                    },
                    required: ['isAccurate', 'muttaridePatches', 'muhtelifePatches'],
                  },
                },
              }),
            1
          ),
          25000
        );

        const patch = safeParseJson<{
          isAccurate?: boolean;
          babNameTr?: string;
          aksamTr?: string;
          summaryNoteTr?: string;
          muttaridePatches?: Array<Record<string, unknown> & { index: number }>;
          muhtelifePatches?: Array<Record<string, unknown> & { order: number }>;
        }>(stage2Response.text, {});

        if (patch.babNameTr) stage1Tasrif.babNameTr = patch.babNameTr;
        if (patch.aksamTr) stage1Tasrif.aksamTr = patch.aksamTr;
        if (patch.summaryNoteTr) stage1Tasrif.summaryNoteTr = patch.summaryNoteTr;

        if (Array.isArray(patch.muttaridePatches) && Array.isArray(stage1Tasrif.muttaride)) {
          for (const mp of patch.muttaridePatches) {
            const targetRow = stage1Tasrif.muttaride[mp.index];
            if (!targetRow) continue;
            const { index: _ignored, ...fields } = mp;
            for (const [k, v] of Object.entries(fields)) {
              if (v !== undefined && v !== null && v !== '') {
                targetRow[k] = v;
              }
            }
          }
        }

        if (Array.isArray(patch.muhtelifePatches) && Array.isArray(stage1Tasrif.muhtelife)) {
          for (const ep of patch.muhtelifePatches) {
            const targetRow =
              stage1Tasrif.muhtelife.find((item) => Number(item.order) === Number(ep.order)) ||
              stage1Tasrif.muhtelife[Number(ep.order) - 1];
            if (!targetRow) continue;
            const { order: _ignored, ...fields } = ep;
            for (const [k, v] of Object.entries(fields)) {
              if (v !== undefined && v !== null && v !== '') {
                targetRow[k] = v;
              }
            }
          }
        }
      } catch (auditErr) {
        console.warn('[Tasrif Audit fallback to Stage 1]:', auditErr instanceof Error ? auditErr.message : String(auditErr));
      }

      const finalTasrif = auditAndNormalizeTasrif(stage1Tasrif as Partial<WordTasrifResult>, word);

      setCached(cacheKey, finalTasrif);
      return res.json({ tasrif: finalTasrif, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 3. Generate leveled Arabic story (A1 - B2)
  app.post('/api/stories/generate', async (req, res) => {
    try {
      const level = String(req.body?.level || 'A1').toUpperCase();
      const topic = String(req.body?.topic || 'Günlük Hayat').trim().slice(0, 80);
      if (!['A1', 'A2', 'B1', 'B2'].includes(level)) {
        return res.status(400).json({ error: 'Geçersiz seviye seçimi.' });
      }
      const cacheKey = getCacheKey('story', { level, topic });
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json({ story: cached, cached: true });
      }

      const ai = getGenAIClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Seviye: ${level}. Konu: "${topic}". Bu seviyeye uygun, akıcı ve öğretici 4-5 cümlelik özgün bir Fasîh Arapça kısa hikâye yaz. Her cümleyi ve her kelimeyi tam harekeli, renk kodlama için pos (isim/fiil/harf), bitişik zamir ayrımı, 3 harfli kök, vezin, fonetik okunuş ve Türkçe anlamıyla üret.`,
          config: {
            systemInstruction:
              'Sen Türkçe konuşanlar için seviyeli Fasîh Arapça hikâye yazarı ve dilbilgisi öğretmenisin. Tüm Arapça kelimeleri tam harekeli yaz.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: 'Tam harekeli Arapça başlık' },
                titleTr: { type: Type.STRING, description: 'Türkçe başlık' },
                topic: { type: Type.STRING },
                readMinutes: { type: Type.INTEGER },
                sentences: {
                  type: Type.ARRAY,
                  items: SENTENCE_SCHEMA,
                },
              },
              required: ['title', 'titleTr', 'topic', 'readMinutes', 'sentences'],
            },
          },
        })
      );

      const rawStory = safeParseJson<{
        sentences?: Array<{
          id?: string;
          arabic?: string;
          translationTr?: string;
          grammarFocus?: string;
          tokens?: Array<Record<string, unknown>>;
        }>;
        [key: string]: unknown;
      }>(response.text, {});
      const normalizedSentences = (rawStory.sentences || []).map((s, sIdx) => ({
        id: s.id || `st_s_${sIdx + 1}`,
        arabic: s.arabic || '',
        translationTr: s.translationTr || '',
        grammarFocus: s.grammarFocus || '',
        tokens: (s.tokens || []).map((tk, tIdx) =>
          auditAndNormalizeToken(
            { ...tk, id: String(tk.id || `st_${sIdx + 1}_${tIdx + 1}`) },
            String(tk.surface || '')
          )
        ),
      }));
      const story = {
        id: `custom-${Date.now().toString(36)}`,
        level,
        isCustom: true,
        ...rawStory,
        sentences: normalizedSentences,
      };
      setCached(cacheKey, story);
      return res.json({ story, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 4. Generate topic-based Fasih Arabic dialogue
  app.post('/api/dialogues/generate', async (req, res) => {
    try {
      const topic = String(req.body?.topic || 'Kütüphanede Sohbet').trim().slice(0, 80);
      const rawLevel = String(req.body?.level || 'A2').toUpperCase();
      const level = ['A1', 'A2', 'B1', 'B2'].includes(rawLevel) ? rawLevel : 'A2';
      const cacheKey = getCacheKey('dialogue_v2', { topic, level });
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json({ dialogue: cached, cached: true });
      }

      const ai = getGenAIClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Konu: "${topic}" | Seviye: ${level}.
Bu konuda iki kişi arasında geçen 6 satırlık doğal, akıcı, tam harekeli Fasîh Arapça diyalog oluştur (giriş/selamlaşma → soru-cevap gelişme → nazik kapanış).
Her satır için:
- konuşmacı adı (Arapça ve Türkçe, iki konuşmacı sırayla konuşsun),
- tam harekeli Arapça cümle,
- doğal Türkçe çeviri,
- kelime kelime Sarf & Nahiv ayrıştırması (tokens).
Ayrıca bu diyalogdan günlük hayatta tekrar kullanılabilecek 3-4 adet önemli konuşma kalıbını (keyExpressions) ekle.`,
          config: {
            systemInstruction:
              'Türkçe konuşanlara Fasîh Arapça günlük konuşma öğreten uzman bir eğitimcisin. Seviyeye (A1-B2) uygun, doğal ve tam harekeli diyaloglar üretirsin.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                title: { type: Type.STRING },
                titleAr: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                keyExpressions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      arabic: { type: Type.STRING, description: 'Tam harekeli önemli konuşma kalıbı' },
                      meaningTr: { type: Type.STRING, description: 'Türkçe karşılığı' },
                    },
                    required: ['arabic', 'meaningTr'],
                  },
                },
                lines: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      speaker: { type: Type.STRING },
                      speakerTr: { type: Type.STRING },
                      arabic: { type: Type.STRING },
                      translationTr: { type: Type.STRING },
                      tokens: {
                        type: Type.ARRAY,
                        items: TOKEN_SCHEMA,
                      },
                    },
                    required: ['id', 'speaker', 'speakerTr', 'arabic', 'translationTr', 'tokens'],
                  },
                },
              },
              required: ['category', 'title', 'titleAr', 'subtitle', 'keyExpressions', 'lines'],
            },
          },
        })
      );

      const rawDialogue = safeParseJson<{
        category?: string;
        title?: string;
        titleAr?: string;
        subtitle?: string;
        keyExpressions?: Array<{ arabic?: string; meaningTr?: string }>;
        lines?: Array<{
          id?: string;
          speaker?: string;
          speakerTr?: string;
          arabic?: string;
          translationTr?: string;
          tokens?: Array<Record<string, unknown>>;
        }>;
      }>(response.text, {});
      const normalizedLines = (rawDialogue.lines || []).map((line, lIdx) => ({
        id: String(line.id || `dl_${lIdx + 1}`),
        speaker: String(line.speaker || (lIdx % 2 === 0 ? 'المُتَحَدِّثُ الأَوَّلُ' : 'المُتَحَدِّثُ الثَّانِي')),
        speakerTr: String(line.speakerTr || (lIdx % 2 === 0 ? '1. Konuşmacı' : '2. Konuşmacı')),
        arabic: String(line.arabic || ''),
        translationTr: String(line.translationTr || ''),
        tokens: (line.tokens || []).map((tk, tIdx) =>
          auditAndNormalizeToken(
            { ...tk, id: String(tk.id || `dlg_${lIdx + 1}_${tIdx + 1}`) },
            String(tk.surface || '')
          )
        ),
      }));
      const normalizedExpressions = Array.isArray(rawDialogue.keyExpressions)
        ? rawDialogue.keyExpressions
            .filter((e) => e && e.arabic && e.meaningTr)
            .slice(0, 6)
            .map((e) => ({
              arabic: String(e.arabic).trim(),
              meaningTr: String(e.meaningTr).trim(),
            }))
        : [];
      const dialogue = {
        id: `dlg-custom-${Date.now().toString(36)}`,
        isCustom: true,
        level,
        category: String(rawDialogue.category || 'Özel').trim() || 'Özel',
        title: String(rawDialogue.title || topic).trim() || topic,
        titleAr: String(rawDialogue.titleAr || 'حِوَارٌ عَرَبِيٌّ').trim() || 'حِوَارٌ عَرَبِيٌّ',
        subtitle: String(rawDialogue.subtitle || `${topic} üzerine günlük konuşma`).trim(),
        keyExpressions: normalizedExpressions,
        lines: normalizedLines,
      };
      setCached(cacheKey, dialogue);
      return res.json({ dialogue, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 5. Generate sentence-building exercises
  app.post('/api/sentences/generate', async (req, res) => {
    try {
      const level = String(req.body?.level || 'A2').toUpperCase();
      const grammarTopic = String(req.body?.grammarTopic || 'Karışık').trim().slice(0, 80);
      const cacheKey = getCacheKey('sentences_v2', { level, grammarTopic });
      const cached = getCached<{ exercises: unknown[] }>(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const ai = getGenAIClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Seviye: ${level}. Odak gramer konusu: "${grammarTopic}". Arapça cümle kurma egzersizi için 3 adet özgün soru üret. Her soruda Türkçe cümle, noktalama işareti olmadan tam harekeli doğru Arapça cümle (correctArabic), correctArabic cümlesindeki kelimelerin birebir bölünmüş dizisi (words, 3-6 kelime) ve hata yapıldığında gösterilecek öğretici Türkçe gramer ipucu yer alsın.`,
          config: {
            systemInstruction: 'Arapça sözdizimi (nahiv) ve cümle kurma egzersizleri hazırlayan uzman öğretmensin.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                exercises: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      level: { type: Type.STRING, enum: ['A1', 'A2', 'B1', 'B2'] },
                      grammarTopic: { type: Type.STRING },
                      promptTr: { type: Type.STRING },
                      correctArabic: { type: Type.STRING },
                      grammarHintTr: { type: Type.STRING },
                      words: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            id: { type: Type.STRING },
                            text: { type: Type.STRING },
                            pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
                            phonetic: { type: Type.STRING },
                          },
                          required: ['id', 'text', 'pos', 'phonetic'],
                        },
                      },
                    },
                    required: ['id', 'level', 'grammarTopic', 'promptTr', 'correctArabic', 'grammarHintTr', 'words'],
                  },
                },
              },
              required: ['exercises'],
            },
          },
        })
      );

      const parsed = safeParseJson<{
        exercises?: Array<{
          id?: string;
          level?: string;
          grammarTopic?: string;
          promptTr?: string;
          correctArabic?: string;
          grammarHintTr?: string;
          words?: Array<{ id?: string; text?: string; pos?: string; phonetic?: string }>;
        }>;
      }>(response.text, { exercises: [] });

      const sanitizedExercises = (parsed.exercises || []).map((ex, exIdx) => {
        const cleanCorrect = String(ex.correctArabic || '')
          .replace(/[.,!?;:،؛؟"«»()\[\]{}…]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        const cleanWords = (ex.words || []).map((w, wIdx) => ({
          id: `gen_${Date.now().toString(36)}_${exIdx}_${wIdx}`,
          text: String(w.text || '')
            .replace(/[.,!?;:،؛؟"«»()\[\]{}…]/g, '')
            .trim(),
          pos: w.pos === 'fiil' || w.pos === 'harf' ? w.pos : 'isim',
          phonetic: String(w.phonetic || ''),
        }));
        return {
          ...ex,
          id: `ex_gen_${Date.now().toString(36)}_${exIdx}`,
          correctArabic: cleanCorrect || cleanWords.map((w) => w.text).join(' '),
          words: cleanWords,
        };
      });

      const resultPayload = { exercises: sanitizedExercises };
      setCached(cacheKey, resultPayload);
      return res.json({ ...resultPayload, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 5b. Generate extra Classical Arabic sentence with full word-by-word i'rab breakdown
  app.post('/api/classical/drill', async (req, res) => {
    try {
      const lessonId = String(req.body?.lessonId || 'cl-1').trim().slice(0, 40);
      const lessonTitle = String(req.body?.lessonTitle || 'Klasik Arapça').trim().slice(0, 120);
      const bookRef = String(req.body?.bookRef || 'Sarf & Nahiv').trim().slice(0, 80);
      const variation = Number(req.body?.variation || 0) % 5;

      const cacheKey = getCacheKey('classical_drill', { lessonId, lessonTitle, variation });
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json({ example: cached, cached: true });
      }

      const ai = getGenAIClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Ders: "${lessonTitle}" (Klasik Kaynak: ${bookRef}, Varyasyon: ${variation + 1}). Bu klasik Arapça ders konusunu en net biçimde gösteren 1 adet özgün, hikmetli, tam harekeli klasik Arapça cümle üret. Cümlenin Türkçe anlamını, kısa kaynak/bağlam notunu, Sarf & Nahiv kelime ayrıştırmasını (tokens) ve kelime kelime klasik İ'rab tahlilini (irabBreakdown: her kelimenin cümledeki ögesi, irab hali ve alameti) döndür.`,
          config: {
            systemInstruction:
              'Sen klasik medrese geleneğine (Emsile, Bina, Avamil, Acurrûmiyye) hakim, Türkçe anlatım yapan bir Arapça müderrisisin. Her Arapça kelimeyi tam harekeli yaz.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                arabic: { type: Type.STRING },
                translationTr: { type: Type.STRING },
                sourceNote: { type: Type.STRING },
                tokens: {
                  type: Type.ARRAY,
                  items: TOKEN_SCHEMA,
                },
                irabBreakdown: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      word: { type: Type.STRING },
                      roleTr: { type: Type.STRING, description: 'Örn: Mübteda, Fâil, Mefûlün Bih, Harf-i Cer' },
                      caseTr: { type: Type.STRING, description: 'Örn: Merfû, Mansûb, Mecrûr, Meczûm, Mebnî' },
                      signTr: { type: Type.STRING, description: 'Örn: Açık damme, Fetha, Kesra, Sükûn' },
                    },
                    required: ['word', 'roleTr', 'caseTr', 'signTr'],
                  },
                },
              },
              required: ['arabic', 'translationTr', 'sourceNote', 'tokens', 'irabBreakdown'],
            },
          },
        })
      );

      const raw = safeParseJson<{
        tokens?: Array<Record<string, unknown>>;
        [key: string]: unknown;
      }>(response.text, {});
      const drillId = `cl_drill_${lessonId}_${Date.now().toString(36)}`;
      const example = {
        id: drillId,
        ...raw,
        tokens: (raw.tokens || []).map((tk, tIdx) =>
          auditAndNormalizeToken(
            { ...tk, id: String(tk.id || `${drillId}_t${tIdx + 1}`) },
            String(tk.surface || '')
          )
        ),
      };
      setCached(cacheKey, example);
      return res.json({ example, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 5c. Deep Muderris (Hoca) Q&A and Kırık Mana / Tasrif expansion on any Classical Book matn line
  app.post('/api/classical/ask-hoca', async (req, res) => {
    try {
      const bookTitle = String(req.body?.bookTitle || 'Klasik Kitap').trim().slice(0, 100);
      const sectionTitle = String(req.body?.sectionTitle || '').trim().slice(0, 140);
      const arabicMatn = String(req.body?.arabicMatn || '').trim().slice(0, 800);
      const question = String(
        req.body?.question || 'Bu ibarenin kırık manasını, terkîbini ve sarf-nahiv inceliklerini detaylıca şerh eder misiniz?'
      )
        .trim()
        .slice(0, 300);

      if (!arabicMatn) {
        return res.status(400).json({ error: 'Arapça metin satırı gerekli.' });
      }

      const cacheKey = getCacheKey('ask_hoca', { bookTitle, arabicMatn, question });
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json({ response: cached, cached: true });
      }

      const ai = getGenAIClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Kitap: "${bookTitle}" (${sectionTitle})\nAsıl Arapça Metin (İbare): "${arabicMatn}"\nTalebenin Sorusu / Talebi: "${question}"\n\nLütfen klasik Osmanlı medrese usulüne (kırık mana, sarf-nahiv tahlili, delil ve temsil) uygun olarak bu ibareyi ve soruyu derinlemesine, berrak bir Türkçe ile şerh et.`,
          config: {
            systemInstruction:
              'Sen Emsile, Binâ, Maksûd, İzzî, Avâmil ve Tedrîcü’l-Edânî okutan derin ilim sahibi, şefkatli ve dakik bir medrese müderrisisin (hocasısın). Arapça kelimeleri daima tam harekeli yazarsın.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                kirikMana: {
                  type: Type.STRING,
                  description: 'İbarenin klasik medrese usulü kelime-kelime kırık manası',
                },
                detailedExplanation: {
                  type: Type.STRING,
                  description: 'Sorunun veya ibarenin derinlemesine sarf/nahiv şerhi ve hikmeti',
                },
                examples: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      arabic: { type: Type.STRING, description: 'Tam harekeli Arapça örnek' },
                      meaningTr: { type: Type.STRING, description: 'Türkçe anlamı ve tahlil notu' },
                    },
                    required: ['arabic', 'meaningTr'],
                  },
                },
              },
              required: ['kirikMana', 'detailedExplanation', 'examples'],
            },
          },
        })
      );

      const parsed = safeParseJson<Record<string, unknown>>(response.text, {
        kirikMana: '',
        detailedExplanation: '',
        examples: [],
      });
      setCached(cacheKey, parsed);
      return res.json({ response: parsed, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 6. Server-side Arabic TTS via gemini-3.8-flash-lite-tts (cached WAV)
  app.post('/api/tts', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text || text.length > 500) {
        return res.status(400).json({ error: 'Seslendirilecek metin 1-500 karakter olmalıdır.' });
      }
      const cacheKey = getCacheKey('tts', { text });
      const cached = getCached<{ audioBase64: string; mimeType: string }>(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const ai = getGenAIClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: 'Clear, articulate Modern Standard Arabic (Fusha) teacher pronouncing every haraka carefully',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
          },
        })
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(500).json({ error: 'Ses üretilemedi.' });
      }

      const payload = { audioBase64: base64Audio, mimeType: 'audio/wav' };
      setCached(cacheKey, payload);
      return res.json({ ...payload, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 9. Deep Classical Nahiv / İ‘râb Text Analysis (Two-Stage Cross-Verification + Bidirectional Âmil-Ma‘mûl Sync)
  const IRAB_WORD_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING, description: 'Cümle içi sabit kimlik: w1, w2, w3 ...' },
      surface: { type: Type.STRING, description: 'Tam harekeli Arapça kelime veya ayrılmış bitişik edat/zamir' },
      bare: { type: Type.STRING, description: 'Harekesiz yalın kelime' },
      pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
      meaningTr: { type: Type.STRING, description: 'Kelimenin bu bağlamdaki kısa Türkçe anlamı' },
      root: { type: Type.STRING, description: 'Sadece Arapça harflerle 3 harfli kök (ör: ك - ت - ب), harf/zamirler için -' },
      pattern: { type: Type.STRING, description: 'Sarf vezni veya edat/zamir türü' },
      roleTr: { type: Type.STRING, description: 'Cümledeki nahiv ögesi (ör: Mübtedâ, Haber, Fâil, Mef‘ûlün Bih, Harf-i Cer, İsm-i Mecrûr, Muzâfün İleyh, İnne’nin İsmi, Sıfat, Hâl)' },
      irabCase: { type: Type.STRING, enum: ['merfu', 'mansub', 'mecrur', 'meczum', 'mebni', 'mahalli'] },
      irabStateLabelTr: { type: Type.STRING, description: 'Okunur i‘râb hâli (ör: Merfû‘, Mansûb, Mecrûr, Meczûm, Fetha üzere mebnî, Mahallen mansûb)' },
      signTr: { type: Type.STRING, description: 'İ‘râb veya mebnîlik alâmeti (ör: Lafzî damme, Lafzî fetha, Lafzî kesre, Vâv (Cem-i Müzekker Sâlim), Yâ (Tesniye), Nûn’un sübûtu, Takdîrî damme, Sükûn üzere mebnî)' },
      amilWordId: { type: Type.STRING, description: 'Bu kelimeyi yöneten âmil kelimenin aynı cümledeki id değeri (ör: w1); manevî âmil (İbtidâ/Tecerrüd) veya âmili yoksa boş string ""' },
      amilLabelTr: { type: Type.STRING, description: 'Âmilin kısa adı (ör: İbtidâ (Manevî Âmil), «بِـ» Harf-i Cerri, «إِنَّ» Harf-i Müşebbehesi, «كَتَبَ» Fiili)' },
      amilRelationTr: { type: Type.STRING, description: 'Âmil-ma‘mûl ilişkisinin kısa ve net Türkçe açıklaması' },
      mamulWordIds: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'Bu kelimenin cümlede doğrudan yönettiği (amel ettiği) kelimelerin id listesi',
      },
      arabicIrab: { type: Type.STRING, description: 'Otantik klasik Arapça tam i‘râb ibaresi (tam harekeli)' },
      turkishExplanation: { type: Type.STRING, description: 'Öğrencinin hemen anlayacağı sade Türkçe nahiv şerhi' },
    },
    required: [
      'id',
      'surface',
      'bare',
      'pos',
      'meaningTr',
      'roleTr',
      'irabCase',
      'irabStateLabelTr',
      'signTr',
      'amilLabelTr',
      'amilRelationTr',
      'mamulWordIds',
      'arabicIrab',
      'turkishExplanation',
    ],
  };

  const IRAB_SENTENCE_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING },
      arabic: { type: Type.STRING, description: 'Tam harekeli Arapça cümle' },
      translationTr: { type: Type.STRING, description: 'Cümlenin doğal ve dakik Türkçe çevirisi' },
      sentenceTypeTr: { type: Type.STRING, description: 'İsim Cümlesi, Fiil Cümlesi, Fiil-i Nâkıs (Kâne) Cümlesi, Şart Cümlesi vb.' },
      sentenceMahalTr: { type: Type.STRING, description: 'Cümlenin i‘râbdan mahalli (ör: İ‘râbdan mahalli yok (İbtidâiyye), Haber mahallinde merfû‘, Sıfat mahallinde mansûb, Hâl mahallinde mansûb, Sıla cümlesi — mahalli yok)' },
      nahivNoteTr: { type: Type.STRING, description: 'Bu cümledeki en önemli nahiv/terkîb kaidesi (1-2 cümle Türkçe)' },
      words: {
        type: Type.ARRAY,
        items: IRAB_WORD_SCHEMA,
      },
    },
    required: ['id', 'arabic', 'translationTr', 'sentenceTypeTr', 'sentenceMahalTr', 'words'],
  };

  function normalizeIrabSentences(rawSentences: unknown[]): Array<Record<string, unknown>> {
    const validCases = new Set(['merfu', 'mansub', 'mecrur', 'meczum', 'mebni', 'mahalli']);
    const validPos = new Set(['isim', 'fiil', 'harf']);

    return rawSentences
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((sent, sIdx) => {
        const rawWords = Array.isArray(sent.words) ? sent.words : [];
        const idMap = new Map<string, string>();
        const normalizedWords = rawWords
          .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
          .map((w, wIdx) => {
            const canonicalId = `w${wIdx + 1}`;
            const rawId = typeof w.id === 'string' && w.id.trim() ? w.id.trim() : canonicalId;
            idMap.set(rawId, canonicalId);
            idMap.set(canonicalId, canonicalId);
            const surface = String(w.surface || '').trim();
            const bare = String(w.bare || surface.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')).trim();
            const pos = validPos.has(String(w.pos)) ? String(w.pos) : 'isim';
            const irabCase = validCases.has(String(w.irabCase)) ? String(w.irabCase) : 'merfu';
            return {
              id: canonicalId,
              surface,
              bare,
              pos,
              meaningTr: String(w.meaningTr || '').trim() || '—',
              root: typeof w.root === 'string' && w.root.trim() ? w.root.trim() : '-',
              pattern: typeof w.pattern === 'string' && w.pattern.trim() ? w.pattern.trim() : '',
              roleTr: String(w.roleTr || '').trim() || 'Öge',
              irabCase,
              irabStateLabelTr: String(w.irabStateLabelTr || '').trim() || 'Merfû‘',
              signTr: String(w.signTr || '').trim() || 'Lafzî hareke',
              amilWordId: (typeof w.amilWordId === 'string' ? w.amilWordId.trim() : '') as string | null,
              amilLabelTr: String(w.amilLabelTr || '').trim() || 'Manevî Âmil',
              amilRelationTr: String(w.amilRelationTr || '').trim() || '',
              mamulWordIds: Array.isArray(w.mamulWordIds)
                ? w.mamulWordIds.map((id) => String(id).trim()).filter(Boolean)
                : [],
              arabicIrab: String(w.arabicIrab || '').trim(),
              turkishExplanation: String(w.turkishExplanation || '').trim(),
            };
          })
          .filter((w) => w.surface.length > 0);

        const validWordIds = new Set(normalizedWords.map((w) => w.id));
        const wordById = new Map(normalizedWords.map((w) => [w.id, w]));

        // Map raw IDs to canonical IDs and sanitize self-references / invalid links
        for (const w of normalizedWords) {
          const mappedAmil = w.amilWordId ? idMap.get(w.amilWordId) || null : null;
          w.amilWordId = mappedAmil && mappedAmil !== w.id && validWordIds.has(mappedAmil) ? mappedAmil : null;

          const cleanedMamuls = new Set<string>();
          for (const rawM of w.mamulWordIds) {
            const mappedM = idMap.get(rawM);
            if (mappedM && mappedM !== w.id && validWordIds.has(mappedM)) {
              cleanedMamuls.add(mappedM);
            }
          }
          w.mamulWordIds = Array.from(cleanedMamuls);
        }

        // Enforce bidirectional consistency: if B.amilWordId === A.id, ensure A.mamulWordIds includes B.id
        for (const w of normalizedWords) {
          if (w.amilWordId) {
            const governor = wordById.get(w.amilWordId);
            if (governor && !governor.mamulWordIds.includes(w.id)) {
              governor.mamulWordIds.push(w.id);
            }
          }
        }

        return {
          id: typeof sent.id === 'string' && sent.id.trim() ? sent.id.trim() : `irab_s_${sIdx + 1}`,
          arabic: String(sent.arabic || normalizedWords.map((w) => w.surface).join(' ')).trim(),
          translationTr: String(sent.translationTr || '').trim(),
          sentenceTypeTr: String(sent.sentenceTypeTr || 'Cümle').trim(),
          sentenceMahalTr: String(sent.sentenceMahalTr || 'İ‘râbdan mahalli yok (İbtidâiyye)').trim(),
          nahivNoteTr: typeof sent.nahivNoteTr === 'string' ? sent.nahivNoteTr.trim() : '',
          words: normalizedWords,
        };
      })
      .filter((s) => s.words.length > 0);
  }

  app.post('/api/irab/analyze', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text || text.length > 1500) {
        return res.status(400).json({ error: 'Lütfen 1 ile 1500 karakter arasında Arapça bir metin girin.' });
      }

      const cacheKey = getCacheKey('irab_v1', { text });
      const cached = getCached<{ document: Record<string, unknown> }>(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const ai = getGenAIClient();

      // STAGE 1: Structured Classical Nahiv & İ‘râb Generation
      const stage1Response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Aşağıdaki Arapça metni klasik Medrese Nahiv (Avâmil, İzhâr, Kâfiye, Muğni'l-Lebîb) usulüne göre cümle cümle ve kelime kelime tam İ‘RÂB çözümlemesine tabi tut.

KESİN NAHİV VE İ‘RÂB KURALLARI:
1. Metni anlamlı cümle/yan cümle birimlerine böl; harekeleri eksikse Fasîh Arapça irab kurallarına göre %100 doğru harekele.
2. Her cümlede kelimelere sırayla "w1", "w2", "w3"... şeklinde id ver. Bitişik harf-i cerleri (بِـ، لِـ، كَـ) veya önemli bitişik zamirleri (إِنَّهُ -> إِنَّ + ـهُ gibi) ayrı öge olarak göstermek anlamlıysa ayır; aksi hâlde kelimenin tamamını doğru i‘râb et.
3. Her kelime için:
   - roleTr: Mübtedâ, Haber, Fiil-i Mâzî, Fiil-i Muzârî, Fâil, Nâib-i Fâil, Mef‘ûlün Bih, Harf-i Cer, İsm-i Mecrûr, Muzâfün İleyh, Sıfat (Na‘t), Hâl, Temyiz, İnne’nin İsmi, Kâne’nin Haberi vb.
   - irabCase: Sadece şu 6 değerden biri: merfu | mansub | mecrur | meczum | mebni | mahalli.
   - signTr: Damme, fetha, kesre, sükûn, tesniye elifi/yâsı, cem-i müzekker sâlim vâvı/yâsı, cem-i müennes sâlim nasb kesresi, gayr-i munsarif cer fethası, ef‘âl-i hamse nûn sübûtu/hazfi, takdîrî hareke veya mebnîlik alâmeti.
   - amilWordId: Bu kelimeyi yöneten kelimenin aynı cümledeki id'si ("w1" gibi). İbtidâ, tecerrüd gibi manevî âmilse veya mebnî başlangıç edatıysa boş string "" yaz.
   - mamulWordIds: Bu kelimenin cümlede doğrudan amel ettiği kelimelerin id dizisi (ör. fiil -> [fâilId, mefulId]; harf-i cer -> [mecrurId]; muzâf -> [muzafunIleyhId]; inne/kâne -> [isimId, haberId]).
   - arabicIrab: Tam harekeli klasik Arapça i‘râb cümlesi.
4. Her cümle için sentenceTypeTr (İsim Cümlesi, Fiil Cümlesi vb.) ve sentenceMahalTr (İ‘râbdan mahalli yok (İbtidâiyye), Haber mahallinde merfû‘, Sıfat mahallinde mansûb, Hâl mahallinde mansûb, Sıla cümlesi — mahalli yok vb.) alanlarını kesin belirle.

Metin:\n\n${text}`,
          config: {
            systemInstruction:
              'Sen Avâmil, İzhâr, Kâfiye ve Kur’ân İ‘râbı alanlarında uzman bir Klasik Arapça Nahiv müderrisisin. Âmil–ma‘mûl zincirini, i‘râb alâmetlerini ve cümle mahallerini eksiksiz, tutarlı ve yalın Türkçe şerhlerle sunarsın.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                titleTr: { type: Type.STRING, description: 'Metin için 3-6 kelimelik kısa Türkçe başlık' },
                translationTr: { type: Type.STRING, description: 'Metnin bütünü için akıcı Türkçe meal/çeviri' },
                sentences: {
                  type: Type.ARRAY,
                  items: IRAB_SENTENCE_SCHEMA,
                },
              },
              required: ['titleTr', 'translationTr', 'sentences'],
            },
          },
        })
      );

      const stage1Data = safeParseJson<{
        titleTr?: string;
        translationTr?: string;
        sentences?: Array<Record<string, unknown>>;
      }>(stage1Response.text, { sentences: [] });

      // STAGE 2: Surgical Nahiv & Âmil–Ma‘mûl Cross-Verification with gemini-4-hydrogen
      try {
        const stage2Response = await withTimeout(
          withRetry(
            () =>
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Kullanıcının İ‘râbı İstenen Arapça Metni: "${text}"
1. Aşama Taslak İ‘râb JSON:
${JSON.stringify(stage1Data)}

GÖREVİN (NAHİV, ALÂMET, CÜMLE MAHALLİ VE ÂMİL–MA‘MÛL DENETİMİ):
Yukarıdaki taslağı klasik Nahiv kaidelerine göre titizlikle denetle. SADECE hatalı alanlar için yama (sentencePatches) üret; her şey sahihse isAccurate: true ve boş dizi döndür:
1. İ‘râb Alâmeti & Hâl Denetimi: Cem-i müzekker sâlim (و/ي), tesniye (ا/ي), cem-i müennes sâlim (nasb=kesre), gayr-i munsarif (cer=fetha), ef‘âl-i hamse, nâkıs/maksûr/mankûs takdîrî i‘râb ve mebnîlik hatalarını düzelt.
2. Âmil–Ma‘mûl İndeks Denetimi: amilWordId ve mamulWordIds değerlerinin aynı cümledeki doğru kelime id'lerine işaret ettiğinden emin ol (ör. harf-i cer -> ism-i mecrûr, fiil -> fâil & mef‘ûl, muzâf -> muzâfün ileyh, inne/kâne -> isim & haber).
3. Cümle Mahalli Denetimi: Yan cümlelerin (haber, sıfat, hâl, mef‘ûl, sıla, ibtidâiyye) cümle mahalli doğru yazılmış mı? Hatalıysa düzelt.`,
                config: {
                  thinkingConfig: {
                    thinkingLevel: ThinkingLevel.LOW,
                  },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      isAccurate: { type: Type.BOOLEAN },
                      titleTr: { type: Type.STRING },
                      translationTr: { type: Type.STRING },
                      sentencePatches: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            sentenceIndex: { type: Type.INTEGER },
                            arabic: { type: Type.STRING },
                            translationTr: { type: Type.STRING },
                            sentenceTypeTr: { type: Type.STRING },
                            sentenceMahalTr: { type: Type.STRING },
                            nahivNoteTr: { type: Type.STRING },
                            wordPatches: {
                              type: Type.ARRAY,
                              items: {
                                type: Type.OBJECT,
                                properties: {
                                  wordIndex: { type: Type.INTEGER },
                                  surface: { type: Type.STRING },
                                  roleTr: { type: Type.STRING },
                                  irabCase: {
                                    type: Type.STRING,
                                    enum: ['merfu', 'mansub', 'mecrur', 'meczum', 'mebni', 'mahalli'],
                                  },
                                  irabStateLabelTr: { type: Type.STRING },
                                  signTr: { type: Type.STRING },
                                  amilWordId: { type: Type.STRING },
                                  amilLabelTr: { type: Type.STRING },
                                  amilRelationTr: { type: Type.STRING },
                                  mamulWordIds: {
                                    type: Type.ARRAY,
                                    items: { type: Type.STRING },
                                  },
                                  arabicIrab: { type: Type.STRING },
                                  turkishExplanation: { type: Type.STRING },
                                },
                                required: ['wordIndex'],
                              },
                            },
                          },
                          required: ['sentenceIndex'],
                        },
                      },
                    },
                    required: ['isAccurate', 'sentencePatches'],
                  },
                },
              }),
            1
          ),
          28000
        );

        const auditPatch = safeParseJson<{
          isAccurate?: boolean;
          titleTr?: string;
          translationTr?: string;
          sentencePatches?: Array<{
            sentenceIndex: number;
            arabic?: string;
            translationTr?: string;
            sentenceTypeTr?: string;
            sentenceMahalTr?: string;
            nahivNoteTr?: string;
            wordPatches?: Array<Record<string, unknown> & { wordIndex: number }>;
          }>;
        }>(stage2Response.text, {});

        if (auditPatch.titleTr) stage1Data.titleTr = auditPatch.titleTr;
        if (auditPatch.translationTr) stage1Data.translationTr = auditPatch.translationTr;

        if (Array.isArray(auditPatch.sentencePatches) && Array.isArray(stage1Data.sentences)) {
          for (const sp of auditPatch.sentencePatches) {
            const targetSentence = stage1Data.sentences[sp.sentenceIndex];
            if (!targetSentence) continue;
            if (sp.arabic) targetSentence.arabic = sp.arabic;
            if (sp.translationTr) targetSentence.translationTr = sp.translationTr;
            if (sp.sentenceTypeTr) targetSentence.sentenceTypeTr = sp.sentenceTypeTr;
            if (sp.sentenceMahalTr) targetSentence.sentenceMahalTr = sp.sentenceMahalTr;
            if (sp.nahivNoteTr) targetSentence.nahivNoteTr = sp.nahivNoteTr;
            if (Array.isArray(sp.wordPatches) && Array.isArray(targetSentence.words)) {
              for (const wp of sp.wordPatches) {
                const targetWord = targetSentence.words[wp.wordIndex] as Record<string, unknown> | undefined;
                if (!targetWord) continue;
                const { wordIndex: _ignored, ...patchFields } = wp;
                for (const [k, v] of Object.entries(patchFields)) {
                  if (v !== undefined && v !== null) {
                    targetWord[k] = v;
                  }
                }
              }
            }
          }
        }
      } catch (auditErr) {
        console.warn('[Irab Stage 2 Verification Skipped]', auditErr instanceof Error ? auditErr.message : String(auditErr));
      }

      const normalizedSentences = normalizeIrabSentences(
        Array.isArray(stage1Data.sentences) ? stage1Data.sentences : []
      );
      if (normalizedSentences.length === 0) {
        return res.status(422).json({ error: 'Metin i‘râb için çözümlenemedi. Lütfen geçerli Arapça bir cümle girin.' });
      }

      const document = {
        id: `irab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        titleTr: String(stage1Data.titleTr || '').trim() || 'Özel Metin İ‘râbı',
        sourceRefTr: 'Özel Metin Çözümlemesi',
        category: 'ozel',
        isPreset: false,
        createdAt: Date.now(),
        rawArabic: text,
        translationTr:
          String(stage1Data.translationTr || '').trim() ||
          normalizedSentences.map((s) => String(s.translationTr || '')).filter(Boolean).join(' '),
        sentences: normalizedSentences,
      };

      const responsePayload = { document };
      setCached(cacheKey, responsePayload);
      return res.json({ ...responsePayload, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  // 10. Canonical Arabic Tashkeel (Vocalization) & Word-by-Word Sarf/Irab Explanation
  app.post('/api/tashkeel/analyze', async (req, res) => {
    try {
      const rawText = String(req.body?.rawText || '').trim();
      const rawTokens: unknown[] = Array.isArray(req.body?.tokens) ? req.body.tokens : [];

      if (!rawText || rawText.length > 2500) {
        return res.status(400).json({
          error: 'Lütfen 1 ile 2500 karakter arasında Arapça bir metin girin.',
        });
      }
      if (rawTokens.length === 0 || rawTokens.length > 220) {
        return res.status(400).json({
          error: 'Metin en az 1, en fazla 220 Arapça kelime içermelidir.',
        });
      }

      interface SanitizedTashkeelToken {
        index: number;
        bare: string;
        punctuationBefore: string;
        punctuationAfter: string;
      }

      const sanitizedTokens: SanitizedTashkeelToken[] = rawTokens.map(
        (rawItem: unknown, idx: number) => {
          const t = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<string, unknown>;
          return {
            index: idx,
            bare: String(t.bare || '').trim().slice(0, 60),
            punctuationBefore: String(t.punctuationBefore || '').slice(0, 8),
            punctuationAfter: String(t.punctuationAfter || '').slice(0, 8),
          };
        }
      );

      if (sanitizedTokens.some((t) => !t.bare)) {
        return res.status(400).json({ error: 'Geçersiz kelime listesi.' });
      }

      const cacheKey = getCacheKey('tashkeel_analyze_v1', {
        words: sanitizedTokens.map((t) => t.bare),
      });
      const cached = getCached<{ document: unknown }>(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const ai = getGenAIClient();
      const numberedWordList = sanitizedTokens
        .map((t) => `${t.index}: ${t.bare}`)
        .join('\n');

      const prompt = `Sen klasik Arap dili (Sarf, Nahiv, İ‘râb ve Harekeleme) alanında otorite bir müderrissin.
Aşağıdaki harekesiz (veya kısmen harekeli) Fasîh Arapça metni BAĞLAMINA GÖRE eksiksiz ve tam doğru şekilde harekele; her bir kelime için neden o harekeyi aldığını (hem iç sarf harekesi hem de son i‘râb harekesi bakımından) anlaşılır Türkçe ile açıkla.

Metin:
${rawText}

Kelime Dizini (DİKKAT: Çıktıdaki "words" dizisi TAM OLARAK bu ${sanitizedTokens.length} kelimeyle aynı sırada ve aynı "index" numaralarıyla birebir eşleşmelidir; hiçbir kelimeyi bölme, birleştirme veya atlama!):
${numberedWordList}

Kesin Kurallar:
1. Her kelimenin "correctVocalized" alanı, o kelimenin harf iskeletini değiştirmeden TÜM iç harekelerini (fetha, kesre, damme, sükûn, şedde) ve son i‘râb harekesini (veya tenvînini) tam ve fasîh şekilde içermelidir.
   - Örnekler: "رَجُلًا" (mansûb), "قَطُّ" (damme + şedde üzere mebnî), "تُحِسُّ" (İf‘âl bâbı muzârî), "أَحْدَثَتْ" (İf‘âl mâzî), "فَاضِلَةً" (sıfat mansûb), "مُخَالِفَيْنِ" (tesniye hâl mansûb), "التَّهَمُّمَ" (Tefa‘‘ul masdarı mansûb).
2. Eğer klasik Arapçada aynı bağlamda birden fazla sahih okunuş varsa (ör. غُنْيَةٍ / غِنْيَةٍ), en yaygınını "correctVocalized" alanına, diğer sahih okunuşu "alternativeVocalized" alanına yaz; yoksa boş bırak.
3. "irabRoleTr": Kelimenin cümledeki nahiv ögesini ve i‘râb hâlini kısa ve net belirt (ör: "İnne'nin ismi · Mansûb", "Mef‘ûlün bih · Mansûb", "Muzâfün ileyh · Mecrûr", "Fi‘l-i Mâzî · Fetha üzere mebnî").
4. "sarfNoteTr": Kök (Arapça harflerle), bâb veya vezin bilgisi (ör: "ح-س-س · İf‘âl bâbı muzârî", "فَاعِلَة · İsm-i Fâil").
5. "explanationTr": Öğrencinin o kelimeyi neden tam olarak o şekilde harekelemesi gerektiğini (âmil, i‘râb alâmeti ve sarf kalıbını birleştirerek) 1-2 açık Türkçe cümleyle izah et.
6. "vocalizedText": Tüm metnin noktalama işaretleriyle birlikte eksiksiz tam harekeli hâli.
7. "translationTr": Metnin akıcı ve aslına sadık Türkçe tercümesi.
8. "grammarSummaryTr": Metinde harekeleme açısından dikkat edilmesi gereken 2-3 temel Sarf/Nahiv noktasının kısa Türkçe özeti.`;

      const response = await withTimeout(
        withRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: prompt,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    titleTr: { type: Type.STRING },
                    sourceNoteTr: { type: Type.STRING },
                    vocalizedText: { type: Type.STRING },
                    translationTr: { type: Type.STRING },
                    grammarSummaryTr: { type: Type.STRING },
                    words: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          index: { type: Type.INTEGER },
                          correctVocalized: { type: Type.STRING },
                          alternativeVocalized: { type: Type.STRING },
                          pos: { type: Type.STRING, enum: ['isim', 'fiil', 'harf'] },
                          root: { type: Type.STRING },
                          pattern: { type: Type.STRING },
                          meaningTr: { type: Type.STRING },
                          irabRoleTr: { type: Type.STRING },
                          sarfNoteTr: { type: Type.STRING },
                          explanationTr: { type: Type.STRING },
                        },
                        required: [
                          'index',
                          'correctVocalized',
                          'pos',
                          'meaningTr',
                          'irabRoleTr',
                          'sarfNoteTr',
                          'explanationTr',
                        ],
                      },
                    },
                  },
                  required: [
                    'titleTr',
                    'vocalizedText',
                    'translationTr',
                    'grammarSummaryTr',
                    'words',
                  ],
                },
              },
            }),
          1
        ),
        60000
      );

      const parsed = safeParseJson<{
        titleTr?: string;
        sourceNoteTr?: string;
        vocalizedText?: string;
        translationTr?: string;
        grammarSummaryTr?: string;
        words?: Array<{
          index?: number;
          correctVocalized?: string;
          alternativeVocalized?: string;
          pos?: 'isim' | 'fiil' | 'harf';
          root?: string;
          pattern?: string;
          meaningTr?: string;
          irabRoleTr?: string;
          sarfNoteTr?: string;
          explanationTr?: string;
        }>;
      }>(response.text, {});

      const returnedWords = Array.isArray(parsed.words) ? parsed.words : [];
      const byIndex = new Map<number, (typeof returnedWords)[number]>();
      returnedWords.forEach((w, arrIdx) => {
        const key = typeof w.index === 'number' ? w.index : arrIdx;
        if (!byIndex.has(key)) {
          byIndex.set(key, w);
        }
      });

      const alignedWords = sanitizedTokens.map((tok, idx) => {
        const matched = byIndex.get(idx) || returnedWords[idx];
        const pos =
          matched?.pos === 'fiil' || matched?.pos === 'harf' || matched?.pos === 'isim'
            ? matched.pos
            : 'isim';
        return {
          index: idx,
          bare: tok.bare,
          correctVocalized: String(matched?.correctVocalized || tok.bare).trim(),
          alternativeVocalized: String(matched?.alternativeVocalized || '').trim() || undefined,
          punctuationBefore: tok.punctuationBefore,
          punctuationAfter: tok.punctuationAfter,
          pos,
          root: String(matched?.root || '').trim() || undefined,
          pattern: String(matched?.pattern || '').trim() || undefined,
          meaningTr: String(matched?.meaningTr || '').trim() || 'Anlamı',
          irabRoleTr: String(matched?.irabRoleTr || '').trim() || 'Bağlam içi öge',
          sarfNoteTr: String(matched?.sarfNoteTr || '').trim() || '-',
          explanationTr:
            String(matched?.explanationTr || '').trim() ||
            'Cümledeki konumuna ve sarf kalıbına göre bu harekeyi alır.',
        };
      });

      const rebuiltVocalized = alignedWords
        .map((w) => `${w.punctuationBefore || ''}${w.correctVocalized}${w.punctuationAfter || ''}`)
        .join(' ');

      const document = {
        id: `tashkeel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        titleTr: String(parsed.titleTr || '').trim() || 'Harekeleme Çalışması',
        sourceNoteTr: String(parsed.sourceNoteTr || '').trim() || undefined,
        rawBareText: rawText,
        vocalizedText: String(parsed.vocalizedText || '').trim() || rebuiltVocalized,
        translationTr: String(parsed.translationTr || '').trim() || '',
        grammarSummaryTr: String(parsed.grammarSummaryTr || '').trim() || '',
        words: alignedWords,
        createdAt: Date.now(),
      };

      const responsePayload = { document };
      setCached(cacheKey, responsePayload);
      return res.json({ ...responsePayload, cached: false });
    } catch (err) {
      return sendApiError(res, err);
    }
  });

  if (!isProduction) {
    app.use((req, res, next) => {
      if (
        req.path === '/sw.js' ||
        req.path === '/dev-sw.js' ||
        req.path === '/' ||
        req.path === '/index.html'
      ) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });

    // Start initializing Vite middleware immediately in parallel while Express binds port 3000 right away
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true, hmr: false },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares as unknown as express.RequestHandler;
        return viteMiddleware;
      });

    app.use((req, res, next) => {
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      viteReadyPromise
        .then((mw) => mw(req, res, next))
        .catch((err) => next(err));
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Service-Worker-Allowed', '/');
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/assets/') ||
        /\.(js|mjs|css|map|png|svg|ico|woff2?|webmanifest)$/i.test(req.path)
      ) {
        return res.status(404).end();
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Beyân Arapça Stüdyosu sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  });
}

startServer().catch((err) => {
  console.error('Sunucu başlatılamadı:', err);
  process.exit(1);
});
