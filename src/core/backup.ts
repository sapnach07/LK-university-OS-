import { computeChecksum } from '../lk-core';
import { UniversityDatabase } from './types';

export interface BackupEnvelope {
  format: 'lk-university-os-backup';
  version: number;
  exportedAt: string;
  checksum: string;
  data: UniversityDatabase;
}

export function createBackupEnvelope(db: UniversityDatabase, exportedAt: string): BackupEnvelope {
  const serialized = JSON.stringify(db);
  return {
    format: 'lk-university-os-backup',
    version: 1,
    exportedAt,
    checksum: computeChecksum(serialized),
    data: db,
  };
}

export function parseAndValidateBackup(rawJson: string): {
  ok: true;
  database: UniversityDatabase;
  exportedAt: string;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Le fichier JSON est invalide ou corrompu.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Structure de sauvegarde non reconnue.' };
  }

  const envelope = parsed as Partial<BackupEnvelope>;
  if (envelope.format !== 'lk-university-os-backup' || !envelope.data) {
    return { ok: false, error: 'Ce fichier ne correspond pas au format LK University OS.' };
  }

  const expectedChecksum = computeChecksum(JSON.stringify(envelope.data));
  if (envelope.checksum && envelope.checksum !== expectedChecksum) {
    return {
      ok: false,
      error: 'Somme de contrôle invalide : la sauvegarde a été modifiée ou endommagée.',
    };
  }

  const db = envelope.data as Partial<UniversityDatabase>;
  const requiredArrays: Array<keyof UniversityDatabase> = [
    'years',
    'semesters',
    'ues',
    'subjects',
    'chapters',
    'professors',
    'sessions',
    'activities',
    'grades',
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(db[key])) {
      return { ok: false, error: `Champ académique manquant dans la sauvegarde : ${String(key)}.` };
    }
  }

  if (!db.settings || typeof db.settings !== 'object') {
    return { ok: false, error: 'Paramètres système absents de la sauvegarde.' };
  }

  return {
    ok: true,
    database: envelope.data,
    exportedAt: envelope.exportedAt || new Date().toISOString(),
  };
}
