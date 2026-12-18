import {
  AcademicRulesConfig,
  AcademicYear,
  GradeEntry,
  RetakeItem,
  Semester,
  Subject,
  UE,
} from './types';

export const DEFAULT_ACADEMIC_RULES: AcademicRulesConfig = {
  semestersPerYear: 2,
  creditsPerSemester: 30,
  creditsPerYear: 60,
  passingCreditsThreshold: 45,
  gradeScaleMax: 20,
  passGradeThreshold: 10,
  compensationMode: 'within_ue',
  allowCarryOverDebt: true,
  retakeReplacesOriginal: 'best',
};

export interface SubjectResult {
  subjectId: string;
  average: number | null;
  normalAverage: number | null;
  retakeAverage: number | null;
  validatedDirectly: boolean;
  validatedWithCompensation: boolean;
  validated: boolean;
  creditsEarned: number;
  creditsTotal: number;
  gradesCount: number;
}

export interface UEResult {
  ueId: string;
  average: number | null;
  validated: boolean;
  creditsEarned: number;
  creditsTotal: number;
  subjectResults: SubjectResult[];
}

export interface SemesterResult {
  semesterId: string;
  average: number | null;
  creditsEarned: number;
  creditsTarget: number;
  ueResults: UEResult[];
  nonValidatedSubjectIds: string[];
}

