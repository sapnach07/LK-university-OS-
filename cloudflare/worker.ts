/**
 * LK University OS — Adaptateur Backend Cloudflare Workers (D1 + R2 + KV)
 *
 * Prêt pour déploiement manuel sur le forfait gratuit Cloudflare (aucun déploiement automatique).
 * Garantie sécurité :
 *  - Authentification réelle email/mot de passe (PBKDF2-HMAC-SHA256, sel aléatoire par utilisateur)
 *  - Jeton de session opaque aléatoire, stocké côté serveur UNIQUEMENT sous forme de SHA-256
 *  - CORS restreint à ALLOWED_ORIGINS (aucun wildcard '*' sur les routes authentifiées)
 *  - Requêtes D1 strictement paramétrées et isolées par user_id + namespace
 *  - Validation SHA-256 de bout en bout sur les snapshots D1 et les fichiers binaires R2
 *  - Refus explicite des données binaires inline dans les snapshots D1
 */

export interface D1PreparedStatementLike {
  bind: (...args: unknown[]) => D1PreparedStatementLike;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>;
  run: () => Promise<{ success: boolean }>;
}

export interface D1DatabaseLike {
  prepare: (sql: string) => D1PreparedStatementLike;
}

export interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array> | null;
  arrayBuffer: () => Promise<ArrayBuffer>;
  size: number;
  etag?: string;
  httpMetadata?: { contentType?: string };
  customMetadata?: Record<string, string>;
}

export interface R2BucketLike {
  put: (
    key: string,
    value: ArrayBuffer | Uint8Array | ReadableStream | string,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
    }
  ) => Promise<unknown>;
  get: (key: string) => Promise<R2ObjectBodyLike | null>;
  head?: (key: string) => Promise<{
    size: number;
    etag?: string;
    httpMetadata?: { contentType?: string };
    customMetadata?: Record<string, string>;
  } | null>;
  delete: (key: string) => Promise<void>;
}

export interface KVNamespaceLike {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
  delete?: (key: string) => Promise<void>;
}

export interface Env {
  DB?: D1DatabaseLike;
  FILES_BUCKET?: R2BucketLike;
  META_KV?: KVNamespaceLike;
  /** Liste séparée par des virgules des origines autorisées (ex. https://app.example.com,capacitor://localhost) */
  ALLOWED_ORIGINS?: string;
  /** Optionnel : poivre secret (via `wrangler secret put SESSION_PEPPER`) pour durcir le hachage des sessions */
  SESSION_PEPPER?: string;
  /** "true" pour autoriser l'inscription de plusieurs utilisateurs ; par défaut seul le premier compte peut s'inscrire librement */
  ALLOW_OPEN_SIGNUP?: string;
  /** Limite max par fichier R2 en octets (défaut : 25 Mo) */
  MAX_FILE_BYTES?: string;
  /** Quota R2 par utilisateur en octets (défaut : 500 Mo pour rester largement sous les 10 Go gratuits) */
  MAX_USER_R2_BYTES?: string;
  /** Durée de vie des sessions en jours (défaut : 30) */
  SESSION_TTL_DAYS?: string;
}

const DEFAULT_MAX_D1_SNAPSHOT_BYTES = 1_500_000; // Sécurité sous la limite par ligne/requête D1
const DEFAULT_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 Mo par fichier
const DEFAULT_MAX_USER_R2_BYTES = 500 * 1024 * 1024; // 500 Mo par utilisateur (forfait gratuit R2 : 10 Go total)
const DEFAULT_SESSION_TTL_DAYS = 30;
const D1_FREE_STORAGE_BYTES = 5 * 1024 * 1024 * 1024; // 5 Go (référence d'affichage)
const R2_FREE_STORAGE_BYTES = 10 * 1024 * 1024 * 1024; // 10 Go (référence d'affichage)
const PBKDF2_ITERATIONS = 100_000;
const AUTH_RATE_LIMIT_MAX = 12;
const AUTH_RATE_LIMIT_WINDOW_SEC = 900; // 15 min

const SAFE_NAMESPACE_RE = /^[a-zA-Z0-9._-]{1,64}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

interface AuthContext {
  userId: string;
  email: string;
  displayName: string;
  deviceId: string;
  tokenHash: string;
}

interface SnapshotRow {
  user_id: string;
  namespace: string;
  version: number;
  updated_at: string;
  device_id: string;
  checksum: string;
  size_bytes: number;
  payload_json: string;
}

interface DocumentMetaRow {
  id: string;
  namespace: string;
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

function parseAllowedOrigins(env: Env): string[] {
  const raw = env.ALLOWED_ORIGINS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o.length > 0 && o !== '*');
}

function resolveCorsOrigin(request: Request, env: Env): { allowed: boolean; originHeader: string | null } {
  const reqOrigin = request.headers.get('Origin')?.trim().replace(/\/+$/, '') || '';
  if (!reqOrigin) {
    // Requête serveur-à-serveur / native sans en-tête Origin
    return { allowed: true, originHeader: null };
  }
  const allowlist = parseAllowedOrigins(env);
  if (allowlist.includes(reqOrigin)) {
    return { allowed: true, originHeader: reqOrigin };
  }
  return { allowed: false, originHeader: null };
}

function buildCorsHeaders(originHeader: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Device-Id, X-Device-Label, X-Device-Platform, X-File-SHA256, X-File-Name, X-File-Updated-At',
    'Access-Control-Expose-Headers':
      'X-File-SHA256, X-File-Size, X-File-Status, X-Original-Name, X-File-Version, ETag',
    'X-Content-Type-Options': 'nosniff',
  };
  if (originHeader) {
    headers['Access-Control-Allow-Origin'] = originHeader;
  }
  return headers;
}

function jsonResponse(
  data: unknown,
  status: number,
  originHeader: string | null,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(originHeader),
      ...(extraHeaders || {}),
    },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let mismatch = a.length === b.length ? 0 : 1;
  for (let i = 0; i < len; i++) {
    mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return mismatch === 0;
}

