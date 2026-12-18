import test from 'node:test';
import assert from 'node:assert/strict';
import { applyActivityScheduleUpdate } from './activityEngine';
import { createBackupEnvelope, parseAndValidateBackup } from './backup';
import { hashPin, shouldAutoLock, verifyPin } from './security';
import { runGlobalSearch } from './search';
import { UniversityDatabase } from './types';
import { createEmptyDatabase, stripDemoDataIfPresent } from '../services/emptyDatabase';
import { enqueueSyncOperation, resolveSyncConflict } from '../services/sync/syncEngine';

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

test('backup export and restore validates integrity checksum and rejects corrupted JSON', () => {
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
});

test('security PIN hashing verifies valid PIN and detects auto-lock expiry', async () => {
  const salt = 'lk_salt_test';
  const hash = await hashPin('4829', salt);
  assert.equal(await verifyPin('4829', salt, hash), true);
  assert.equal(await verifyPin('0000', salt, hash), false);

  assert.equal(shouldAutoLock('2026-12-18T10:00:00.000Z', '2026-12-18T10:10:00.000Z', 15), false);
  assert.equal(shouldAutoLock('2026-12-18T10:00:00.000Z', '2026-12-18T10:16:00.000Z', 15), true);
});

test('sync queue deduplicates pending operations on same entity and resolves conflicts', () => {
  let queue = enqueueSyncOperation([], 'grade', 'g1', 'upsert', { score: 12 });
  queue = enqueueSyncOperation(queue, 'grade', 'g1', 'upsert', { score: 15 });
  assert.equal(queue.length, 1);
  assert.deepEqual(queue[0].payload, { score: 15 });

  const localItem = { id: '1', updatedAt: '2026-12-18T12:00:00.000Z', val: 'local' };
  const remoteItem = { id: '1', updatedAt: '2026-12-18T12:05:00.000Z', val: 'remote' };
  const resAsk = resolveSyncConflict(localItem, remoteItem, 'ask');
  assert.equal(resAsk.winner, 'conflict');
  const resRemote = resolveSyncConflict(localItem, remoteItem, 'prefer_remote');
  assert.equal(resRemote.resolved.val, 'remote');
});

test('global search finds matching subjects, professors, and documents', () => {
  const db = createFixtureDatabase();
  const hits = runGlobalSearch(db, 'Graphes');
  assert.ok(hits.length >= 2);
});
