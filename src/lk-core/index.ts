/**
 * LK Core — Couche noyau de compatibilité pour LK University OS.
 * Aucun package externe `lk-core` n'étant présent dans le dépôt ou le registre npm,
 * ce module fournit les primitives unifiées (identifiants, horodatage, sommes de contrôle,
 * bus d'événements et contrat d'adaptateur) prêtes à être branchées sur LK Core externe.
 */

export const LK_CORE_INFO = {
  name: 'LK Core Embedded Compatibility Layer',
  version: '1.0.0',
  externalPackageDetected: false,
  mode: 'local-compatible' as const,
};

export function generateUid(prefix = 'lk'): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function computeChecksum(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export async function computeSha256Hex(input: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback when SubtleCrypto is unavailable (e.g. insecure HTTP context)
  return `${computeChecksum(input)}${computeChecksum(input.split('').reverse().join(''))}`;
}

type Listener<T> = (payload: T) => void;

export class LKEventBus<Events extends Record<string, unknown>> {
  private listeners = new Map<keyof Events, Set<Listener<unknown>>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener<unknown>>();
    set.add(listener as Listener<unknown>);
    this.listeners.set(event, set);
    return () => {
      set.delete(listener as Listener<unknown>);
    };
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      try {
        (listener as Listener<Events[K]>)(payload);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

export const lkBus = new LKEventBus<{
  'data:mutated': { entityType: string; entityId: string; operation: 'upsert' | 'delete' };
  'sync:completed': { syncedAt: string; count: number };
  'security:locked': { reason: string };
}>();