async function sha256HexBytes(input: ArrayBuffer | Uint8Array): Promise<string> {
  const view = input instanceof Uint8Array ? input : new Uint8Array(input);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

async function sha256HexText(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  return sha256HexBytes(encoded);
}

async function hashPasswordPbkdf2(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const saltBytes = hexToBytes(saltHex);
  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltCopy.buffer,
      iterations,
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function randomHex(byteLength = 32): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function hashSessionToken(token: string, env: Env): Promise<string> {
  const pepper = env.SESSION_PEPPER || 'lk-university-os-session-v1';
  return sha256HexText(`${pepper}:${token}`);
}

function sanitizeId(raw: string | null | undefined, regex = SAFE_ID_RE): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!regex.test(trimmed)) return null;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return null;
  return trimmed;
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 180 || !EMAIL_RE.test(email)) return null;
  return email;
}

function getNumericEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = raw ? Number(raw) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function payloadContainsInlineBinary(payloadJson: string): boolean {
  // Rapide et strict : rejette tout fichier binaire encodé en data:...;base64, dans le snapshot JSON D1
  if (!payloadJson.includes('data:')) return false;
  try {
    const parsed = JSON.parse(payloadJson) as {
      documents?: Array<{ dataUrl?: string }>;
      sessions?: Array<{ attachments?: Array<{ dataUrl?: string }> }>;
      trash?: Array<{ entityType?: string; payload?: { dataUrl?: string } }>;
    };
    if (Array.isArray(parsed.documents)) {
      if (parsed.documents.some((d) => typeof d?.dataUrl === 'string' && d.dataUrl.startsWith('data:'))) {
        return true;
      }
    }
    if (Array.isArray(parsed.sessions)) {
      for (const s of parsed.sessions) {
        if (
          Array.isArray(s?.attachments) &&
          s.attachments.some((a) => typeof a?.dataUrl === 'string' && a.dataUrl.startsWith('data:'))
        ) {
          return true;
        }
      }
    }
    if (Array.isArray(parsed.trash)) {
      for (const t of parsed.trash) {
        if (
          t?.entityType === 'document' &&
          typeof t?.payload?.dataUrl === 'string' &&
          t.payload.dataUrl.startsWith('data:')
        ) {
          return true;
        }
      }
    }
  } catch {
    return /"dataUrl"\s*:\s*"data:/i.test(payloadJson);
  }
  return false;
}

async function checkAuthRateLimit(request: Request, env: Env, email: string): Promise<boolean> {
  if (!env.META_KV) return true;
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const keyHash = await sha256HexText(`${ip}:${email}`);
    const key = `rl:auth:${keyHash.slice(0, 24)}`;
    const raw = await env.META_KV.get(key);
    const count = raw ? Number(raw) : 0;
    if (Number.isFinite(count) && count >= AUTH_RATE_LIMIT_MAX) {
      return false;
    }
    await env.META_KV.put(key, String((Number.isFinite(count) ? count : 0) + 1), {
      expirationTtl: AUTH_RATE_LIMIT_WINDOW_SEC,
    });
    return true;
  } catch {
    return true;
  }
}

async function resetAuthRateLimit(request: Request, env: Env, email: string): Promise<void> {
  if (!env.META_KV?.delete) return;
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const keyHash = await sha256HexText(`${ip}:${email}`);
    await env.META_KV.delete(`rl:auth:${keyHash.slice(0, 24)}`);
  } catch {
    // Ignore KV cleanup errors
  }
}

async function authenticateRequest(request: Request, env: Env): Promise<AuthContext | null> {
  if (!env.DB) return null;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const rawToken = header.slice('Bearer '.length).trim();
  if (rawToken.length < 32 || rawToken.length > 256) return null;

  const tokenHash = await hashSessionToken(rawToken, env);
  const row = await env.DB.prepare(
    `SELECT s.token_hash, s.user_id, s.device_id, s.expires_at, s.revoked_at, u.email, u.display_name
     FROM lk_sessions s
     INNER JOIN lk_users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first<{
      token_hash: string;
      user_id: string;
      device_id: string;
      expires_at: string;
      revoked_at: string | null;
      email: string;
      display_name: string;
    }>();

  if (!row) return null;
  if (row.revoked_at) return null;
  if (Date.parse(row.expires_at) <= Date.now()) return null;

  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    deviceId: row.device_id,
    tokenHash: row.token_hash,
  };
}

async function writeAuditRow(
  env: Env,
  params: {
    userId: string;
    namespace: string;
    deviceId: string;
    direction: 'push' | 'pull' | 'file_upload' | 'file_download' | 'file_delete' | 'conflict';
    status: 'succes' | 'echec' | 'conflit';
    itemsCount?: number;
    filesCount?: number;
    bytesTransferred?: number;
    message: string;
  }
): Promise<void> {
  if (!env.DB) return;
  try {
    await env.DB.prepare(
      `INSERT INTO lk_sync_audit
       (id, user_id, namespace, device_id, direction, status, items_count, files_count, bytes_transferred, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `aud_${randomHex(8)}`,
        params.userId,
        params.namespace,
        params.deviceId,
        params.direction,
        params.status,
        params.itemsCount ?? 0,
        params.filesCount ?? 0,
        params.bytesTransferred ?? 0,
        params.message.slice(0, 300),
        new Date().toISOString()
      )
      .run();
  } catch {
    // Ne bloque jamais une sync si l'audit échoue
  }
}

