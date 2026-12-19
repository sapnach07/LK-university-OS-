import { computeChecksum, computeSha256Hex, generateUid, nowIso } from '../../lk-core';
import { deduplicateBackupDatabase } from '../../core/backup';
import { SyncHistoryItem, SyncQueueItem, UniversityDatabase } from '../../core/types';
import {
  blobToDataUrl,
  dataUrlToBlob,
  deleteMediaBlobById,
  readMediaBlobById,
  stripInlineMediaForCloudSnapshot,
  writeMediaBlobRecord,
} from '../storage/indexedDbAdapter';
import {
  buildCloudHeaders,
  CloudRemoteDocumentMeta,
  deleteMediaFileFromR2,
  downloadMediaFileFromR2,
  FetchLike,
  fetchWithTimeout,
  normalizeWorkerUrl,
  sha256HexBuffer,
  uploadMediaFileToR2,
} from './cloudClient';

const SYNC_TIMEOUT_MS = 25_000;
const D1_SAFE_SNAPSHOT_BYTES = 1.5 * 1024 * 1024; // Garde-fou sous les limites D1

export interface BinaryMediaStoreAdapter {
  readBlob: (id: string) => Promise<{
    id: string;
    bytes: ArrayBuffer;
    mimeType: string;
    name: string;
    updatedAt: string;
    sha256?: string;
  } | null>;
  writeBlob: (record: {
    id: string;
    bytes: ArrayBuffer;
    mimeType: string;
    name: string;
    updatedAt: string;
    sha256: string;
  }) => Promise<boolean>;
  deleteBlob: (id: string) => Promise<boolean>;
}

const defaultIndexedDbMediaStore: BinaryMediaStoreAdapter = {
  async readBlob(id) {
    const rec = await readMediaBlobById(id);
    if (!rec?.blob) return null;
    const bytes = await rec.blob.arrayBuffer();
    return {
      id: rec.id,
      bytes,
      mimeType: rec.mimeType || rec.blob.type || 'application/octet-stream',
      name: rec.name,
      updatedAt: rec.updatedAt,
      sha256: rec.sha256,
    };
  },
  async writeBlob(record) {
    const blob = new Blob([record.bytes], { type: record.mimeType || 'application/octet-stream' });
    return writeMediaBlobRecord({
      id: record.id,
      blob,
      mimeType: record.mimeType || 'application/octet-stream',
      name: record.name,
      size: record.bytes.byteLength,
      updatedAt: record.updatedAt,
      sha256: record.sha256,
    });
  },
  async deleteBlob(id) {
    return deleteMediaBlobById(id);
  },
};

export function enqueueSyncOperation(
  queue: SyncQueueItem[],
  entityType: string,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload: unknown
): SyncQueueItem[] {
  const filtered = queue.filter(
    (item) => !(item.entityType === entityType && item.entityId === entityId && item.status === 'pending')
  );
  const entry: SyncQueueItem = {
    id: generateUid('sync'),
    entityType,
    entityId,
    operation,
    payload,
    createdAt: nowIso(),
    attempts: 0,
    status: 'pending',
  };
  return [...filtered, entry];
}

export function resolveSyncConflict<T extends { updatedAt: string }>(
  localItem: T,
  remoteItem: T,
  strategy: 'prefer_local' | 'prefer_remote' | 'ask'
): { winner: 'local' | 'remote' | 'conflict'; resolved: T } {
  if (strategy === 'prefer_local') return { winner: 'local', resolved: localItem };
  if (strategy === 'prefer_remote') return { winner: 'remote', resolved: remoteItem };
  if (localItem.updatedAt === remoteItem.updatedAt) return { winner: 'local', resolved: localItem };
  return { winner: 'conflict', resolved: localItem };
}

/**
 * Regroupe intelligemment les rafales de modifications (ex. saisie de notes) avec
 * un délai de debounce + un plafond maxWait afin d'éviter une requête Worker par frappe.
 */
