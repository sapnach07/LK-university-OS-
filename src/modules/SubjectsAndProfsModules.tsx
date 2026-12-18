import React, { useState } from 'react';
import { Plus, Star, Trash2, X } from 'lucide-react';
import { calculateSubjectResult } from '../core/academicEngine';
import { MasteryLevel } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  getInitials,
  lkInputClass,
  lkSelectClass,
  lkTextareaClass,
  MASTERY_BAR_COLORS,
  MASTERY_LABELS,
  MASTERY_TEXT_COLORS,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function SubjectsView() {
  const {
    db,
    activeYearId,
    upsertChapter,
    updateChapterMastery,
    toggleFavorite,
    deleteWithTrash,
    setActiveModule,
    notifyFeedback,
  } = useUniversity();

  const yearSubjects = db.subjects.filter((s) => s.yearId === activeYearId);
  const [selectedId, setSelectedId] = useState(yearSubjects[0]?.id || db.subjects[0]?.id || '');
  const selectedSubject =
    yearSubjects.find((s) => s.id === selectedId) || yearSubjects[0] || db.subjects[0];

  const [newChTitle, setNewChTitle] = useState('');
  const [newChMastery, setNewChMastery] = useState<MasteryLevel>('moyen');

  const chapters = db.chapters
    .filter((c) => c.subjectId === selectedSubject?.id)
    .sort((a, b) => a.order - b.order);

  const isFav = selectedSubject
    ? db.favorites.some((f) => f.entityType === 'subject' && f.entityId === selectedSubject.id)
    : false;

  const handleAddChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject || !newChTitle.trim()) return;
    upsertChapter({
      id: generateUid('ch'),
      subjectId: selectedSubject.id,
      order: chapters.length + 1,
      title: newChTitle.trim(),
      mastery: newChMastery,
      estimatedMinutes: 90,
    });
    setNewChTitle('');
    notifyFeedback('success', 'Chapitre ajouté à la matière.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Apprentissage"
        title="Matières & Chapitres"
        subtitle="Suivez la progression détaillée de chaque chapitre et son niveau de maîtrise réel."
        action={
          <SecondaryButton onClick={() => setActiveModule('structure')}>
            Gérer les UE / EC
          </SecondaryButton>
        }
      />

      {yearSubjects.length === 0 ? (
        <EmptyState
          title="Aucune matière sur cette année"
          description="Ajoutez des UE et des EC dans le module Semestres, UE & EC."
          actionLabel="Configurer la structure"
          onAction={() => setActiveModule('structure')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Master list rail */}
          <aside className="lg:col-span-4 lk-glass rounded-3xl p-3 space-y-1">
            <div className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              Matières ({yearSubjects.length})
            </div>
            {yearSubjects.map((sub) => {
              const res = calculateSubjectResult(sub, db.grades, db.settings.academicRules);
              const active = sub.id === selectedSubject?.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedId(sub.id)}
                  className={`w-full text-left px-3.5 py-3 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    active ? 'lk-nav-active' : 'lk-glass-hover'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {sub.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {sub.code} · {sub.credits} cr. · Coeff. {sub.coefficient}
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums font-semibold shrink-0 text-slate-700 dark:text-slate-300">
                    {res.average !== null ? res.average.toFixed(1) : '—'}
                  </span>
                </button>
              );
            })}
          </aside>

          {/* Detail reading pane */}
          {selectedSubject && (
            <Panel variant="elevated" className="lg:col-span-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 lk-hairline-b">
                <div className="min-w-0">
                  <div className="text-xs font-mono font-medium" style={{ color: 'var(--lk-accent-text)' }}>
                    {selectedSubject.code}
                  </div>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                    {selectedSubject.name}
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {selectedSubject.credits} crédits · Coefficient {selectedSubject.coefficient} ·
                    CM {selectedSubject.hoursCm}h / TD {selectedSubject.hoursTd}h / TP{' '}
                    {selectedSubject.hoursTp}h
                  </p>
                  {selectedSubject.syllabusNotes && (
                    <p className="mt-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {selectedSubject.syllabusNotes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <SecondaryButton
                    onClick={() =>
                      toggleFavorite(
                        'subject',
                        selectedSubject.id,
                        `${selectedSubject.code} · ${selectedSubject.name}`
                      )
                    }
                  >
                    <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
                    <span>{isFav ? 'Favori' : 'Favoris'}</span>
                  </SecondaryButton>
                  <button
                    type="button"
                    aria-label={`Supprimer ${selectedSubject.name}`}
                    onClick={() =>
                      deleteWithTrash('subject', selectedSubject.id, selectedSubject.name)
                    }
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Chapter mastery strip */}
              {chapters.length > 0 && (
                <div className="flex h-2 w-full rounded-full overflow-hidden gap-0.5">
                  {chapters.map((ch) => (
                    <div
                      key={ch.id}
                      title={`${ch.order}. ${ch.title} — ${MASTERY_LABELS[ch.mastery]}`}
                      className="flex-1 h-full rounded-full transition-colors"
                      style={{ backgroundColor: MASTERY_BAR_COLORS[ch.mastery] }}
                    />
                  ))}
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Chapitres & Maîtrise ({chapters.length})
                </h3>
                {chapters.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                    Aucun chapitre enregistré pour cette matière.
                  </p>
                ) : (
                  <div className="lk-divide-y mb-5">
                    {chapters.map((ch) => {
                      const sessionCount = db.sessions.filter((s) =>
                        s.chapterIds.includes(ch.id)
                      ).length;
                      return (
                        <div
                          key={ch.id}
                          className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              <span className="font-mono-nums text-slate-400 mr-2">
                                {String(ch.order).padStart(2, '0')}
                              </span>
                              {ch.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {sessionCount} séance(s) liée(s)
                              {ch.lastStudiedAt ? ` · Dernière étude ${ch.lastStudiedAt}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              aria-label={`Maîtrise du chapitre ${ch.title}`}
                              value={ch.mastery}
                              onChange={(e) =>
                                updateChapterMastery(ch.id, e.target.value as MasteryLevel)
                              }
                              className={`${lkSelectClass} py-1.5 text-xs font-medium ${MASTERY_TEXT_COLORS[ch.mastery]}`}
                            >
                              {(Object.keys(MASTERY_LABELS) as MasteryLevel[]).map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {MASTERY_LABELS[lvl]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              aria-label={`Supprimer chapitre ${ch.title}`}
                              onClick={() => deleteWithTrash('chapter', ch.id, ch.title)}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleAddChapter}
                  className="flex flex-col sm:flex-row gap-2.5 pt-4 lk-hairline-t"
                >
                  <input
                    value={newChTitle}
                    onChange={(e) => setNewChTitle(e.target.value)}
                    placeholder="Titre du nouveau chapitre..."
                    className={`flex-1 ${lkInputClass}`}
                  />
                  <select
                    value={newChMastery}
                    onChange={(e) => setNewChMastery(e.target.value as MasteryLevel)}
                    className={lkSelectClass}
                  >
                    {(Object.keys(MASTERY_LABELS) as MasteryLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {MASTERY_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                  <PrimaryButton type="submit">Ajouter</PrimaryButton>
                </form>
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}

export function ProfessorsView() {
  const { db, upsertProfessor, toggleFavorite, deleteWithTrash, notifyFeedback } = useUniversity();
  const [showForm, setShowForm] = useState(db.professors.length === 0);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [email, setEmail] = useState('');
  const [office, setOffice] = useState('');
  const [officeHours, setOfficeHours] = useState('');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notifyFeedback('error', 'Le nom du professeur est requis.');
      return;
    }
    upsertProfessor({
      id: generateUid('prof'),
      name: name.trim(),
      title: title.trim() || 'Enseignant',
      department: department.trim() || 'Non précisé',
      email: email.trim() || undefined,
      office: office.trim() || undefined,
      officeHours: officeHours.trim() || undefined,
      teachingStyleNotes: notes.trim() || undefined,
    });
    setName('');
    setTitle('');
    setDepartment('');
    setEmail('');
    setOffice('');
    setOfficeHours('');
    setNotes('');
    setShowForm(false);
    notifyFeedback('success', 'Fiche professeur enregistrée.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Répertoire"
        title="Professeurs"
        subtitle="Coordonnées, bureaux, permanences, attentes pédagogiques et matières enseignées."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouveau professeur'}</span>
          </PrimaryButton>
        }
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Ajouter une fiche professeur</h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom complet"
              className={lkInputClass}
            />
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Grade / Titre"
              className={lkInputClass}
            />
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Département / UFR"
              className={lkInputClass}
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Adresse email"
              className={lkInputClass}
            />
            <input
              value={office}
              onChange={(e) => setOffice(e.target.value)}
              placeholder="Bureau"
              className={lkInputClass}
            />
            <input
              value={officeHours}
              onChange={(e) => setOfficeHours(e.target.value)}
              placeholder="Permanences"
              className={lkInputClass}
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Style d’enseignement, attentes particulières..."
              className={`sm:col-span-2 lg:col-span-3 ${lkTextareaClass}`}
            />
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Enregistrer la fiche</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {db.professors.length === 0 ? (
        <EmptyState
          title="Aucun professeur enregistré"
          description="Ajoutez la fiche d’un enseignant pour centraliser ses coordonnées, son bureau et ses permanences."
          actionLabel={showForm ? undefined : 'Ajouter un professeur'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {db.professors.map((prof) => {
            const taught = db.subjects.filter((s) => s.professorId === prof.id);
            const isFav = db.favorites.some(
              (f) => f.entityType === 'professor' && f.entityId === prof.id
            );
            return (
              <Panel key={prof.id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-2xl flex items-center justify-center text-sm font-semibold shrink-0"
                        style={{
                          backgroundColor: 'var(--lk-accent-soft)',
                          color: 'var(--lk-accent-text)',
                        }}
                      >
                        {getInitials(prof.name)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {prof.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {prof.title} · {prof.department}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Favori ${prof.name}`}
                        onClick={() => toggleFavorite('professor', prof.id, prof.name)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-amber-500 lk-glass-hover cursor-pointer"
                      >
                        <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Supprimer ${prof.name}`}
                        onClick={() => deleteWithTrash('professor', prof.id, prof.name)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <dl className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    {prof.email && (
                      <div className="truncate">
                        <dt className="inline text-slate-400">Email · </dt>
                        <dd className="inline">{prof.email}</dd>
                      </div>
                    )}
                    {prof.office && (
                      <div>
                        <dt className="inline text-slate-400">Bureau · </dt>
                        <dd className="inline">{prof.office}</dd>
                      </div>
                    )}
                    {prof.officeHours && (
                      <div>
                        <dt className="inline text-slate-400">Permanences · </dt>
                        <dd className="inline">{prof.officeHours}</dd>
                      </div>
                    )}
                  </dl>

                  {prof.teachingStyleNotes && (
                    <p className="mt-3 pt-3 lk-hairline-t text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {prof.teachingStyleNotes}
                    </p>
                  )}
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 pt-3 lk-hairline-t">
                  Matières :{' '}
                  {taught.length > 0 ? taught.map((s) => s.code).join(', ') : 'Aucune liée'}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
