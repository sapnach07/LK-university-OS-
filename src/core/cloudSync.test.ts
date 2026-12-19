import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {
  D1DatabaseLike,
  D1PreparedStatementLike,
  Env,
  KVNamespaceLike,
  R2BucketLike,
} from '../../cloudflare/worker';
import { createEmptyDatabase } from '../services/emptyDatabase';
import {
  checkCloudHealth,
  deleteMediaFileFromR2,
  downloadMediaFileFromR2,
  FetchLike,
  fetchCloudStatus,
  loginCloudAccount,
  logoutCloudAccount,
  registerCloudAccount,
  sha256HexBuffer,
  uploadMediaFileToR2,
} from '../services/sync/cloudClient';
import {
  BinaryMediaStoreAdapter,
  createDebouncedBatchScheduler,
  enqueueSyncOperation,
  mergeQueueAfterSync,
  runCloudflareSync,
} from '../services/sync/syncEngine';

// ---------------------------------------------------------------------------
// Harnais local en mémoire reproduisant D1 + R2 + KV pour tester le VRAI
// code de `cloudflare/worker.ts` sans déployer ni créer de ressource payante.
// ---------------------------------------------------------------------------
interface FakeUser {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  created_at: string;
  updated_at: string;
}
interface FakeSession {
  token_hash: string;
  user_id: string;
  device_id: string;
  device_label: string;
  expires_at: string;
  created_at: string;
  revoked_at: string | null;
}
interface FakeDevice {
  user_id: string;
  id: string;
  label: string;
  platform: string;
  last_seen_at: string;
  last_synced_version: number;
  created_at: string;
}
interface FakeSnapshot {
  user_id: string;
  namespace: string;
  version: number;
  updated_at: string;
  device_id: string;
  checksum: string;
  size_bytes: number;
  payload_json: string;
}
interface FakeOp {
  user_id: string;
  id: string;
  namespace: string;
  entity_type: string;
  entity_id: string;
  operation: 'upsert' | 'delete';
  payload_json: string | null;
  client_timestamp: string;
  server_timestamp: string;
  device_id: string;
}
interface FakeDocMeta {
  user_id: string;
  namespace: string;
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  r2_key: string;
  status: 'active' | 'deleted';
  version: number;
  device_id: string;
  created_at: string;
  updated_at: string;
}
interface FakeAudit {
  id: string;
  user_id: string;
  namespace: string;
  device_id: string;
  direction: string;
  status: string;
  items_count: number;
  files_count: number;
  bytes_transferred: number;
  message: string;
  created_at: string;
}

