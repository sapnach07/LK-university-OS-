import { UniversityDatabase } from '../../core/types';

const DB_NAME = 'lk_university_os_db';
const DB_VERSION = 2;
const STORE_STATE = 'kv_state';
const STORE_MEDIA = 'media_blobs';
const STATE_KEY = 'primary_database';
const ROLLBACK_KEY = 'last_good_backup';
const META_KEY = 'storage_meta';
const LS_FALLBACK_KEY = 'lk_university_os_fallback_v1';
const LS_SAFE_MAX_BYTES = 3.5 * 1024 * 1024; // Avoid blowing ~5MB localStorage quota

export interface MediaBlobRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  name: string;
  size: number;
  updatedAt: string;
  sha256?: string;
}

export interface MediaBlobMetadata {
  id: string;
  mimeType: string;
  name: string;
  size: number;
  updatedAt: string;
  sha256?: string;
}

export interface StorageMeta {
  schemaVersion: number;
  lastSavedAt: string;
  mediaCount: number;
  mediaBytes: number;
  dbBytes: number;
}

export interface LoadStorageResult {
  status: 'ok' | 'empty' | 'error';
  db: UniversityDatabase | null;
  backend: 'indexeddb' | 'localstorage' | 'none';
  error?: string;
  migratedFromV1?: boolean;
  missingMediaIds?: string[];
}

export interface SaveStorageResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage' | 'none';
  error?: string;
  errorCode?: 'quota_exceeded' | 'unavailable' | 'write_failed';
  savedAt?: string;
  mediaCount?: number;
  mediaBytes?: number;
}

export interface StorageEstimateInfo {
  usedBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
  backendLabel: string;
  mediaCount: number;
  mediaBytes: number;
  dbBytes: number;
  lastSavedAt: string | null;
}

// Serialized write chain so concurrent mutations never race and overwrite newer state with older state.
let writeChain: Promise<unknown> = Promise.resolve();
let activeWriteCount = 0;

export function hasPendingStorageWrites(): boolean {
  return activeWriteCount > 0;
}

function enqueueSerializedWrite<T>(task: () => Promise<T>): Promise<T> {
  activeWriteCount += 1;
  const run = writeChain.then(task, task);
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run.finally(() => {
    activeWriteCount = Math.max(0, activeWriteCount - 1);
  });
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name || '';
  const code = (err as { code?: number }).code;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible sur cet environnement.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erreur ouverture IndexedDB'));
    req.onblocked = () =>
      reject(new Error('Base IndexedDB verrouillée par un autre onglet. Fermez les autres onglets LK University OS.'));
  });
}

