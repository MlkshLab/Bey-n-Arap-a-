import { getCachedAudio, setCachedAudio } from './cacheDb';

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let sequenceCancelled = false;

// Pre-warm browser voices on load so mobile Chrome / Safari populate Arabic voices
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      window.speechSynthesis.getVoices();
    });
  } catch {
    // Ignore
  }
}

export function stopSpeech(): void {
  sequenceCancelled = true;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
}

function findArabicVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  const normalizeLang = (l: string) => (l || '').toLowerCase().replace('_', '-');
  return (
    voices.find((v) => normalizeLang(v.lang) === 'ar-sa') ||
    voices.find((v) => normalizeLang(v.lang) === 'ar-001') ||
    voices.find((v) => normalizeLang(v.lang).startsWith('ar')) ||
    voices.find((v) => v.name.toLowerCase().includes('arabic') || v.name.includes('العربية')) ||
    null
  );
}

function speakViaBrowser(text: string, rate: number, allowDefaultLangFallback = true): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      reject(new Error('Tarayıcı seslendirme özelliği desteklenmiyor.'));
      return;
    }

    const voice = findArabicVoice();
    if (!voice && !allowDefaultLangFallback) {
      reject(new Error('Cihazda Arapça ses paketi bulunamadı.'));
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang || 'ar-SA';
      } else {
        // Mobile Chrome / Android WebView often speaks Arabic cleanly via OS TTS when lang='ar-SA' even if getVoices() is empty
        utterance.lang = 'ar-SA';
      }
      utterance.rate = rate;
      utterance.pitch = 1.0;

      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve();
      };

      // Safety timeout in case mobile speechSynthesis never fires onend
      const timeoutMs = Math.max(4000, Math.min(25000, text.length * 180));
      const timer = setTimeout(() => finish(), timeoutMs);

      utterance.onend = () => {
        clearTimeout(timer);
        finish();
      };
      utterance.onerror = (ev) => {
        clearTimeout(timer);
        if (ev.error === 'canceled' || ev.error === 'interrupted') {
          finish();
          return;
        }
        finish(new Error('Tarayıcı seslendirme hatası.'));
      };

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Tarayıcı seslendirme hatası.'));
    }
  });
}

function base64ToWavObjectUrl(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

async function speakViaStudioTTS(text: string, rate: number): Promise<void> {
  const cleanText = text.trim();
  const cacheKey = `tts:${cleanText}`;
  let base64 = await getCachedAudio(cacheKey);

  if (!base64) {
    const res = await fetch('/api/tts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ text: cleanText }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Stüdyo ses servisine şu an ulaşılamıyor.');
    }

    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      throw new Error(data?.error || 'Stüdyo seslendirme servisi yanıt vermedi.');
    }

    base64 = data.audioBase64;
    if (base64) {
      await setCachedAudio(cacheKey, base64);
    }
  }

  if (!base64) throw new Error('Ses verisi alınamadı.');

  return new Promise((resolve, reject) => {
    let audioUrl: string;
    try {
      audioUrl = base64ToWavObjectUrl(base64);
      activeObjectUrl = audioUrl;
    } catch {
      audioUrl = `data:audio/wav;base64,${base64}`;
    }

    const audio = new Audio(audioUrl);
    audio.playbackRate = rate;
    activeAudio = audio;

    const cleanup = () => {
      if (activeAudio === audio) activeAudio = null;
      if (activeObjectUrl && activeObjectUrl === audioUrl) {
        URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = null;
      }
    };

    audio.onended = () => {
      cleanup();
      resolve();
    };
    audio.onerror = () => {
      cleanup();
      reject(new Error('Ses dosyası oynatılamadı.'));
    };
    audio.play().catch((err) => {
      cleanup();
      reject(err);
    });
  });
}

export async function speakArabic(
  text: string,
  options: { speed: 'normal' | 'slow'; mode: 'auto' | 'studio' | 'browser' }
): Promise<void> {
  stopSpeech();
  sequenceCancelled = false;
  const rate = options.speed === 'slow' ? 0.68 : 1.0;

  if (options.mode === 'studio') {
    try {
      await speakViaStudioTTS(text, rate);
      return;
    } catch (studioErr) {
      // Fallback to browser TTS if Studio TTS is unreachable
      try {
        await speakViaBrowser(text, rate, true);
        return;
      } catch {
        throw studioErr;
      }
    }
  }

  if (options.mode === 'browser') {
    try {
      await speakViaBrowser(text, rate, true);
      return;
    } catch (browserErr) {
      try {
        await speakViaStudioTTS(text, rate);
        return;
      } catch {
        throw browserErr;
      }
    }
  }

  // Auto mode:
  // 1. If device has an explicit Arabic voice, try instant browser TTS first
  const hasArabicVoice = !!findArabicVoice();
  if (hasArabicVoice) {
    try {
      await speakViaBrowser(text, rate, false);
      return;
    } catch {
      // Continue to Studio TTS
    }
  }

  // 2. Try high-fidelity Gemini Studio TTS (/api/tts)
  try {
    await speakViaStudioTTS(text, rate);
    return;
  } catch (studioErr) {
    // 3. Fallback to OS/Browser SpeechSynthesis with lang='ar-SA' (works on Android/iOS even when getVoices() is empty)
    try {
      await speakViaBrowser(text, rate, true);
      return;
    } catch {
      throw studioErr;
    }
  }
}

export async function speakArabicSequence(
  texts: string[],
  options: { speed: 'normal' | 'slow'; mode: 'auto' | 'studio' | 'browser'; onStep?: (idx: number) => void }
): Promise<void> {
  stopSpeech();
  sequenceCancelled = false;
  for (let i = 0; i < texts.length; i++) {
    if (sequenceCancelled) break;
    options.onStep?.(i);
    const rate = options.speed === 'slow' ? 0.68 : 1.0;
    try {
      if (options.mode === 'studio') {
        await speakViaStudioTTS(texts[i], rate);
      } else if (options.mode === 'browser' || findArabicVoice()) {
        await speakViaBrowser(texts[i], rate, true);
      } else {
        await speakViaStudioTTS(texts[i], rate);
      }
    } catch {
      try {
        await speakViaBrowser(texts[i], rate, true);
      } catch {
        break;
      }
    }
    if (sequenceCancelled) break;
    await new Promise((r) => setTimeout(r, 320));
  }
  options.onStep?.(-1);
}