function createFakeCloudflareEnv(overrides?: Partial<Env>) {
  const users: FakeUser[] = [];
  const sessions: FakeSession[] = [];
  const devices: FakeDevice[] = [];
  const snapshots: FakeSnapshot[] = [];
  const ops: FakeOp[] = [];
  const docsMeta: FakeDocMeta[] = [];
  const audits: FakeAudit[] = [];
  const kvStore = new Map<string, string>();
  const r2Store = new Map<
    string,
    { bytes: ArrayBuffer; contentType?: string; customMetadata?: Record<string, string> }
  >();

  const makeStmt = (rawSql: string, args: unknown[] = []): D1PreparedStatementLike => {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    const stmt: D1PreparedStatementLike = {
      bind: (...nextArgs: unknown[]) => makeStmt(sql, nextArgs),
      async first<T>() {
        if (sql.startsWith('SELECT COUNT(*) AS cnt FROM lk_users')) {
          return { cnt: users.length } as T;
        }
        if (sql.includes('FROM lk_users WHERE email = ?')) {
          const email = String(args[0]);
          return (users.find((u) => u.email === email) as T) || null;
        }
        if (sql.includes('FROM lk_sessions s INNER JOIN lk_users u')) {
          const tokenHash = String(args[0]);
          const s = sessions.find((x) => x.token_hash === tokenHash);
          if (!s) return null;
          const u = users.find((x) => x.id === s.user_id);
          if (!u) return null;
          return {
            token_hash: s.token_hash,
            user_id: s.user_id,
            device_id: s.device_id,
            expires_at: s.expires_at,
            revoked_at: s.revoked_at,
            email: u.email,
            display_name: u.display_name,
          } as T;
        }
        if (sql.includes('FROM lk_snapshots WHERE user_id = ? AND namespace = ?')) {
          const [userId, ns] = args as [string, string];
          return (snapshots.find((s) => s.user_id === userId && s.namespace === ns) as T) || null;
        }
        if (sql.includes("COUNT(CASE WHEN status = 'active' THEN 1 END) AS active_count")) {
          const [userId, ns] = args as [string, string];
          const subset = docsMeta.filter((d) => d.user_id === userId && d.namespace === ns);
          const active = subset.filter((d) => d.status === 'active');
          const deleted = subset.filter((d) => d.status === 'deleted');
          return {
            active_count: active.length,
            deleted_count: deleted.length,
            active_bytes: active.reduce((sum, d) => sum + d.size_bytes, 0),
          } as T;
        }
        if (sql.includes('SELECT COUNT(*) AS ops_count FROM lk_sync_operations')) {
          const [userId, ns] = args as [string, string];
          return {
            ops_count: ops.filter((o) => o.user_id === userId && o.namespace === ns).length,
          } as T;
        }
        if (sql.includes('NOT (namespace = ? AND id = ?)')) {
          const [userId, ns, id] = args as [string, string, string];
          const total = docsMeta
            .filter(
              (d) =>
                d.user_id === userId &&
                d.status === 'active' &&
                !(d.namespace === ns && d.id === id)
            )
            .reduce((sum, d) => sum + d.size_bytes, 0);
          return { total_bytes: total } as T;
        }
        if (sql.includes("FROM lk_documents_meta WHERE user_id = ? AND status = 'active'")) {
          const userId = String(args[0]);
          const total = docsMeta
            .filter((d) => d.user_id === userId && d.status === 'active')
            .reduce((sum, d) => sum + d.size_bytes, 0);
          return { total_bytes: total } as T;
        }
        if (sql.includes('FROM lk_documents_meta WHERE user_id = ? AND namespace = ? AND id = ?')) {
          const [userId, ns, id] = args as [string, string, string];
          return (
            (docsMeta.find((d) => d.user_id === userId && d.namespace === ns && d.id === id) as T) ||
            null
          );
        }
        throw new Error(`Unhandled D1 first() SQL: ${sql}`);
      },
      async all<T>() {
        if (sql.includes('FROM lk_devices WHERE user_id = ?')) {
          const userId = String(args[0]);
          return {
            results: devices
              .filter((d) => d.user_id === userId)
              .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at)) as T[],
          };
        }
        if (sql.includes('FROM lk_sync_audit WHERE user_id = ? AND namespace = ?')) {
          const [userId, ns] = args as [string, string];
          return {
            results: audits
              .filter((a) => a.user_id === userId && a.namespace === ns)
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .slice(0, 25) as T[],
          };
        }
        if (sql.includes('FROM lk_documents_meta WHERE user_id = ? AND namespace = ?')) {
          const [userId, ns] = args as [string, string];
          return {
            results: docsMeta
              .filter((d) => d.user_id === userId && d.namespace === ns)
              .sort((a, b) => b.updated_at.localeCompare(a.updated_at)) as T[],
          };
        }
        throw new Error(`Unhandled D1 all() SQL: ${sql}`);
      },
      async run() {
        if (sql.startsWith('INSERT INTO lk_users')) {
          const [id, email, display_name, password_hash, password_salt, password_iterations, created_at, updated_at] =
            args as [string, string, string, string, string, number, string, string];
          users.push({
            id,
            email,
            display_name,
            password_hash,
            password_salt,
            password_iterations,
            created_at,
            updated_at,
          });
          return { success: true };
        }
        if (sql.startsWith('INSERT INTO lk_sessions')) {
          const [token_hash, user_id, device_id, device_label, expires_at, created_at] =
            args as [string, string, string, string, string, string];
          sessions.push({
            token_hash,
            user_id,
            device_id,
            device_label,
            expires_at,
            created_at,
            revoked_at: null,
          });
          return { success: true };
        }
        if (sql.startsWith('UPDATE lk_sessions SET revoked_at = ? WHERE token_hash = ? AND user_id = ?')) {
          const [revokedAt, tokenHash, userId] = args as [string, string, string];
          const s = sessions.find((x) => x.token_hash === tokenHash && x.user_id === userId);
          if (s) s.revoked_at = revokedAt;
          return { success: true };
        }
        if (sql.startsWith('UPDATE lk_sessions SET revoked_at = ? WHERE user_id = ? AND device_id = ?')) {
          const [revokedAt, userId, deviceId] = args as [string, string, string];
          for (const s of sessions) {
            if (s.user_id === userId && s.device_id === deviceId && !s.revoked_at) {
              s.revoked_at = revokedAt;
            }
          }
          return { success: true };
        }
        if (sql.startsWith('INSERT INTO lk_devices')) {
          const [user_id, id, label, platform, last_seen_at, last_synced_version, created_at] =
            args as [string, string, string, string, string, number, string];
          const existing = devices.find((d) => d.user_id === user_id && d.id === id);
          if (existing) {
            if (label) existing.label = label;
            if (platform !== 'unknown') existing.platform = platform;
            existing.last_seen_at = last_seen_at;
            existing.last_synced_version = Math.max(existing.last_synced_version, last_synced_version);
          } else {
            devices.push({ user_id, id, label, platform, last_seen_at, last_synced_version, created_at });
          }
          return { success: true };
        }
        if (sql.startsWith('INSERT INTO lk_snapshots')) {
          const [user_id, namespace, version, updated_at, device_id, checksum, size_bytes, payload_json] =
            args as [string, string, number, string, string, string, number, string];
          const existing = snapshots.find((s) => s.user_id === user_id && s.namespace === namespace);
          if (existing) {
            Object.assign(existing, { version, updated_at, device_id, checksum, size_bytes, payload_json });
          } else {
            snapshots.push({ user_id, namespace, version, updated_at, device_id, checksum, size_bytes, payload_json });
          }
          return { success: true };
        }
        if (sql.startsWith('INSERT OR IGNORE INTO lk_sync_operations')) {
          const [user_id, id, namespace, entity_type, entity_id, operation, payload_json, client_timestamp, server_timestamp, device_id] =
            args as [string, string, string, string, string, 'upsert' | 'delete', string | null, string, string, string];
          if (!ops.some((o) => o.user_id === user_id && o.id === id)) {
            ops.push({
              user_id,
              id,
              namespace,
              entity_type,
              entity_id,
              operation,
              payload_json,
              client_timestamp,
              server_timestamp,
              device_id,
            });
          }
          return { success: true };
        }
        if (sql.startsWith('INSERT INTO lk_documents_meta')) {
          const [user_id, namespace, id, name, mime_type, size_bytes, sha256, r2_key, version, device_id, created_at, updated_at] =
            args as [string, string, string, string, string, number, string, string, number, string, string, string];
          const existing = docsMeta.find((d) => d.user_id === user_id && d.namespace === namespace && d.id === id);
          if (existing) {
            Object.assign(existing, {
              name,
              mime_type,
              size_bytes,
              sha256,
              r2_key,
              status: 'active' as const,
              version,
              device_id,
              updated_at,
            });
          } else {
            docsMeta.push({
              user_id,
              namespace,
              id,
              name,
              mime_type,
              size_bytes,
              sha256,
              r2_key,
              status: 'active',
              version,
              device_id,
              created_at,
              updated_at,
            });
          }
          return { success: true };
        }
        if (sql.startsWith('UPDATE lk_documents_meta SET status = \'deleted\'')) {
          const [version, device_id, updated_at, user_id, namespace, id] =
            args as [number, string, string, string, string, string];
          const existing = docsMeta.find((d) => d.user_id === user_id && d.namespace === namespace && d.id === id);
          if (existing) {
            existing.status = 'deleted';
            existing.size_bytes = 0;
            existing.version = version;
            existing.device_id = device_id;
            existing.updated_at = updated_at;
          }
          return { success: true };
        }
        if (sql.startsWith('INSERT INTO lk_sync_audit')) {
          const [id, user_id, namespace, device_id, direction, status, items_count, files_count, bytes_transferred, message, created_at] =
            args as [string, string, string, string, string, string, number, number, number, string, string];
          audits.push({
            id,
            user_id,
            namespace,
            device_id,
            direction,
            status,
            items_count,
            files_count,
            bytes_transferred,
            message,
            created_at,
          });
          return { success: true };
        }
        throw new Error(`Unhandled D1 run() SQL: ${sql}`);
      },
    };
    return stmt;
  };

  const DB: D1DatabaseLike = { prepare: (sql: string) => makeStmt(sql) };

  const FILES_BUCKET: R2BucketLike = {
    async put(key, value, options) {
      const buf =
        value instanceof ArrayBuffer
          ? value.slice(0)
          : value instanceof Uint8Array
          ? value.slice().buffer
          : new TextEncoder().encode(String(value)).buffer;
      r2Store.set(key, {
        bytes: buf,
        contentType: options?.httpMetadata?.contentType,
        customMetadata: options?.customMetadata,
      });
    },
    async get(key) {
      const entry = r2Store.get(key);
      if (!entry) return null;
      return {
        body: null,
        arrayBuffer: async () => entry.bytes.slice(0),
        size: entry.bytes.byteLength,
        etag: `"etag-${entry.bytes.byteLength}"`,
        httpMetadata: { contentType: entry.contentType },
        customMetadata: entry.customMetadata,
      };
    },
    async delete(key) {
      r2Store.delete(key);
    },
  };

  const META_KV: KVNamespaceLike = {
    async get(key) {
      return kvStore.get(key) ?? null;
    },
    async put(key, value) {
      kvStore.set(key, value);
    },
    async delete(key) {
      kvStore.delete(key);
    },
  };

  const env: Env = {
    DB,
    FILES_BUCKET,
    META_KV,
    ALLOWED_ORIGINS: 'http://localhost:3000,capacitor://localhost',
    ALLOW_OPEN_SIGNUP: 'false',
    SESSION_PEPPER: 'test-pepper-only-for-local-harness',
    ...overrides,
  };

  const fetchImpl: FetchLike = async (url, init) => {
    const req = new Request(url, init);
    return worker.fetch(req, env);
  };

  return {
    env,
    fetchImpl,
    stores: { users, sessions, devices, snapshots, ops, docsMeta, audits, r2Store, kvStore },
  };
}

