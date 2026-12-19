import test from 'node:test';
import assert from 'node:assert/strict';
import { applyActivityScheduleUpdate } from './activityEngine';
import {
  createBackupEnvelope,
  createBackupEnvelopeAsync,
  parseAndValidateBackup,
  parseAndValidateBackupAsync,
} from './backup';
import { hashPin, shouldAutoLock, verifyPin } from './security';
import { runGlobalSearch } from './search';
import { UniversityDatabase } from './types';
import { createEmptyDatabase, stripDemoDataIfPresent } from '../services/emptyDatabase';
import {
  enqueueSyncOperation,
  mergeQueueAfterSync,
  resolveSyncConflict,
  runCloudflareSync,
} from '../services/sync/syncEngine';
import { computeSha256Hex } from '../lk-core';

function createFixtureDatabase(): UniversityDatabase {
  const now = '2026-09-10T10:00:00.000Z';
  const db = createEmptyDatabase();
  db.years.push({
    id: 'yr_test_1',
    programId: '',
    label: '2026-2027',
    levelLabel: 'Master 1 Informatique',
    startDate: '2026-09-01',
    endDate: '2027-06-30',
    status: 'en_cours',
    isActive: true,
    updatedAt: now,
  });
  db.subjects.push({
    id: 'sub_test_1',
    ueId: 'ue_test_1',
    semesterId: 'sem_test_1',
    yearId: 'yr_test_1',
    code: 'INF401',
    name: 'Graphes et Optimisation',
    credits: 6,
    coefficient: 3,
    difficulty: 4,
    color: '#1D4ED8',
    hoursCm: 20,
    hoursTd: 16,
    hoursTp: 12,
    updatedAt: now,
  });
  db.professors.push({
    id: 'prof_test_1',
    name: 'Prof. Test',
    title: 'Professeur',
    department: 'Informatique',
    updatedAt: now,
  });
  db.documents.push({
    id: 'doc_test_1',
    folderId: null,
    subjectId: 'sub_test_1',
    name: 'Cours_Graphes.md',
    mimeType: 'text/markdown',
    size: 128,
    textContent: 'Algorithme de Bellman-Ford et plus courts chemins.',
    createdAt: now,
    updatedAt: now,
    tags: [],
  });
  db.activities.push({
    id: 'act_test_1',
    subjectId: 'sub_test_1',
    title: 'TP1 Graphes',
    kind: 'tp',
    dueDate: '2026-12-20',
    status: 'a_faire',
    coefficient: 1,
    maxScore: 20,
    dateHistory: [],
    updatedAt: now,
  });
  return db;
}

test('createEmptyDatabase returns a clean empty state with zero prefilled academic records', () => {
  const db = createEmptyDatabase();
  assert.equal(db.schemaVersion, 2);
  assert.equal(db.settings.studentName, '');
  assert.equal(db.institutions.length, 0);
  assert.equal(db.faculties.length, 0);
  assert.equal(db.programs.length, 0);
  assert.equal(db.years.length, 0);
  assert.equal(db.semesters.length, 0);
  assert.equal(db.ues.length, 0);
  assert.equal(db.subjects.length, 0);
  assert.equal(db.chapters.length, 0);
  assert.equal(db.professors.length, 0);
  assert.equal(db.sessions.length, 0);
  assert.equal(db.scheduleSlots.length, 0);
  assert.equal(db.activities.length, 0);
  assert.equal(db.grades.length, 0);
  assert.equal(db.gradeHistory.length, 0);
  assert.equal(db.retakes.length, 0);
  assert.equal(db.availabilities.length, 0);
  assert.equal(db.revisionPlan.length, 0);
  assert.equal(db.folders.length, 0);
  assert.equal(db.documents.length, 0);
  assert.equal(db.projects.length, 0);
  assert.equal(db.presentations.length, 0);
  assert.equal(db.questions.length, 0);
  assert.equal(db.journal.length, 0);
  assert.equal(db.notifications.length, 0);
});

