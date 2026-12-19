export interface CloudUser {
  id: string;
  email: string;
  displayName: string;
}

export interface CloudAuthResponse {
  ok: boolean;
  token?: string;
  expiresAt?: string;
  deviceId?: string;
  user?: CloudUser;
  error?: string;
  code?: string;
}

export interface CloudHealthResponse {
  ok: boolean;
  service?: string;
  version?: string;
  bindings?: {
    d1: boolean;
    r2: boolean;
    kv: boolean;
    corsConfigured: boolean;
    openSignup: boolean;
  };
  error?: string;
}

export interface CloudRemoteDocumentMeta {
  id: string;
  namespace: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  status: 'active' | 'deleted';
  version: number;
  device_id: string;
  created_at: string;
  updated_at: string;
}

export interface CloudDeviceInfo {
  id: string;
  label: string;
  platform: string;
  last_seen_at: string;
  last_synced_version: number;
}

export interface CloudAuditEntry {
  id: string;
  device_id: string;
  direction: string;
  status: string;
  items_count: number;
  files_count: number;
  bytes_transferred: number;
  message: string;
  created_at: string;
}

export interface CloudStatusResponse {
  ok: boolean;
  namespace: string;
  r2Bound: boolean;
  kvBound: boolean;
  snapshotVersion: number;
  snapshotUpdatedAt: string | null;
  snapshotDeviceId: string | null;
  snapshotChecksum: string | null;
  snapshotBytes: number;
  filesCount: number;
  deletedFilesCount: number;
  filesBytes: number;
  userTotalR2Bytes: number;
  operationsCount: number;
  limits: {
    maxD1SnapshotBytes: number;
    maxFileBytes: number;
    maxUserR2Bytes: number;
    d1FreeReferenceBytes: number;
    r2FreeReferenceBytes: number;
  };
  warnings: string[];
  devices: CloudDeviceInfo[];
  recentHistory: CloudAuditEntry[];
  error?: string;
}

export interface CloudFileUploadResult {
  ok: boolean;
  skipped?: boolean;
  id: string;
  sha256: string;
  sizeBytes: number;
  version?: number;
  status?: number;
  code?: string;
  error?: string;
}

export interface CloudFileDownloadResult {
  ok: boolean;
  bytes?: ArrayBuffer;
  mimeType?: string;
  sha256?: string;
  originalName?: string;
  sizeBytes?: number;
  status?: number;
  error?: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 25_000;
const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504]);

export function normalizeWorkerUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export async function sha256HexBuffer(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  const view = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl?: FetchLike
): Promise<Response> {
  const fn = fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function buildCloudHeaders(params: {
  bearerToken?: string;
  deviceId: string;
  deviceLabel?: string;
  platform?: string;
  extra?: Record<string, string>;
}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Device-Id': params.deviceId,
    ...(params.deviceLabel ? { 'X-Device-Label': params.deviceLabel } : {}),
    ...(params.platform ? { 'X-Device-Platform': params.platform } : {}),
    ...(params.extra || {}),
  };
  if (params.bearerToken) {
    headers['Authorization'] = `Bearer ${params.bearerToken}`;
  }
  return headers;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: {
    fetchImpl?: FetchLike;
    timeoutMs?: number;
    maxRetries?: number;
    retryBaseDelayMs?: number;
  } = {}
): Promise<Response> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelay = options.retryBaseDelayMs ?? 350;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.fetchImpl);
      if (!RETRYABLE_HTTP_STATUS.has(res.status) || attempt === maxRetries) {
        return res;
      }
      const delay = baseDelay * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) {
        throw err;
      }
      const delay = baseDelay * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Erreur réseau');
}

export async function checkCloudHealth(
  workerUrl: string,
  fetchImpl?: FetchLike
): Promise<CloudHealthResponse> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) return { ok: false, error: 'URL Worker non renseignée.' };
  try {
    const res = await fetchWithTimeout(`${base}/health`, { method: 'GET' }, 10_000, fetchImpl);
    const data = (await res.json().catch(() => null)) as CloudHealthResponse | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Worker inaccessible' };
  }
}

