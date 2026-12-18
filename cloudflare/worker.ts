/**
 * LK University OS — Adaptateur Backend Cloudflare Workers (D1 + R2 + KV)
 * Prêt à être déployé manuellement par l'utilisateur sur l'offre gratuite Cloudflare.
 */

export interface Env {
  DB?: {
    prepare: (sql: string) => {
      bind: (...args: unknown[]) => {
        first: <T = Record<string, unknown>>() => Promise<T | null>;
        all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>;
        run: () => Promise<{ success: boolean }>;
      };
    };
  };
  FILES_BUCKET?: {
    put: (key: string, value: ArrayBuffer | ReadableStream | string, options?: Record<string, unknown>) => Promise<void>;
    get: (key: string) => Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
    delete: (key: string) => Promise<void>;
  };
  META_KV?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
  };
  SYNC_BEARER_TOKEN?: string;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Id',
    },
  });
}

function isAuthorized(request: Request, env: Env): boolean {
  if (!env.SYNC_BEARER_TOKEN) return false;
  const auth = request.headers.get('Authorization') ?? '';
  return auth === `Bearer ${env.SYNC_BEARER_TOKEN}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return jsonResponse({ ok: true }, 204);
    }

    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'lk-university-os-worker',
        bindings: {
          d1: Boolean(env.DB),
          r2: Boolean(env.FILES_BUCKET),
          kv: Boolean(env.META_KV),
          authConfigured: Boolean(env.SYNC_BEARER_TOKEN),
        },
      });
    }

    if (!isAuthorized(request, env)) {
      return jsonResponse({ ok: false, error: 'Authentification requise (SYNC_BEARER_TOKEN).' }, 401);
    }

    if (!env.DB) {
      return jsonResponse({ ok: false, error: 'Base D1 non liée dans wrangler.toml.' }, 503);
    }

    const namespace = url.searchParams.get('namespace') || 'default';

    if (url.pathname === '/sync/pull' && request.method === 'GET') {
      const snapshot = await env.DB.prepare(
        'SELECT namespace, version, updated_at, device_id, checksum, payload_json FROM lk_snapshots WHERE namespace = ?'
      )
        .bind(namespace)
        .first();
      return jsonResponse({ ok: true, snapshot });
    }

    if (url.pathname === '/sync/push' && request.method === 'POST') {
      const body = (await request.json()) as {
        deviceId: string;
        updatedAt: string;
        checksum: string;
        payloadJson: string;
        operations?: Array<{
          id: string;
          entityType: string;
          entityId: string;
          operation: 'upsert' | 'delete';
          payloadJson?: string;
          clientTimestamp: string;
        }>;
      };

      const existing = await env.DB.prepare(
        'SELECT updated_at, device_id, version FROM lk_snapshots WHERE namespace = ?'
      )
        .bind(namespace)
        .first<{ updated_at: string; device_id: string; version: number }>();

      const nextVersion = (existing?.version ?? 0) + 1;
      const now = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO lk_snapshots (namespace, version, updated_at, device_id, checksum, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(namespace) DO UPDATE SET
           version = excluded.version,
           updated_at = excluded.updated_at,
           device_id = excluded.device_id,
           checksum = excluded.checksum,
           payload_json = excluded.payload_json`
      )
        .bind(namespace, nextVersion, body.updatedAt || now, body.deviceId, body.checksum, body.payloadJson)
        .run();

      if (Array.isArray(body.operations)) {
        for (const op of body.operations) {
          await env.DB.prepare(
            `INSERT OR REPLACE INTO lk_sync_operations
             (id, namespace, entity_type, entity_id, operation, payload_json, client_timestamp, server_timestamp, device_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              op.id,
              namespace,
              op.entityType,
              op.entityId,
              op.operation,
              op.payloadJson ?? null,
              op.clientTimestamp,
              now,
              body.deviceId
            )
            .run();
        }
      }

      if (env.META_KV) {
        await env.META_KV.put(`last_sync:${namespace}`, JSON.stringify({ updatedAt: now, version: nextVersion }), {
          expirationTtl: 86400 * 30,
        });
      }

      return jsonResponse({ ok: true, version: nextVersion, syncedAt: now });
    }

    if (url.pathname.startsWith('/files/') && env.FILES_BUCKET) {
      const key = `${namespace}/${decodeURIComponent(url.pathname.slice('/files/'.length))}`;
      if (request.method === 'PUT') {
        const contentType = request.headers.get('Content-Type') || 'application/octet-stream';
        const buffer = await request.arrayBuffer();
        await env.FILES_BUCKET.put(key, buffer, { httpMetadata: { contentType } });
        return jsonResponse({ ok: true, key });
      }
      if (request.method === 'GET') {
        const obj = await env.FILES_BUCKET.get(key);
        if (!obj) return jsonResponse({ ok: false, error: 'Fichier introuvable' }, 404);
        return new Response(obj.body, {
          headers: {
            'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }
      if (request.method === 'DELETE') {
        await env.FILES_BUCKET.delete(key);
        return jsonResponse({ ok: true });
      }
    }

    return jsonResponse({ ok: false, error: 'Route non trouvée' }, 404);
  },
};
