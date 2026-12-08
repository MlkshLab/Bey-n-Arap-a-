/**
 * Cache persistant IndexedDB généré par API Optimizer.
 * Clé composite stricte : modèle + prompt normalisé + paramètres + périmètre d'autorisation.
 * Ne réutilise jamais un résultat si le contexte ou les données sources changent.
 */

export interface SmartCacheOptions {
  model: string;
  prompt: string;
  params?: Record<string, unknown>;
  contextScope: string;
  permissionsHash?: string;
  dataVersionHash?: string;
  ttlMs?: number;
}

interface StoredCacheItem<T> {
  key: string;
  value: T;
  expiresAt: number;
  dataVersionHash: string;
}

const DB_NAME = 'app-smart-api-cache';
const STORE_NAME = 'responses';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x12345678;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ code, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getOrFetchCached<T>(
  options: SmartCacheOptions,
  fetcher: () => Promise<T>
): Promise<T> {
  if (typeof indexedDB === 'undefined') {
    return fetcher();
  }

  let key: string;
  try {
    key = await sha256Hex(
      JSON.stringify({
        m: options.model,
        p: options.prompt.trim().replace(/\s+/g, ' '),
        cfg: options.params ?? {},
        scope: options.contextScope,
        perm: options.permissionsHash ?? 'default',
      })
    );
  } catch {
    return fetcher();
  }

  const versionHash = options.dataVersionHash ?? 'v1';
  let db: IDBDatabase | null = null;

  try {
    db = await openCacheDb();
    const cached = await new Promise<StoredCacheItem<T> | undefined>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as StoredCacheItem<T> | undefined);
      req.onerror = () => reject(req.error);
    });

    if (cached && cached.expiresAt > Date.now() && cached.dataVersionHash === versionHash) {
      return cached.value;
    }
  } catch {
    // Fallback gracefully to live fetch if IndexedDB read is unavailable
  }

  const freshValue = await fetcher();

  if (db) {
    const record: StoredCacheItem<T> = {
      key,
      value: freshValue,
      expiresAt: Date.now() + (options.ttlMs ?? 30 * 60 * 1000),
      dataVersionHash: versionHash,
    };

    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Never re-invoke fetcher() if IndexedDB write fails
    }
  }

  return freshValue;
}