function createMemoryMediaStore(): BinaryMediaStoreAdapter & {
  records: Map<
    string,
    { id: string; bytes: ArrayBuffer; mimeType: string; name: string; updatedAt: string; sha256: string }
  >;
} {
  const records = new Map<
    string,
    { id: string; bytes: ArrayBuffer; mimeType: string; name: string; updatedAt: string; sha256: string }
  >();
  return {
    records,
    async readBlob(id) {
      const rec = records.get(id);
      if (!rec) return null;
      return { ...rec, bytes: rec.bytes.slice(0) };
    },
    async writeBlob(record) {
      records.set(record.id, { ...record, bytes: record.bytes.slice(0) });
      return true;
    },
    async deleteBlob(id) {
      records.delete(id);
      return true;
    },
  };
}

const WORKER_URL = 'https://lk-sync.example.workers.dev';

test('Worker health, CORS allowlist enforcement, and 401 auth guard', async () => {
  const { fetchImpl } = createFakeCloudflareEnv();

  const health = await checkCloudHealth(WORKER_URL, fetchImpl);
  assert.equal(health.ok, true);
  assert.equal(health.bindings?.d1, true);
  assert.equal(health.bindings?.r2, true);
  assert.equal(health.bindings?.kv, true);
  assert.equal(health.bindings?.corsConfigured, true);

  // Origin non autorisée bloquée
  const blockedRes = await fetchImpl(`${WORKER_URL}/sync/pull?namespace=default`, {
    method: 'GET',
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(blockedRes.status, 403);

  // Origin autorisée reflétée (jamais '*')
  const preflightOk = await fetchImpl(`${WORKER_URL}/sync/pull`, {
    method: 'OPTIONS',
    headers: { Origin: 'capacitor://localhost' },
  });
  assert.equal(preflightOk.status, 204);
  assert.equal(preflightOk.headers.get('Access-Control-Allow-Origin'), 'capacitor://localhost');

  // Routes protégées refusées sans session valide
  const unauthPull = await fetchImpl(`${WORKER_URL}/sync/pull?namespace=default`, { method: 'GET' });
  assert.equal(unauthPull.status, 401);
  const unauthFiles = await fetchImpl(`${WORKER_URL}/files?namespace=default`, { method: 'GET' });
  assert.equal(unauthFiles.status, 401);
});

test('Real auth flow: PBKDF2 register/login, hashed session storage, closed second signup, logout revocation', async () => {
  const { fetchImpl, stores } = createFakeCloudflareEnv();

  // Mot de passe trop court refusé
  const weakReg = await registerCloudAccount({
    workerUrl: WORKER_URL,
    email: 'owner@lk.test',
    password: 'short',
    deviceId: 'dev_win',
    fetchImpl,
  });
  assert.equal(weakReg.ok, false);

  // Premier compte propriétaire créé
  const reg = await registerCloudAccount({
    workerUrl: WORKER_URL,
    email: 'owner@lk.test',
    password: 'StrongPassword#2026!',
    displayName: 'Étudiant LK',
    deviceId: 'dev_win',
    deviceLabel: 'Windows Web',
    platform: 'web',
    fetchImpl,
  });
  assert.equal(reg.ok, true);
  assert.ok(reg.token && reg.token.length >= 32);

  // Le jeton brut n'est JAMAIS stocké dans D1 lk_sessions
  assert.equal(stores.sessions.length, 1);
  assert.notEqual(stores.sessions[0].token_hash, reg.token);
  assert.equal(stores.sessions[0].token_hash.length, 64);

  // Le second compte est bloqué car ALLOW_OPEN_SIGNUP=false
  const secondReg = await registerCloudAccount({
    workerUrl: WORKER_URL,
    email: 'intruder@lk.test',
    password: 'AnotherStrongPassword#99',
    deviceId: 'dev_x',
    fetchImpl,
  });
  assert.equal(secondReg.ok, false);
  assert.equal(secondReg.code, 'SIGNUP_CLOSED');

  // Mauvais mot de passe refusé
  const badLogin = await loginCloudAccount({
    workerUrl: WORKER_URL,
    email: 'owner@lk.test',
    password: 'WrongPassword#1234',
    deviceId: 'dev_and',
    fetchImpl,
  });
  assert.equal(badLogin.ok, false);

  // Bon mot de passe accepté
  const goodLogin = await loginCloudAccount({
    workerUrl: WORKER_URL,
    email: 'owner@lk.test',
    password: 'StrongPassword#2026!',
    deviceId: 'dev_and',
    deviceLabel: 'Android APK',
    platform: 'android',
    fetchImpl,
  });
  assert.equal(goodLogin.ok, true);
  assert.ok(goodLogin.token);

  // Déconnexion révoque immédiatement la session
  const out = await logoutCloudAccount({
    workerUrl: WORKER_URL,
    bearerToken: goodLogin.token!,
    deviceId: 'dev_and',
    fetchImpl,
  });
  assert.equal(out, true);
  const afterLogout = await fetchCloudStatus({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: goodLogin.token!,
    deviceId: 'dev_and',
    fetchImpl,
  });
  assert.equal(afterLogout.ok, false);
});

test('Worker rejects inline binaries in D1 snapshot, tampered checksums, corrupted R2 uploads, and enforces quota', async () => {
  const { fetchImpl } = createFakeCloudflareEnv({ MAX_USER_R2_BYTES: String(1024 * 1024) }); // 1 Mo
  const auth = await registerCloudAccount({
    workerUrl: WORKER_URL,
    email: 'owner@lk.test',
    password: 'StrongPassword#2026!',
    deviceId: 'dev_win',
    fetchImpl,
  });
  const token = auth.token!;

  // 1. Refus d'un snapshot D1 contenant un binaire inline base64
  const badPayload = JSON.stringify({
    documents: [{ id: 'doc_1', dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=' }],
  });
  const badSha = await sha256HexBuffer(new TextEncoder().encode(badPayload));
  const binaryPush = await fetchImpl(`${WORKER_URL}/sync/push?namespace=default`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Device-Id': 'dev_win',
    },
    body: JSON.stringify({
      deviceId: 'dev_win',
      expectedVersion: 0,
      checksum: badSha,
      payloadJson: badPayload,
    }),
  });
  assert.equal(binaryPush.status, 400);
  const binaryErr = (await binaryPush.json()) as { code?: string };
  assert.equal(binaryErr.code, 'BINARY_IN_SNAPSHOT_FORBIDDEN');

  // 2. Refus d'un snapshot D1 avec SHA-256 altéré
  const cleanPayload = JSON.stringify({ documents: [] });
  const tamperedPush = await fetchImpl(`${WORKER_URL}/sync/push?namespace=default`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      deviceId: 'dev_win',
      expectedVersion: 0,
      checksum: '0'.repeat(64),
      payloadJson: cleanPayload,
    }),
  });
  assert.equal(tamperedPush.status, 422);

  // 3. Refus d'un upload R2 corrompu (SHA-256 différent)
  const pdfBytes = new TextEncoder().encode('%PDF-1.4 LK test file').buffer;
  const corruptUp = await uploadMediaFileToR2({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: token,
    deviceId: 'dev_win',
    fileId: 'doc_pdf_1',
    name: 'cours.pdf',
    mimeType: 'application/pdf',
    bytes: pdfBytes,
    sha256: 'f'.repeat(64),
    fetchImpl,
    maxRetries: 0,
  });
  assert.equal(corruptUp.ok, false);
  assert.equal(corruptUp.status, 422);

  // 4. Upload valide + déduplication SHA-256 au 2e envoi
  const goodUp = await uploadMediaFileToR2({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: token,
    deviceId: 'dev_win',
    fileId: 'doc_pdf_1',
    name: 'cours.pdf',
    mimeType: 'application/pdf',
    bytes: pdfBytes,
    fetchImpl,
    maxRetries: 0,
  });
  assert.equal(goodUp.ok, true);
  assert.equal(goodUp.skipped, false);

  const dupUp = await uploadMediaFileToR2({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: token,
    deviceId: 'dev_win',
    fileId: 'doc_pdf_1',
    name: 'cours.pdf',
    mimeType: 'application/pdf',
    bytes: pdfBytes,
    fetchImpl,
    maxRetries: 0,
  });
  assert.equal(dupUp.ok, true);
  assert.equal(dupUp.skipped, true);

  // 5. Quota R2 dépassé -> 507
  const hugeBytes = new Uint8Array(1.2 * 1024 * 1024).buffer;
  const quotaUp = await uploadMediaFileToR2({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: token,
    deviceId: 'dev_win',
    fileId: 'doc_huge',
    name: 'video.mp4',
    mimeType: 'video/mp4',
    bytes: hugeBytes,
    fetchImpl,
    maxRetries: 0,
  });
  assert.equal(quotaUp.ok, false);
  assert.equal(quotaUp.status, 507);

  // 6. Download vérifié SHA-256 + suppression tombstone
  const dl = await downloadMediaFileFromR2({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: token,
    deviceId: 'dev_win',
    fileId: 'doc_pdf_1',
    expectedSha256: goodUp.sha256,
    fetchImpl,
  });
  assert.equal(dl.ok, true);
  assert.equal(dl.bytes?.byteLength, pdfBytes.byteLength);

  const del = await deleteMediaFileFromR2({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: token,
    deviceId: 'dev_win',
    fileId: 'doc_pdf_1',
    fetchImpl,
  });
  assert.equal(del.ok, true);
});

