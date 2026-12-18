import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  SlidersHorizontal,
} from 'lucide-react';
import { calculateAnnualResult, calculateSubjectResult, getEffectiveRules } from '../core/academicEngine';
import { ACTIVITY_KIND_LABELS, ACTIVITY_STATUS_LABELS } from '../core/activityEngine';
import { computeSubjectPriorities } from '../core/revisionPlanner';
import { DashboardWidgetConfig, RetakeItem } from '../core/types';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  MASTERY_LABELS,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function DashboardModule() {
  const { db, activeYearId, setActiveModule, updateSettings } = useUniversity();
  const [customizeMode, setCustomizeMode] = useState(false);

  const activeYear = db.years.find((y) => y.id === activeYearId) || db.years[0];
  const yearSubjects = useMemo(
    () => db.subjects.filter((s) => s.yearId === activeYear?.id),
    [db.subjects, activeYear]
  );

  const annualResult = useMemo(() => {
    if (!activeYear) return null;
    return calculateAnnualResult(
      activeYear,
      db.semesters,
      db.ues,
      db.subjects,
      db.grades,
      db.settings.academicRules
    );
  }, [activeYear, db.semesters, db.ues, db.subjects, db.grades, db.settings.academicRules]);

  const effectiveRules = getEffectiveRules(db.settings.academicRules, activeYear);

  const subjectStats = useMemo(
    () =>
      yearSubjects.map((s) => ({
        subject: s,
        result: calculateSubjectResult(s, db.grades, effectiveRules),
      })),
    [yearSubjects, db.grades, effectiveRules]
  );

  const priorities = useMemo(
    () =>
      computeSubjectPriorities(
        yearSubjects,
        db.chapters,
        db.activities,
        db.sessions,
        db.revisionPlan,
        new Date().toISOString().slice(0, 10)
      ),
    [yearSubjects, db.chapters, db.activities, db.sessions, db.revisionPlan]
  );

  const widgets = useMemo(
    () => [...db.settings.dashboardWidgets].sort((a, b) => a.order - b.order),
    [db.settings.dashboardWidgets]
  );

  const saveWidgets = (next: DashboardWidgetConfig[]) => {
    const normalized = next.map((w, idx) => ({ ...w, order: idx }));
    updateSettings((prev) => ({ ...prev, dashboardWidgets: normalized }));
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    saveWidgets(copy);
  };

  const toggleWidgetVisibility = (id: DashboardWidgetConfig['id']) => {
    saveWidgets(widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const toggleWidgetSpan = (id: DashboardWidgetConfig['id']) => {
    saveWidgets(widgets.map((w) => (w.id === id ? { ...w, span: w.span === 2 ? 1 : 2 } : w)));
  };

  const openActivities = db.activities
    .filter((a) => a.status !== 'note_recue' && a.status !== 'annule' && a.status !== 'remis')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

  const activeRetakes = db.retakes.filter((r) => r.status !== 'valide');

  const renderWidgetBody = (w: DashboardWidgetConfig) => {
    switch (w.id) {
      case 'annual_progress': {
        if (!activeYear) {
          return (
            <EmptyState
              title="Aucune année universitaire configurée"
              description="Créez votre première année académique pour organiser vos semestres, matières, moyennes et crédits."
              actionLabel="Créer une année"
              onAction={() => setActiveModule('years')}
            />
          );
        }
        const earned = annualResult?.creditsEarned ?? 0;
        const total = annualResult?.creditsTotal ?? effectiveRules.creditsPerYear;
        const threshold = annualResult?.passingThreshold ?? effectiveRules.passingCreditsThreshold;
        const pct = total > 0 ? Math.min(100, Math.round((earned / total) * 100)) : 0;
        const thresholdPct = total > 0 ? Math.min(100, Math.round((threshold / total) * 100)) : 75;
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Moyenne annuelle</div>
                <div className="mt-1 text-2xl font-semibold font-mono-nums text-slate-900 dark:text-slate-100">
                  {annualResult?.average !== null && annualResult?.average !== undefined
                    ? `${annualResult.average.toFixed(2)} / ${effectiveRules.gradeScaleMax}`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Crédits validés</div>
                <div className="mt-1 text-2xl font-semibold font-mono-nums text-slate-900 dark:text-slate-100">
                  {earned} / {total}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Seuil de passage</div>
                <div className="mt-1 text-2xl font-semibold font-mono-nums text-slate-900 dark:text-slate-100">
                  {threshold} crédits
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Statut annuel</div>
                <div className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {annualResult?.passesYearThreshold
                    ? 'Seuil atteint'
                    : `${Math.max(0, threshold - earned)} cr. restants`}
                </div>
              </div>
            </div>

            <div>
              <div className="relative h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, backgroundColor: 'var(--lk-accent)' }}
                />
                <div
                  title={`Seuil ${threshold}/${total}`}
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-slate-100"
                  style={{ left: `${thresholdPct}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{activeYear.label} · {activeYear.levelLabel}</span>
                <button
                  type="button"
                  onClick={() => setActiveModule('credits')}
                  className="font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Détail crédits et semestres →
                </button>
              </div>
            </div>
          </div>
        );
      }

      case 'upcoming_activities':
        return openActivities.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucune activité ou échéance enregistrée.
            </p>
            <SecondaryButton onClick={() => setActiveModule('activities')}>
              Ajouter une activité
            </SecondaryButton>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {openActivities.map((act) => {
              const sub = db.subjects.find((s) => s.id === act.subjectId);
              return (
                <li key={act.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {act.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {sub?.name ?? 'Matière'} · {ACTIVITY_KIND_LABELS[act.kind]} · {ACTIVITY_STATUS_LABELS[act.status]}
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums text-slate-700 dark:text-slate-300 shrink-0">
                    {act.dueDate}
                  </span>
                </li>
              );
            })}
          </ul>
        );

      case 'subject_averages':
        return subjectStats.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucun cours enregistré.
            </p>
            <SecondaryButton onClick={() => setActiveModule('structure')}>
              Ajouter un cours
            </SecondaryButton>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {subjectStats.slice(0, 6).map(({ subject, result }) => (
              <li key={subject.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {subject.code} · {subject.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {subject.credits} crédits · Coeff. {subject.coefficient}
                  </div>
                </div>
                <span
                  className={`text-sm font-mono-nums font-semibold shrink-0 ${
                    result.average === null
                      ? 'text-slate-400'
                      : result.validated
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {result.average !== null ? `${result.average.toFixed(2)}/${effectiveRules.gradeScaleMax}` : '—'}
                </span>
              </li>
            ))}
          </ul>
        );

      case 'recent_sessions':
        return db.sessions.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucune séance enregistrée.</p>
            <SecondaryButton onClick={() => setActiveModule('sessions')}>
              Enregistrer une séance
            </SecondaryButton>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {db.sessions.slice(0, 4).map((sess) => {
              const sub = db.subjects.find((s) => s.id === sess.subjectId);
              return (
                <li key={sess.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {sub?.name ?? 'Cours'} · {sess.sessionType}
                    </span>
                    <span className="text-xs font-mono-nums text-slate-500">{sess.date}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {sess.personalSummary || sess.personalNotes}
                  </p>
                </li>
              );
            })}
          </ul>
        );

      case 'revision_next': {
        const upcoming = db.revisionPlan.filter((r) => !r.completed).slice(0, 4);
        return upcoming.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucun créneau généré pour la semaine en cours.
            </p>
            <SecondaryButton onClick={() => setActiveModule('revisions')}>
              Ouvrir le planificateur
            </SecondaryButton>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcoming.map((rev) => {
              const sub = db.subjects.find((s) => s.id === rev.subjectId);
              return (
                <li key={rev.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sub?.name ?? 'Matière'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {rev.reason}
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums text-slate-700 dark:text-slate-300 shrink-0">
                    {rev.date} · {rev.startTime}
                  </span>
                </li>
              );
            })}
          </ul>
        );
      }

      case 'retakes_alert': {
        const RETAKE_LABELS: Record<RetakeItem['status'], string> = {
          a_rattraper: 'À rattraper',
          inscrit: 'Inscrit',
          valide: 'Validé',
          reporte_annee_suivante: 'Reporté année suivante',
        };
        return activeRetakes.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Aucune matière en rattrapage ou dette en cours.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeRetakes.map((ret) => {
              const sub = db.subjects.find((s) => s.id === ret.subjectId);
              return (
                <li key={ret.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sub?.name ?? ret.subjectId}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {ret.creditsAtStake} crédits en jeu · {RETAKE_LABELS[ret.status]}
                    </div>
                  </div>
                  <span className="text-sm font-mono-nums text-rose-700 dark:text-rose-400 font-semibold">
                    {ret.originalAverage !== null ? `${ret.originalAverage.toFixed(2)}/20` : '—'}
                  </span>
                </li>
              );
            })}
          </ul>
        );
      }

      case 'neglected_subjects':
        return priorities.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucune matière enregistrée pour le calcul des priorités.
            </p>
            <SecondaryButton onClick={() => setActiveModule('structure')}>
              Ajouter un cours
            </SecondaryButton>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {priorities.slice(0, 4).map((p) => (
              <li key={p.subjectId} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {p.subjectName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Maîtrise faible : {MASTERY_LABELS[p.weakestMastery]} · {p.daysSinceLastStudied} j sans étude
                  </div>
                </div>
                <span className="text-xs font-mono-nums font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                  Priorité {p.priorityScore}
                </span>
              </li>
            ))}
          </ul>
        );

      case 'quick_journal':
        return db.journal.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucune entrée de journal.</p>
            <SecondaryButton onClick={() => setActiveModule('journal')}>
              Écrire une entrée
            </SecondaryButton>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {db.journal[0].title}
              </span>
              <span className="text-xs font-mono-nums text-slate-500">{db.journal[0].date}</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">{db.journal[0].content}</p>
          </div>
        );
    }
  };

  const subtitleParts = [
    db.settings.studentName.trim(),
    activeYear?.label,
    `${yearSubjects.length} matière(s) active(s)`,
    `${db.sessions.length} séance(s) enregistrée(s)`,
  ].filter(Boolean);

  return (
    <div>
      <SectionHeader
        title="Tableau de bord universitaire"
        subtitle={subtitleParts.join(' · ')}
        action={
          <div className="flex items-center gap-2">
            <SecondaryButton onClick={() => setCustomizeMode((v) => !v)}>
              <SlidersHorizontal className="w-4 h-4" />
              <span>{customizeMode ? 'Terminer' : 'Personnaliser'}</span>
            </SecondaryButton>
            {db.years.length === 0 ? (
              <PrimaryButton onClick={() => setActiveModule('years')}>
                Créer une année
              </PrimaryButton>
            ) : (
              <PrimaryButton onClick={() => setActiveModule('sessions')}>
                Nouvelle séance
              </PrimaryButton>
            )}
          </div>
        }
      />

      {customizeMode && (
        <Panel className="mb-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Disposition des widgets
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {widgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"
              >
                <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                  {w.title}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Monter ${w.title}`}
                    onClick={() => moveWidget(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Descendre ${w.title}`}
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === widgets.length - 1}
                    className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWidgetSpan(w.id)}
                    className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-600 cursor-pointer"
                  >
                    {w.span === 2 ? 'Large' : 'Demi'}
                  </button>
                  <button
                    type="button"
                    aria-label={`${w.visible ? 'Masquer' : 'Afficher'} ${w.title}`}
                    onClick={() => toggleWidgetVisibility(w.id)}
                    className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    {w.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-slate-400" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {widgets
          .filter((w) => w.visible)
          .map((w) => (
            <Panel key={w.id} className={w.span === 2 ? 'lg:col-span-2' : ''}>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {w.title}
                </h2>
                {customizeMode && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetVisibility(w.id)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Masquer
                  </button>
                )}
              </div>
              {renderWidgetBody(w)}
            </Panel>
          ))}
      </div>
    </div>
  );
}