export function createDebouncedBatchScheduler(
  callback: () => void,
  debounceMs = 4_000,
  maxWaitMs = 15_000
): { schedule: () => void; cancel: () => void; flush: () => void } {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let maxTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
  };

  const fire = () => {
    clearTimers();
    callback();
  };

  return {
    schedule() {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(fire, debounceMs);
      if (!maxTimer) {
        maxTimer = setTimeout(fire, maxWaitMs);
      }
    },
    cancel: clearTimers,
    flush: fire,
  };
}

/**
 * Fusionne la file après une synchronisation asynchrone afin de ne JAMAIS perdre
 * les opérations créées pendant l'envoi ni celles d'un fichier en échec partiel.
 */
export function mergeQueueAfterSync(
  latestQueue: SyncQueueItem[],
  sentOperationIds: Set<string>,
  result: SyncExecutionResult
): SyncQueueItem[] {
  if (result.status === 'synced') {
    const failedById = new Map(
      (result.failedFileOperations || []).map((f) => [f.id, f])
    );
    return latestQueue
      .filter((item) => !sentOperationIds.has(item.id) || failedById.has(item.id))
      .map((item) => {
        const failed = failedById.get(item.id);
        if (!failed) return item;
        return {
          ...item,
          attempts: item.attempts + 1,
          lastError: failed.lastError,
        };
      });
  }
  if (result.status === 'conflict') {
    const conflictIds = new Set(
      result.updatedQueue.filter((q) => q.status === 'conflict').map((q) => q.id)
    );
    return latestQueue.map((item) =>
      conflictIds.has(item.id) ? { ...item, status: 'conflict' } : item
    );
  }
  if (result.status === 'error') {
    const errorById = new Map(result.updatedQueue.map((q) => [q.id, q]));
    return latestQueue.map((item) => {
      const updated = errorById.get(item.id);
      if (!updated) return item;
      return {
        ...item,
        attempts: updated.attempts,
        lastError: updated.lastError,
      };
    });
  }
  return latestQueue;
}

export function isDatabaseContentEmpty(db: UniversityDatabase): boolean {
  return (
    db.institutions.length === 0 &&
    db.faculties.length === 0 &&
    db.programs.length === 0 &&
    db.years.length === 0 &&
    db.subjects.length === 0 &&
    db.professors.length === 0 &&
    db.sessions.length === 0 &&
    db.activities.length === 0 &&
    db.grades.length === 0 &&
    db.documents.length === 0 &&
    db.projects.length === 0 &&
    db.presentations.length === 0 &&
    db.questions.length === 0 &&
    db.journal.length === 0
  );
}

async function verifyRemoteSnapshotChecksum(
  payloadJson: string,
  expectedChecksum?: string
): Promise<boolean> {
  if (!expectedChecksum) return false;
  if (expectedChecksum.length > 16) {
    const sha = await computeSha256Hex(payloadJson);
    return sha === expectedChecksum.toLowerCase();
  }
  return computeChecksum(payloadJson) === expectedChecksum;
}

export interface SyncExecutionResult {
  status: 'synced' | 'unconfigured' | 'unauthenticated' | 'offline' | 'error' | 'conflict';
  message: string;
  updatedQueue: SyncQueueItem[];
  sentOperationIds: string[];
  failedFileOperations?: Array<{ id: string; entityId: string; lastError: string }>;
  historyEntry: SyncHistoryItem;
  pulledDatabase?: UniversityDatabase;
  syncedAt?: string;
  syncedVersion?: number;
  syncedSnapshotChecksum?: string;
  syncedFileHashes?: Record<string, string>;
  syncedFilesCount?: number;
  filesUploaded?: number;
  filesDownloaded?: number;
  filesDeleted?: number;
  filesSkipped?: number;
  bytesTransferred?: number;
  conflictRemoteVersion?: number;
  conflictRemoteUpdatedAt?: string;
  requiresReauth?: boolean;
}

