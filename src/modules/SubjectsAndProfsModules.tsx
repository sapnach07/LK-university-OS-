import React, { useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import { calculateSubjectResult } from '../core/academicEngine';
import { MasteryLevel } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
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
    <div>
      <SectionHeader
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Panel className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-500 mb-2">
              Matières ({yearSubjects.length})
            </h2>
            {yearSubjects.map((sub) => {
              const res = calculateSubjectResult(sub, db.grades, db.settings.academicRules);
              const active = sub.id === selectedSubject?.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedId(sub.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {sub.code} · {sub.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {sub.credits} cr. · Coeff. {sub.coefficient} · Diff. {sub.difficulty}/5
                    </div>
                  </div>
                  <span className="text-xs font-mono-nums font-semibold shrink-0">
                    {res.average !== null ? `${res.average.toFixed(1)}` : '—'}
                  </span>
                </button>
              );
            })}
          </Panel>

          {selectedSubject && (
            <div className="lg:col-span-2 space-y-6">
              <Panel>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {selectedSubject.code} — {selectedSubject.name}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {selectedSubject.credits} crédits · Coefficient {selectedSubject.coefficient} ·
                      CM {selectedSubject.hoursCm}h / TD {selectedSubject.hoursTd}h / TP{' '}
                      {selectedSubject.hoursTp}h
                    </p>
                    {selectedSubject.syllabusNotes && (
                      <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
                        {selectedSubject.syllabusNotes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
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
                      className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </Panel>

              <Panel>
                <h3 className="text-base font-semibold mb-4">
                  Chapitres & Maîtrise ({chapters.length})
                </h3>
                {chapters.length === 0 ? (
                  <p className="text-sm text-slate-500 mb-4">
                    Aucun chapitre enregistré pour cette matière.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 mb-5">
                    {chapters.map((ch) => {
                      const sessionCount = db.sessions.filter((s) =>
                        s.chapterIds.includes(ch.id)
                      ).length;
                      return (
                        <div
                          key={ch.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {ch.order}. {ch.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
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
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 ${MASTERY_TEXT_COLORS[ch.mastery]}`}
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
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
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
                  className="flex flex-col sm:flex-row gap-2 pt-4 border-t border-slate-200 dark:border-slate-800"
                >
                  <input
                    value={newChTitle}
                    onChange={(e) => setNewChTitle(e.target.value)}
                    placeholder="Titre du nouveau chapitre..."
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                  <select
                    value={newChMastery}
                    onChange={(e) => setNewChMastery(e.target.value as MasteryLevel)}
                    className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {(Object.keys(MASTERY_LABELS) as MasteryLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {MASTERY_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                  <PrimaryButton type="submit">Ajouter</PrimaryButton>
                </form>
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ProfessorsView() {
  const { db, upsertProfessor, toggleFavorite, deleteWithTrash, notifyFeedback } = useUniversity();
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
    notifyFeedback('success', 'Fiche professeur enregistrée.');
  };

  return (
    <div>
      <SectionHeader
        title="Fiches détaillées des professeurs"
        subtitle="Coordonnées, bureaux, permanences, attentes pédagogiques et matières enseignées."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {db.professors.length === 0 ? (
            <EmptyState
              title="Aucun professeur enregistré"
              description="Ajoutez la fiche d’un enseignant ci-contre pour centraliser ses coordonnées, son bureau et ses permanences."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {db.professors.map((prof) => {
                const taught = db.subjects.filter((s) => s.professorId === prof.id);
                const isFav = db.favorites.some(
                  (f) => f.entityType === 'professor' && f.entityId === prof.id
                );
                return (
                  <Panel key={prof.id} className="flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {prof.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {prof.title} · {prof.department}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Favori ${prof.name}`}
                            onClick={() => toggleFavorite('professor', prof.id, prof.name)}
                            className="p-1.5 text-slate-400 hover:text-amber-500 cursor-pointer"
                          >
                            <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Supprimer ${prof.name}`}
                            onClick={() => deleteWithTrash('professor', prof.id, prof.name)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <dl className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {prof.email && (
                          <div>
                            <dt className="inline font-medium">Email : </dt>
                            <dd className="inline">{prof.email}</dd>
                          </div>
                        )}
                        {prof.office && (
                          <div>
                            <dt className="inline font-medium">Bureau : </dt>
                            <dd className="inline">{prof.office}</dd>
                          </div>
                        )}
                        {prof.officeHours && (
                          <div>
                            <dt className="inline font-medium">Permanences : </dt>
                            <dd className="inline">{prof.officeHours}</dd>
                          </div>
                        )}
                      </dl>

                      {prof.teachingStyleNotes && (
                        <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-2">
                          {prof.teachingStyleNotes}
                        </p>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                      Matières : {taught.length > 0 ? taught.map((s) => s.code).join(', ') : 'Aucune liée'}
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </div>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Nouveau professeur</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom complet"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Grade / Titre"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Département / UFR"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Adresse email"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={office}
                onChange={(e) => setOffice(e.target.value)}
                placeholder="Bureau"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                value={officeHours}
                onChange={(e) => setOfficeHours(e.target.value)}
                placeholder="Permanences"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Style d’enseignement, attentes particulières..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <PrimaryButton type="submit" className="w-full">
              Enregistrer la fiche
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}
