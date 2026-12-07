export interface CacheEntry {
  cacheKey: string;
  thingId: string;
  text: string;
  modelId: string;
  createdAt: number;
  lastAccessedAt: number;
}

const DB_NAME = 'subtext-cache';
const DB_VERSION = 1;
const STORE_NAME = 'distillations';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
        store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCachedEntry(
  cacheKey: string,
  ttlDays = 30,
): Promise<CacheEntry | null> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(cacheKey);
    getReq.onsuccess = () => {
      const entry = getReq.result as CacheEntry | undefined;
      if (!entry) {
        resolve(null);
        return;
      }
      const cutoff = Date.now() - ttlDays * 24 * 60 * 60 * 1000;
      if (entry.createdAt < cutoff) {
        store.delete(cacheKey);
        resolve(null);
        return;
      }
      entry.lastAccessedAt = Date.now();
      store.put(entry);
      resolve(entry);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function putCachedEntry(
  entry: Omit<CacheEntry, 'createdAt' | 'lastAccessedAt'>,
): Promise<void> {
  const db = await openCacheDb();
  const now = Date.now();
  const record: CacheEntry = { ...entry, createdAt: now, lastAccessedAt: now };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function pruneCache(ttlDays = 30, maxEntries = 5000): Promise<number> {
  const db = await openCacheDb();
  const cutoff = Date.now() - ttlDays * 24 * 60 * 60 * 1000;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const allReq = store.getAll();
    allReq.onsuccess = () => {
      const entries = (allReq.result as CacheEntry[]) ?? [];
      let deleted = 0;
      const alive: CacheEntry[] = [];

      for (const e of entries) {
        if (e.createdAt < cutoff) {
          store.delete(e.cacheKey);
          deleted++;
        } else {
          alive.push(e);
        }
      }

      if (alive.length > maxEntries) {
        alive.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
        const overflow = alive.length - maxEntries;
        for (let i = 0; i < overflow; i++) {
          store.delete(alive[i].cacheKey);
          deleted++;
        }
      }
      tx.oncomplete = () => resolve(deleted);
    };
    allReq.onerror = () => reject(allReq.error);
  });
}

export async function clearCache(): Promise<void> {
  const db = await openCacheDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCacheStats(): Promise<{ count: number; approxBytes: number }> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const allReq = tx.objectStore(STORE_NAME).getAll();
    allReq.onsuccess = () => {
      const entries = (allReq.result as CacheEntry[]) ?? [];
      let approxBytes = 0;
      for (const e of entries) {
        approxBytes += (e.cacheKey.length + e.text.length + e.thingId.length + 64) * 2;
      }
      resolve({ count: entries.length, approxBytes });
    };
    allReq.onerror = () => reject(allReq.error);
  });
}