async function readLocalBinaryBytes(
  doc: UniversityDatabase['documents'][number],
  mediaStore: BinaryMediaStoreAdapter
): Promise<{ bytes: ArrayBuffer; mimeType: string; sha256?: string } | null> {
  const rec = await mediaStore.readBlob(doc.id);
  if (rec) {
    return { bytes: rec.bytes, mimeType: rec.mimeType || doc.mimeType, sha256: rec.sha256 };
  }
  if (doc.dataUrl && doc.dataUrl.startsWith('data:')) {
    const blob = dataUrlToBlob(doc.dataUrl, doc.mimeType);
    if (blob) {
      const bytes = await blob.arrayBuffer();
      return { bytes, mimeType: doc.mimeType || blob.type || 'application/octet-stream' };
    }
  }
  return null;
}

function arrayBufferToDataUrlFallback(bytes: ArrayBuffer, mimeType: string): string {
  const bytesArr = new Uint8Array(bytes);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytesArr.length; i += chunkSize) {
    const chunk = bytesArr.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

async function bytesToDataUrlSafe(bytes: ArrayBuffer, mimeType: string): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    try {
      return await blobToDataUrl(new Blob([bytes], { type: mimeType }));
    } catch {
      // Fallback base64
    }
  }
  return arrayBufferToDataUrlFallback(bytes, mimeType);
}

