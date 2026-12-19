import { computeChecksum, computeSha256Hex } from '../lk-core';
import { createEmptyDatabase } from '../services/emptyDatabase';
import { UniversityDatabase } from './types';

export interface BackupEnvelope {
  format: 'lk-university-os-backup';
  version: number;
  exportedAt: string;
  checksumAlgorithm?: 'sha256' | 'fnv1a-32';
  checksum: string;
  mediaSummary?: {
    documentCount: number;
    binaryDocumentCount: number;
    embeddedBinaryCount: number;
    missingMediaIds: string[];
  };
  data: UniversityDatabase;
}

const REQUIRED_ARRAYS: Array<keyof UniversityDatabase> = [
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

const ALL_COLLECTION_ARRAYS: Array<keyof UniversityDatabase> = [
  'institutions',
  'faculties',
  'programs',
  'years',
  'semesters',
  'ues',
  'subjects',
  'chapters',
  'professors',
  'sessions',
  'scheduleSlots',
  'activities',
  'grades',
  'gradeHistory',
  'retakes',
  'availabilities',
  'revisionPlan',
  'folders',
  'documents',
  'projects',
  'presentations',
  'questions',
  'journal',
  'notifications',
  'auditLog',
  'favorites',
  'trash',
  'syncQueue',
  'syncHistory',
];

/**
 * Deduplicates inline session attachment dataUrls when the exact same file already lives in db.documents.
 * This prevents backup JSON files from doubling in size without dropping a single byte of data.
 */
export function deduplicateBackupDatabase(db: UniversityDatabase): UniversityDatabase {
  const docsWithPayload = new Set(
    db.documents.filter((d) => Boolean(d.dataUrl)).map((d) => d.id)
  );
  const sessions = db.sessions.map((sess) => {
    if (!sess.attachments || sess.attachments.length === 0) return sess;
    const attachments = sess.attachments.map((att) => {
      if (att.documentId && docsWithPayload.has(att.documentId) && att.dataUrl) {
        const rest = { ...att };
        delete rest.dataUrl;
        return rest;
      }
      return att;
    });
    return { ...sess, attachments };
  });
  return { ...db, sessions };
}

export function inspectBackupMedia(db: UniversityDatabase) {
  const binaryDocs = (db.documents || []).filter(
    (d) => d.textContent === undefined && (d.size > 0 || Boolean(d.dataUrl))
  );
  const embeddedBinaryCount = binaryDocs.filter((d) => Boolean(d.dataUrl)).length;
  const missingMediaIds = binaryDocs.filter((d) => !d.dataUrl).map((d) => d.id);
  return {
    documentCount: (db.documents || []).length,
    binaryDocumentCount: binaryDocs.length,
    embeddedBinaryCount,
    missingMediaIds,
  };
}

export function createBackupEnvelope(db: UniversityDatabase, exportedAt: string): BackupEnvelope {
  const deduped = deduplicateBackupDatabase(db);
  const serialized = JSON.stringify(deduped);
  return {
    format: 'lk-university-os-backup',
    version: 2,
    exportedAt,
    checksumAlgorithm: 'fnv1a-32',
    checksum: computeChecksum(serialized),
    mediaSummary: inspectBackupMedia(deduped),
    data: deduped,
  };
}

export async function createBackupEnvelopeAsync(
  db: UniversityDatabase,
  exportedAt: string
): Promise<BackupEnvelope> {
  const deduped = deduplicateBackupDatabase(db);
  const serialized = JSON.stringify(deduped);
  const checksum = await computeSha256Hex(serialized);
  return {
    format: 'lk-university-os-backup',
    version: 2,
    exportedAt,
    checksumAlgorithm: 'sha256',
    checksum,
    mediaSummary: inspectBackupMedia(deduped),
    data: deduped,
  };
}

export type BackupParseResult =
  | {
      ok: true;
      database: UniversityDatabase;
      exportedAt: string;
      checksumAlgorithm: 'sha256' | 'fnv1a-32';
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };

function validateAndNormalizeDatabase(
  rawDb: Partial<UniversityDatabase>,
  warnings: string[]
): { ok: true; database: UniversityDatabase } | { ok: false; error: string } {
  for (const key of REQUIRED_ARRAYS) {
    if (!Array.isArray(rawDb[key])) {
      return { ok: false, error: `Champ académique manquant dans la sauvegarde : ${String(key)}.` };
    }
  }

  if (!rawDb.settings || typeof rawDb.settings !== 'object') {
    return { ok: false, error: 'Paramètres système absents de la sauvegarde.' };
  }

  const defaults = createEmptyDatabase();
  const normalized = { ...defaults, ...rawDb } as UniversityDatabase;

  for (const key of ALL_COLLECTION_ARRAYS) {
    const val = rawDb[key];
    if (val === undefined) {
      warnings.push(`Collection absente normalisée à vide : ${String(key)}.`);
      (normalized as unknown as Record<string, unknown>)[key] = [];
    } else if (!Array.isArray(val)) {
      return { ok: false, error: `Collection invalide dans la sauvegarde : ${String(key)}.` };
    }
  }

  // Deep-merge critical settings objects so older backups never crash new views
  normalized.settings = {
    ...defaults.settings,
    ...rawDb.settings,
    academicRules: {
      ...defaults.settings.academicRules,
      ...(rawDb.settings.academicRules || {}),
    },
    notificationsByCategory: {
      ...defaults.settings.notificationsByCategory,
      ...(rawDb.settings.notificationsByCategory || {}),
    },
    sync: {
      ...defaults.settings.sync,
      ...(rawDb.settings.sync || {}),
    },
    ai: {
      ...defaults.settings.ai,
      ...(rawDb.settings.ai || {}),
      providers: Array.isArray(rawDb.settings.ai?.providers)
        ? rawDb.settings.ai.providers
        : defaults.settings.ai.providers,
    },
    security: {
      ...defaults.settings.security,
      ...(rawDb.settings.security || {}),
    },
    updates: {
      ...defaults.settings.updates,
      ...(rawDb.settings.updates || {}),
    },
  };

  // Validate document metadata integrity
  for (const doc of normalized.documents) {
    if (!doc || typeof doc !== 'object' || !doc.id || !doc.name || !doc.mimeType) {
      return { ok: false, error: 'Un document dans la sauvegarde possède des métadonnées corrompues.' };
    }
  }

  const mediaInfo = inspectBackupMedia(normalized);
  if (mediaInfo.missingMediaIds.length > 0) {
    warnings.push(
      `${mediaInfo.missingMediaIds.length} fichier(s) binaire(s) sans contenu intégré dans cette sauvegarde.`
    );
  }

  return { ok: true, database: normalized };
}

function parseEnvelopeObject(rawJson: string): {
  ok: true;
  envelope: Partial<BackupEnvelope>;
  serializedData: string;
} | { ok: false; error: string } {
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
  if (envelope.format !== 'lk-university-os-backup' || !envelope.data || typeof envelope.data !== 'object') {
    return { ok: false, error: 'Ce fichier ne correspond pas au format LK University OS.' };
  }

  if (!envelope.checksum || typeof envelope.checksum !== 'string') {
    return {
      ok: false,
      error: 'Somme de contrôle absente : sauvegarde refusée pour prévenir toute corruption.',
    };
  }

  return {
    ok: true,
    envelope,
    serializedData: JSON.stringify(envelope.data),
  };
}

export function parseAndValidateBackup(rawJson: string): BackupParseResult {
  const prep = parseEnvelopeObject(rawJson);
  if (!prep.ok) return prep;

  const { envelope, serializedData } = prep;
  if (envelope.checksumAlgorithm === 'sha256') {
    return {
      ok: false,
      error: 'Cette sauvegarde utilise SHA-256 : utilisez parseAndValidateBackupAsync.',
    };
  }

  const expectedChecksum = computeChecksum(serializedData);
  if (envelope.checksum !== expectedChecksum) {
    return {
      ok: false,
      error: 'Somme de contrôle invalide : la sauvegarde a été modifiée ou endommagée.',
    };
  }

  const warnings: string[] = [];
  const norm = validateAndNormalizeDatabase(envelope.data as Partial<UniversityDatabase>, warnings);
  if (!norm.ok) return norm;

  return {
    ok: true,
    database: norm.database,
    exportedAt: envelope.exportedAt || new Date().toISOString(),
    checksumAlgorithm: 'fnv1a-32',
    warnings,
  };
}

export async function parseAndValidateBackupAsync(rawJson: string): Promise<BackupParseResult> {
  const prep = parseEnvelopeObject(rawJson);
  if (!prep.ok) return prep;

  const { envelope, serializedData } = prep;
  const algorithm: 'sha256' | 'fnv1a-32' =
    envelope.checksumAlgorithm === 'sha256' || (envelope.checksum?.length ?? 0) > 16
      ? 'sha256'
      : 'fnv1a-32';

  const expectedChecksum =
    algorithm === 'sha256'
      ? await computeSha256Hex(serializedData)
      : computeChecksum(serializedData);

  if (envelope.checksum !== expectedChecksum) {
    return {
      ok: false,
      error: 'Somme de contrôle invalide : la sauvegarde a été modifiée ou endommagée.',
    };
  }

  const warnings: string[] = [];
  const norm = validateAndNormalizeDatabase(envelope.data as Partial<UniversityDatabase>, warnings);
  if (!norm.ok) return norm;

  return {
    ok: true,
    database: norm.database,
    exportedAt: envelope.exportedAt || new Date().toISOString(),
    checksumAlgorithm: algorithm,
    warnings,
  };
}
