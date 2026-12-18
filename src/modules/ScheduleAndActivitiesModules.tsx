import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { ACTIVITY_KIND_LABELS, ACTIVITY_STATUS_LABELS } from '../core/activityEngine';
import { Activity, ActivityDateChange, ActivityKind, ActivityStatus, ScheduleSlot } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  DAY_NAMES,
  EmptyState,
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  SegmentedControl,
} from '../components/ui/SharedPrimitives';

export function ScheduleView() {
  const { db, activeYearId, upsertScheduleSlot, deleteWithTrash, notifyFeedback } = useUniversity();

  const yearSubjects = db.subjects.filter((s) => s.yearId === activeYearId);
  const yearSlots = db.scheduleSlots.filter((sl) => sl.yearId === activeYearId);
  const [viewMode, setViewMode] = useState<'emploi' | 'calendrier'>('emploi');
  const [showSlotForm, setShowSlotForm] = useState(false);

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
    setShowSlotForm(false);
    notifyFeedback('success', 'Créneau ajouté à l’emploi du temps.');
  };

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
    <div className="space-y-6">
      <SectionHeader
        kicker="Organisation"
        title="Emploi du temps"
        subtitle="Grille hebdomadaire et agenda chronologique unifié de toutes vos échéances."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl
              ariaLabel="Mode d'affichage du calendrier"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'emploi', label: 'Semaine' },
                { value: 'calendrier', label: 'Agenda', count: calendarEvents.length },
              ]}
            />
            {viewMode === 'emploi' && (
              <PrimaryButton onClick={() => setShowSlotForm((v) => !v)}>
                {showSlotForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{showSlotForm ? 'Fermer' : 'Créneau'}</span>
              </PrimaryButton>
            )}
          </div>
        }
      />

      {viewMode === 'emploi' && showSlotForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Ajouter un créneau</h2>
          <form onSubmit={handleAddSlot} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <select
              value={effectiveSubjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className={`lg:col-span-2 ${lkSelectClass}`}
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
              className={lkSelectClass}
            >
              {[1, 2, 3, 4, 5, 6].map((d) => (
                <option key={d} value={d}>
                  {DAY_NAMES[d]}
                </option>
              ))}
            </select>
            <input
              type="time"
              aria-label="Heure de début"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={lkInputClass}
            />
            <input
              type="time"
              aria-label="Heure de fin"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className={lkInputClass}
            />
            <select
              value={slotType}
              onChange={(e) => setSlotType(e.target.value as ScheduleSlot['slotType'])}
              className={lkSelectClass}
            >
              <option value="CM">CM</option>
              <option value="TD">TD</option>
              <option value="TP">TP</option>
              <option value="Autre">Autre</option>
            </select>
            <input
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="Salle / Amphithéâtre"
              className={`sm:col-span-2 lg:col-span-4 ${lkInputClass}`}
            />
            <div className="sm:col-span-2 lg:col-span-2 flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowSlotForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Ajouter</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {viewMode === 'emploi' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((day) => {
            const daySlots = yearSlots
              .filter((s) => s.dayOfWeek === day)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            return (
              <Panel key={day} variant={daySlots.length > 0 ? 'default' : 'subtle'} className="space-y-3">
                <div className="flex items-center justify-between pb-2.5 lk-hairline-b">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {DAY_NAMES[day]}
                  </h2>
                  <span className="text-[11px] font-mono-nums text-slate-400">
                    {daySlots.length > 0 ? `${daySlots.length} cours` : 'Libre'}
                  </span>
                </div>
                {daySlots.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-2">
                    Aucun cours planifié
                  </p>
                ) : (
                  <ul className="lk-divide-y">
                    {daySlots.map((slot) => {
                      const sub = db.subjects.find((s) => s.id === slot.subjectId);
                      return (
                        <li key={slot.id} className="py-2.5 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className="text-xs font-mono-nums font-medium"
                              style={{ color: 'var(--lk-accent-text)' }}
                            >
                              {slot.startTime} – {slot.endTime} · {slot.slotType}
                            </div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                              {sub?.name ?? 'Cours'}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {slot.room}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Supprimer créneau ${sub?.name ?? ''}`}
                            onClick={() =>
                              deleteWithTrash('slot', slot.id, `${DAY_NAMES[day]} ${sub?.name ?? ''}`)
                            }
                            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer shrink-0"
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
      ) : calendarEvents.length === 0 ? (
        <EmptyState
          title="Agenda vide"
          description="Ajoutez des évaluations, des exposés ou générez un plan de révision pour les voir apparaître ici."
        />
      ) : (
        <GlassGroup
          title="Agenda chronologique unifié"
          description="Activités, exposés et créneaux de révision classés par date."
        >
          {calendarEvents.map((ev) => (
            <div
              key={ev.id}
              className="px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 lk-glass-hover"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {ev.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {ev.category} · {ev.subtitle}
                </div>
              </div>
              <div className="text-xs font-mono-nums font-medium text-slate-600 dark:text-slate-300 shrink-0">
                {ev.date} · {ev.time}
              </div>
            </div>
          ))}
        </GlassGroup>
      )}
    </div>
  );
}

export function ActivitiesView() {
  const { db, upsertActivity, rescheduleActivity, deleteWithTrash, notifyFeedback } =
    useUniversity();

  const [filterStatus, setFilterStatus] = useState<'all' | ActivityStatus>('all');
  const [showForm, setShowForm] = useState(db.activities.length === 0 && db.subjects.length > 0);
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
    setShowForm(false);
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

  const filterOptions: { value: 'all' | ActivityStatus; label: string; count?: number }[] = [
    { value: 'all', label: 'Toutes', count: db.activities.length },
    ...(Object.keys(ACTIVITY_STATUS_LABELS) as ActivityStatus[]).map((st) => ({
      value: st,
      label: ACTIVITY_STATUS_LABELS[st],
    })),
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Échéances"
        title="Activités & Évaluations"
        subtitle="Interrogations, TP, devoirs, examens et présentations avec suivi des reports et annulations."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouvelle activité'}</span>
          </PrimaryButton>
        }
      />

      <SegmentedControl
        ariaLabel="Filtrer les activités par statut"
        options={filterOptions}
        value={filterStatus}
        onChange={setFilterStatus}
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Créer une activité</h2>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre (ex. Devoir Graphes n°2)"
              className={`lg:col-span-2 ${lkInputClass}`}
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as ActivityKind)}
              className={lkSelectClass}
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
              className={`lg:col-span-2 ${lkSelectClass}`}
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
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Coeff.</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={coefficient}
                onChange={(e) => setCoefficient(Number(e.target.value))}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <input
              type="date"
              aria-label="Date d’échéance"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={lkInputClass}
            />
            <input
              type="time"
              aria-label="Heure d’échéance"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className={lkInputClass}
            />
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Créer l’activité</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {rescheduleTarget && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-3">
            Reporter ou annuler : {rescheduleTarget.title}
          </h2>
          <form onSubmit={handleRescheduleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={changeKind}
              onChange={(e) => setChangeKind(e.target.value as ActivityDateChange['kind'])}
              className={lkSelectClass}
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
              className={lkInputClass}
            />
            <input
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              placeholder="Motif du changement"
              className={lkInputClass}
            />
            <div className="flex gap-2">
              <PrimaryButton type="submit">Confirmer</PrimaryButton>
              <SecondaryButton onClick={() => setRescheduleTarget(null)}>Annuler</SecondaryButton>
            </div>
          </form>
        </Panel>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune activité dans ce filtre"
          description="Créez une interrogation, un TP, un devoir ou un examen pour suivre vos échéances."
          actionLabel={showForm ? undefined : 'Nouvelle activité'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <GlassGroup>
          {filtered.map((act) => {
            const sub = db.subjects.find((s) => s.id === act.subjectId);
            const prof = db.professors.find((p) => p.id === act.professorId);
            return (
              <div
                key={act.id}
                className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 lk-glass-hover"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {act.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {ACTIVITY_KIND_LABELS[act.kind]} · {sub?.name ?? 'Matière'}
                    {prof ? ` · ${prof.name}` : ''} · Coeff. {act.coefficient} ·{' '}
                    <span className="font-mono-nums">{act.dueDate}</span>
                  </p>
                  {act.dateHistory.length > 0 && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                      {act.dateHistory[0].kind} ({act.dateHistory[0].oldDate} → {act.dateHistory[0].newDate}) —{' '}
                      {act.dateHistory[0].reason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label={`Statut de ${act.title}`}
                    value={act.status}
                    onChange={(e) =>
                      upsertActivity({ ...act, status: e.target.value as ActivityStatus })
                    }
                    className={`${lkSelectClass} py-1.5 text-xs`}
                  >
                    {(Object.keys(ACTIVITY_STATUS_LABELS) as ActivityStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {ACTIVITY_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  <SecondaryButton
                    className="text-xs py-1.5 px-3"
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
                    className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </GlassGroup>
      )}
    </div>
  );
}