test('Full Windows -> Cloudflare (D1 + R2) -> Android sync, skip unchanged, conflict detection, and tombstone delete', async () => {
  const { fetchImpl, stores } = createFakeCloudflareEnv();

  // Compte unique partagé entre Windows et Android
  const winAuth = await registerCloudAccount({
    workerUrl: WORKER_URL,
    email: 'student@lk.test',
    password: 'MyUniversityPassword#2026',
    deviceId: 'dev_windows',
    deviceLabel: 'Windows PC',
    platform: 'web',
    fetchImpl,
  });
  const andAuth = await loginCloudAccount({
    workerUrl: WORKER_URL,
    email: 'student@lk.test',
    password: 'MyUniversityPassword#2026',
    deviceId: 'dev_android',
    deviceLabel: 'Android APK',
    platform: 'android',
    fetchImpl,
  });
  assert.ok(winAuth.token && andAuth.token);

  // Windows crée une année, une matière et 2 fichiers binaires réels (PDF + PNG)
  const winMedia = createMemoryMediaStore();
  const pdfBytes = new TextEncoder().encode('%PDF-1.4 Chapitre 1 Algorithmes').buffer;
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]).buffer;
  await winMedia.writeBlob({
    id: 'doc_pdf',
    bytes: pdfBytes,
    mimeType: 'application/pdf',
    name: 'algo-ch1.pdf',
    updatedAt: '2026-12-19T10:00:00.000Z',
    sha256: await sha256HexBuffer(pdfBytes),
  });
  await winMedia.writeBlob({
    id: 'doc_png',
    bytes: pngBytes,
    mimeType: 'image/png',
    name: 'schema.png',
    updatedAt: '2026-12-19T10:00:00.000Z',
    sha256: await sha256HexBuffer(pngBytes),
  });

  const winDb = createEmptyDatabase();
  winDb.settings.sync.workerUrl = WORKER_URL;
  winDb.settings.sync.deviceId = 'dev_windows';
  winDb.years.push({
    id: 'yr_1',
    programId: 'prog_1',
    label: '2026-2027',
    levelLabel: 'L2',
    startDate: '2026-09-01',
    endDate: '2027-06-30',
    status: 'en_cours',
    isActive: true,
    updatedAt: '2026-12-19T10:00:00.000Z',
  });
  winDb.documents.push(
    {
      id: 'doc_pdf',
      folderId: null,
      name: 'algo-ch1.pdf',
      mimeType: 'application/pdf',
      size: pdfBytes.byteLength,
      tags: ['algo'],
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
      pendingCloudUpload: true,
    },
    {
      id: 'doc_png',
      folderId: null,
      name: 'schema.png',
      mimeType: 'image/png',
      size: pngBytes.byteLength,
      tags: ['cours'],
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
      pendingCloudUpload: true,
    }
  );
  winDb.syncQueue = enqueueSyncOperation(winDb.syncQueue, 'year', 'yr_1', 'upsert', winDb.years[0]);
  winDb.syncQueue = enqueueSyncOperation(winDb.syncQueue, 'document', 'doc_pdf', 'upsert', { id: 'doc_pdf' });
  winDb.syncQueue = enqueueSyncOperation(winDb.syncQueue, 'document', 'doc_png', 'upsert', { id: 'doc_png' });

  // Synchro #1 Windows -> D1 + R2
  const push1 = await runCloudflareSync({
    db: winDb,
    bearerToken: winAuth.token,
    deviceLabel: 'Windows PC',
    platform: 'web',
    fetchImpl,
    mediaStore: winMedia,
    retryBaseDelayMs: 1,
  });
  assert.equal(push1.status, 'synced');
  assert.equal(push1.syncedVersion, 1);
  assert.equal(push1.filesUploaded, 2);
  assert.equal(push1.syncedFilesCount, 2);
  // Vérifie que le snapshot D1 ne contient AUCUN dataUrl binaire
  assert.equal(stores.snapshots.length, 1);
  assert.equal(stores.snapshots[0].payload_json.includes('data:application/pdf'), false);

  // Applique le résultat à Windows (comme UniversityContext) et relance synchro #2 -> 0 upload, 0 write D1 !
  winDb.syncQueue = mergeQueueAfterSync(winDb.syncQueue, new Set(push1.sentOperationIds), push1);
  winDb.settings.sync.lastSyncedAt = push1.syncedAt;
  winDb.settings.sync.lastSyncedVersion = push1.syncedVersion;
  winDb.settings.sync.syncedFileHashes = push1.syncedFileHashes;
  winDb.documents = winDb.documents.map((d) => ({
    ...d,
    pendingCloudUpload: false,
    cloudSha256: push1.syncedFileHashes?.[d.id],
    cloudSyncedAt: push1.syncedAt,
  }));

  const push2 = await runCloudflareSync({
    db: winDb,
    bearerToken: winAuth.token,
    fetchImpl,
    mediaStore: winMedia,
    retryBaseDelayMs: 1,
  });
  assert.equal(push2.status, 'synced');
  assert.equal(push2.syncedVersion, 1);
  assert.equal(push2.filesUploaded, 0);
  assert.equal(push2.filesSkipped, 2);

  // Android vierge se connecte -> récupère automatiquement le snapshot + les 2 fichiers R2 intacts !
  const andMedia = createMemoryMediaStore();
  const andDb = createEmptyDatabase();
  andDb.settings.sync.workerUrl = WORKER_URL;
  andDb.settings.sync.deviceId = 'dev_android';

  const andPull = await runCloudflareSync({
    db: andDb,
    bearerToken: andAuth.token,
    deviceLabel: 'Android APK',
    platform: 'android',
    fetchImpl,
    mediaStore: andMedia,
    retryBaseDelayMs: 1,
  });
  assert.equal(andPull.status, 'synced');
  assert.ok(andPull.pulledDatabase);
  assert.equal(andPull.pulledDatabase!.years.length, 1);
  assert.equal(andPull.filesDownloaded, 2);
  assert.equal(andMedia.records.size, 2);
  assert.equal(
    await sha256HexBuffer(andMedia.records.get('doc_pdf')!.bytes),
    await sha256HexBuffer(pdfBytes)
  );
  assert.equal(
    await sha256HexBuffer(andMedia.records.get('doc_png')!.bytes),
    await sha256HexBuffer(pngBytes)
  );

  // Suppression définitive sur Windows -> tombstone propagé vers R2 puis vers Android
  winDb.documents = winDb.documents.filter((d) => d.id !== 'doc_png');
  winDb.syncQueue = enqueueSyncOperation(winDb.syncQueue, 'document', 'doc_png', 'delete', undefined);
  const delPush = await runCloudflareSync({
    db: winDb,
    bearerToken: winAuth.token,
    fetchImpl,
    mediaStore: winMedia,
    retryBaseDelayMs: 1,
  });
  assert.equal(delPush.status, 'synced');
  assert.equal(delPush.filesDeleted, 1);

  // Android a maintenant une modif divergente locale -> conflit détecté sans écrasement silencieux !
  const syncedAndDb = {
    ...andPull.pulledDatabase!,
    settings: {
      ...andDb.settings,
      sync: {
        ...andDb.settings.sync,
        lastSyncedAt: andPull.syncedAt,
        lastSyncedVersion: andPull.syncedVersion,
        conflictStrategy: 'ask' as const,
      },
    },
    syncQueue: enqueueSyncOperation([], 'year', 'yr_1', 'upsert', { label: 'Modif Android' }),
  };
  const conflictRes = await runCloudflareSync({
    db: syncedAndDb,
    bearerToken: andAuth.token,
    fetchImpl,
    mediaStore: andMedia,
    retryBaseDelayMs: 1,
  });
  assert.equal(conflictRes.status, 'conflict');

  // Si Android accepte la version distante (sans modif locale), la suppression R2 est propagée localement
  const cleanPullRes = await runCloudflareSync({
    db: { ...syncedAndDb, syncQueue: [] },
    bearerToken: andAuth.token,
    fetchImpl,
    mediaStore: andMedia,
    retryBaseDelayMs: 1,
  });
  assert.equal(cleanPullRes.status, 'synced');
  assert.equal(andMedia.records.has('doc_png'), false);
  assert.equal(andMedia.records.has('doc_pdf'), true);

  // Vérifie le statut / quotas / historique serveur
  const status = await fetchCloudStatus({
    workerUrl: WORKER_URL,
    namespace: 'default',
    bearerToken: winAuth.token,
    deviceId: 'dev_windows',
    fetchImpl,
  });
  assert.equal(status.ok, true);
  if (status.ok) {
    assert.equal(status.snapshotVersion, 2);
    assert.equal(status.filesCount, 1);
    assert.equal(status.deletedFilesCount, 1);
    assert.equal(status.devices.length, 2);
    assert.ok(status.recentHistory.length >= 4);
  }
});

