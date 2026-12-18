import React, { useMemo, useState } from 'react';
import { CheckCircle2, Circle, Sparkles, Trash2 } from 'lucide-react';
import { computeSubjectPriorities } from '../core/revisionPlanner';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  DAY_NAMES,
  EmptyState,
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
    <div>
      <SectionHeader
        title="Planificateur intelligent de révisions"
        subtitle="Calcule l’ordre de priorité selon vos disponibilités, crédits, difficulté, maîtrise des chapitres, échéances et ancienneté d’étude sans jamais délaisser aucune matière."
        action={
          <PrimaryButton onClick={handleGenerate}>
            <Sparkles className="w-4 h-4" />
            <span>Générer le planning (7 jours)</span>
          </PrimaryButton>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <Panel className="lg:col-span-2">
          <h2 className="text-base font-semibold mb-3">Indice de priorité par matière</h2>
          {priorities.length === 0 ? (
            <EmptyState
              title="Aucune matière enregistrée"
              description="Ajoutez vos matières et chapitres pour calculer automatiquement vos priorités de révision."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Matière</th>
                    <th className="py-2 pr-3 font-medium">Maîtrise la plus faible</th>
                    <th className="py-2 pr-3 font-medium text-right">Sans étude</th>
                    <th className="py-2 pr-3 font-medium">Facteurs clés</th>
                    <th className="py-2 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {priorities.map((p) => (
                    <tr key={p.subjectId}>
                      <td className="py-2.5 pr-3 font-medium">{p.subjectName}</td>
                      <td className="py-2.5 pr-3 text-xs">{MASTERY_LABELS[p.weakestMastery]}</td>
                      <td className="py-2.5 pr-3 text-right font-mono-nums text-xs">
                        {p.daysSinceLastStudied} j
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-500">{p.reasons.join(' · ')}</td>
                      <td className="py-2.5 text-right font-mono-nums font-semibold">
                        {p.priorityScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel>
          <h2 className="text-base font-semibold mb-3">
            Vos disponibilités ({db.availabilities.length})
          </h2>
          {db.availabilities.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              Aucune plage de disponibilité enregistrée.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 mb-4">
              {db.availabilities.map((av) => (
                <li key={av.id} className="py-2 flex items-center justify-between text-sm">
                  <span>
                    {DAY_NAMES[av.dayOfWeek]} · <span className="font-mono-nums">{av.startTime}-{av.endTime}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Supprimer disponibilité ${av.label}`}
                    onClick={() => deleteAvailability(av.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleAddAvailability} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <PrimaryButton type="submit" className="w-full">
              Ajouter la plage
            </PrimaryButton>
          </form>
        </Panel>
      </div>

      <Panel>
        <h2 className="text-base font-semibold mb-4">
          Sessions de révision planifiées ({db.revisionPlan.length})
        </h2>
        {db.revisionPlan.length === 0 ? (
          <EmptyState
            title="Aucun planning généré"
            description="Cliquez sur « Générer le planning (7 jours) » pour répartir vos créneaux de manière équilibrée."
            actionLabel="Générer maintenant"
            onAction={handleGenerate}
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {db.revisionPlan.map((rev) => {
              const sub = db.subjects.find((s) => s.id === rev.subjectId);
              const ch = db.chapters.find((c) => c.id === rev.chapterId);
              return (
                <div key={rev.id} className="py-3 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => toggleRevisionSessionCompleted(rev.id)}
                    className="flex items-start gap-3 text-left cursor-pointer"
                  >
                    {rev.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div
                        className={`text-sm font-medium ${
                          rev.completed
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {sub?.code} · {sub?.name}
                        {ch ? ` — Chap. ${ch.order} : ${ch.title}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{rev.reason}</div>
                    </div>
                  </button>
                  <div className="text-xs font-mono-nums text-slate-700 dark:text-slate-300 shrink-0">
                    {rev.date} · {rev.startTime} ({rev.durationMinutes} min)
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