export async function registerCloudAccount(params: {
  workerUrl: string;
  email: string;
  password: string;
  displayName?: string;
  deviceId: string;
  deviceLabel?: string;
  platform?: string;
  fetchImpl?: FetchLike;
}): Promise<CloudAuthResponse> {
  const base = normalizeWorkerUrl(params.workerUrl);
  const res = await fetchWithTimeout(
    `${base}/auth/register`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Id': params.deviceId },
      body: JSON.stringify({
        email: params.email,
        password: params.password,
        displayName: params.displayName || '',
        deviceId: params.deviceId,
        deviceLabel: params.deviceLabel || 'Appareil LK',
        platform: params.platform || 'web',
      }),
    },
    15_000,
    params.fetchImpl
  );
  const data = (await res.json().catch(() => null)) as CloudAuthResponse | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      code: data?.code,
      error: data?.error || `HTTP ${res.status} lors de la création du compte`,
    };
  }
  return data;
}

export async function loginCloudAccount(params: {
  workerUrl: string;
  email: string;
  password: string;
  deviceId: string;
  deviceLabel?: string;
  platform?: string;
  fetchImpl?: FetchLike;
}): Promise<CloudAuthResponse> {
  const base = normalizeWorkerUrl(params.workerUrl);
  const res = await fetchWithTimeout(
    `${base}/auth/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Id': params.deviceId },
      body: JSON.stringify({
        email: params.email,
        password: params.password,
        deviceId: params.deviceId,
        deviceLabel: params.deviceLabel || 'Appareil LK',
        platform: params.platform || 'web',
      }),
    },
    15_000,
    params.fetchImpl
  );
  const data = (await res.json().catch(() => null)) as CloudAuthResponse | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      code: data?.code,
      error: data?.error || `HTTP ${res.status} lors de la connexion`,
    };
  }
  return data;
}

export async function logoutCloudAccount(params: {
  workerUrl: string;
  bearerToken: string;
  deviceId: string;
  fetchImpl?: FetchLike;
}): Promise<boolean> {
  try {
    const base = normalizeWorkerUrl(params.workerUrl);
    const res = await fetchWithTimeout(
      `${base}/auth/logout`,
      {
        method: 'POST',
        headers: buildCloudHeaders({
          bearerToken: params.bearerToken,
          deviceId: params.deviceId,
        }),
      },
      10_000,
      params.fetchImpl
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudStatus(params: {
  workerUrl: string;
  namespace: string;
  bearerToken: string;
  deviceId: string;
  fetchImpl?: FetchLike;
}): Promise<CloudStatusResponse | { ok: false; status?: number; error: string }> {
  const base = normalizeWorkerUrl(params.workerUrl);
  try {
    const res = await fetchWithTimeout(
      `${base}/sync/status?namespace=${encodeURIComponent(params.namespace)}`,
      {
        method: 'GET',
        headers: buildCloudHeaders({
          bearerToken: params.bearerToken,
          deviceId: params.deviceId,
        }),
      },
      15_000,
      params.fetchImpl
    );
    const data = (await res.json().catch(() => null)) as CloudStatusResponse | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, status: res.status, error: data?.error || `HTTP ${res.status}` };
    }
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur réseau' };
  }
}

export async function uploadMediaFileToR2(params: {
  workerUrl: string;
  namespace: string;
  bearerToken: string;
  deviceId: string;
  fileId: string;
  name: string;
  mimeType: string;
  bytes: ArrayBuffer;
  sha256?: string;
  fetchImpl?: FetchLike;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}): Promise<CloudFileUploadResult> {
  const base = normalizeWorkerUrl(params.workerUrl);
  const sha256 = params.sha256 || (await sha256HexBuffer(params.bytes));
  const url = `${base}/files/${encodeURIComponent(params.fileId)}?namespace=${encodeURIComponent(
    params.namespace
  )}`;

  try {
    const res = await fetchWithRetry(
      url,
      {
        method: 'PUT',
        headers: buildCloudHeaders({
          bearerToken: params.bearerToken,
          deviceId: params.deviceId,
          extra: {
            'Content-Type': params.mimeType || 'application/octet-stream',
            'X-File-SHA256': sha256,
            'X-File-Name': encodeURIComponent(params.name),
          },
        }),
        body: params.bytes,
      },
      {
        fetchImpl: params.fetchImpl,
        maxRetries: params.maxRetries ?? 2,
        retryBaseDelayMs: params.retryBaseDelayMs ?? 350,
      }
    );

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      skipped?: boolean;
      sha256?: string;
      sizeBytes?: number;
      version?: number;
      code?: string;
      error?: string;
    } | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        id: params.fileId,
        sha256,
        sizeBytes: params.bytes.byteLength,
        status: res.status,
        code: data?.code,
        error: data?.error || `HTTP ${res.status} lors du téléversement R2`,
      };
    }

    if (data.sha256 && data.sha256.toLowerCase() !== sha256.toLowerCase()) {
      return {
        ok: false,
        id: params.fileId,
        sha256,
        sizeBytes: params.bytes.byteLength,
        code: 'CHECKSUM_MISMATCH',
        error: 'Confirmation SHA-256 différente retournée par le serveur R2.',
      };
    }

    return {
      ok: true,
      skipped: Boolean(data.skipped),
      id: params.fileId,
      sha256,
      sizeBytes: data.sizeBytes ?? params.bytes.byteLength,
      version: data.version,
    };
  } catch (err) {
    return {
      ok: false,
      id: params.fileId,
      sha256,
      sizeBytes: params.bytes.byteLength,
      error: err instanceof Error ? err.message : 'Interruption réseau pendant l’envoi R2',
    };
  }
}

export async function downloadMediaFileFromR2(params: {
  workerUrl: string;
  namespace: string;
  bearerToken: string;
  deviceId: string;
  fileId: string;
  expectedSha256?: string;
  fetchImpl?: FetchLike;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}): Promise<CloudFileDownloadResult> {
  const base = normalizeWorkerUrl(params.workerUrl);
  const url = `${base}/files/${encodeURIComponent(params.fileId)}?namespace=${encodeURIComponent(
    params.namespace
  )}`;

  try {
    const res = await fetchWithRetry(
      url,
      {
        method: 'GET',
        headers: buildCloudHeaders({
          bearerToken: params.bearerToken,
          deviceId: params.deviceId,
        }),
      },
      {
        fetchImpl: params.fetchImpl,
        maxRetries: params.maxRetries ?? 2,
        retryBaseDelayMs: params.retryBaseDelayMs ?? 350,
      }
    );

    if (!res.ok) {
      const errData = (await res.json().catch(() => null)) as { error?: string } | null;
      return {
        ok: false,
        status: res.status,
        error: errData?.error || `HTTP ${res.status} lors du téléchargement R2`,
      };
    }

    const bytes = await res.arrayBuffer();
    const headerSha = res.headers.get('X-File-SHA256')?.trim().toLowerCase();
    const actualSha = await sha256HexBuffer(bytes);
    const expected = (params.expectedSha256 || headerSha || '').toLowerCase();

    if (expected && actualSha !== expected) {
      return {
        ok: false,
        status: 422,
        error: 'Fichier téléchargé corrompu (empreinte SHA-256 invalide). Fichier local conservé.',
      };
    }

    const rawName = res.headers.get('X-Original-Name') || params.fileId;
    let originalName = params.fileId;
    try {
      originalName = decodeURIComponent(rawName);
    } catch {
      originalName = rawName;
    }

    return {
      ok: true,
      bytes,
      mimeType: res.headers.get('Content-Type') || 'application/octet-stream',
      sha256: actualSha,
      originalName,
      sizeBytes: bytes.byteLength,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Interruption réseau pendant le téléchargement R2',
    };
  }
}

export async function deleteMediaFileFromR2(params: {
  workerUrl: string;
  namespace: string;
  bearerToken: string;
  deviceId: string;
  fileId: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  const base = normalizeWorkerUrl(params.workerUrl);
  const url = `${base}/files/${encodeURIComponent(params.fileId)}?namespace=${encodeURIComponent(
    params.namespace
  )}`;

  try {
    const res = await fetchWithRetry(
      url,
      {
        method: 'DELETE',
        headers: buildCloudHeaders({
          bearerToken: params.bearerToken,
          deviceId: params.deviceId,
        }),
      },
      { fetchImpl: params.fetchImpl, maxRetries: 1, retryBaseDelayMs: 250 }
    );
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur suppression R2' };
  }
}