async function recordDevice(
  env: Env,
  userId: string,
  deviceId: string,
  label: string,
  platform: string,
  syncedVersion?: number
): Promise<void> {
  if (!env.DB) return;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO lk_devices (user_id, id, label, platform, last_seen_at, last_synced_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, id) DO UPDATE SET
       label = CASE WHEN excluded.label <> '' THEN excluded.label ELSE lk_devices.label END,
       platform = CASE WHEN excluded.platform <> 'unknown' THEN excluded.platform ELSE lk_devices.platform END,
       last_seen_at = excluded.last_seen_at,
       last_synced_version = MAX(lk_devices.last_synced_version, excluded.last_synced_version)`
  )
    .bind(
      userId,
      deviceId,
      label.slice(0, 80),
      platform.slice(0, 40) || 'unknown',
      now,
      syncedVersion ?? 0,
      now
    )
    .run();
}

async function createSessionForUser(
  env: Env,
  userId: string,
  deviceId: string,
  deviceLabel: string
): Promise<{ token: string; expiresAt: string }> {
  const token = randomHex(32);
  const tokenHash = await hashSessionToken(token, env);
  const ttlDays = getNumericEnv(env.SESSION_TTL_DAYS, DEFAULT_SESSION_TTL_DAYS, 1, 90);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 86_400_000).toISOString();

  await env.DB!.prepare(
    `INSERT INTO lk_sessions (token_hash, user_id, device_id, device_label, expires_at, created_at, revoked_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`
  )
    .bind(tokenHash, userId, deviceId, deviceLabel.slice(0, 80), expiresAt, now.toISOString())
    .run();

  return { token, expiresAt };
}

async function computeQuotaSummary(env: Env, userId: string, namespace: string) {
  const snapshotRow = await env.DB!.prepare(
    `SELECT version, updated_at, device_id, checksum, size_bytes
     FROM lk_snapshots WHERE user_id = ? AND namespace = ?`
  )
    .bind(userId, namespace)
    .first<{
      version: number;
      updated_at: string;
      device_id: string;
      checksum: string;
      size_bytes: number;
    }>();

  const filesAgg = await env.DB!.prepare(
    `SELECT
       COUNT(CASE WHEN status = 'active' THEN 1 END) AS active_count,
       COUNT(CASE WHEN status = 'deleted' THEN 1 END) AS deleted_count,
       COALESCE(SUM(CASE WHEN status = 'active' THEN size_bytes ELSE 0 END), 0) AS active_bytes
     FROM lk_documents_meta
     WHERE user_id = ? AND namespace = ?`
  )
    .bind(userId, namespace)
    .first<{ active_count: number; deleted_count: number; active_bytes: number }>();

  const opsAgg = await env.DB!.prepare(
    `SELECT COUNT(*) AS ops_count FROM lk_sync_operations WHERE user_id = ? AND namespace = ?`
  )
    .bind(userId, namespace)
    .first<{ ops_count: number }>();

  const userR2Agg = await env.DB!.prepare(
    `SELECT COALESCE(SUM(size_bytes), 0) AS total_bytes
     FROM lk_documents_meta
     WHERE user_id = ? AND status = 'active'`
  )
    .bind(userId)
    .first<{ total_bytes: number }>();

  const maxFileBytes = getNumericEnv(env.MAX_FILE_BYTES, DEFAULT_MAX_FILE_BYTES, 1024, 100 * 1024 * 1024);
  const maxUserR2Bytes = getNumericEnv(
    env.MAX_USER_R2_BYTES,
    DEFAULT_MAX_USER_R2_BYTES,
    1024 * 1024,
    R2_FREE_STORAGE_BYTES
  );

  const snapshotBytes = Number(snapshotRow?.size_bytes ?? 0);
  const filesBytes = Number(filesAgg?.active_bytes ?? 0);
  const userTotalR2Bytes = Number(userR2Agg?.total_bytes ?? 0);
  const r2UsageRatio = maxUserR2Bytes > 0 ? userTotalR2Bytes / maxUserR2Bytes : 0;

  const warnings: string[] = [];
  if (r2UsageRatio >= 0.85) {
    warnings.push(
      `Stockage R2 proche du quota configuré (${Math.round(r2UsageRatio * 100)} %). Pensez à libérer des fichiers ou archiver localement.`
    );
  }
  if (snapshotBytes >= DEFAULT_MAX_D1_SNAPSHOT_BYTES * 0.8) {
    warnings.push('Snapshot D1 volumineux (> 80 % du seuil de sécurité de 1,5 Mo).');
  }

  return {
    snapshotVersion: Number(snapshotRow?.version ?? 0),
    snapshotUpdatedAt: snapshotRow?.updated_at ?? null,
    snapshotDeviceId: snapshotRow?.device_id ?? null,
    snapshotChecksum: snapshotRow?.checksum ?? null,
    snapshotBytes,
    filesCount: Number(filesAgg?.active_count ?? 0),
    deletedFilesCount: Number(filesAgg?.deleted_count ?? 0),
    filesBytes,
    userTotalR2Bytes,
    operationsCount: Number(opsAgg?.ops_count ?? 0),
    limits: {
      maxD1SnapshotBytes: DEFAULT_MAX_D1_SNAPSHOT_BYTES,
      maxFileBytes,
      maxUserR2Bytes,
      d1FreeReferenceBytes: D1_FREE_STORAGE_BYTES,
      r2FreeReferenceBytes: R2_FREE_STORAGE_BYTES,
    },
    warnings,
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = resolveCorsOrigin(request, env);

    if (request.method === 'OPTIONS') {
      if (!cors.allowed) {
        return jsonResponse({ ok: false, error: 'Origine CORS non autorisée.' }, 403, null);
      }
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(cors.originHeader),
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Health check public (sans données sensibles ni secrets exposés)
    if (path === '/health' && request.method === 'GET') {
      return jsonResponse(
        {
          ok: true,
          service: 'lk-university-os-worker',
          version: '2.0',
          bindings: {
            d1: Boolean(env.DB),
            r2: Boolean(env.FILES_BUCKET),
            kv: Boolean(env.META_KV),
            corsConfigured: parseAllowedOrigins(env).length > 0,
            openSignup: env.ALLOW_OPEN_SIGNUP === 'true',
          },
        },
        200,
        cors.originHeader
      );
    }

    // Bloque strictement toute origine non listée dans ALLOWED_ORIGINS sur les routes API
    if (!cors.allowed) {
      return jsonResponse(
        { ok: false, code: 'CORS_FORBIDDEN', error: 'Origine non autorisée par ALLOWED_ORIGINS.' },
        403,
        null
      );
    }

    if (!env.DB) {
      return jsonResponse(
        { ok: false, code: 'D1_MISSING', error: 'Base Cloudflare D1 non liée dans wrangler.toml.' },
        503,
        cors.originHeader
      );
    }

    try {
      // -----------------------------------------------------------------------
      // AUTHENTIFICATION RÉELLE (PBKDF2-SHA256 + sessions révocables)
      // -----------------------------------------------------------------------
      if (path === '/auth/register' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          email?: string;
          password?: string;
          displayName?: string;
          deviceId?: string;
          deviceLabel?: string;
          platform?: string;
        } | null;

        const email = normalizeEmail(body?.email);
        const password = typeof body?.password === 'string' ? body.password : '';
        const deviceId = sanitizeId(body?.deviceId) || sanitizeId(request.headers.get('X-Device-Id')) || `dev_${randomHex(6)}`;
        const deviceLabel = typeof body?.deviceLabel === 'string' ? body.deviceLabel.trim().slice(0, 80) : 'Appareil LK';
        const platform = typeof body?.platform === 'string' ? body.platform.trim().slice(0, 40) : 'web';
        const displayName = typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 80) : '';

        if (!email) {
          return jsonResponse({ ok: false, error: 'Adresse e-mail invalide.' }, 400, cors.originHeader);
        }
        if (password.length < 10) {
          return jsonResponse(
            { ok: false, error: 'Le mot de passe doit contenir au moins 10 caractères.' },
            400,
            cors.originHeader
          );
        }

        const rateOk = await checkAuthRateLimit(request, env, email);
        if (!rateOk) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'Trop de tentatives. Réessayez dans 15 minutes.' },
            429,
            cors.originHeader
          );
        }

        // Par sécurité, si ALLOW_OPEN_SIGNUP !== 'true', seul le tout premier compte propriétaire peut s'inscrire.
        const openSignup = env.ALLOW_OPEN_SIGNUP === 'true';
        if (!openSignup) {
          const userCountRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM lk_users')
            .bind()
            .first<{ cnt: number }>();
          if ((userCountRow?.cnt ?? 0) > 0) {
            return jsonResponse(
              {
                ok: false,
                code: 'SIGNUP_CLOSED',
                error:
                  'Inscription fermée sur ce Worker personnel (activez ALLOW_OPEN_SIGNUP=true si besoin).',
              },
              403,
              cors.originHeader
            );
          }
        }

        const existing = await env.DB.prepare('SELECT id FROM lk_users WHERE email = ?')
          .bind(email)
          .first<{ id: string }>();
        if (existing) {
          return jsonResponse(
            { ok: false, code: 'EMAIL_EXISTS', error: 'Un compte existe déjà avec cette adresse e-mail.' },
            409,
            cors.originHeader
          );
        }

        const userId = `usr_${randomHex(10)}`;
        const salt = randomHex(16);
        const passwordHash = await hashPasswordPbkdf2(password, salt, PBKDF2_ITERATIONS);
        const now = new Date().toISOString();

        await env.DB.prepare(
          `INSERT INTO lk_users (id, email, display_name, password_hash, password_salt, password_iterations, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(userId, email, displayName, passwordHash, salt, PBKDF2_ITERATIONS, now, now)
          .run();

        await recordDevice(env, userId, deviceId, deviceLabel, platform, 0);
        const session = await createSessionForUser(env, userId, deviceId, deviceLabel);
        await resetAuthRateLimit(request, env, email);

        return jsonResponse(
          {
            ok: true,
            token: session.token,
            expiresAt: session.expiresAt,
            deviceId,
            user: { id: userId, email, displayName },
          },
          201,
          cors.originHeader
        );
      }

      if (path === '/auth/login' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          email?: string;
          password?: string;
          deviceId?: string;
          deviceLabel?: string;
          platform?: string;
        } | null;

        const email = normalizeEmail(body?.email);
        const password = typeof body?.password === 'string' ? body.password : '';
        const deviceId = sanitizeId(body?.deviceId) || sanitizeId(request.headers.get('X-Device-Id')) || `dev_${randomHex(6)}`;
        const deviceLabel = typeof body?.deviceLabel === 'string' ? body.deviceLabel.trim().slice(0, 80) : 'Appareil LK';
        const platform = typeof body?.platform === 'string' ? body.platform.trim().slice(0, 40) : 'web';

        if (!email || !password) {
          return jsonResponse(
            { ok: false, error: 'Adresse e-mail et mot de passe requis.' },
            400,
            cors.originHeader
          );
        }

        const rateOk = await checkAuthRateLimit(request, env, email);
        if (!rateOk) {
          return jsonResponse(
            { ok: false, code: 'RATE_LIMITED', error: 'Trop de tentatives. Réessayez dans 15 minutes.' },
            429,
            cors.originHeader
          );
        }

        const user = await env.DB.prepare(
          `SELECT id, email, display_name, password_hash, password_salt, password_iterations
           FROM lk_users WHERE email = ?`
        )
          .bind(email)
          .first<{
            id: string;
            email: string;
            display_name: string;
            password_hash: string;
            password_salt: string;
            password_iterations: number;
          }>();

        if (!user) {
          return jsonResponse(
            { ok: false, code: 'INVALID_CREDENTIALS', error: 'Identifiants invalides.' },
            401,
            cors.originHeader
          );
        }

        const computed = await hashPasswordPbkdf2(
          password,
          user.password_salt,
          user.password_iterations || PBKDF2_ITERATIONS
        );
        if (!timingSafeEqualString(computed, user.password_hash)) {
          return jsonResponse(
            { ok: false, code: 'INVALID_CREDENTIALS', error: 'Identifiants invalides.' },
            401,
            cors.originHeader
          );
        }

        await recordDevice(env, user.id, deviceId, deviceLabel, platform);
        const session = await createSessionForUser(env, user.id, deviceId, deviceLabel);
        await resetAuthRateLimit(request, env, email);

        return jsonResponse(
          {
            ok: true,
            token: session.token,
            expiresAt: session.expiresAt,
            deviceId,
            user: { id: user.id, email: user.email, displayName: user.display_name },
          },
          200,
          cors.originHeader
        );
      }

      // -----------------------------------------------------------------------
      // TOUTES LES ROUTES SUIVANTES EXIGENT UNE SESSION VALIDE
      // -----------------------------------------------------------------------
      const auth = await authenticateRequest(request, env);
      if (!auth) {
        return jsonResponse(
          { ok: false, code: 'UNAUTHORIZED', error: 'Session invalide ou expirée. Connectez-vous.' },
          401,
          cors.originHeader
        );
      }

      const namespace = sanitizeId(url.searchParams.get('namespace') || 'default', SAFE_NAMESPACE_RE);
      if (!namespace) {
        return jsonResponse(
          { ok: false, error: 'Nom de namespace invalide (lettres, chiffres, ., _, - uniquement).' },
          400,
          cors.originHeader
        );
      }

      const requestDeviceId = sanitizeId(request.headers.get('X-Device-Id')) || auth.deviceId;
      const requestDeviceLabel = (request.headers.get('X-Device-Label') || '').trim().slice(0, 80);
      const requestDevicePlatform = (request.headers.get('X-Device-Platform') || 'unknown').trim().slice(0, 40);

      if (path === '/auth/logout' && request.method === 'POST') {
        await env.DB.prepare('UPDATE lk_sessions SET revoked_at = ? WHERE token_hash = ? AND user_id = ?')
          .bind(new Date().toISOString(), auth.tokenHash, auth.userId)
          .run();
        return jsonResponse({ ok: true }, 200, cors.originHeader);
      }

      if (path === '/auth/me' && request.method === 'GET') {
        const devicesRes = await env.DB.prepare(
          `SELECT id, label, platform, last_seen_at, last_synced_version, created_at
           FROM lk_devices WHERE user_id = ? ORDER BY last_seen_at DESC`
        )
          .bind(auth.userId)
          .all();
        const quota = await computeQuotaSummary(env, auth.userId, namespace);
        return jsonResponse(
          {
            ok: true,
            user: { id: auth.userId, email: auth.email, displayName: auth.displayName },
            deviceId: auth.deviceId,
            devices: devicesRes.results,
            quota,
          },
          200,
          cors.originHeader
        );
      }

      if (path === '/auth/revoke-device' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { deviceId?: string } | null;
        const targetDevice = sanitizeId(body?.deviceId);
        if (!targetDevice) {
          return jsonResponse({ ok: false, error: 'deviceId invalide.' }, 400, cors.originHeader);
        }
        await env.DB.prepare(
          `UPDATE lk_sessions SET revoked_at = ? WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL`
        )
          .bind(new Date().toISOString(), auth.userId, targetDevice)
          .run();
        return jsonResponse({ ok: true, revokedDeviceId: targetDevice }, 200, cors.originHeader);
      }

      // -----------------------------------------------------------------------
      // STATUT & QUOTAS D1 / R2 / KV
      // -----------------------------------------------------------------------
      if (path === '/sync/status' && request.method === 'GET') {
        const quota = await computeQuotaSummary(env, auth.userId, namespace);
        const devicesRes = await env.DB.prepare(
          `SELECT id, label, platform, last_seen_at, last_synced_version
           FROM lk_devices WHERE user_id = ? ORDER BY last_seen_at DESC`
        )
          .bind(auth.userId)
          .all();
        const historyRes = await env.DB.prepare(
          `SELECT id, device_id, direction, status, items_count, files_count, bytes_transferred, message, created_at
           FROM lk_sync_audit
           WHERE user_id = ? AND namespace = ?
           ORDER BY created_at DESC
           LIMIT 25`
        )
          .bind(auth.userId, namespace)
          .all();
        return jsonResponse(
          {
            ok: true,
            namespace,
            r2Bound: Boolean(env.FILES_BUCKET),
            kvBound: Boolean(env.META_KV),
            ...quota,
            devices: devicesRes.results,
            recentHistory: historyRes.results,
          },
          200,
          cors.originHeader
        );
      }

      // -----------------------------------------------------------------------
      // SYNC D1 : PULL (snapshot structuré + métadonnées fichiers R2)
      // -----------------------------------------------------------------------
      if (path === '/sync/pull' && request.method === 'GET') {
        const snapshot = await env.DB.prepare(
          `SELECT namespace, version, updated_at, device_id, checksum, size_bytes, payload_json
           FROM lk_snapshots WHERE user_id = ? AND namespace = ?`
        )
          .bind(auth.userId, namespace)
          .first<SnapshotRow>();

        const docsRes = await env.DB.prepare(
          `SELECT id, namespace, name, mime_type, size_bytes, sha256, status, version, device_id, created_at, updated_at
           FROM lk_documents_meta
           WHERE user_id = ? AND namespace = ?
           ORDER BY updated_at DESC`
        )
          .bind(auth.userId, namespace)
          .all<DocumentMetaRow>();

        await recordDevice(env, auth.userId, requestDeviceId, requestDeviceLabel, requestDevicePlatform);

        return jsonResponse(
          {
            ok: true,
            snapshot,
            documentsMeta: docsRes.results,
          },
          200,
          cors.originHeader
        );
      }

      // -----------------------------------------------------------------------
      // SYNC D1 : PUSH (optimistic concurrency + SHA-256 + refus binaire inline)
      // -----------------------------------------------------------------------
      if (path === '/sync/push' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          deviceId?: string;
          expectedVersion?: number;
          updatedAt?: string;
          checksum?: string;
          payloadJson?: string;
          operations?: Array<{
            id: string;
            entityType: string;
            entityId: string;
            operation: 'upsert' | 'delete';
            payloadJson?: string;
            clientTimestamp: string;
          }>;
        } | null;

        const deviceId = sanitizeId(body?.deviceId) || requestDeviceId;
        if (!body || !body.checksum || typeof body.payloadJson !== 'string') {
          return jsonResponse(
            { ok: false, error: 'Requête invalide : deviceId, checksum et payloadJson requis.' },
            400,
            cors.originHeader
          );
        }

        if (!SHA256_HEX_RE.test(body.checksum)) {
          return jsonResponse(
            { ok: false, code: 'INVALID_CHECKSUM', error: 'Checksum SHA-256 attendu (64 caractères hex).' },
            400,
            cors.originHeader
          );
        }

        const payloadBytes = new TextEncoder().encode(body.payloadJson).byteLength;
        if (payloadBytes > DEFAULT_MAX_D1_SNAPSHOT_BYTES) {
          return jsonResponse(
            {
              ok: false,
              code: 'SNAPSHOT_TOO_LARGE',
              error:
                'Snapshot trop volumineux pour D1 (> 1,5 Mo). Les fichiers binaires doivent être transférés via R2 (/files/).',
            },
            413,
            cors.originHeader
          );
        }

        if (payloadContainsInlineBinary(body.payloadJson)) {
          return jsonResponse(
            {
              ok: false,
              code: 'BINARY_IN_SNAPSHOT_FORBIDDEN',
              error:
                'Données binaires inline détectées dans le snapshot D1. Utilisez Cloudflare R2 (/files/:id).',
            },
            400,
            cors.originHeader
          );
        }

        const actualChecksum = await sha256HexText(body.payloadJson);
        if (!timingSafeEqualString(actualChecksum, body.checksum.toLowerCase())) {
          return jsonResponse(
            {
              ok: false,
              code: 'CHECKSUM_MISMATCH',
              error: 'Intégrité du snapshot invalide (SHA-256 différent). Écriture annulée.',
            },
            422,
            cors.originHeader
          );
        }

        const existing = await env.DB.prepare(
          'SELECT updated_at, device_id, version FROM lk_snapshots WHERE user_id = ? AND namespace = ?'
        )
          .bind(auth.userId, namespace)
          .first<{ updated_at: string; device_id: string; version: number }>();

        const currentVersion = existing?.version ?? 0;

        if (typeof body.expectedVersion === 'number' && body.expectedVersion !== currentVersion) {
          await writeAuditRow(env, {
            userId: auth.userId,
            namespace,
            deviceId,
            direction: 'conflict',
            status: 'conflit',
            itemsCount: Array.isArray(body.operations) ? body.operations.length : 0,
            message: `Conflit v${body.expectedVersion} vs serveur v${currentVersion}`,
          });
          return jsonResponse(
            {
              ok: false,
              code: 'VERSION_CONFLICT',
              error: 'Conflit de version : un autre appareil a synchronisé entre-temps.',
              serverVersion: currentVersion,
              serverUpdatedAt: existing?.updated_at ?? null,
              serverDeviceId: existing?.device_id ?? null,
            },
            409,
            cors.originHeader
          );
        }

        const nextVersion = currentVersion + 1;
        const now = new Date().toISOString();

        await env.DB.prepare(
          `INSERT INTO lk_snapshots (user_id, namespace, version, updated_at, device_id, checksum, size_bytes, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, namespace) DO UPDATE SET
             version = excluded.version,
             updated_at = excluded.updated_at,
             device_id = excluded.device_id,
             checksum = excluded.checksum,
             size_bytes = excluded.size_bytes,
             payload_json = excluded.payload_json`
        )
          .bind(
            auth.userId,
            namespace,
            nextVersion,
            body.updatedAt || now,
            deviceId,
            actualChecksum,
            payloadBytes,
            body.payloadJson
          )
          .run();

        let opCount = 0;
        if (Array.isArray(body.operations)) {
          const safeOps = body.operations.slice(0, 500); // Garde-fou quota écritures D1
          for (const op of safeOps) {
            const safeOpId = sanitizeId(op.id);
            if (!safeOpId || !op.entityType || !op.entityId) continue;
            if (op.operation !== 'upsert' && op.operation !== 'delete') continue;
            await env.DB.prepare(
              `INSERT OR IGNORE INTO lk_sync_operations
               (user_id, id, namespace, entity_type, entity_id, operation, payload_json, client_timestamp, server_timestamp, device_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
              .bind(
                auth.userId,
                safeOpId,
                namespace,
                String(op.entityType).slice(0, 64),
                String(op.entityId).slice(0, 128),
                op.operation,
                typeof op.payloadJson === 'string' ? op.payloadJson.slice(0, 16_000) : null,
                op.clientTimestamp || now,
                now,
                deviceId
              )
              .run();
            opCount += 1;
          }
        }

        await recordDevice(env, auth.userId, deviceId, requestDeviceLabel, requestDevicePlatform, nextVersion);

        if (env.META_KV) {
          await env.META_KV.put(
            `last_sync:${auth.userId}:${namespace}`,
            JSON.stringify({ updatedAt: now, version: nextVersion, checksum: actualChecksum, deviceId }),
            { expirationTtl: 86_400 * 30 }
          );
        }

        await writeAuditRow(env, {
          userId: auth.userId,
          namespace,
          deviceId,
          direction: 'push',
          status: 'succes',
          itemsCount: opCount,
          bytesTransferred: payloadBytes,
          message: `Snapshot v${nextVersion} enregistré (${opCount} op.)`,
        });

        return jsonResponse(
          { ok: true, version: nextVersion, syncedAt: now, checksum: actualChecksum, sizeBytes: payloadBytes },
          200,
          cors.originHeader
        );
      }

      // -----------------------------------------------------------------------
      // STOCKAGE R2 : LISTE + HEAD + PUT (SHA-256) + GET + DELETE (tombstone)
      // -----------------------------------------------------------------------
      if (path === '/files' && request.method === 'GET') {
        const docsRes = await env.DB.prepare(
          `SELECT id, namespace, name, mime_type, size_bytes, sha256, status, version, device_id, created_at, updated_at
           FROM lk_documents_meta
           WHERE user_id = ? AND namespace = ?
           ORDER BY updated_at DESC`
        )
          .bind(auth.userId, namespace)
          .all<DocumentMetaRow>();
        return jsonResponse(
          {
            ok: true,
            r2Bound: Boolean(env.FILES_BUCKET),
            files: docsRes.results,
          },
          200,
          cors.originHeader
        );
      }

      if (path.startsWith('/files/')) {
        if (!env.FILES_BUCKET) {
          return jsonResponse(
            { ok: false, code: 'R2_MISSING', error: 'Bucket Cloudflare R2 non lié dans wrangler.toml.' },
            503,
            cors.originHeader
          );
        }

        let decodedId: string;
        try {
          decodedId = decodeURIComponent(path.slice('/files/'.length));
        } catch {
          return jsonResponse({ ok: false, error: 'Identifiant de fichier invalide.' }, 400, cors.originHeader);
        }
        const fileId = sanitizeId(decodedId);
        if (!fileId) {
          return jsonResponse(
            { ok: false, code: 'INVALID_FILE_ID', error: 'Identifiant de fichier non autorisé.' },
            400,
            cors.originHeader
          );
        }

        const r2Key = `${auth.userId}/${namespace}/${fileId}`;
        const now = new Date().toISOString();

        if (request.method === 'HEAD') {
          const meta = await env.DB.prepare(
            `SELECT name, mime_type, size_bytes, sha256, status, version
             FROM lk_documents_meta
             WHERE user_id = ? AND namespace = ? AND id = ?`
          )
            .bind(auth.userId, namespace, fileId)
            .first<{
              name: string;
              mime_type: string;
              size_bytes: number;
              sha256: string;
              status: 'active' | 'deleted';
              version: number;
            }>();
          if (!meta) {
            return new Response(null, { status: 404, headers: buildCorsHeaders(cors.originHeader) });
          }
          return new Response(null, {
            status: 200,
            headers: {
              ...buildCorsHeaders(cors.originHeader),
              'Content-Type': meta.mime_type,
              'X-File-SHA256': meta.sha256,
              'X-File-Size': String(meta.size_bytes),
              'X-File-Status': meta.status,
              'X-File-Version': String(meta.version),
              'X-Original-Name': encodeURIComponent(meta.name),
            },
          });
        }

        if (request.method === 'PUT') {
          const expectedSha = (request.headers.get('X-File-SHA256') || '').trim().toLowerCase();
          if (!SHA256_HEX_RE.test(expectedSha)) {
            return jsonResponse(
              {
                ok: false,
                code: 'MISSING_SHA256',
                error: 'En-tête X-File-SHA256 requis (64 caractères hexadécimaux) pour vérifier l’intégrité.',
              },
              400,
              cors.originHeader
            );
          }

          const maxFileBytes = getNumericEnv(
            env.MAX_FILE_BYTES,
            DEFAULT_MAX_FILE_BYTES,
            1024,
            100 * 1024 * 1024
          );
          const contentLengthHeader = Number(request.headers.get('Content-Length') || 0);
          if (contentLengthHeader > maxFileBytes) {
            return jsonResponse(
              {
                ok: false,
                code: 'FILE_TOO_LARGE',
                error: `Fichier trop volumineux (max ${Math.round(maxFileBytes / (1024 * 1024))} Mo).`,
              },
              413,
              cors.originHeader
            );
          }

          const contentType =
            (request.headers.get('Content-Type') || 'application/octet-stream').split(';')[0].trim() ||
            'application/octet-stream';
          const rawName = request.headers.get('X-File-Name') || fileId;
          let originalName = fileId;
          try {
            originalName = decodeURIComponent(rawName).slice(0, 200);
          } catch {
            originalName = rawName.slice(0, 200);
          }

          const buffer = await request.arrayBuffer();
          if (buffer.byteLength > maxFileBytes) {
            return jsonResponse(
              {
                ok: false,
                code: 'FILE_TOO_LARGE',
                error: `Fichier trop volumineux (max ${Math.round(maxFileBytes / (1024 * 1024))} Mo).`,
              },
              413,
              cors.originHeader
            );
          }

          // Vérification réelle d'intégrité SHA-256 côté Worker
          const actualSha = await sha256HexBytes(buffer);
          if (!timingSafeEqualString(actualSha, expectedSha)) {
            await writeAuditRow(env, {
              userId: auth.userId,
              namespace,
              deviceId: requestDeviceId,
              direction: 'file_upload',
              status: 'echec',
              filesCount: 0,
              bytesTransferred: buffer.byteLength,
              message: `SHA-256 invalide pour ${originalName}`,
            });
            return jsonResponse(
              {
                ok: false,
                code: 'CHECKSUM_MISMATCH',
                error: 'Intégrité du fichier corrompue pendant le transfert (SHA-256 différent).',
              },
              422,
              cors.originHeader
            );
          }

          // Vérification du quota R2 configuré (évite les dépassements du forfait gratuit)
          const existingMeta = await env.DB.prepare(
            `SELECT size_bytes, sha256, status, version FROM lk_documents_meta
             WHERE user_id = ? AND namespace = ? AND id = ?`
          )
            .bind(auth.userId, namespace, fileId)
            .first<{ size_bytes: number; sha256: string; status: 'active' | 'deleted'; version: number }>();

          // Si fichier identique déjà actif sur R2, on évite une écriture R2 inutile (économie quota)
          if (existingMeta && existingMeta.status === 'active' && existingMeta.sha256 === actualSha) {
            return jsonResponse(
              {
                ok: true,
                skipped: true,
                id: fileId,
                sha256: actualSha,
                sizeBytes: existingMeta.size_bytes,
                version: existingMeta.version,
              },
              200,
              cors.originHeader
            );
          }

          const maxUserR2Bytes = getNumericEnv(
            env.MAX_USER_R2_BYTES,
            DEFAULT_MAX_USER_R2_BYTES,
            1024 * 1024,
            R2_FREE_STORAGE_BYTES
          );
          const usageRow = await env.DB.prepare(
            `SELECT COALESCE(SUM(size_bytes), 0) AS total_bytes
             FROM lk_documents_meta
             WHERE user_id = ? AND status = 'active' AND NOT (namespace = ? AND id = ?)`
          )
            .bind(auth.userId, namespace, fileId)
            .first<{ total_bytes: number }>();

          if (Number(usageRow?.total_bytes ?? 0) + buffer.byteLength > maxUserR2Bytes) {
            return jsonResponse(
              {
                ok: false,
                code: 'QUOTA_EXCEEDED',
                error: `Quota R2 configuré atteint (${Math.round(maxUserR2Bytes / (1024 * 1024))} Mo). Supprimez des fichiers ou augmentez MAX_USER_R2_BYTES.`,
              },
              507,
              cors.originHeader
            );
          }

          await env.FILES_BUCKET.put(r2Key, buffer, {
            httpMetadata: { contentType },
            customMetadata: {
              sha256: actualSha,
              originalName,
              userId: auth.userId,
              namespace,
            },
          });

          const nextVersion = (existingMeta?.version ?? 0) + 1;
          await env.DB.prepare(
            `INSERT INTO lk_documents_meta
             (user_id, namespace, id, name, mime_type, size_bytes, sha256, r2_key, status, version, device_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
             ON CONFLICT(user_id, namespace, id) DO UPDATE SET
               name = excluded.name,
               mime_type = excluded.mime_type,
               size_bytes = excluded.size_bytes,
               sha256 = excluded.sha256,
               r2_key = excluded.r2_key,
               status = 'active',
               version = excluded.version,
               device_id = excluded.device_id,
               updated_at = excluded.updated_at`
          )
            .bind(
              auth.userId,
              namespace,
              fileId,
              originalName,
              contentType,
              buffer.byteLength,
              actualSha,
              r2Key,
              nextVersion,
              requestDeviceId,
              now,
              now
            )
            .run();

          await writeAuditRow(env, {
            userId: auth.userId,
            namespace,
            deviceId: requestDeviceId,
            direction: 'file_upload',
            status: 'succes',
            filesCount: 1,
            bytesTransferred: buffer.byteLength,
            message: `Fichier ${originalName} envoyé vers R2`,
          });

          return jsonResponse(
            {
              ok: true,
              id: fileId,
              sha256: actualSha,
              sizeBytes: buffer.byteLength,
              version: nextVersion,
              updatedAt: now,
            },
            200,
            cors.originHeader
          );
        }

        if (request.method === 'GET') {
          const meta = await env.DB.prepare(
            `SELECT name, mime_type, size_bytes, sha256, r2_key, status, version
             FROM lk_documents_meta
             WHERE user_id = ? AND namespace = ? AND id = ?`
          )
            .bind(auth.userId, namespace, fileId)
            .first<{
              name: string;
              mime_type: string;
              size_bytes: number;
              sha256: string;
              r2_key: string;
              status: 'active' | 'deleted';
              version: number;
            }>();

          if (!meta || meta.status !== 'active') {
            return jsonResponse({ ok: false, error: 'Fichier introuvable.' }, 404, cors.originHeader);
          }

          const obj = await env.FILES_BUCKET.get(meta.r2_key);
          if (!obj) {
            return jsonResponse(
              { ok: false, error: 'Objet R2 absent ou temporairement indisponible.' },
              404,
              cors.originHeader
            );
          }

          return new Response(obj.body ?? (await obj.arrayBuffer()), {
            status: 200,
            headers: {
              ...buildCorsHeaders(cors.originHeader),
              'Content-Type': obj.httpMetadata?.contentType || meta.mime_type || 'application/octet-stream',
              'X-File-SHA256': meta.sha256,
              'X-File-Size': String(meta.size_bytes),
              'X-File-Status': meta.status,
              'X-File-Version': String(meta.version),
              'X-Original-Name': encodeURIComponent(meta.name),
              'Cache-Control': 'private, no-store',
              ...(obj.etag ? { ETag: obj.etag } : {}),
            },
          });
        }

        if (request.method === 'DELETE') {
          const existingMeta = await env.DB.prepare(
            `SELECT name, version, r2_key FROM lk_documents_meta
             WHERE user_id = ? AND namespace = ? AND id = ?`
          )
            .bind(auth.userId, namespace, fileId)
            .first<{ name: string; version: number; r2_key: string }>();

          if (existingMeta) {
            await env.FILES_BUCKET.delete(existingMeta.r2_key);
            await env.DB.prepare(
              `UPDATE lk_documents_meta
               SET status = 'deleted', size_bytes = 0, version = ?, device_id = ?, updated_at = ?
               WHERE user_id = ? AND namespace = ? AND id = ?`
            )
              .bind(existingMeta.version + 1, requestDeviceId, now, auth.userId, namespace, fileId)
              .run();
            await writeAuditRow(env, {
              userId: auth.userId,
              namespace,
              deviceId: requestDeviceId,
              direction: 'file_delete',
              status: 'succes',
              filesCount: 1,
              message: `Fichier ${existingMeta.name} supprimé (tombstone)`,
            });
          } else {
            await env.FILES_BUCKET.delete(r2Key);
          }

          return jsonResponse({ ok: true, id: fileId, deletedAt: now }, 200, cors.originHeader);
        }
      }

      return jsonResponse({ ok: false, error: 'Route non trouvée.' }, 404, cors.originHeader);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur interne du Worker';
      return jsonResponse({ ok: false, code: 'WORKER_ERROR', error: msg }, 500, cors.originHeader);
    }
  },
};