export async function computeBlobSha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const copy = new Uint8Array(buf.byteLength);
  copy.set(new Uint8Array(buf));
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;,]+)/i);
    const mimeType = mimeMatch?.[1] || fallbackMime;
    if (/;base64/i.test(header)) {
      const binary = atob(body);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([decodeURIComponent(body)], { type: mimeType });
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Conversion Blob -> dataUrl invalide'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Lecture du fichier binaire échouée'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Retire systématiquement toutes les données binaires inline (`data:...`) avant
 * la création d'un snapshot Cloudflare D1 : les médias résident exclusivement dans R2.
 */
export function stripInlineMediaForCloudSnapshot(db: UniversityDatabase): UniversityDatabase {
  const { strippedDb } = stripAndCollectMedia(db);
  return strippedDb;
}

function stripAndCollectMedia(db: UniversityDatabase): {
  strippedDb: UniversityDatabase;
  extractedBlobs: MediaBlobRecord[];
  activeMediaIds: Set<string>;
} {
  const extractedBlobs: MediaBlobRecord[] = [];
  const activeMediaIds = new Set<string>();
  const docIdSet = new Set(db.documents.map((d) => d.id));

  const nextDocuments = db.documents.map((doc) => {
    if (doc.dataUrl && doc.dataUrl.startsWith('data:')) {
      activeMediaIds.add(doc.id);
      const blob = dataUrlToBlob(doc.dataUrl, doc.mimeType);
      if (blob) {
        extractedBlobs.push({
          id: doc.id,
          blob,
          mimeType: doc.mimeType || blob.type || 'application/octet-stream',
          name: doc.name,
          size: blob.size || doc.size,
          updatedAt: doc.updatedAt,
        });
        const rest = { ...doc };
        delete rest.dataUrl;
        return rest;
      }
    }
    // Keep track of documents that expect a binary payload in media_blobs
    if (doc.textContent === undefined && doc.size > 0) {
      activeMediaIds.add(doc.id);
    }
    return doc;
  });

  // Also keep media payloads for documents currently in Trash so restoreFromTrash recovers binary content
  const nextTrash = db.trash.map((tr) => {
    if (tr.entityType !== 'document' || !tr.payload || typeof tr.payload !== 'object') {
      return tr;
    }
    const doc = tr.payload as { id?: string; name?: string; mimeType?: string; size?: number; updatedAt?: string; dataUrl?: string; textContent?: string };
    if (doc.id && doc.dataUrl && doc.dataUrl.startsWith('data:')) {
      activeMediaIds.add(doc.id);
      const blob = dataUrlToBlob(doc.dataUrl, doc.mimeType);
      if (blob) {
        extractedBlobs.push({
          id: doc.id,
          blob,
          mimeType: doc.mimeType || blob.type || 'application/octet-stream',
          name: doc.name || tr.label,
          size: blob.size || doc.size || 0,
          updatedAt: doc.updatedAt || tr.deletedAt,
        });
        const rest = { ...doc };
        delete rest.dataUrl;
        return { ...tr, payload: rest };
      }
    } else if (doc.id && doc.textContent === undefined && (doc.size || 0) > 0) {
      activeMediaIds.add(doc.id);
    }
    return tr;
  });

  // Remove duplicate inline dataUrl inside session attachments when linked to an existing document
  const nextSessions = db.sessions.map((sess) => {
    if (!sess.attachments || sess.attachments.length === 0) return sess;
    const nextAttachments = sess.attachments.map((att) => {
      if (att.documentId && docIdSet.has(att.documentId)) {
        if (!att.dataUrl) return att;
        const rest = { ...att };
        delete rest.dataUrl;
        return rest;
      }
      if (!att.documentId && att.dataUrl && att.dataUrl.startsWith('data:')) {
        const key = `att:${att.id}`;
        activeMediaIds.add(key);
        const blob = dataUrlToBlob(att.dataUrl, att.mimeType);
        if (blob) {
          extractedBlobs.push({
            id: key,
            blob,
            mimeType: att.mimeType || blob.type || 'application/octet-stream',
            name: att.name,
            size: blob.size || att.size,
            updatedAt: sess.updatedAt,
          });
          const rest = { ...att };
          delete rest.dataUrl;
          return rest;
        }
      }
      return att;
    });
    return { ...sess, attachments: nextAttachments };
  });

  return {
    strippedDb: {
      ...db,
      documents: nextDocuments,
      sessions: nextSessions,
      trash: nextTrash,
    },
    extractedBlobs,
    activeMediaIds,
  };
}

async function hydrateDbFromMediaStore(
  idb: IDBDatabase,
  rawDb: UniversityDatabase
): Promise<{ db: UniversityDatabase; hadInlineV1Media: boolean; missingMediaIds: string[] }> {
  const mediaRecords = await new Promise<MediaBlobRecord[]>((resolve, reject) => {
    const tx = idb.transaction(STORE_MEDIA, 'readonly');
    const store = tx.objectStore(STORE_MEDIA);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as MediaBlobRecord[]) || []);
    req.onerror = () => reject(req.error);
  });

  const mediaMap = new Map<string, MediaBlobRecord>();
  for (const rec of mediaRecords) {
    mediaMap.set(rec.id, rec);
  }

  let hadInlineV1Media = false;
  const missingMediaIds: string[] = [];

  const documents = await Promise.all(
    (rawDb.documents || []).map(async (doc) => {
      if (doc.dataUrl && doc.dataUrl.startsWith('data:')) {
        hadInlineV1Media = true;
        return doc;
      }
      const rec = mediaMap.get(doc.id);
      if (rec?.blob) {
        const dataUrl = await blobToDataUrl(rec.blob);
        return { ...doc, dataUrl };
      }
      if (doc.textContent === undefined && doc.size > 0 && !doc.dataUrl) {
        missingMediaIds.push(doc.id);
      }
      return doc;
    })
  );

  const trash = await Promise.all(
    (rawDb.trash || []).map(async (tr) => {
      if (tr.entityType !== 'document' || !tr.payload || typeof tr.payload !== 'object') {
        return tr;
      }
      const doc = tr.payload as { id?: string; dataUrl?: string };
      if (doc.dataUrl && doc.dataUrl.startsWith('data:')) {
        hadInlineV1Media = true;
        return tr;
      }
      if (doc.id) {
        const rec = mediaMap.get(doc.id);
        if (rec?.blob) {
          const dataUrl = await blobToDataUrl(rec.blob);
          return { ...tr, payload: { ...doc, dataUrl } };
        }
      }
      return tr;
    })
  );

  const sessions = await Promise.all(
    (rawDb.sessions || []).map(async (sess) => {
      if (!sess.attachments || sess.attachments.length === 0) return sess;
      const attachments = await Promise.all(
        sess.attachments.map(async (att) => {
          if (att.dataUrl && att.dataUrl.startsWith('data:')) {
            hadInlineV1Media = true;
            return att;
          }
          if (!att.documentId) {
            const rec = mediaMap.get(`att:${att.id}`);
            if (rec?.blob) {
              const dataUrl = await blobToDataUrl(rec.blob);
              return { ...att, dataUrl };
            }
          }
          return att;
        })
      );
      return { ...sess, attachments };
    })
  );

  return {
    db: { ...rawDb, documents, sessions, trash },
    hadInlineV1Media,
    missingMediaIds,
  };
}

