import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ACADEMIC_RULES,
  calculateAnnualResult,
  calculateSubjectResult,
  calculateUEResult,
  syncRetakesFromAcademicState,
} from './academicEngine';
import { AcademicYear, GradeEntry, Semester, Subject, UE } from './types';

const now = '2026-12-18T10:00:00.000Z';

const baseYear: AcademicYear = {
  id: 'y1',
  programId: 'p1',
  label: '2026-2027',
  levelLabel: 'L2',
  startDate: '2026-09-01',
  endDate: '2027-06-30',
  status: 'terminee',
  isActive: true,
  updatedAt: now,
};

const semesters: Semester[] = [
  { id: 's1', yearId: 'y1', number: 1, label: 'S1', targetCredits: 30, updatedAt: now },
  { id: 's2', yearId: 'y1', number: 2, label: 'S2', targetCredits: 30, updatedAt: now },
];

const ues: UE[] = [
  { id: 'ue1', semesterId: 's1', code: 'UE1', title: 'UE1', credits: 30, category: 'fondamentale', compensable: true, updatedAt: now },
  { id: 'ue2', semesterId: 's2', code: 'UE2', title: 'UE2', credits: 30, category: 'fondamentale', compensable: false, updatedAt: now },
];

const subjects: Subject[] = [
  { id: 'sub1', ueId: 'ue1', semesterId: 's1', yearId: 'y1', code: 'M1', name: 'Maths', credits: 15, coefficient: 2, difficulty: 3, color: '#000', hoursCm: 20, hoursTd: 20, hoursTp: 0, updatedAt: now },
  { id: 'sub2', ueId: 'ue1', semesterId: 's1', yearId: 'y1', code: 'I1', name: 'Info', credits: 15, coefficient: 2, difficulty: 3, color: '#000', hoursCm: 20, hoursTd: 20, hoursTp: 0, updatedAt: now },
  { id: 'sub3', ueId: 'ue2', semesterId: 's2', yearId: 'y1', code: 'S2A', name: 'Système', credits: 15, coefficient: 2, difficulty: 4, color: '#000', hoursCm: 20, hoursTd: 20, hoursTp: 0, updatedAt: now },
  { id: 'sub4', ueId: 'ue2', semesterId: 's2', yearId: 'y1', code: 'S2B', name: 'Réseaux', credits: 15, coefficient: 2, difficulty: 3, color: '#000', hoursCm: 20, hoursTd: 20, hoursTp: 0, updatedAt: now },
];

test('normalizes mixed grade scales and computes weighted subject average', () => {
  const grades: GradeEntry[] = [
    { id: 'g1', subjectId: 'sub1', title: 'Interro', score: 8, maxScore: 10, coefficient: 1, date: '2026-10-01', sessionType: 'normale', updatedAt: now },
    { id: 'g2', subjectId: 'sub1', title: 'Partiel', score: 12, maxScore: 20, coefficient: 3, date: '2026-11-01', sessionType: 'normale', updatedAt: now },
  ];
  const res = calculateSubjectResult(subjects[0], grades, DEFAULT_ACADEMIC_RULES);
  // 8/10 -> 16/20 (coeff 1) + 12/20 (coeff 3) => (16 + 36) / 4 = 13
  assert.equal(res.average, 13);
  assert.equal(res.validated, true);
  assert.equal(res.creditsEarned, 15);
});

test('handles retake session mode best vs latest', () => {
  const grades: GradeEntry[] = [
    { id: 'g1', subjectId: 'sub1', title: 'Normal', score: 7, maxScore: 20, coefficient: 1, date: '2026-10-01', sessionType: 'normale', updatedAt: now },
    { id: 'g2', subjectId: 'sub1', title: 'Rattrapage', score: 12, maxScore: 20, coefficient: 1, date: '2026-12-01', sessionType: 'rattrapage', updatedAt: now },
  ];
  const resBest = calculateSubjectResult(subjects[0], grades, DEFAULT_ACADEMIC_RULES);
  assert.equal(resBest.average, 12);
  assert.equal(resBest.validated, true);

  const resAvg = calculateSubjectResult(subjects[0], grades, {
    ...DEFAULT_ACADEMIC_RULES,
    retakeReplacesOriginal: 'average',
  });
  assert.equal(resAvg.average, 9.5);
  assert.equal(resAvg.validated, false);
});

test('applies UE compensation when compensable and UE average >= 10, respects none mode', () => {
  const grades: GradeEntry[] = [
    { id: 'g1', subjectId: 'sub1', title: 'M1', score: 9, maxScore: 20, coefficient: 1, date: '2026-10-01', sessionType: 'normale', updatedAt: now },
    { id: 'g2', subjectId: 'sub2', title: 'I1', score: 13, maxScore: 20, coefficient: 1, date: '2026-10-01', sessionType: 'normale', updatedAt: now },
  ];
  const ueWithComp = calculateUEResult(ues[0], subjects, grades, DEFAULT_ACADEMIC_RULES);
  assert.equal(ueWithComp.average, 11);
  assert.equal(ueWithComp.validated, true);
  assert.equal(ueWithComp.creditsEarned, 30);
  assert.equal(ueWithComp.subjectResults[0].validatedWithCompensation, true);

  const ueNoComp = calculateUEResult(ues[0], subjects, grades, {
    ...DEFAULT_ACADEMIC_RULES,
    compensationMode: 'none',
  });
  assert.equal(ueNoComp.validated, false);
  assert.equal(ueNoComp.creditsEarned, 15);
});

test('enforces 45/60 annual threshold and tracks carry-over debt and retakes', () => {
  const grades: GradeEntry[] = [
    { id: 'g1', subjectId: 'sub1', title: 'M1', score: 14, maxScore: 20, coefficient: 1, date: '2026-10-01', sessionType: 'normale', updatedAt: now },
    { id: 'g2', subjectId: 'sub2', title: 'I1', score: 12, maxScore: 20, coefficient: 1, date: '2026-10-01', sessionType: 'normale', updatedAt: now },
    { id: 'g3', subjectId: 'sub3', title: 'S2A', score: 11, maxScore: 20, coefficient: 1, date: '2027-05-01', sessionType: 'normale', updatedAt: now },
    { id: 'g4', subjectId: 'sub4', title: 'S2B', score: 7.5, maxScore: 20, coefficient: 1, date: '2027-05-01', sessionType: 'normale', updatedAt: now },
  ];
  const annual = calculateAnnualResult(baseYear, semesters, ues, subjects, grades, DEFAULT_ACADEMIC_RULES);
  assert.equal(annual.creditsEarned, 45);
  assert.equal(annual.passesYearThreshold, true);
  assert.equal(annual.status, 'admis_avec_dettes');
  assert.equal(annual.carryOverCreditsNeeded, 15);
  assert.deepEqual(annual.nonValidatedSubjectIds, ['sub4']);

  const retakes = syncRetakesFromAcademicState(
    [baseYear],
    semesters,
    ues,
    subjects,
    grades,
    [],
    DEFAULT_ACADEMIC_RULES,
    now
  );
  assert.equal(retakes.length, 1);
  assert.equal(retakes[0].subjectId, 'sub4');
  assert.equal(retakes[0].creditsAtStake, 15);
});
