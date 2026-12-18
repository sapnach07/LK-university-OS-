import { UniversityDatabase } from '../../core/types';

const DB_NAME = 'lk_university_os_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv_state';
const STATE_KEY = 'primary_database';
const LS_FALLBACK_KEY = 'lk_university_os_fallback_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erreur ouverture IndexedDB'));
  });
}

export async function loadDatabaseFromStorage(): Promise<{
  db: UniversityDatabase | null;
  backend: 'indexeddb' | 'localstorage' | 'none';
}> {
  try {
    const idb = await openDatabase();
    const result = await new Promise<UniversityDatabase | null>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(STATE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as UniversityDatabase) || null);
      getReq.onerror = () => reject(getReq.error);
    });
    idb.close();
    if (result) {
      return { db: result, backend: 'indexeddb' };
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        return { db: JSON.parse(raw) as UniversityDatabase, backend: 'localstorage' };
      }
    }
  } catch {
    // Ignore parse error
  }

  return { db: null, backend: 'none' };
}

export async function saveDatabaseToStorage(data: UniversityDatabase): Promise<'indexeddb' | 'localstorage'> {
  try {
    const idb = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(data, STATE_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
    idb.close();
    return 'indexeddb';
  } catch {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
    }
    return 'localstorage';
  }
}

export async function estimateStorageUsage(): Promise<{
  usedBytes: number | null;
  quotaBytes: number | null;
  backendLabel: string;
}> {
  const hasIdb = typeof indexedDB !== 'undefined';
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usedBytes: est.usage ?? null,
        quotaBytes: est.quota ?? null,
        backendLabel: hasIdb ? 'IndexedDB (Persistant)' : 'Stockage local',
      };
    } catch {
      // Ignore
    }
  }
  return {
    usedBytes: null,
    quotaBytes: null,
    backendLabel: hasIdb ? 'IndexedDB' : 'LocalStorage',
  };
}

export async function clearLocalStorageDatabase(): Promise<void> {
  try {
    const idb = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    idb.close();
  } catch {
    // Ignore
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LS_FALLBACK_KEY);
  }
}
