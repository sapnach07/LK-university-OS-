import { computeChecksum, generateUid, nowIso } from '../../lk-core';
import { SyncHistoryItem, SyncQueueItem, UniversityDatabase } from '../../core/types';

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

export interface SyncExecutionResult {
  status: 'synced' | 'unconfigured' | 'offline' | 'error' | 'conflict';
  message: string;
  updatedQueue: SyncQueueItem[];
  historyEntry: SyncHistoryItem;
  pulledDatabase?: UniversityDatabase;
  syncedAt?: string;
}

export async function runCloudflareSync(params: {
  db: UniversityDatabase;
  bearerToken?: string;
}): Promise<SyncExecutionResult> {
  const { db, bearerToken } = params;
  const workerUrl = db.settings.sync.workerUrl.trim().replace(/\/+$/, '');
  const namespace = db.settings.sync.namespace.trim() || 'default';
  const timestamp = nowIso();

  if (!workerUrl) {
    return {
      status: 'unconfigured',
      message: 'Cloudflare Worker non configuré. Toutes les modifications restent enregistrées localement.',
      updatedQueue: db.syncQueue,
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
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: 'hors_ligne',
        itemsProcessed: 0,
        message: `${db.syncQueue.length} opération(s) en attente hors ligne`,
      },
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Device-Id': db.settings.sync.deviceId,
  };
  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  }

  try {
    // 1. Pull remote snapshot to check for newer remote state / conflicts
    const pullRes = await fetch(`${workerUrl}/sync/pull?namespace=${encodeURIComponent(namespace)}`, {
      method: 'GET',
      headers,
    });
    if (!pullRes.ok) {
      throw new Error(`HTTP ${pullRes.status} lors de la vérification distante`);
    }
    const pullData = (await pullRes.json()) as {
      ok: boolean;
      snapshot?: { updated_at: string; device_id: string; payload_json: string } | null;
    };

    if (
      pullData.snapshot &&
      pullData.snapshot.device_id !== db.settings.sync.deviceId &&
      db.settings.sync.lastSyncedAt &&
      pullData.snapshot.updated_at > db.settings.sync.lastSyncedAt &&
      db.syncQueue.some((q) => q.status === 'pending')
    ) {
      if (db.settings.sync.conflictStrategy === 'prefer_remote') {
        const remoteDb = JSON.parse(pullData.snapshot.payload_json) as UniversityDatabase;
        return {
          status: 'synced',
          message: 'Conflit résolu automatiquement en conservant la version distante.',
          updatedQueue: [],
          pulledDatabase: remoteDb,
          syncedAt: timestamp,
          historyEntry: {
            id: generateUid('sh'),
            timestamp,
            direction: 'pull',
            status: 'succes',
            itemsProcessed: 1,
            message: 'Version distante restaurée (stratégie distante)',
          },
        };
      }
      if (db.settings.sync.conflictStrategy === 'ask') {
        return {
          status: 'conflict',
          message: 'Conflit détecté avec un autre appareil. Choisissez la résolution dans Sauvegarde & Sync.',
          updatedQueue: db.syncQueue.map((q) => ({ ...q, status: 'conflict' })),
          historyEntry: {
            id: generateUid('sh'),
            timestamp,
            direction: 'conflict',
            status: 'conflit',
            itemsProcessed: db.syncQueue.length,
            message: 'Conflit détecté entre appareils',
          },
        };
      }
    }

    // 2. Push pending operations + snapshot
    const pendingOps = db.syncQueue.filter((q) => q.status !== 'synced');
    const cleanDbPayload = JSON.stringify({ ...db, syncQueue: [] });
    const checksum = computeChecksum(cleanDbPayload);

    const pushRes = await fetch(`${workerUrl}/sync/push?namespace=${encodeURIComponent(namespace)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        deviceId: db.settings.sync.deviceId,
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
    });

    if (!pushRes.ok) {
      throw new Error(`HTTP ${pushRes.status} lors de l'envoi`);
    }

    return {
      status: 'synced',
      message: `${pendingOps.length} modification(s) synchronisée(s) avec Cloudflare.`,
      updatedQueue: [],
      syncedAt: timestamp,
      historyEntry: {
        id: generateUid('sh'),
        timestamp,
        direction: 'push',
        status: 'succes',
        itemsProcessed: pendingOps.length,
        message: `${pendingOps.length} élément(s) poussé(s) vers Cloudflare D1`,
      },
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Erreur réseau';
    return {
      status: 'error',
      message: `Synchronisation interrompue : ${errMsg}. Reprise automatique possible.`,
      updatedQueue: db.syncQueue.map((q) => ({
        ...q,
        attempts: q.attempts + 1,
        lastError: errMsg,
      })),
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