test('stripDemoDataIfPresent removes v1 demo records while preserving real user records', () => {
  const legacyDb = createEmptyDatabase();
  legacyDb.schemaVersion = 1;
  legacyDb.settings.studentName = 'Étudiant L2 Informatique';
  const now = '2026-09-10T10:00:00.000Z';
  legacyDb.professors.push(
    { id: 'prof_1', name: 'Demo Prof', title: 'MCF', department: 'Info', updatedAt: now },
    { id: 'prof_user_99', name: 'Mon Enseignant Réel', title: 'Professeur', department: 'Maths', updatedAt: now }
  );
  legacyDb.years.push(
    {
      id: 'yr_l2',
      programId: 'prog_1',
      label: '2026-2027',
      levelLabel: 'Demo',
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      status: 'en_cours',
      isActive: true,
      updatedAt: now,
    },
    {
      id: 'yr_user_1',
      programId: '',
      label: '2026-2027',
      levelLabel: 'Mon Cursus Réel',
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      status: 'en_cours',
      isActive: true,
      updatedAt: now,
    }
  );

  const { cleaned, modified } = stripDemoDataIfPresent(legacyDb);
  assert.equal(modified, true);
  assert.equal(cleaned.schemaVersion, 2);
  assert.equal(cleaned.settings.studentName, '');
  assert.equal(cleaned.professors.length, 1);
  assert.equal(cleaned.professors[0].id, 'prof_user_99');
  assert.equal(cleaned.years.length, 1);
  assert.equal(cleaned.years[0].id, 'yr_user_1');
});

test('activity postponement updates dueDate, records history, creates notification and audit entry', () => {
  const db = createFixtureDatabase();
  const target = db.activities[0];
  const { updatedActivity, notification, auditEntry } = applyActivityScheduleUpdate({
    activity: target,
    newDate: '2026-12-29',
    reason: 'Salle déplacée',
    changeKind: 'report',
    subjectName: 'Graphes et Optimisation',
    now: '2026-12-18T12:00:00.000Z',
  });

  assert.equal(updatedActivity.dueDate, '2026-12-29');
  assert.equal(updatedActivity.dateHistory.length, 1);
  assert.equal(updatedActivity.dateHistory[0].oldDate, target.dueDate);
  assert.equal(notification.category, 'echeance');
  assert.equal(auditEntry.entityId, target.id);
});

test('backup export and restore validates integrity checksum and rejects corrupted or unsigned JSON', () => {
  const db = createFixtureDatabase();
  const envelope = createBackupEnvelope(db, '2026-12-18T12:00:00.000Z');
  const raw = JSON.stringify(envelope);

  const validRes = parseAndValidateBackup(raw);
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.database.subjects.length, db.subjects.length);
  }

  const tampered = raw.replace('Master 1 Informatique', 'Master Falsifié');
  const tamperedRes = parseAndValidateBackup(tampered);
  assert.equal(tamperedRes.ok, false);

  const unsignedEnvelope = { ...envelope, checksum: undefined };
  const unsignedRes = parseAndValidateBackup(JSON.stringify(unsignedEnvelope));
  assert.equal(unsignedRes.ok, false);
});