export async function loadDatabaseFromStorage(): Promise<LoadStorageResult> {
  let idbError: string | undefined;
  let idbOpenOk = false;

  try {
    const idb = await openDatabase();
    idbOpenOk = true;
    try {
      const rawDb = await new Promise<UniversityDatabase | null>((resolve, reject) => {
        const tx = idb.transaction(STORE_STATE, 'readonly');
        const store = tx.objectStore(STORE_STATE);
        const getReq = store.get(STATE_KEY);
        getReq.onsuccess = () => resolve((getReq.result as UniversityDatabase) || null);
        getReq.onerror = () => reject(getReq.error);
      });

      if (rawDb) {
        const { db: hydrated, hadInlineV1Media, missingMediaIds } = await hydrateDbFromMediaStore(idb, rawDb);
        idb.close();

        let migratedFromV1 = false;
        if (hadInlineV1Media) {
          const saveRes = await saveDatabaseToStorage(hydrated);
          migratedFromV1 = saveRes.ok && saveRes.backend === 'indexeddb';
        }

        return {
          status: 'ok',
          db: hydrated,
          backend: 'indexeddb',
          migratedFromV1,
          missingMediaIds,
        };
      }
      idb.close();
    } catch (err) {
      idb.close();
      idbError = err instanceof Error ? err.message : 'Erreur lecture IndexedDB';
    }
  } catch (err) {
    idbError = err instanceof Error ? err.message : 'Erreur ouverture IndexedDB';
  }

  // Fallback recovery from localStorage if available
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UniversityDatabase;
        return {
          status: 'ok',
          db: parsed,
          backend: 'localstorage',
          error: idbError,
        };
      }
    }
  } catch (err) {
    if (!idbError) {
      idbError = err instanceof Error ? err.message : 'Erreur lecture localStorage';
    }
  }

  // Crucial safety rule: NEVER report 'empty' if IndexedDB actually failed to open or read!
  if (!idbOpenOk || idbError) {
    return {
      status: 'error',
      db: null,
      backend: 'none',
      error: idbError || 'Impossible d’accéder au stockage local.',
    };
  }

  return { status: 'empty', db: null, backend: 'none' };
}

