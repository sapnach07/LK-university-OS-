import {
  Activity,
  Chapter,
  CourseSession,
  MasteryLevel,
  RevisionAvailability,
  RevisionSession,
  Subject,
} from './types';

const MASTERY_WEIGHT: Record<MasteryLevel, number> = {
  non_compris: 5,
  difficile: 4,
  moyen: 2.5,
  bien_compris: 1.2,
  parfaitement_maitrise: 0.4,
};

function parseTimeMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function diffDays(fromIso: string, toIso: string): number {
  const a = new Date(fromIso.slice(0, 10)).getTime();
  const b = new Date(toIso.slice(0, 10)).getTime();
  return Math.round((b - a) / 86400000);
}

function addDaysIso(startIso: string, offset: number): string {
  const d = new Date(startIso.slice(0, 10) + 'T00:00:00');
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

function isoDayOfWeek(dateIso: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const d = new Date(dateIso + 'T00:00:00').getDay();
  return (d === 0 ? 7 : d) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export interface SubjectPriorityBreakdown {
  subjectId: string;
  subjectName: string;
  priorityScore: number;
  daysSinceLastStudied: number;
  nearestDeadlineDays: number | null;
  weakestChapterId?: string;
  weakestMastery: MasteryLevel;
  reasons: string[];
}

export function computeSubjectPriorities(
  subjects: Subject[],
  chapters: Chapter[],
  activities: Activity[],
  sessions: CourseSession[],
  existingPlan: RevisionSession[],
  referenceDateIso: string
): SubjectPriorityBreakdown[] {
  const breakdowns: SubjectPriorityBreakdown[] = [];

  for (const subject of subjects) {
    const subChapters = chapters.filter((c) => c.subjectId === subject.id);
    const subActivities = activities.filter(
      (a) =>
        a.subjectId === subject.id &&
        a.status !== 'note_recue' &&
        a.status !== 'remis' &&
        a.status !== 'termine' &&
        a.status !== 'annule'
    );
    const subSessions = sessions.filter((s) => s.subjectId === subject.id);
    const completedRevs = existingPlan.filter((r) => r.subjectId === subject.id && r.completed);

    // 1. Mastery urgency
    let masterySum = 0;
    let weakestChapter: Chapter | undefined;
    let worstScore = -1;
    for (const ch of subChapters) {
      const w = MASTERY_WEIGHT[ch.mastery];
      masterySum += w;
      if (w > worstScore) {
        worstScore = w;
        weakestChapter = ch;
      }
    }
    const avgMasteryWeight = subChapters.length > 0 ? masterySum / subChapters.length : 2.5;
    const weakestMastery: MasteryLevel = weakestChapter?.mastery ?? 'moyen';

    // 2. Nearest exam/activity deadline
    let nearestDeadlineDays: number | null = null;
    for (const act of subActivities) {
      const d = diffDays(referenceDateIso, act.dueDate);
      if (d >= 0 && (nearestDeadlineDays === null || d < nearestDeadlineDays)) {
        nearestDeadlineDays = d;
      }
    }
    let deadlineUrgency = 1;
    if (nearestDeadlineDays !== null) {
      if (nearestDeadlineDays <= 3) deadlineUrgency = 10;
      else if (nearestDeadlineDays <= 7) deadlineUrgency = 6.5;
      else if (nearestDeadlineDays <= 14) deadlineUrgency = 4;
      else deadlineUrgency = 2;
    }

    // 3. Neglect factor (days since last course session, chapter study, or completed revision)
    const dates: string[] = [];
    for (const s of subSessions) dates.push(s.date);
    for (const ch of subChapters) {
      if (ch.lastStudiedAt) dates.push(ch.lastStudiedAt.slice(0, 10));
    }
    for (const r of completedRevs) dates.push(r.date);

    let daysSinceLastStudied = 14;
    if (dates.length > 0) {
      const latest = dates.sort().at(-1)!;
      daysSinceLastStudied = Math.max(0, diffDays(latest, referenceDateIso));
    }
    const neglectBoost = Math.min(12, daysSinceLastStudied * 0.8);

    // 4. Credits & difficulty
    const creditsWeight = Math.max(1, subject.credits) * 0.9;
    const difficultyWeight = subject.difficulty * 1.4;

    // 5. Revision progress attenuation
    const revisionRatio =
      subChapters.length > 0
        ? Math.min(1, completedRevs.length / (subChapters.length * 1.5))
        : 0;
    const progressFactor = 1 - revisionRatio * 0.3;

    const priorityScore =
      Math.round(
        (creditsWeight + difficultyWeight + avgMasteryWeight * 2.4 + deadlineUrgency * 1.8 + neglectBoost) *
          progressFactor *
          10
      ) / 10;

    const reasons: string[] = [];
    if (nearestDeadlineDays !== null && nearestDeadlineDays <= 7) {
      reasons.push(`Échéance dans ${nearestDeadlineDays} j`);
    }
    if (weakestMastery === 'non_compris' || weakestMastery === 'difficile') {
      reasons.push(`Maîtrise faible (${weakestMastery.replace('_', ' ')})`);
    }
    if (daysSinceLastStudied >= 7) {
      reasons.push(`Non révisée depuis ${daysSinceLastStudied} j`);
    }
    if (subject.credits >= 4) {
      reasons.push(`${subject.credits} crédits`);
    }
    if (reasons.length === 0) {
      reasons.push(`Consolidation continue (coeff. ${subject.coefficient})`);
    }

    breakdowns.push({
      subjectId: subject.id,
      subjectName: subject.name,
      priorityScore,
      daysSinceLastStudied,
      nearestDeadlineDays,
      weakestChapterId: weakestChapter?.id,
      weakestMastery,
      reasons,
    });
  }

  return breakdowns.sort((a, b) => b.priorityScore - a.priorityScore);
}

export function generateSmartRevisionPlan(params: {
  subjects: Subject[];
  chapters: Chapter[];
  activities: Activity[];
  sessions: CourseSession[];
  availabilities: RevisionAvailability[];
  existingPlan: RevisionSession[];
  startDateIso: string;
  horizonDays?: number;
}): RevisionSession[] {
  const {
    subjects,
    chapters,
    activities,
    sessions,
    availabilities,
    existingPlan,
    startDateIso,
    horizonDays = 7,
  } = params;

  if (subjects.length === 0 || availabilities.length === 0) {
    return existingPlan.filter((s) => s.completed);
  }

  const completedKept = existingPlan.filter((s) => s.completed);
  const priorities = computeSubjectPriorities(
    subjects,
    chapters,
    activities,
    sessions,
    completedKept,
    startDateIso
  );

  // Build candidate slots over horizonDays
  const slots: Array<{ date: string; startTime: string; durationMinutes: number }> = [];
  for (let offset = 0; offset < horizonDays; offset++) {
    const date = addDaysIso(startDateIso, offset);
    const dow = isoDayOfWeek(date);
    const dayAvails = availabilities
      .filter((a) => a.dayOfWeek === dow)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    for (const av of dayAvails) {
      const totalMins = parseTimeMinutes(av.endTime) - parseTimeMinutes(av.startTime);
      if (totalMins <= 0) continue;
      // Split long availability blocks (>90 min) into focused 60-min blocks so no subject monopolizes a whole day
      if (totalMins >= 120) {
        const half = Math.floor(totalMins / 2);
        const startM = parseTimeMinutes(av.startTime);
        const midM = startM + half;
        const midHH = String(Math.floor(midM / 60)).padStart(2, '0');
        const midMM = String(midM % 60).padStart(2, '0');
        slots.push({ date, startTime: av.startTime, durationMinutes: half });
        slots.push({ date, startTime: `${midHH}:${midMM}`, durationMinutes: totalMins - half });
      } else {
        slots.push({ date, startTime: av.startTime, durationMinutes: totalMins });
      }
    }
  }

  if (slots.length === 0) {
    return completedKept;
  }

  // Fairness-guaranteed scheduling:
  // Phase 1: Ensure every active subject gets at least 1 slot if slots >= subjects (and never 0 when avoidable)
  // Phase 2: Fill remaining slots proportionally to priorityScore while penalizing consecutive repeats
  const assignedCount = new Map<string, number>();
  for (const p of priorities) assignedCount.set(p.subjectId, 0);

  const generated: RevisionSession[] = [];
  let lastSubjectId: string | null = null;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];

    // Check if any subject still has 0 assigned sessions
    const unserved = priorities.filter((p) => (assignedCount.get(p.subjectId) ?? 0) === 0);
    let chosen: SubjectPriorityBreakdown;

    if (unserved.length > 0 && (slots.length - i <= unserved.length || i % 2 === 1 || priorities.length <= slots.length)) {
      chosen = unserved[0];
    } else {
      // Score adjusted by how many sessions already assigned + anti-consecutive penalty
      const ranked = [...priorities].sort((a, b) => {
        const countA = assignedCount.get(a.subjectId) ?? 0;
        const countB = assignedCount.get(b.subjectId) ?? 0;
        const adjA = a.priorityScore / (1 + countA * 0.75) - (a.subjectId === lastSubjectId ? 4 : 0);
        const adjB = b.priorityScore / (1 + countB * 0.75) - (b.subjectId === lastSubjectId ? 4 : 0);
        return adjB - adjA;
      });
      chosen = ranked[0];
    }

    assignedCount.set(chosen.subjectId, (assignedCount.get(chosen.subjectId) ?? 0) + 1);
    lastSubjectId = chosen.subjectId;

    const subChapters = chapters
      .filter((c) => c.subjectId === chosen.subjectId)
      .sort((a, b) => MASTERY_WEIGHT[b.mastery] - MASTERY_WEIGHT[a.mastery]);

    const assignedSoFar = (assignedCount.get(chosen.subjectId) ?? 1) - 1;
    const targetChapter =
      subChapters.length > 0 ? subChapters[assignedSoFar % subChapters.length] : undefined;

    generated.push({
      id: `rev_${slot.date}_${slot.startTime.replace(':', '')}_${chosen.subjectId}`,
      date: slot.date,
      startTime: slot.startTime,
      durationMinutes: slot.durationMinutes,
      subjectId: chosen.subjectId,
      chapterId: targetChapter?.id,
      priorityScore: chosen.priorityScore,
      reason: chosen.reasons.join(' · '),
      completed: false,
    });
  }

  return [...completedKept, ...generated];
}