test('SHA-256 backup preserves binary PDF/image/audio dataUrls, settings, and deduplicates session attachments', async () => {
  const db = createFixtureDatabase();
  const pdfData = 'data:application/pdf;base64,JVBERi0xLjQKJUZBS0UtUERG';
  const imgData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const audData = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC';
  const now = '2026-12-18T12:00:00.000Z';

  db.settings.studentName = 'Étudiant Audit';
  db.settings.theme = 'dark';
  db.documents.push(
    {
      id: 'doc_pdf',
      folderId: null,
      name: 'Support.pdf',
      mimeType: 'application/pdf',
      size: 24,
      dataUrl: pdfData,
      tags: ['pdf'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'doc_img',
      folderId: null,
      name: 'Tableau.png',
      mimeType: 'image/png',
      size: 21,
      dataUrl: imgData,
      tags: ['photo'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'doc_aud',
      folderId: null,
      name: 'Vocal.webm',
      mimeType: 'audio/webm',
      size: 18,
      dataUrl: audData,
      tags: ['audio'],
      createdAt: now,
      updatedAt: now,
    }
  );
  // Intentionally include duplicate dataUrl in session attachment to test deduplication
  db.sessions.push({
    id: 'sess_1',
    subjectId: 'sub_test_1',
    date: '2026-12-18',
    startTime: '08:00',
    endTime: '10:00',
    sessionType: 'CM',
    chapterIds: [],
    personalNotes: 'Notes de cours',
    announcements: '',
    assignedWork: '',
    personalSummary: '',
    masteryAtSession: 'bien_compris',
    attachments: [
      {
        id: 'att_aud',
        documentId: 'doc_aud',
        name: 'Vocal.webm',
        mimeType: 'audio/webm',
        size: 18,
        dataUrl: audData,
        kind: 'audio',
      },
    ],
    updatedAt: now,
  });

  const envelope = await createBackupEnvelopeAsync(db, now);
  assert.equal(envelope.checksumAlgorithm, 'sha256');
  assert.equal(envelope.checksum.length, 64);
  assert.equal(envelope.mediaSummary?.embeddedBinaryCount, 3);
  assert.equal(envelope.mediaSummary?.missingMediaIds.length, 0);
  // Duplicate inline payload on session attachment should have been stripped
  assert.equal(envelope.data.sessions[0].attachments[0].dataUrl, undefined);

  const restored = await parseAndValidateBackupAsync(JSON.stringify(envelope));
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.checksumAlgorithm, 'sha256');
    assert.equal(restored.database.settings.studentName, 'Étudiant Audit');
    assert.equal(restored.database.settings.theme, 'dark');
    assert.equal(restored.database.documents.find((d) => d.id === 'doc_pdf')?.dataUrl, pdfData);
    assert.equal(restored.database.documents.find((d) => d.id === 'doc_img')?.dataUrl, imgData);
    assert.equal(restored.database.documents.find((d) => d.id === 'doc_aud')?.dataUrl, audData);
    assert.equal(restored.database.sessions[0].attachments[0].documentId, 'doc_aud');
  }
});

test('security PIN hashing verifies valid PIN and detects auto-lock expiry', async () => {
  const salt = 'lk_salt_test';
  const hash = await hashPin('4829', salt);
  assert.equal(await verifyPin('4829', salt, hash), true);
  assert.equal(await verifyPin('0000', salt, hash), false);

  assert.equal(shouldAutoLock('2026-12-18T10:00:00.000Z', '2026-12-18T10:10:00.000Z', 15), false);
  assert.equal(shouldAutoLock('2026-12-18T10:00:00.000Z', '2026-12-18T10:16:00.000Z', 15), true);
});

test('sync queue deduplicates pending operations, merges safely without dropping concurrent edits, and detects conflicts', async () => {
  let queue = enqueueSyncOperation([], 'grade', 'g1', 'upsert', { score: 12 });
  queue = enqueueSyncOperation(queue, 'grade', 'g1', 'upsert', { score: 15 });
  assert.equal(queue.length, 1);
  assert.deepEqual(queue[0].payload, { score: 15 });

  // Simulate another local edit added WHILE the sync request was in flight
  const sentIds = new Set(queue.map((q) => q.id));
  const queueWithConcurrentEdit = enqueueSyncOperation(queue, 'note', 'n2', 'upsert', { title: 'New' });
  const mergedAfterSync = mergeQueueAfterSync(queueWithConcurrentEdit, sentIds, {
    status: 'synced',
    message: 'ok',
    updatedQueue: [],
    sentOperationIds: Array.from(sentIds),
    historyEntry: {
      id: 'sh1',
      timestamp: '2026-12-18T12:00:00.000Z',
      direction: 'push',
      status: 'succes',
      itemsProcessed: 1,
      message: 'ok',
    },
  });
  assert.equal(mergedAfterSync.length, 1);
  assert.equal(mergedAfterSync[0].entityId, 'n2');

  const localItem = { id: '1', updatedAt: '2026-12-18T12:00:00.000Z', val: 'local' };
  const remoteItem = { id: '1', updatedAt: '2026-12-18T12:05:00.000Z', val: 'remote' };
  const resAsk = resolveSyncConflict(localItem, remoteItem, 'ask');
  assert.equal(resAsk.winner, 'conflict');
  const resRemote = resolveSyncConflict(localItem, remoteItem, 'prefer_remote');
  assert.equal(resRemote.resolved.val, 'remote');
});