export function saveDatabaseToStorage(
  data: UniversityDatabase,
  options?: { pruneOrphanMedia?: boolean }
): Promise<SaveStorageResult> {
  return enqueueSerializedWrite(async () => {
    const now = new Date().toISOString();
    const { strippedDb, extractedBlobs, activeMediaIds } = stripAndCollectMedia(data);

    try {
      const idb = await openDatabase();
      try {
        const serializedMeta = JSON.stringify(strippedDb);
        const dbBytes = new Blob([serializedMeta]).size;

        const { mediaCount, mediaBytes } = await new Promise<{ mediaCount: number; mediaBytes: number }>(
          (resolve, reject) => {
            const tx = idb.transaction([STORE_STATE, STORE_MEDIA], 'readwrite');
            const stateStore = tx.objectStore(STORE_STATE);
            const mediaStore = tx.objectStore(STORE_MEDIA);

            tx.onerror = () => reject(tx.error || new Error('Transaction IndexedDB échouée'));
            tx.onabort = () => reject(tx.error || new Error('Transaction IndexedDB annulée'));

            // Write new/updated binary blobs first
            for (const rec of extractedBlobs) {
              mediaStore.put(rec);
            }

            const finalizeMeta = () => {
              const allMediaReq = mediaStore.getAll();
              allMediaReq.onsuccess = () => {
                const list = (allMediaReq.result as MediaBlobRecord[]) || [];
                const totalMediaBytes = list.reduce((sum, r) => sum + (r.size || r.blob?.size || 0), 0);
                const meta: StorageMeta = {
                  schemaVersion: DB_VERSION,
                  lastSavedAt: now,
                  mediaCount: list.length,
                  mediaBytes: totalMediaBytes,
                  dbBytes,
                };
                stateStore.put(meta, META_KEY);
                tx.oncomplete = () => resolve({ mediaCount: list.length, mediaBytes: totalMediaBytes });
              };
            };

            // Write stripped state document (lightweight, fast, no duplicated base64)
            stateStore.put(strippedDb, STATE_KEY);

            // Optionally prune orphaned media blobs (e.g. after trash purge or explicit reset),
            // then compute storage_meta AFTER deletes are queued so counts are exact.
            if (options?.pruneOrphanMedia) {
              const keysReq = mediaStore.getAllKeys();
              keysReq.onsuccess = () => {
                for (const key of keysReq.result) {
                  const keyStr = String(key);
                  if (!activeMediaIds.has(keyStr)) {
                    mediaStore.delete(key);
                  }
                }
                finalizeMeta();
              };
            } else {
              finalizeMeta();
            }
          }
        );

        idb.close();

        // Clean stale fallback copy if IndexedDB succeeded
        if (typeof localStorage !== 'undefined' && localStorage.getItem(LS_FALLBACK_KEY)) {
          try {
            localStorage.removeItem(LS_FALLBACK_KEY);
          } catch {
            // Ignore cleanup failure
          }
        }

        return {
          ok: true,
          backend: 'indexeddb',
          savedAt: now,
          mediaCount,
          mediaBytes,
        };
      } catch (err) {
        idb.close();
        if (isQuotaError(err)) {
          return {
            ok: false,
            backend: 'indexeddb',
            errorCode: 'quota_exceeded',
            error:
              'Espace de stockage saturé (QuotaExceededError). Supprimez des fichiers lourds ou exportez une sauvegarde JSON avant de continuer.',
          };
        }
        return {
          ok: false,
          backend: 'indexeddb',
          errorCode: 'write_failed',
          error: `Échec d’écriture IndexedDB : ${err instanceof Error ? err.message : 'Erreur inconnue'}`,
        };
      }
    } catch (openErr) {
      // Only fall back to localStorage when IndexedDB is truly unavailable AND payload fits safely
      try {
        if (typeof localStorage !== 'undefined') {
          const serialized = JSON.stringify(data);
          const byteLen = new Blob([serialized]).size;
          if (byteLen > LS_SAFE_MAX_BYTES) {
            return {
              ok: false,
              backend: 'none',
              errorCode: 'quota_exceeded',
              error: `IndexedDB indisponible et données trop volumineuses (${(byteLen / (1024 * 1024)).toFixed(2)} Mo) pour le secours localStorage (~5 Mo).`,
            };
          }
          localStorage.setItem(LS_FALLBACK_KEY, serialized);
          return {
            ok: true,
            backend: 'localstorage',
            savedAt: now,
          };
        }
      } catch (lsErr) {
        return {
          ok: false,
          backend: 'none',
          errorCode: isQuotaError(lsErr) ? 'quota_exceeded' : 'unavailable',
          error: `Stockage local inaccessible : ${lsErr instanceof Error ? lsErr.message : 'Erreur'}`,
        };
      }

      return {
        ok: false,
        backend: 'none',
        errorCode: 'unavailable',
        error: openErr instanceof Error ? openErr.message : 'Stockage local indisponible.',
      };
    }
  });
}

export async function saveRollbackSnapshot(db: UniversityDatabase): Promise<boolean> {
  try {
    const idb = await openDatabase();
    const { strippedDb } = stripAndCollectMedia(db);
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_STATE, 'readwrite');
      tx.objectStore(STORE_STATE).put(strippedDb, ROLLBACK_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    idb.close();
    return true;
  } catch {
    return false;
  }
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return { supported: true, persisted: true };
    }
    if (typeof navigator.storage.persist === 'function') {
      const granted = await navigator.storage.persist();
      return { supported: true, persisted: granted };
    }
    return { supported: false, persisted: false };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function estimateStorageUsage(): Promise<StorageEstimateInfo> {
  const hasIdb = typeof indexedDB !== 'undefined';
  let usedBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persisted: boolean | null = null;
  let mediaCount = 0;
  let mediaBytes = 0;
  let dbBytes = 0;
  let lastSavedAt: string | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        usedBytes = est.usage ?? null;
        quotaBytes = est.quota ?? null;
      }
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore estimation errors
    }
  }

  if (hasIdb) {
    try {
      const idb = await openDatabase();
      const meta = await new Promise<StorageMeta | null>((resolve) => {
        const tx = idb.transaction(STORE_STATE, 'readonly');
        const req = tx.objectStore(STORE_STATE).get(META_KEY);
        req.onsuccess = () => resolve((req.result as StorageMeta) || null);
        req.onerror = () => resolve(null);
      });
      if (meta) {
        mediaCount = meta.mediaCount;
        mediaBytes = meta.mediaBytes;
        dbBytes = meta.dbBytes;
        lastSavedAt = meta.lastSavedAt;
      }
      idb.close();
    } catch {
      // Ignore meta read failure
    }
  }

  const backendLabel = hasIdb
    ? persisted
      ? 'Persistant confirmé'
      : 'Blobs binaires'
    : 'Secours local';

  return {
    usedBytes,
    quotaBytes,
    persisted,
    backendLabel,
    mediaCount,
    mediaBytes,
    dbBytes,
    lastSavedAt,
  };
}

