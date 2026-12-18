import { computeChecksum } from '../lk-core';

export async function hashPin(pin: string, salt: string): Promise<string> {
  const input = `${salt}::lk_univ_os::${pin}`;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic double-pass hash when SubtleCrypto is unavailable
  return `${computeChecksum(input)}${computeChecksum(input.split('').reverse().join(''))}`;
}

export async function verifyPin(pin: string, salt: string, expectedHash: string): Promise<boolean> {
  if (!pin || !salt || !expectedHash) return false;
  const computed = await hashPin(pin, salt);
  return computed === expectedHash;
}

export function shouldAutoLock(lastActiveIso: string, nowIso: string, autoLockMinutes: number): boolean {
  if (autoLockMinutes <= 0) return false;
  const diffMs = new Date(nowIso).getTime() - new Date(lastActiveIso).getTime();
  return diffMs >= autoLockMinutes * 60 * 1000;
}
