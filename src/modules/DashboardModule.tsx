import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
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
  ProgressRing,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface CalendarItem {
  id: string;
  date: string;
  title: string;
  meta: string;
  kind: 'activity' | 'presentation' | 'revision';
}

function IntegratedMonthCalendar({
  items,
  onNavigateActivities,
}: {
  items: CalendarItem[];
  onNavigateActivities: () => void;
}) {
  const today = useMemo(() => new Date(), []);
  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedIso, setSelectedIso] = useState(todayIso);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of items) {
      if (!item.date) continue;
      const list = map.get(item.date) || [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [items]);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) list.push(d);
    return list;
  }, [viewYear, viewMonth]);

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedItems = itemsByDate.get(selectedIso) || [];

  return (
    <section className="lk-glass rounded-[28px] p-5 sm:p-6 flex flex-col justify-between h-full">
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Échéances, exposés et révisions
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Mois précédent"
              onClick={goPrev}
              className="p-2 rounded-xl lk-glass-hover text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Aujourd’hui"
              onClick={() => {
                setViewYear(today.getFullYear());
                setViewMonth(today.getMonth());
                setSelectedIso(todayIso);
              }}
              className="px-2.5 py-1.5 text-xs font-medium rounded-xl lk-glass-hover text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              Auj.
            </button>
            <button
              type="button"
              aria-label="Mois suivant"
              onClick={goNext}
              className="p-2 rounded-xl lk-glass-hover text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
          {WEEKDAYS.map((day) => (
            <div key={day} className="text-[11px] font-medium text-slate-400 dark:text-slate-500 py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, idx) => {
            if (day === null) {
              return <div key={`pad-${idx}`} className="h-9" />;
            }
            const iso = toIsoDate(viewYear, viewMonth, day);
            const hasEvents = (itemsByDate.get(iso)?.length || 0) > 0;
            const isToday = iso === todayIso;
            const isSelected = iso === selectedIso;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedIso(iso)}
                className={`relative h-9 rounded-xl flex flex-col items-center justify-center text-xs font-mono-nums transition-all cursor-pointer ${
                  isSelected
                    ? 'text-white font-semibold'
                    : isToday
                    ? 'font-semibold lk-glass-subtle'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10'
                }`}
                style={
                  isSelected
                    ? { backgroundColor: 'var(--lk-accent)' }
                    : isToday
                    ? { color: 'var(--lk-accent-text)' }
                    : undefined
                }
              >
                <span>{day}</span>
                {hasEvents && (
                  <span
                    className={`absolute bottom-1 w-1 h-1 rounded-full ${
                      isSelected ? 'bg-white' : ''
                    }`}
                    style={isSelected ? undefined : { backgroundColor: 'var(--lk-accent)' }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 pt-3.5 lk-hairline-t">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 font-mono-nums">
            {selectedIso}
          </span>
          <button
            type="button"
            onClick={onNavigateActivities}
            className="text-xs font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--lk-accent-text)' }}
          >
            Voir tout →
          </button>
        </div>

        {selectedItems.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Aucun événement enregistré pour cette date.
          </p>
        ) : (
          <ul className="lk-divide-y">
            {selectedItems.slice(0, 3).map((ev) => (
              <li key={ev.id} className="py-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {ev.title}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  {ev.meta}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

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

  const calendarItems = useMemo<CalendarItem[]>(() => {
    const list: CalendarItem[] = [];
    for (const act of db.activities) {
      if (act.status === 'annule') continue;
      list.push({
        id: `act-${act.id}`,
        date: act.dueDate,
        title: act.title,
        meta: ACTIVITY_KIND_LABELS[act.kind],
        kind: 'activity',
      });
    }
    for (const p of db.presentations) {
      if (!p.date) continue;
      list.push({
        id: `pres-${p.id}`,
        date: p.date,
        title: p.title,
        meta: 'Exposé',
        kind: 'presentation',
      });
    }
    for (const r of db.revisionPlan) {
      if (r.completed) continue;
      const sub = db.subjects.find((s) => s.id === r.subjectId);
      list.push({
        id: `rev-${r.id}`,
        date: r.date,
        title: sub?.name || 'Révision',
        meta: r.startTime,
        kind: 'revision',
      });
    }
    return list;
  }, [db.activities, db.presentations, db.revisionPlan, db.subjects]);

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

  const annualWidget = widgets.find((w) => w.id === 'annual_progress');
  const secondaryWidgets = widgets.filter((w) => w.id !== 'annual_progress' && w.visible);

  const renderHeroAnnualProgress = () => {
    if (!activeYear) {
      return (
        <section className="lk-glass-elevated rounded-[28px] p-6 sm:p-8 flex flex-col justify-between h-full">
          <div>
            <div className="text-xs font-medium tracking-wide mb-2" style={{ color: 'var(--lk-accent-text)' }}>
              Espace personnel vierge
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
              Prêt à structurer votre parcours universitaire
            </h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Aucune donnée préremplie. Créez votre première année académique pour organiser vos
              semestres, matières, notes, crédits, séances de cours et révisions.
            </p>
          </div>

          <div className="mt-8 pt-5 lk-hairline-t flex flex-wrap items-center gap-3">
            <PrimaryButton onClick={() => setActiveModule('years')}>
              Créer une année
            </PrimaryButton>
            <SecondaryButton onClick={() => setActiveModule('institutions')}>
              Établissements
            </SecondaryButton>
            <SecondaryButton onClick={() => setActiveModule('settings')}>
              Règles & thème
            </SecondaryButton>
          </div>
        </section>
      );
    }

    const earned = annualResult?.creditsEarned ?? 0;
    const total = annualResult?.creditsTotal ?? effectiveRules.creditsPerYear;
    const threshold = annualResult?.passingThreshold ?? effectiveRules.passingCreditsThreshold;
    const pct = total > 0 ? Math.min(100, Math.round((earned / total) * 100)) : 0;
    const thresholdRatio = total > 0 ? threshold / total : 0.75;

    return (
      <section className="lk-glass-elevated rounded-[28px] p-6 sm:p-8 flex flex-col justify-between h-full">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <ProgressRing
            value={earned}
            max={Math.max(1, total)}
            size={124}
            strokeWidth={10}
            thresholdRatio={thresholdRatio}
            label={`${pct}%`}
            sublabel="crédits"
          />

          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium tracking-wide" style={{ color: 'var(--lk-accent-text)' }}>
              {activeYear.label} · {activeYear.levelLabel}
            </div>
            <h2 className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {annualResult?.passesYearThreshold
                ? 'Seuil annuel atteint'
                : `${Math.max(0, threshold - earned)} crédits avant le seuil`}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Progression calculée exclusivement sur vos notes et UE validées.
            </p>
          </div>
        </div>

        <div className="mt-7 pt-5 lk-hairline-t grid grid-cols-2 sm:grid-cols-4 gap-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Moyenne annuelle</div>
            <div className="mt-1 text-xl font-semibold font-mono-nums text-slate-900 dark:text-slate-50">
              {annualResult?.average !== null && annualResult?.average !== undefined
                ? `${annualResult.average.toFixed(2)}`
                : '—'}
              {annualResult?.average !== null && annualResult?.average !== undefined && (
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                  {' '}/ {effectiveRules.gradeScaleMax}
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Crédits validés</div>
            <div className="mt-1 text-xl font-semibold font-mono-nums text-slate-900 dark:text-slate-50">
              {earned}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {' '}/ {total}
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Seuil de passage</div>
            <div className="mt-1 text-xl font-semibold font-mono-nums text-slate-900 dark:text-slate-50">
              {threshold}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400"> cr.</span>
            </div>
          </div>
          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={() => setActiveModule('credits')}
              className="text-left text-xs font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--lk-accent-text)' }}
            >
              Détail crédits & semestres →
            </button>
          </div>
        </div>
      </section>
    );
  };

  const renderWidgetBody = (w: DashboardWidgetConfig) => {
    switch (w.id) {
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
          <ul className="lk-divide-y">
            {openActivities.map((act) => {
              const sub = db.subjects.find((s) => s.id === act.subjectId);
              return (
                <li key={act.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {act.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {sub?.name ?? 'Matière'} · {ACTIVITY_KIND_LABELS[act.kind]} · {ACTIVITY_STATUS_LABELS[act.status]}
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums text-slate-600 dark:text-slate-300 shrink-0">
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
          <div className="space-y-3.5">
            {subjectStats.slice(0, 6).map(({ subject, result }) => {
              const pct =
                result.average !== null && effectiveRules.gradeScaleMax > 0
                  ? Math.max(0, Math.min(100, (result.average / effectiveRules.gradeScaleMax) * 100))
                  : 0;
              return (
                <div key={subject.id}>
                  <div className="flex items-center justify-between gap-3 text-sm mb-1.5">
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                        {subject.code}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {subject.name}
                      </span>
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
                      {result.average !== null
                        ? `${result.average.toFixed(2)}/${effectiveRules.gradeScaleMax}`
                        : '—'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        backgroundColor:
                          result.average === null
                            ? 'transparent'
                            : result.validated
                            ? 'var(--lk-accent)'
                            : '#e11d48',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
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
          <ul className="lk-divide-y">
            {db.sessions.slice(0, 4).map((sess) => {
              const sub = db.subjects.find((s) => s.id === sess.subjectId);
              return (
                <li key={sess.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {sub?.name ?? 'Cours'} · {sess.sessionType}
                    </span>
                    <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400">
                      {sess.date}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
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
          <ul className="lk-divide-y">
            {upcoming.map((rev) => {
              const sub = db.subjects.find((s) => s.id === rev.subjectId);
              return (
                <li key={rev.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sub?.name ?? 'Matière'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {rev.reason}
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums text-slate-600 dark:text-slate-300 shrink-0">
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
          <ul className="lk-divide-y">
            {activeRetakes.map((ret) => {
              const sub = db.subjects.find((s) => s.id === ret.subjectId);
              return (
                <li key={ret.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sub?.name ?? ret.subjectId}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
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
          <ul className="lk-divide-y">
            {priorities.slice(0, 4).map((p) => (
              <li key={p.subjectId} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {p.subjectName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {db.journal[0].title}
              </span>
              <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400 shrink-0">
                {db.journal[0].date}
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
              {db.journal[0].content}
            </p>
          </div>
        );

      default:
        return null;
    }
  };

  const subtitleParts = [
    db.settings.studentName.trim(),
    activeYear?.label,
    `${yearSubjects.length} matière(s)`,
    `${db.sessions.length} séance(s)`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="LK University OS"
        title="Tableau de bord"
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
        <Panel variant="subtle" className="lk-panel-enter">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Disposition des widgets
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {widgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl lk-glass-subtle"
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
                    className="p-1.5 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Descendre ${w.title}`}
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === widgets.length - 1}
                    className="p-1.5 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWidgetSpan(w.id)}
                    className="px-2.5 py-1 text-xs font-medium rounded-xl lk-glass-hover text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {w.span === 2 ? 'Large' : 'Demi'}
                  </button>
                  <button
                    type="button"
                    aria-label={`${w.visible ? 'Masquer' : 'Afficher'} ${w.title}`}
                    onClick={() => toggleWidgetVisibility(w.id)}
                    className="p-1.5 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
                  >
                    {w.visible ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Asymmetric focal band: Hero academic progress + Integrated interactive month calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {annualWidget?.visible !== false && (
          <div className="xl:col-span-7">{renderHeroAnnualProgress()}</div>
        )}
        <div className={annualWidget?.visible !== false ? 'xl:col-span-5' : 'xl:col-span-12'}>
          <IntegratedMonthCalendar
            items={calendarItems}
            onNavigateActivities={() => setActiveModule('activities')}
          />
        </div>
      </div>

      {/* Dynamic workspace widgets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {secondaryWidgets.map((w) => (
          <Panel
            key={w.id}
            variant={w.id === 'subject_averages' ? 'default' : 'subtle'}
            className={w.span === 2 ? 'lg:col-span-2' : ''}
          >
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {w.title}
              </h2>
              {customizeMode && (
                <button
                  type="button"
                  onClick={() => toggleWidgetVisibility(w.id)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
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
