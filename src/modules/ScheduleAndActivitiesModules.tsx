import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ACTIVITY_KIND_LABELS, ACTIVITY_STATUS_LABELS } from '../core/activityEngine';
import { Activity, ActivityDateChange, ActivityKind, ActivityStatus, ScheduleSlot } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  DAY_NAMES,
  EmptyState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function ScheduleView() {
  const { db, activeYearId, upsertScheduleSlot, deleteWithTrash, notifyFeedback } = useUniversity();

  const yearSubjects = db.subjects.filter((s) => s.yearId === activeYearId);
  const yearSlots = db.scheduleSlots.filter((sl) => sl.yearId === activeYearId);
  const [viewMode, setViewMode] = useState<'emploi' | 'calendrier'>('emploi');

  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : yearSubjects[0]?.id || db.subjects[0]?.id || '';
  const [dayOfWeek, setDayOfWeek] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('10:30');
  const [room, setRoom] = useState('');
  const [slotType, setSlotType] = useState<ScheduleSlot['slotType']>('CM');

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    const sub = db.subjects.find((s) => s.id === effectiveSubjectId);
    if (!sub) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    upsertScheduleSlot({
      id: generateUid('slot'),
      yearId: sub.yearId || activeYearId,
      semesterId: sub.semesterId,
      subjectId: sub.id,
      professorId: sub.professorId,
      dayOfWeek,
      startTime,
      endTime,
      room: room.trim() || 'Salle à préciser',
      slotType,
    });
    setRoom('');
    notifyFeedback('success', 'Créneau ajouté à l’emploi du temps.');
  };

  // Unified chronological events for centralized calendar
  const calendarEvents = [
    ...db.activities.map((a) => {
      const sub = db.subjects.find((s) => s.id === a.subjectId);
      return {
        id: `ev_act_${a.id}`,
        date: a.dueDate,
        time: a.dueTime || '23:59',
        category: ACTIVITY_KIND_LABELS[a.kind],
        title: a.title,
        subtitle: `${sub?.name ?? ''} · ${ACTIVITY_STATUS_LABELS[a.status]}`,
      };
    }),
    ...db.presentations.map((p) => {
      const sub = db.subjects.find((s) => s.id === p.subjectId);
      return {
        id: `ev_pres_${p.id}`,
        date: p.date,
        time: '10:00',
        category: 'Exposé',
        title: p.title,
        subtitle: `${sub?.name ?? ''} · ${p.durationMinutes} min`,
      };
    }),
    ...db.revisionPlan
      .filter((r) => !r.completed)
      .map((r) => {
        const sub = db.subjects.find((s) => s.id === r.subjectId);
        return {
          id: `ev_rev_${r.id}`,
          date: r.date,
          time: r.startTime,
          category: 'Révision',
          title: `Révision ${sub?.name ?? ''}`,
          subtitle: `${r.durationMinutes} min · ${r.reason}`,
        };
      }),
  ].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  return (
    <div>
      <SectionHeader
        title="Emploi du temps & Calendrier centralisé"
        subtitle="Consultez votre grille hebdomadaire et toutes vos échéances (cours, évaluations, exposés et révisions) au même endroit."
        action={
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('emploi')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'emploi'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Grille hebdomadaire
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendrier')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'calendrier'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Calendrier global ({calendarEvents.length})
            </button>
          </div>
        }
      />

      {viewMode === 'emploi' ? (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((day) => {
              const daySlots = yearSlots
                .filter((s) => s.dayOfWeek === day)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              return (
                <Panel key={day}>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800 mb-3">
                    {DAY_NAMES[day]}
                  </h2>
                  {daySlots.length === 0 ? (
                    <p className="text-xs text-slate-400">Aucun cours planifié</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {daySlots.map((slot) => {
                        const sub = db.subjects.find((s) => s.id === slot.subjectId);
                        return (
                          <li
                            key={slot.id}
                            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-mono-nums text-slate-500">
                                {slot.startTime} - {slot.endTime} · {slot.slotType}
                              </div>
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {sub?.name ?? 'Cours'}
                              </div>
                              <div className="text-xs text-slate-500 truncate">{slot.room}</div>
                            </div>
                            <button
                              type="button"
                              aria-label={`Supprimer créneau ${sub?.name ?? ''}`}
                              onClick={() => deleteWithTrash('slot', slot.id, `${DAY_NAMES[day]} ${sub?.name ?? ''}`)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
              );
            })}
          </div>

          <Panel>
            <h2 className="text-base font-semibold mb-3">Ajouter un créneau</h2>
            <form onSubmit={handleAddSlot} className="space-y-3">
              <select
                value={effectiveSubjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {db.subjects.length === 0 ? (
                  <option value="">Aucune matière enregistrée</option>
                ) : (
                  db.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))
                )}
              </select>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {[1, 2, 3, 4, 5, 6].map((d) => (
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
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={slotType}
                  onChange={(e) => setSlotType(e.target.value as ScheduleSlot['slotType'])}
                  className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="CM">CM</option>
                  <option value="TD">TD</option>
                  <option value="TP">TP</option>
                  <option value="Autre">Autre</option>
                </select>
                <input
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Salle"
                  className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <PrimaryButton type="submit" className="w-full">
                Ajouter le créneau
              </PrimaryButton>
            </form>
          </Panel>
        </div>
      ) : (
        <Panel>
          <h2 className="text-base font-semibold mb-4">Agenda chronologique unifié</h2>
          {calendarEvents.length === 0 ? (
            <EmptyState
              title="Agenda vide"
              description="Ajoutez des évaluations, des exposés ou générez un plan de révision."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {calendarEvents.map((ev) => (
                <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {ev.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {ev.category} · {ev.subtitle}
                    </div>
                  </div>
                  <div className="text-xs font-mono-nums font-semibold text-slate-700 dark:text-slate-300">
                    {ev.date} · {ev.time}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

export function ActivitiesView() {
  const { db, upsertActivity, rescheduleActivity, deleteWithTrash, notifyFeedback } =
    useUniversity();

  const [filterStatus, setFilterStatus] = useState<'all' | ActivityStatus>('all');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ActivityKind>('devoir');
  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : db.subjects[0]?.id || '';
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueTime, setDueTime] = useState('18:00');
  const [coefficient, setCoefficient] = useState(1);

  const [rescheduleTarget, setRescheduleTarget] = useState<Activity | null>(null);
  const [newDate, setNewDate] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [changeKind, setChangeKind] = useState<ActivityDateChange['kind']>('report');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSubjectId) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    if (!title.trim()) {
      notifyFeedback('error', 'Veuillez saisir un titre pour l’activité.');
      return;
    }
    const sub = db.subjects.find((s) => s.id === effectiveSubjectId);
    upsertActivity({
      id: generateUid('act'),
      subjectId: effectiveSubjectId,
      professorId: sub?.professorId,
      title: title.trim(),
      kind,
      dueDate,
      dueTime,
      status: 'a_faire',
      coefficient: Number(coefficient) || 1,
      maxScore: db.settings.academicRules.gradeScaleMax,
      dateHistory: [],
    });
    setTitle('');
    notifyFeedback('success', 'Activité enregistrée.');
  };

  const handleRescheduleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    rescheduleActivity({
      activityId: rescheduleTarget.id,
      newDate: newDate || rescheduleTarget.dueDate,
      reason: changeReason.trim() || 'Mise à jour calendrier',
      changeKind,
    });
    setRescheduleTarget(null);
    setChangeReason('');
    notifyFeedback('info', 'Échéance mise à jour et alerte créée dans les notifications.');
  };

  const filtered = db.activities
    .filter((a) => filterStatus === 'all' || a.status === filterStatus)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return (
    <div>
      <SectionHeader
        title="Interrogations, TP, Devoirs, Examens & Présentations"
        subtitle="Suivez le cycle complet de chaque activité et journalisez reports ou annulations."
      />

      <div className="flex flex-wrap gap-1.5 mb-5">
        <button
          type="button"
          onClick={() => setFilterStatus('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
            filterStatus === 'all'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          Toutes ({db.activities.length})
        </button>
        {(Object.keys(ACTIVITY_STATUS_LABELS) as ActivityStatus[]).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              filterStatus === st
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {ACTIVITY_STATUS_LABELS[st]}
          </button>
        ))}
      </div>

      {rescheduleTarget && (
        <Panel className="mb-6">
          <h2 className="text-base font-semibold mb-3">
            Reporter ou annuler : {rescheduleTarget.title}
          </h2>
          <form onSubmit={handleRescheduleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={changeKind}
              onChange={(e) => setChangeKind(e.target.value as ActivityDateChange['kind'])}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="report">Report de date</option>
              <option value="modification">Modification d’horaire</option>
              <option value="annulation">Annulation</option>
            </select>
            <input
              type="date"
              value={newDate}
              disabled={changeKind === 'annulation'}
              onChange={(e) => setNewDate(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              placeholder="Motif du changement"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="flex gap-2">
              <PrimaryButton type="submit">Confirmer</PrimaryButton>
              <SecondaryButton onClick={() => setRescheduleTarget(null)}>Annuler</SecondaryButton>
            </div>
          </form>
        </Panel>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {filtered.length === 0 ? (
            <EmptyState
              title="Aucune activité dans ce filtre"
              description="Créez une interrogation, un TP, un devoir ou un examen."
            />
          ) : (
            filtered.map((act) => {
              const sub = db.subjects.find((s) => s.id === act.subjectId);
              const prof = db.professors.find((p) => p.id === act.professorId);
              return (
                <Panel key={act.id}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {act.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ACTIVITY_KIND_LABELS[act.kind]} · {sub?.name ?? 'Matière'}
                        {prof ? ` · ${prof.name}` : ''} · Coeff. {act.coefficient} · Échéance{' '}
                        <span className="font-mono-nums">{act.dueDate}</span>
                      </p>
                      {act.dateHistory.length > 0 && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                          Dernier changement : {act.dateHistory[0].kind} ({act.dateHistory[0].oldDate} →{' '}
                          {act.dateHistory[0].newDate}) — {act.dateHistory[0].reason}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Statut de ${act.title}`}
                        value={act.status}
                        onChange={(e) =>
                          upsertActivity({ ...act, status: e.target.value as ActivityStatus })
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {(Object.keys(ACTIVITY_STATUS_LABELS) as ActivityStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {ACTIVITY_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                      <SecondaryButton
                        className="text-xs py-1.5 px-2.5"
                        onClick={() => {
                          setRescheduleTarget(act);
                          setNewDate(act.dueDate);
                        }}
                      >
                        Reporter / Annuler
                      </SecondaryButton>
                      <button
                        type="button"
                        aria-label={`Supprimer ${act.title}`}
                        onClick={() => deleteWithTrash('activity', act.id, act.title)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </Panel>
              );
            })
          )}
        </div>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Nouvelle activité</h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre (ex. Devoir Graphes n°2)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as ActivityKind)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {(Object.keys(ACTIVITY_KIND_LABELS) as ActivityKind[]).map((k) => (
                <option key={k} value={k}>
                  {ACTIVITY_KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <select
              value={effectiveSubjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {db.subjects.length === 0 ? (
                <option value="">Aucune matière enregistrée</option>
              ) : (
                db.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))
              )}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Coefficient</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={coefficient}
                onChange={(e) => setCoefficient(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <PrimaryButton type="submit" className="w-full">
              Créer l’activité
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}
