import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSubjectPriorities, generateSmartRevisionPlan } from './revisionPlanner';
import { Activity, Chapter, CourseSession, RevisionAvailability, Subject } from './types';

const now = '2026-12-18T10:00:00.000Z';

const subjects: Subject[] = [
  { id: 's1', ueId: 'u1', semesterId: 'sem1', yearId: 'y1', code: 'ALG', name: 'Algorithmique', credits: 9, coefficient: 4, difficulty: 4, color: '#1D4ED8', hoursCm: 20, hoursTd: 20, hoursTp: 20, updatedAt: now },
  { id: 's2', ueId: 'u1', semesterId: 'sem1', yearId: 'y1', code: 'SYS', name: 'Systèmes', credits: 6, coefficient: 3, difficulty: 5, color: '#B45309', hoursCm: 20, hoursTd: 20, hoursTp: 20, updatedAt: now },
  { id: 's3', ueId: 'u1', semesterId: 'sem1', yearId: 'y1', code: 'ANG', name: 'Anglais', credits: 3, coefficient: 1, difficulty: 2, color: '#047857', hoursCm: 0, hoursTd: 20, hoursTp: 0, updatedAt: now },
];

const chapters: Chapter[] = [
  { id: 'c1', subjectId: 's1', order: 1, title: 'Graphes', mastery: 'bien_compris', lastStudiedAt: '2026-12-17', estimatedMinutes: 60, updatedAt: now },
  { id: 'c2', subjectId: 's2', order: 1, title: 'Sémaphores', mastery: 'non_compris', lastStudiedAt: '2026-12-01', estimatedMinutes: 120, updatedAt: now },
  { id: 'c3', subjectId: 's3', order: 1, title: 'Oral', mastery: 'parfaitement_maitrise', lastStudiedAt: '2026-12-16', estimatedMinutes: 30, updatedAt: now },
];

const activities: Activity[] = [
  { id: 'a1', subjectId: 's2', title: 'Exam Systèmes', kind: 'examen', dueDate: '2026-12-20', status: 'a_faire', coefficient: 2, maxScore: 20, dateHistory: [], updatedAt: now },
];

const sessions: CourseSession[] = [];

const availabilities: RevisionAvailability[] = [
  { id: 'av1', dayOfWeek: 5, startTime: '18:00', endTime: '20:00', label: 'Vendredi' },
  { id: 'av2', dayOfWeek: 6, startTime: '09:00', endTime: '12:00', label: 'Samedi' },
];

test('prioritizes weak mastery, approaching deadline, and neglected subject', () => {
  const priorities = computeSubjectPriorities(subjects, chapters, activities, sessions, [], '2026-12-18');
  assert.equal(priorities[0].subjectId, 's2');
  assert.ok(priorities[0].priorityScore > priorities[2].priorityScore);
});

test('never completely neglects any subject when enough slots exist', () => {
  const plan = generateSmartRevisionPlan({
    subjects,
    chapters,
    activities,
    sessions,
    availabilities,
    existingPlan: [],
    startDateIso: '2026-12-18',
    horizonDays: 7,
  });

  assert.ok(plan.length >= 3);
  const coveredSubjects = new Set(plan.map((p) => p.subjectId));
  assert.equal(coveredSubjects.has('s1'), true);
  assert.equal(coveredSubjects.has('s2'), true);
  assert.equal(coveredSubjects.has('s3'), true);
});