export interface AnnualResult {
  yearId: string;
  average: number | null;
  creditsEarned: number;
  creditsTotal: number;
  passingThreshold: number;
  passesYearThreshold: boolean;
  status: 'admis' | 'admis_avec_dettes' | 'rattrapage_requis' | 'en_cours';
  carryOverCreditsNeeded: number;
  semesterResults: SemesterResult[];
  nonValidatedSubjectIds: string[];
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeScore(score: number, maxScore: number, targetScale: number): number {
  if (maxScore <= 0) return 0;
  return (score / maxScore) * targetScale;
}

export function getEffectiveRules(
  baseRules: AcademicRulesConfig,
  year?: AcademicYear
): AcademicRulesConfig {
  if (!year?.rulesOverride) return baseRules;
  return { ...baseRules, ...year.rulesOverride };
}

function weightedAvg(entries: GradeEntry[], scaleMax: number): number | null {
  let num = 0;
  let den = 0;
  for (const g of entries) {
    if (g.coefficient <= 0 || g.maxScore <= 0) continue;
    const norm = normalizeScore(g.score, g.maxScore, scaleMax);
    num += norm * g.coefficient;
    den += g.coefficient;
  }
  if (den === 0) return null;
  return round2(num / den);
}

export function calculateSubjectResult(
  subject: Subject,
  allGrades: GradeEntry[],
  rules: AcademicRulesConfig
): SubjectResult {
  const subjectGrades = allGrades.filter((g) => g.subjectId === subject.id);
  const normalGrades = subjectGrades.filter((g) => g.sessionType === 'normale');
  const retakeGrades = subjectGrades.filter((g) => g.sessionType === 'rattrapage');

  const normalAverage = weightedAvg(normalGrades, rules.gradeScaleMax);
  const retakeAverage = weightedAvg(retakeGrades, rules.gradeScaleMax);

  let effectiveAverage: number | null = normalAverage;
  if (retakeAverage !== null) {
    if (normalAverage === null || rules.retakeReplacesOriginal === 'latest') {
      effectiveAverage = retakeAverage;
    } else if (rules.retakeReplacesOriginal === 'best') {
      effectiveAverage = Math.max(normalAverage, retakeAverage);
    } else {
      effectiveAverage = round2((normalAverage + retakeAverage) / 2);
    }
  }

  const validatedDirectly =
    effectiveAverage !== null && effectiveAverage >= rules.passGradeThreshold;

  return {
    subjectId: subject.id,
    average: effectiveAverage,
    normalAverage,
    retakeAverage,
    validatedDirectly,
    validatedWithCompensation: false,
    validated: validatedDirectly,
    creditsEarned: validatedDirectly ? subject.credits : 0,
    creditsTotal: subject.credits,
    gradesCount: subjectGrades.length,
  };
}

export function calculateUEResult(
  ue: UE,
  subjects: Subject[],
  allGrades: GradeEntry[],
  rules: AcademicRulesConfig
): UEResult {
  const ueSubjects = subjects.filter((s) => s.ueId === ue.id);
  const subjectResults = ueSubjects.map((s) => calculateSubjectResult(s, allGrades, rules));

  let num = 0;
  let den = 0;
  for (let i = 0; i < ueSubjects.length; i++) {
    const subj = ueSubjects[i];
    const res = subjectResults[i];
    if (res.average === null) continue;
    const weight = subj.coefficient > 0 ? subj.coefficient : subj.credits || 1;
    num += res.average * weight;
    den += weight;
  }

  const ueAverage = den > 0 ? round2(num / den) : null;
  const allSubjectsHaveGrades =
    subjectResults.length > 0 && subjectResults.every((r) => r.average !== null);
  const uePassesByAvg =
    ueAverage !== null && ueAverage >= rules.passGradeThreshold && allSubjectsHaveGrades;

  const canCompensateUE =
    (rules.compensationMode === 'within_ue' ||
      rules.compensationMode === 'within_semester' ||
      rules.compensationMode === 'annual') &&
    ue.compensable &&
    uePassesByAvg;

  const resolvedSubjects = subjectResults.map((res) => {
    if (res.validatedDirectly) return res;
    if (canCompensateUE && res.average !== null) {
      return {
        ...res,
        validatedWithCompensation: true,
        validated: true,
        creditsEarned: res.creditsTotal,
      };
    }
    return res;
  });

  const creditsEarned = resolvedSubjects.reduce((sum, r) => sum + r.creditsEarned, 0);
  const creditsTotal = ue.credits > 0 ? ue.credits : resolvedSubjects.reduce((sum, r) => sum + r.creditsTotal, 0);
  const validated =
    resolvedSubjects.length > 0 &&
    (canCompensateUE || resolvedSubjects.every((r) => r.validated));

  return {
    ueId: ue.id,
    average: ueAverage,
    validated,
    creditsEarned: validated ? creditsTotal : creditsEarned,
    creditsTotal,
    subjectResults: resolvedSubjects,
  };
}

export function calculateSemesterResult(
  semester: Semester,
  ues: UE[],
  subjects: Subject[],
  allGrades: GradeEntry[],
  rules: AcademicRulesConfig
): SemesterResult {
  const semUEs = ues.filter((u) => u.semesterId === semester.id);
  const ueResults = semUEs.map((u) => calculateUEResult(u, subjects, allGrades, rules));

  let num = 0;
  let den = 0;
  for (const ur of ueResults) {
    if (ur.average === null) continue;
    const weight = ur.creditsTotal > 0 ? ur.creditsTotal : 1;
    num += ur.average * weight;
    den += weight;
  }

  const semAverage = den > 0 ? round2(num / den) : null;
  const semPassesByAvg = semAverage !== null && semAverage >= rules.passGradeThreshold;

  const resolvedUEs = ueResults.map((ur) => {
    if (
      (rules.compensationMode === 'within_semester' || rules.compensationMode === 'annual') &&
      semPassesByAvg &&
      ur.average !== null
    ) {
      const updatedSubs = ur.subjectResults.map((sr) =>
        sr.validated || sr.average === null
          ? sr
          : { ...sr, validatedWithCompensation: true, validated: true, creditsEarned: sr.creditsTotal }
      );
      return {
        ...ur,
        validated: true,
        creditsEarned: ur.creditsTotal,
        subjectResults: updatedSubs,
      };
    }
    return ur;
  });

  const creditsEarned = resolvedUEs.reduce((sum, u) => sum + u.creditsEarned, 0);
  const nonValidatedSubjectIds = resolvedUEs.flatMap((u) =>
    u.subjectResults.filter((s) => !s.validated).map((s) => s.subjectId)
  );

  return {
    semesterId: semester.id,
    average: semAverage,
    creditsEarned,
    creditsTarget: semester.targetCredits || rules.creditsPerSemester,
    ueResults: resolvedUEs,
    nonValidatedSubjectIds,
  };
}

export function calculateAnnualResult(
  year: AcademicYear,
  semesters: Semester[],
  ues: UE[],
  subjects: Subject[],
  allGrades: GradeEntry[],
  baseRules: AcademicRulesConfig
): AnnualResult {
  const rules = getEffectiveRules(baseRules, year);
  const yearSemesters = semesters
    .filter((s) => s.yearId === year.id)
    .sort((a, b) => a.number - b.number);

  const semesterResults = yearSemesters.map((sem) =>
    calculateSemesterResult(sem, ues, subjects, allGrades, rules)
  );

  let num = 0;
  let den = 0;
  for (const sr of semesterResults) {
    if (sr.average === null) continue;
    const weight = sr.creditsTarget > 0 ? sr.creditsTarget : 1;
    num += sr.average * weight;
    den += weight;
  }

  const annualAvg = den > 0 ? round2(num / den) : null;
  const creditsEarned = semesterResults.reduce((sum, s) => sum + s.creditsEarned, 0);
  const creditsTotal = rules.creditsPerYear;
  const passingThreshold = rules.passingCreditsThreshold;
  const passesYearThreshold = creditsEarned >= passingThreshold;

  const nonValidatedSubjectIds = semesterResults.flatMap((s) => s.nonValidatedSubjectIds);
  const hasAnyGrades = semesterResults.some((s) =>
    s.ueResults.some((u) => u.subjectResults.some((sub) => sub.gradesCount > 0))
  );

  let status: AnnualResult['status'] = 'en_cours';
  if (year.status === 'terminee' || hasAnyGrades) {
    if (creditsEarned >= creditsTotal) {
      status = 'admis';
    } else if (passesYearThreshold) {
      status = nonValidatedSubjectIds.length > 0 ? 'admis_avec_dettes' : 'admis';
    } else if (year.status === 'terminee') {
      status = 'rattrapage_requis';
    } else {
      status = 'en_cours';
    }
  }

  const carryOverCreditsNeeded = Math.max(0, creditsTotal - creditsEarned);

  return {
    yearId: year.id,
    average: annualAvg,
    creditsEarned,
    creditsTotal,
    passingThreshold,
    passesYearThreshold,
    status,
    carryOverCreditsNeeded,
    semesterResults,
    nonValidatedSubjectIds,
  };
}

export function syncRetakesFromAcademicState(
  years: AcademicYear[],
  semesters: Semester[],
  ues: UE[],
  subjects: Subject[],
  grades: GradeEntry[],
  existingRetakes: RetakeItem[],
  baseRules: AcademicRulesConfig,
  now: string
): RetakeItem[] {
  const resultsByYear = years.map((y) => calculateAnnualResult(y, semesters, ues, subjects, grades, baseRules));
  const failedSubjectMap = new Map<string, { res: SubjectResult; sub: Subject }>();

  for (const yr of resultsByYear) {
    for (const sr of yr.semesterResults) {
      for (const ur of sr.ueResults) {
        for (const subRes of ur.subjectResults) {
          if (subRes.gradesCount > 0 && !subRes.validated) {
            const sub = subjects.find((s) => s.id === subRes.subjectId);
            if (sub) {
              failedSubjectMap.set(sub.id, { res: subRes, sub });
            }
          }
        }
      }
    }
  }

  const nextRetakes: RetakeItem[] = [];
  const seenSubjectIds = new Set<string>();

  for (const existing of existingRetakes) {
    const failed = failedSubjectMap.get(existing.subjectId);
    seenSubjectIds.add(existing.subjectId);
    if (failed) {
      nextRetakes.push({
        ...existing,
        originalAverage: failed.res.average,
        creditsAtStake: failed.sub.credits,
        status: existing.status === 'valide' ? 'a_rattraper' : existing.status,
        updatedAt: now,
      });
    } else {
      const sub = subjects.find((s) => s.id === existing.subjectId);
      if (sub) {
        const subGrades = grades.filter((g) => g.subjectId === sub.id);
        if (subGrades.length > 0) {
          nextRetakes.push({
            ...existing,
            status: 'valide',
            updatedAt: now,
          });
        } else {
          nextRetakes.push(existing);
        }
      }
    }
  }

  for (const [subjectId, { res, sub }] of failedSubjectMap.entries()) {
    if (!seenSubjectIds.has(subjectId)) {
      nextRetakes.push({
        id: `ret_${subjectId}`,
        subjectId,
        yearId: sub.yearId,
        semesterId: sub.semesterId,
        originalAverage: res.average,
        creditsAtStake: sub.credits,
        status: 'a_rattraper',
        autoDetected: true,
        updatedAt: now,
      });
    }
  }

  return nextRetakes;
}