export async function runCloudflareSync(params: {
  db: UniversityDatabase;
  bearerToken?: string;
  deviceLabel?: string;
  platform?: string;
  fetchImpl?: FetchLike;
  mediaStore?: BinaryMediaStoreAdapter;
  retryBaseDelayMs?: number;
}): Promise<SyncExecutionResult> {
  const {
    db,
    bearerToken,
    deviceLabel = 'LK University OS',
    platform = 'web',
    fetchImpl,
    mediaStore = defaultIndexedDbMediaStore,
    retryBaseDelayMs = 350,
  } = params;

  const workerUrl = normalizeWorkerUrl(db.settings.sync.workerUrl || '');
  const namespace = db.settings.sync.namespace.trim() || 'default';
  const timestamp = nowIso();
  const pendingOps = db.syncQueue.filter((q) => q.status !== 'synced');
  const sentOperationIds = pendingOps.map((q) => q.id);

  if (!workerUrl) {
    return {
      status: 'unconfigured',
      message: 'Cloudflare Worker non configuré. Toutes les modifications restent enregistrées localement.',
      updatedQueue: db.syncQueue,
      sentOperationIds: [],
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: 'echec',
        itemsProcessed: 0,
        message: 'Endpoint Worker non configuré',
      },
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      message: 'Appareil hors ligne. La file de synchronisation reprendra automatiquement au retour d’Internet.',
      updatedQueue: db.syncQueue,
      sentOperationIds: [],
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: 'hors_ligne',
        itemsProcessed: 0,
        message: `${pendingOps.length} opération(s) en attente hors ligne`,
      },
    };
  }

  if (!bearerToken) {
    return {
      status: 'unauthenticated',
      message: 'Connexion requise au compte Cloudflare pour synchroniser vos données.',
      updatedQueue: db.syncQueue,
      sentOperationIds: [],
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: 'echec',
        itemsProcessed: 0,
        message: 'Session cloud absente (connexion requise)',
      },
    };
  }

  const headers = buildCloudHeaders({
    bearerToken,
    deviceId: db.settings.sync.deviceId,
    deviceLabel,
    platform,
    extra: { 'Content-Type': 'application/json' },
  });

  try {
    // -------------------------------------------------------------------------
    // ÉTAPE 1 : Pull du snapshot structuré D1 + liste des métadonnées R2
    // -------------------------------------------------------------------------
    const pullRes = await fetchWithTimeout(
      `${workerUrl}/sync/pull?namespace=${encodeURIComponent(namespace)}`,
      { method: 'GET', headers },
      SYNC_TIMEOUT_MS,
      fetchImpl
    );

    if (pullRes.status === 401) {
      return {
        status: 'unauthenticated',
        requiresReauth: true,
        message: 'Session Cloudflare expirée ou révoquée. Veuillez vous reconnecter.',
        updatedQueue: db.syncQueue,
        sentOperationIds: [],
        historyEntry: {
          id: generateUid('sh'),
          timestamp,
          direction: 'pull',
          status: 'echec',
          itemsProcessed: 0,
          message: 'Session expirée (HTTP 401)',
        },
      };
    }

    if (!pullRes.ok) {
      const errJson = (await pullRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errJson?.error || `HTTP ${pullRes.status} lors de la vérification distante`);
    }

    const pullData = (await pullRes.json()) as {
      ok: boolean;
      snapshot?: {
        version?: number;
        updated_at: string;
        device_id: string;
        checksum?: string;
        payload_json: string;
      } | null;
      documentsMeta?: CloudRemoteDocumentMeta[];
    };

    const remote = pullData.snapshot ?? null;
    const remoteMetaList = Array.isArray(pullData.documentsMeta) ? pullData.documentsMeta : [];
    const remoteMetaById = new Map(remoteMetaList.map((m) => [m.id, m]));

    const localVersion = db.settings.sync.lastSyncedVersion;
    const hasPendingLocalChanges = pendingOps.length > 0;
    const remoteFromOtherDevice = Boolean(remote && remote.device_id !== db.settings.sync.deviceId);
    const remoteAhead = Boolean(
      remote &&
        ((typeof remote.version === 'number' &&
          typeof localVersion === 'number' &&
          remote.version > localVersion) ||
          (db.settings.sync.lastSyncedAt && remote.updated_at > db.settings.sync.lastSyncedAt) ||
          (!db.settings.sync.lastSyncedAt && remoteFromOtherDevice))
    );

    const applyRemotePull = async (label: string): Promise<SyncExecutionResult> => {
      if (!remote) {
        throw new Error('Snapshot distant absent.');
      }
      const checksumOk = await verifyRemoteSnapshotChecksum(remote.payload_json, remote.checksum);
      if (!checksumOk) {
        throw new Error(
          'Intégrité du snapshot distant invalide (somme de contrôle SHA-256 non vérifiée). Aucune donnée locale écrasée.'
        );
      }

      const remoteDb = JSON.parse(remote.payload_json) as UniversityDatabase;
      const nextHashes: Record<string, string> = { ...(db.settings.sync.syncedFileHashes || {}) };
      let filesDownloaded = 0;
      let bytesTransferred = 0;
      const downloadErrors: string[] = [];

      // Téléchargement R2 différentiel des fichiers binaires actifs (avec vérification SHA-256)
      const hydratedDocs = await Promise.all(
        (remoteDb.documents || []).map(async (doc) => {
          const rMeta = remoteMetaById.get(doc.id);
          if (!rMeta || rMeta.status !== 'active') {
            return doc;
          }

          // Vérifie si le binaire local existe déjà avec la même empreinte SHA-256
          const existingLocal = await mediaStore.readBlob(doc.id);
          const localSha = existingLocal
            ? existingLocal.sha256 || (await sha256HexBuffer(existingLocal.bytes))
            : null;

          if (localSha && localSha.toLowerCase() === rMeta.sha256.toLowerCase()) {
            nextHashes[doc.id] = rMeta.sha256;
            const dataUrl = existingLocal
              ? await bytesToDataUrlSafe(existingLocal.bytes, existingLocal.mimeType || doc.mimeType)
              : doc.dataUrl;
            return {
              ...doc,
              dataUrl,
              pendingCloudUpload: false,
              cloudSha256: rMeta.sha256,
              cloudSyncedAt: rMeta.updated_at,
            };
          }

          const dl = await downloadMediaFileFromR2({
            workerUrl,
            namespace,
            bearerToken,
            deviceId: db.settings.sync.deviceId,
            fileId: doc.id,
            expectedSha256: rMeta.sha256,
            fetchImpl,
            retryBaseDelayMs,
          });

          if (!dl.ok || !dl.bytes || !dl.sha256) {
            downloadErrors.push(`${doc.name}: ${dl.error || 'échec téléchargement'}`);
            return doc;
          }

          await mediaStore.writeBlob({
            id: doc.id,
            bytes: dl.bytes,
            mimeType: dl.mimeType || doc.mimeType || 'application/octet-stream',
            name: doc.name,
            updatedAt: rMeta.updated_at || timestamp,
            sha256: dl.sha256,
          });

          filesDownloaded += 1;
          bytesTransferred += dl.bytes.byteLength;
          nextHashes[doc.id] = dl.sha256;

          const dataUrl = await bytesToDataUrlSafe(dl.bytes, dl.mimeType || doc.mimeType);
          return {
            ...doc,
            dataUrl,
            pendingCloudUpload: false,
            cloudSha256: dl.sha256,
            cloudSyncedAt: timestamp,
          };
        })
      );

      // Nettoie les hash pour les fichiers marqués supprimés côté serveur
      for (const m of remoteMetaList) {
        if (m.status === 'deleted') {
          delete nextHashes[m.id];
          // Ne supprime localement un blob que si le document n'existe plus dans le snapshot distant ni en corbeille
          const stillInDocs = hydratedDocs.some((d) => d.id === m.id);
          const stillInTrash = (remoteDb.trash || []).some(
            (t) => t.entityType === 'document' && t.entityId === m.id
          );
          if (!stillInDocs && !stillInTrash) {
            await mediaStore.deleteBlob(m.id);
          }
        }
      }

      const finalDb: UniversityDatabase = {
        ...remoteDb,
        documents: hydratedDocs,
      };

      const syncedFilesCount = Object.keys(nextHashes).length;
      const summaryMsg =
        downloadErrors.length > 0
          ? `${label} (${filesDownloaded} fichier(s) R2 récupéré(s), ${downloadErrors.length} en attente de reprise)`
          : filesDownloaded > 0
          ? `${label} (${filesDownloaded} fichier(s) R2 vérifié(s) SHA-256)`
          : label;

      return {
        status: 'synced',
        message: summaryMsg,
        updatedQueue: [],
        sentOperationIds,
        pulledDatabase: finalDb,
        syncedAt: timestamp,
        syncedVersion: remote.version,
        syncedSnapshotChecksum: remote.checksum,
        syncedFileHashes: nextHashes,
        syncedFilesCount,
        filesDownloaded,
        bytesTransferred,
        historyEntry: {
          id: generateUid('sh'),
          timestamp,
          direction: 'pull',
          status: 'succes',
          itemsProcessed: 1,
          filesTransferred: filesDownloaded,
          bytesTransferred,
          message: summaryMsg,
        },
      };
    };

    // Cas A : Distant plus récent et local sans modif en attente (ou appareil vierge nouvellement connecté)
    if (remote && remoteAhead && (!hasPendingLocalChanges || isDatabaseContentEmpty(db))) {
      return await applyRemotePull('Version distante plus récente récupérée.');
    }

    // Cas B : Divergence entre deux appareils (y compris 1re synchro d'un appareil non vide)
    if (remote && remoteAhead && remoteFromOtherDevice && hasPendingLocalChanges) {
      if (db.settings.sync.conflictStrategy === 'prefer_remote') {
        return await applyRemotePull(
          'Conflit résolu automatiquement en conservant la version distante.'
        );
      }
      if (db.settings.sync.conflictStrategy === 'ask') {
        return {
          status: 'conflict',
          message:
            'Conflit détecté avec un autre appareil (version distante divergente). Aucune donnée écrasée.',
          updatedQueue: db.syncQueue.map((q) =>
            q.status !== 'synced' ? { ...q, status: 'conflict' } : q
          ),
          sentOperationIds: [],
          conflictRemoteVersion: remote.version,
          conflictRemoteUpdatedAt: remote.updated_at,
          historyEntry: {
            id: generateUid('sh'),
            timestamp,
            direction: 'conflict',
            status: 'conflit',
            itemsProcessed: pendingOps.length,
            message: `Conflit détecté (version distante v${remote.version ?? '?'})`,
          },
        };
      }
    }

    // -------------------------------------------------------------------------
    // ÉTAPE 2 : Synchronisation différentielle des fichiers binaires vers R2
    // -------------------------------------------------------------------------
    const nextFileHashes: Record<string, string> = { ...(db.settings.sync.syncedFileHashes || {}) };
    const failedFileOperations: Array<{ id: string; entityId: string; lastError: string }> = [];
    let filesUploaded = 0;
    let filesSkipped = 0;
    let filesDeleted = 0;
    let bytesTransferred = 0;
    let quotaHitError: string | null = null;

    // 2a. Suppression R2 (tombstone) pour les documents supprimés définitivement
    const activeDocIds = new Set(db.documents.map((d) => d.id));
    const trashDocIds = new Set(
      db.trash.filter((t) => t.entityType === 'document').map((t) => t.entityId)
    );
    for (const op of pendingOps) {
      if (op.entityType === 'document' && op.operation === 'delete') {
        if (!activeDocIds.has(op.entityId) && !trashDocIds.has(op.entityId)) {
          const rMeta = remoteMetaById.get(op.entityId);
          if (rMeta && rMeta.status === 'active') {
            const delRes = await deleteMediaFileFromR2({
              workerUrl,
              namespace,
              bearerToken,
              deviceId: db.settings.sync.deviceId,
              fileId: op.entityId,
              fetchImpl,
            });
            if (!delRes.ok) {
              failedFileOperations.push({
                id: op.id,
                entityId: op.entityId,
                lastError: delRes.error || 'Échec suppression R2',
              });
            } else {
              filesDeleted += 1;
              delete nextFileHashes[op.entityId];
            }
          } else {
            delete nextFileHashes[op.entityId];
          }
        }
      }
    }

    // 2b. Upload R2 uniquement des fichiers binaires nouveaux ou modifiés (SHA-256)
    for (const doc of db.documents) {
      // Les documents purement textuels sans binaire résident déjà dans D1
      const localBin = await readLocalBinaryBytes(doc, mediaStore);
      if (!localBin) continue;

      const localSha = localBin.sha256 || (await sha256HexBuffer(localBin.bytes));
      const rMeta = remoteMetaById.get(doc.id);

      // Évite les transferts inutiles si SHA-256 identique déjà actif sur R2
      if (rMeta && rMeta.status === 'active' && rMeta.sha256.toLowerCase() === localSha.toLowerCase()) {
        nextFileHashes[doc.id] = localSha;
        filesSkipped += 1;
        continue;
      }

      const up = await uploadMediaFileToR2({
        workerUrl,
        namespace,
        bearerToken,
        deviceId: db.settings.sync.deviceId,
        fileId: doc.id,
        name: doc.name,
        mimeType: localBin.mimeType || doc.mimeType || 'application/octet-stream',
        bytes: localBin.bytes,
        sha256: localSha,
        fetchImpl,
        retryBaseDelayMs,
      });

      if (!up.ok) {
        if (up.status === 401) {
          return {
            status: 'unauthenticated',
            requiresReauth: true,
            message: 'Session expirée pendant le transfert R2. Reconnectez-vous.',
            updatedQueue: db.syncQueue,
            sentOperationIds: [],
            historyEntry: {
              id: generateUid('sh'),
              timestamp,
              direction: 'push',
              status: 'echec',
              itemsProcessed: 0,
              message: 'Session expirée pendant upload R2',
            },
          };
        }
        if (up.status === 507 || up.status === 413) {
          quotaHitError = up.error || 'Quota Cloudflare R2 atteint.';
        }
        // Garde l'opération en file pour reprise automatique au prochain essai
        const matchingOp = pendingOps.find((q) => q.entityType === 'document' && q.entityId === doc.id);
        if (matchingOp) {
          failedFileOperations.push({
            id: matchingOp.id,
            entityId: doc.id,
            lastError: up.error || 'Échec transfert R2',
          });
        }
        continue;
      }

      // Cache l'empreinte SHA-256 localement dans IndexedDB pour accélérer les prochaines synchros
      if (!localBin.sha256) {
        await mediaStore.writeBlob({
          id: doc.id,
          bytes: localBin.bytes,
          mimeType: localBin.mimeType || doc.mimeType || 'application/octet-stream',
          name: doc.name,
          updatedAt: doc.updatedAt,
          sha256: localSha,
        });
      }

      nextFileHashes[doc.id] = localSha;
      if (up.skipped) {
        filesSkipped += 1;
      } else {
        filesUploaded += 1;
        bytesTransferred += localBin.bytes.byteLength;
      }
    }

    // -------------------------------------------------------------------------
    // ÉTAPE 3 : Préparation du snapshot structuré D1 (SANS aucun binaire inline)
    // -------------------------------------------------------------------------
    const strippedForCloud = stripInlineMediaForCloudSnapshot({
      ...deduplicateBackupDatabase(db),
      documents: db.documents.map((d) => {
        const hash = nextFileHashes[d.id];
        if (!hash) return d;
        const alreadySameHash = d.cloudSha256 === hash && d.pendingCloudUpload === false;
        return alreadySameHash
          ? d
          : {
              ...d,
              pendingCloudUpload: false,
              cloudSha256: hash,
              cloudSyncedAt: d.cloudSha256 === hash ? d.cloudSyncedAt || timestamp : timestamp,
            };
      }),
      settings: {
        ...db.settings,
        sync: {
          ...db.settings.sync,
          lastSyncedAt: undefined,
          lastSyncedVersion: undefined,
          lastSyncedSnapshotChecksum: undefined,
          lastSyncError: undefined,
        },
      },
      syncQueue: [],
    });

    const cleanDbPayload = JSON.stringify(strippedForCloud);
    const payloadBytes = new Blob([cleanDbPayload]).size;

    if (payloadBytes > D1_SAFE_SNAPSHOT_BYTES) {
      throw new Error(
        `Taille du snapshot structuré (${(payloadBytes / (1024 * 1024)).toFixed(2)} Mo) supérieure au seuil sécurisé D1 (1,50 Mo).`
      );
    }

    const checksum = await computeSha256Hex(cleanDbPayload);
    const syncedFilesCount = Object.keys(nextFileHashes).length;

    // Évite un push D1 inutile si rien n'a changé côté structuré ET aucun transfert R2
    const nothingChangedSinceLastSync = Boolean(
      remote &&
        pendingOps.length === 0 &&
        filesUploaded === 0 &&
        filesDeleted === 0 &&
        ((remote.checksum && remote.checksum.toLowerCase() === checksum.toLowerCase()) ||
          (typeof localVersion === 'number' && remote.version === localVersion))
    );

    if (nothingChangedSinceLastSync && remote) {
      return {
        status: 'synced',
        message: 'Déjà à jour avec Cloudflare (aucun transfert nécessaire).',
        updatedQueue: [],
        sentOperationIds: [],
        failedFileOperations,
        syncedAt: timestamp,
        syncedVersion: remote.version,
        syncedSnapshotChecksum: checksum,
        syncedFileHashes: nextFileHashes,
        syncedFilesCount,
        filesUploaded: 0,
        filesDownloaded: 0,
        filesDeleted: 0,
        filesSkipped,
        bytesTransferred: 0,
        historyEntry: {
          id: generateUid('sh'),
          timestamp,
          direction: 'push',
          status: 'succes',
          itemsProcessed: 0,
          filesTransferred: 0,
          bytesTransferred: 0,
          message: `Déjà à jour (v${remote.version ?? '?'}, ${syncedFilesCount} fichier(s) vérifié(s))`,
        },
      };
    }

    const expectedVersion =
      db.settings.sync.conflictStrategy === 'prefer_local'
        ? remote?.version ?? 0
        : localVersion ?? remote?.version ?? 0;

    const pushRes = await fetchWithTimeout(
      `${workerUrl}/sync/push?namespace=${encodeURIComponent(namespace)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          deviceId: db.settings.sync.deviceId,
          expectedVersion,
          updatedAt: db.updatedAt,
          checksum,
          payloadJson: cleanDbPayload,
          operations: pendingOps.map((op) => ({
            id: op.id,
            entityType: op.entityType,
            entityId: op.entityId,
            operation: op.operation,
            payloadJson: op.payload ? JSON.stringify(op.payload) : undefined,
            clientTimestamp: op.createdAt,
          })),
        }),
      },
      SYNC_TIMEOUT_MS,
      fetchImpl
    );

    if (pushRes.status === 401) {
      return {
        status: 'unauthenticated',
        requiresReauth: true,
        message: 'Session Cloudflare expirée pendant l’envoi. Reconnectez-vous.',
        updatedQueue: db.syncQueue,
        sentOperationIds: [],
        historyEntry: {
          id: generateUid('sh'),
          timestamp,
          direction: 'push',
          status: 'echec',
          itemsProcessed: 0,
          message: 'Session expirée (HTTP 401)',
        },
      };
    }

    if (pushRes.status === 409) {
      return {
        status: 'conflict',
        message:
          'Conflit concurrent détecté par Cloudflare Worker (HTTP 409). Un autre appareil vient de synchroniser.',
        updatedQueue: db.syncQueue.map((q) =>
          q.status !== 'synced' ? { ...q, status: 'conflict' } : q
        ),
        sentOperationIds: [],
        historyEntry: {
          id: generateUid('sh'),
          timestamp,
          direction: 'conflict',
          status: 'conflit',
          itemsProcessed: pendingOps.length,
          message: 'HTTP 409 : version distante modifiée pendant l’envoi',
        },
      };
    }

    if (!pushRes.ok) {
      const errData = (await pushRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errData?.error || `HTTP ${pushRes.status} lors de l'envoi`);
    }

    const pushData = (await pushRes.json()) as { ok: boolean; version?: number; syncedAt?: string };
    const totalFilesMoved = filesUploaded + filesDeleted;
    const partialWarning =
      failedFileOperations.length > 0
        ? ` · ${failedFileOperations.length} fichier(s) R2 en attente de reprise${quotaHitError ? ` (${quotaHitError})` : ''}`
        : '';

    const message = `${pendingOps.length} op. D1 (v${pushData.version ?? '?'})${
      totalFilesMoved > 0 ? `, ${filesUploaded} fichier(s) envoyé(s) R2` : ''
    }${filesSkipped > 0 ? `, ${filesSkipped} inchangé(s)` : ''}${partialWarning}`;

    return {
      status: 'synced',
      message,
      updatedQueue: [],
      sentOperationIds,
      failedFileOperations,
      syncedAt: pushData.syncedAt || timestamp,
      syncedVersion: pushData.version,
      syncedSnapshotChecksum: checksum,
      syncedFileHashes: nextFileHashes,
      syncedFilesCount,
      filesUploaded,
      filesDownloaded: 0,
      filesDeleted,
      filesSkipped,
      bytesTransferred,
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: failedFileOperations.length > 0 ? 'echec' : 'succes',
        itemsProcessed: pendingOps.length,
        filesTransferred: totalFilesMoved,
        bytesTransferred,
        message,
      },
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    const errMsg = isAbort
      ? 'Délai réseau dépassé (25 s). Vérifiez votre connexion Internet.'
      : error instanceof Error
      ? error.message
      : 'Erreur réseau';

    return {
      status: 'error',
      message: `Synchronisation interrompue : ${errMsg}. Vos modifications restent protégées localement.`,
      updatedQueue: db.syncQueue.map((q) =>
        sentOperationIds.includes(q.id)
          ? { ...q, attempts: q.attempts + 1, lastError: errMsg }
          : q
      ),
      sentOperationIds: [],
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: 'echec',
        itemsProcessed: 0,
        message: errMsg,
      },
    };
  }
}
