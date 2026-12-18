import React, { useMemo, useState } from 'react';
import { CheckCircle2, Circle, Sparkles, Trash2 } from 'lucide-react';
import { computeSubjectPriorities } from '../core/revisionPlanner';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  DAY_NAMES,
  EmptyState,
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  MASTERY_LABELS,
  Panel,
  PrimaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function RevisionsModule() {
  const {
    db,
    activeYearId,
    upsertAvailability,
    deleteAvailability,
    regenerateRevisionPlan,
    toggleRevisionSessionCompleted,
    notifyFeedback,
  } = useUniversity();

  const yearSubjects = db.subjects.filter((s) => s.yearId === activeYearId);
  const subjectsToScore = yearSubjects.length > 0 ? yearSubjects : db.subjects;

  const priorities = useMemo(
    () =>
      computeSubjectPriorities(
        subjectsToScore,
        db.chapters,
        db.activities,
        db.sessions,
        db.revisionPlan,
        new Date().toISOString().slice(0, 10)
      ),
    [subjectsToScore, db.chapters, db.activities, db.sessions, db.revisionPlan]
  );

  const maxScore = useMemo(
    () => Math.max(1, ...priorities.map((p) => p.priorityScore)),
    [priorities]
  );

  const [dayOfWeek, setDayOfWeek] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7>(3);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:00');

  const handleAddAvailability = (e: React.FormEvent) => {
    e.preventDefault();
    upsertAvailability({
      id: generateUid('av'),
      dayOfWeek,
      startTime,
      endTime,
      label: `${DAY_NAMES[dayOfWeek]} ${startTime}-${endTime}`,
    });
    notifyFeedback('success', 'Créneau de disponibilité ajouté.');
  };

  const handleGenerate = () => {
    if (subjectsToScore.length === 0 || db.availabilities.length === 0) {
      notifyFeedback(
        'error',
        'Ajoutez au moins une matière et une plage de disponibilité pour générer un planning.'
      );
      return;
    }
    regenerateRevisionPlan();
    notifyFeedback(
      'success',
      'Planning généré en intégrant crédits, difficulté, maîtrise, échéances et matières négligées.'
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Stratégie d’étude"
        title="Planificateur de révisions"
        subtitle="Priorités calculées selon vos disponibilités, crédits, difficulté, maîtrise et ancienneté d’étude."
        action={
          <PrimaryButton onClick={handleGenerate}>
            <Sparkles className="w-4 h-4" />
            <span>Générer le planning (7 jours)</span>
          </PrimaryButton>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Panel className="lg:col-span-8 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Indice de priorité par matière
          </h2>
          {priorities.length === 0 ? (
            <EmptyState
              title="Aucune matière enregistrée"
              description="Ajoutez vos matières et chapitres pour calculer automatiquement vos priorités de révision."
            />
          ) : (
            <div className="space-y-4">
              {priorities.map((p) => {
                const widthPct = Math.max(6, Math.round((p.priorityScore / maxScore) * 100));
                return (
                  <div key={p.subjectId}>
                    <div className="flex items-baseline justify-between gap-3 mb-1">
                      <div className="min-w-0 truncate">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {p.subjectName}
                        </span>
                        <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                          {MASTERY_LABELS[p.weakestMastery]} · {p.daysSinceLastStudied} j sans étude
                        </span>
                      </div>
                      <span className="text-sm font-mono-nums font-semibold shrink-0" style={{ color: 'var(--lk-accent-text)' }}>
                        {p.priorityScore}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${widthPct}%`, backgroundColor: 'var(--lk-accent)' }}
                      />
                    </div>
                    {p.reasons.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {p.reasons.join(' · ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel variant="subtle" className="lg:col-span-4 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Disponibilités ({db.availabilities.length})
          </h2>
          {db.availabilities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aucune plage de disponibilité enregistrée.
            </p>
          ) : (
            <ul className="lk-divide-y">
              {db.availabilities.map((av) => (
                <li key={av.id} className="py-2 flex items-center justify-between text-sm">
                  <span>
                    {DAY_NAMES[av.dayOfWeek]} ·{' '}
                    <span className="font-mono-nums text-xs text-slate-500">
                      {av.startTime}-{av.endTime}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Supprimer disponibilité ${av.label}`}
                    onClick={() => deleteAvailability(av.id)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleAddAvailability} className="space-y-2.5 pt-3 lk-hairline-t">
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7)}
              className={`w-full ${lkSelectClass}`}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <option key={d} value={d}>
                  {DAY_NAMES[d]}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={lkInputClass}
              />
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={lkInputClass}
              />
            </div>
            <PrimaryButton type="submit" className="w-full">
              Ajouter la plage
            </PrimaryButton>
          </form>
        </Panel>
      </div>

      {db.revisionPlan.length === 0 ? (
        <EmptyState
          title="Aucun planning généré"
          description="Cliquez sur « Générer le planning (7 jours) » pour répartir vos créneaux de manière équilibrée."
          actionLabel="Générer maintenant"
          onAction={handleGenerate}
        />
      ) : (
        <GlassGroup title={`Sessions planifiées (${db.revisionPlan.length})`}>
          {db.revisionPlan.map((rev) => {
            const sub = db.subjects.find((s) => s.id === rev.subjectId);
            const ch = db.chapters.find((c) => c.id === rev.chapterId);
            return (
              <div
                key={rev.id}
                className="px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4 lk-glass-hover"
              >
                <button
                  type="button"
                  onClick={() => toggleRevisionSessionCompleted(rev.id)}
                  className="flex items-start gap-3 text-left cursor-pointer min-w-0"
                >
                  {rev.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        rev.completed
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {sub?.code} · {sub?.name}
                      {ch ? ` — Chap. ${ch.order} : ${ch.title}` : ''}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {rev.reason}
                    </div>
                  </div>
                </button>
                <div className="text-xs font-mono-nums text-slate-600 dark:text-slate-300 shrink-0">
                  {rev.date} · {rev.startTime} ({rev.durationMinutes} min)
                </div>
              </div>
            );
          })}
        </GlassGroup>
      )}
    </div>
  );
}