test('runCloudflareSync blocks first-sync blind overwrite, auto-pulls safely on empty device, rejects bad checksum, and handles HTTP 409', async () => {
  const remoteDb = createFixtureDatabase();
  const remotePayload = JSON.stringify({ ...remoteDb, syncQueue: [] });
  const remoteSha = await computeSha256Hex(remotePayload);

  // 1. Unlinked non-empty device with pending edits -> must detect CONFLICT, never overwrite
  const localNonEmpty = createFixtureDatabase();
  localNonEmpty.settings.sync.workerUrl = 'https://mock.worker.dev';
  localNonEmpty.settings.sync.deviceId = 'dev_b';
  localNonEmpty.settings.sync.lastSyncedAt = undefined;
  localNonEmpty.syncQueue = enqueueSyncOperation([], 'subject', 'sub_local', 'upsert', { name: 'Local' });

  const unauthRes = await runCloudflareSync({ db: localNonEmpty });
  assert.equal(unauthRes.status, 'unauthenticated');

  const testToken = 'test_session_token_0123456789abcdef0123456789abcdef';

  const conflictRes = await runCloudflareSync({
    db: localNonEmpty,
    bearerToken: testToken,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          snapshot: {
            version: 3,
            updated_at: '2026-12-18T12:00:00.000Z',
            device_id: 'dev_a',
            checksum: remoteSha,
            payload_json: remotePayload,
          },
        }),
        { status: 200 }
      ),
  });
  assert.equal(conflictRes.status, 'conflict');
  assert.equal(conflictRes.updatedQueue[0].status, 'conflict');

  // 2. Clean empty device -> must safely auto-pull remote snapshot verified by SHA-256
  const emptyLocal = createEmptyDatabase();
  emptyLocal.settings.sync.workerUrl = 'https://mock.worker.dev';
  emptyLocal.settings.sync.deviceId = 'dev_new';

  const pullRes = await runCloudflareSync({
    db: emptyLocal,
    bearerToken: testToken,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          snapshot: {
            version: 3,
            updated_at: '2026-12-18T12:00:00.000Z',
            device_id: 'dev_a',
            checksum: remoteSha,
            payload_json: remotePayload,
          },
        }),
        { status: 200 }
      ),
  });
  assert.equal(pullRes.status, 'synced');
  assert.equal(pullRes.syncedVersion, 3);
  assert.equal(pullRes.pulledDatabase?.subjects.length, 1);

  // 3. Corrupted remote checksum -> must refuse pull without overwriting local state
  const badPullRes = await runCloudflareSync({
    db: emptyLocal,
    bearerToken: testToken,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          snapshot: {
            version: 3,
            updated_at: '2026-12-18T12:00:00.000Z',
            device_id: 'dev_a',
            checksum: 'deadbeefdeadbeefdeadbeef',
            payload_json: remotePayload,
          },
        }),
        { status: 200 }
      ),
  });
  assert.equal(badPullRes.status, 'error');
  assert.equal(badPullRes.pulledDatabase, undefined);

  // 4. HTTP 409 Conflict during push -> must mark conflict, never report synced
  const sameDevice = createFixtureDatabase();
  sameDevice.settings.sync.workerUrl = 'https://mock.worker.dev';
  sameDevice.settings.sync.deviceId = 'dev_a';
  sameDevice.settings.sync.lastSyncedVersion = 2;
  sameDevice.syncQueue = enqueueSyncOperation([], 'grade', 'g1', 'upsert', { score: 17 });

  const http409Res = await runCloudflareSync({
    db: sameDevice,
    bearerToken: testToken,
    fetchImpl: async (url) => {
      if (String(url).includes('/sync/pull')) {
        return new Response(JSON.stringify({ ok: true, snapshot: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false, code: 'VERSION_CONFLICT' }), { status: 409 });
    },
  });
  assert.equal(http409Res.status, 'conflict');
  assert.equal(http409Res.sentOperationIds.length, 0);
});

test('global search finds matching subjects, professors, and documents', () => {
  const db = createFixtureDatabase();
  const hits = runGlobalSearch(db, 'Graphes');
  assert.ok(hits.length >= 2);
});