export async function clearLocalStorageDatabase(): Promise<void> {
  await enqueueSerializedWrite(async () => {
    try {
      const idb = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction([STORE_STATE, STORE_MEDIA], 'readwrite');
        tx.objectStore(STORE_STATE).delete(STATE_KEY);
        tx.objectStore(STORE_STATE).delete(META_KEY);
        tx.objectStore(STORE_MEDIA).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      idb.close();
    } catch {
      // Ignore
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_FALLBACK_KEY);
    }
  });
}

export async function listAllMediaBlobsMetadata(): Promise<MediaBlobMetadata[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const idb = await openDatabase();
    const list = await new Promise<MediaBlobRecord[]>((resolve, reject) => {
      const tx = idb.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).getAll();
      req.onsuccess = () => resolve((req.result as MediaBlobRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    return list.map((rec) => ({
      id: rec.id,
      mimeType: rec.mimeType,
      name: rec.name,
      size: rec.size || rec.blob?.size || 0,
      updatedAt: rec.updatedAt,
      sha256: rec.sha256,
    }));
  } catch {
    return [];
  }
}

export async function readMediaBlobById(id: string): Promise<MediaBlobRecord | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const idb = await openDatabase();
    const rec = await new Promise<MediaBlobRecord | null>((resolve, reject) => {
      const tx = idb.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(id);
      req.onsuccess = () => resolve((req.result as MediaBlobRecord) || null);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    return rec;
  } catch {
    return null;
  }
}

export async function writeMediaBlobRecord(record: MediaBlobRecord): Promise<boolean> {
  return enqueueSerializedWrite(async () => {
    try {
      const idb = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction([STORE_STATE, STORE_MEDIA], 'readwrite');
        const mediaStore = tx.objectStore(STORE_MEDIA);
        const stateStore = tx.objectStore(STORE_STATE);
        mediaStore.put(record);
        const allReq = mediaStore.getAll();
        allReq.onsuccess = () => {
          const all = (allReq.result as MediaBlobRecord[]) || [];
          const totalBytes = all.reduce((sum, r) => sum + (r.size || r.blob?.size || 0), 0);
          const metaReq = stateStore.get(META_KEY);
          metaReq.onsuccess = () => {
            const prev = (metaReq.result as StorageMeta | undefined) || {
              schemaVersion: DB_VERSION,
              lastSavedAt: new Date().toISOString(),
              mediaCount: 0,
              mediaBytes: 0,
              dbBytes: 0,
            };
            stateStore.put(
              {
                ...prev,
                lastSavedAt: new Date().toISOString(),
                mediaCount: all.length,
                mediaBytes: totalBytes,
              } satisfies StorageMeta,
              META_KEY
            );
          };
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      idb.close();
      return true;
    } catch {
      return false;
    }
  });
}

export async function deleteMediaBlobById(id: string): Promise<boolean> {
  return enqueueSerializedWrite(async () => {
    try {
      const idb = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction([STORE_STATE, STORE_MEDIA], 'readwrite');
        const mediaStore = tx.objectStore(STORE_MEDIA);
        const stateStore = tx.objectStore(STORE_STATE);
        mediaStore.delete(id);
        const allReq = mediaStore.getAll();
        allReq.onsuccess = () => {
          const all = (allReq.result as MediaBlobRecord[]) || [];
          const totalBytes = all.reduce((sum, r) => sum + (r.size || r.blob?.size || 0), 0);
          const metaReq = stateStore.get(META_KEY);
          metaReq.onsuccess = () => {
            const prev = metaReq.result as StorageMeta | undefined;
            if (prev) {
              stateStore.put(
                {
                  ...prev,
                  lastSavedAt: new Date().toISOString(),
                  mediaCount: all.length,
                  mediaBytes: totalBytes,
                } satisfies StorageMeta,
                META_KEY
              );
            }
          };
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      idb.close();
      return true;
    } catch {
      return false;
    }
  });
}