test('Partial R2 upload failure retains failed op in queue and resumes cleanly without re-uploading succeeded files', async () => {
  const { fetchImpl } = createFakeCloudflareEnv();
  const auth = await registerCloudAccount({
    workerUrl: WORKER_URL,
    email: 'resume@lk.test',
    password: 'StrongPassword#2026!',
    deviceId: 'dev_win',
    fetchImpl,
  });

  const media = createMemoryMediaStore();
  const f1 = new TextEncoder().encode('File 1 content').buffer;
  const f2 = new TextEncoder().encode('File 2 content').buffer;
  await media.writeBlob({
    id: 'doc_1',
    bytes: f1,
    mimeType: 'text/plain',
    name: 'f1.txt',
    updatedAt: '2026-12-19T10:00:00.000Z',
    sha256: await sha256HexBuffer(f1),
  });
  await media.writeBlob({
    id: 'doc_2',
    bytes: f2,
    mimeType: 'text/plain',
    name: 'f2.txt',
    updatedAt: '2026-12-19T10:00:00.000Z',
    sha256: await sha256HexBuffer(f2),
  });

  const db = createEmptyDatabase();
  db.settings.sync.workerUrl = WORKER_URL;
  db.settings.sync.deviceId = 'dev_win';
  db.documents.push(
    {
      id: 'doc_1',
      folderId: null,
      name: 'f1.txt',
      mimeType: 'text/plain',
      size: f1.byteLength,
      tags: [],
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
    },
    {
      id: 'doc_2',
      folderId: null,
      name: 'f2.txt',
      mimeType: 'text/plain',
      size: f2.byteLength,
      tags: [],
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
    }
  );
  db.syncQueue = enqueueSyncOperation(db.syncQueue, 'document', 'doc_1', 'upsert', {});
  db.syncQueue = enqueueSyncOperation(db.syncQueue, 'document', 'doc_2', 'upsert', {});

  // Injecte une panne réseau temporaire uniquement sur doc_2
  const flakyFetch: FetchLike = async (url, init) => {
    if (url.includes('/files/doc_2') && init?.method === 'PUT') {
      return new Response(JSON.stringify({ ok: false, error: 'Coupure temporaire R2' }), { status: 503 });
    }
    return fetchImpl(url, init);
  };

  const res1 = await runCloudflareSync({
    db,
    bearerToken: auth.token,
    fetchImpl: flakyFetch,
    mediaStore: media,
    retryBaseDelayMs: 1,
  });
  assert.equal(res1.status, 'synced');
  assert.equal(res1.filesUploaded, 1);
  assert.equal(res1.failedFileOperations?.length, 1);
  assert.equal(res1.failedFileOperations?.[0].entityId, 'doc_2');

  const mergedQueue = mergeQueueAfterSync(db.syncQueue, new Set(res1.sentOperationIds), res1);
  assert.equal(mergedQueue.length, 1);
  assert.equal(mergedQueue[0].entityId, 'doc_2');
  assert.equal(mergedQueue[0].attempts, 1);

  // Reprise après retour réseau : doc_1 est ignoré (SHA-256), doc_2 est envoyé !
  db.syncQueue = mergedQueue;
  db.settings.sync.lastSyncedVersion = res1.syncedVersion;
  db.settings.sync.syncedFileHashes = res1.syncedFileHashes;

  const res2 = await runCloudflareSync({
    db,
    bearerToken: auth.token,
    fetchImpl,
    mediaStore: media,
    retryBaseDelayMs: 1,
  });
  assert.equal(res2.status, 'synced');
  assert.equal(res2.filesUploaded, 1);
  assert.equal(res2.filesSkipped, 1);
  assert.equal(res2.failedFileOperations?.length ?? 0, 0);
  const finalQueue = mergeQueueAfterSync(db.syncQueue, new Set(res2.sentOperationIds), res2);
  assert.equal(finalQueue.length, 0);
});

test('Debounced batch scheduler groups rapid edits into a single sync request', async () => {
  let calls = 0;
  const scheduler = createDebouncedBatchScheduler(() => {
    calls += 1;
  }, 40, 200);

  for (let i = 0; i < 8; i++) {
    scheduler.schedule();
  }
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(calls, 1);
});
