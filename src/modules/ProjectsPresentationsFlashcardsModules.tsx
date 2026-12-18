import React, { useState } from 'react';
import { CheckSquare, Plus, Square, Trash2, X } from 'lucide-react';
import { GroupProject, PresentationItem, QuestionItem } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  lkTextareaClass,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function ProjectsView() {
  const { db, upsertProject, deleteWithTrash, notifyFeedback } = useUniversity();

  const [showForm, setShowForm] = useState(db.projects.length === 0 && db.subjects.length > 0);
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : db.subjects[0]?.id || '';
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [newTaskByProject, setNewTaskByProject] = useState<Record<string, string>>({});

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSubjectId) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    if (!title.trim()) {
      notifyFeedback('error', 'Veuillez saisir le titre du projet.');
      return;
    }
    upsertProject({
      id: generateUid('proj'),
      title: title.trim(),
      subjectId: effectiveSubjectId,
      dueDate,
      status: 'en_cours',
      description: description.trim(),
      members: [{ id: generateUid('pm'), name: db.settings.studentName.trim() || 'Moi', role: 'Coordinateur' }],
      tasks: [],
    });
    setTitle('');
    setDescription('');
    setShowForm(false);
    notifyFeedback('success', 'Projet de groupe créé.');
  };

  const toggleTask = (proj: GroupProject, taskId: string) => {
    upsertProject({
      ...proj,
      tasks: proj.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
    });
  };

  const addTask = (proj: GroupProject) => {
    const label = (newTaskByProject[proj.id] || '').trim();
    if (!label) return;
    upsertProject({
      ...proj,
      tasks: [...proj.tasks, { id: generateUid('pt'), title: label, assignee: 'Équipe', done: false }],
    });
    setNewTaskByProject((prev) => ({ ...prev, [proj.id]: '' }));
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Collaboration"
        title="Projets de groupe"
        subtitle="Coordonnez les membres, la répartition des tâches et les échéances de rendu."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouveau projet'}</span>
          </PrimaryButton>
        }
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Créer un projet</h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titre du projet"
                className={lkInputClass}
              />
              <select
                value={effectiveSubjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={lkSelectClass}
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
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={lkInputClass}
              />
            </div>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Objectifs et livrables..."
              className={`w-full ${lkTextareaClass}`}
            />
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Créer le projet</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {db.projects.length === 0 ? (
        <EmptyState
          title="Aucun projet de groupe"
          description="Créez votre premier projet collaboratif pour suivre vos tâches et livrables."
          actionLabel={showForm ? undefined : 'Nouveau projet'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {db.projects.map((proj) => {
            const sub = db.subjects.find((s) => s.id === proj.subjectId);
            const doneCount = proj.tasks.filter((t) => t.done).length;
            const pct = proj.tasks.length > 0 ? Math.round((doneCount / proj.tasks.length) * 100) : 0;
            return (
              <Panel key={proj.id} className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {proj.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {sub?.name ?? 'Matière'} · Échéance{' '}
                      <span className="font-mono-nums">{proj.dueDate}</span> ·{' '}
                      <span className="font-mono-nums">
                        {doneCount}/{proj.tasks.length} tâches
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={proj.status}
                      onChange={(e) =>
                        upsertProject({ ...proj, status: e.target.value as GroupProject['status'] })
                      }
                      className={`${lkSelectClass} py-1.5 text-xs`}
                    >
                      <option value="planifie">Planifié</option>
                      <option value="en_cours">En cours</option>
                      <option value="finalisation">Finalisation</option>
                      <option value="remis">Remis</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Supprimer projet ${proj.title}`}
                      onClick={() => deleteWithTrash('project', proj.id, proj.title)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {proj.tasks.length > 0 && (
                  <div className="h-1.5 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--lk-accent)' }}
                    />
                  </div>
                )}

                {proj.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {proj.description}
                  </p>
                )}

                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Membres : {proj.members.map((m) => `${m.name} (${m.role})`).join(' · ')}
                </div>

                {proj.tasks.length > 0 && (
                  <ul className="lk-divide-y">
                    {proj.tasks.map((t) => (
                      <li key={t.id} className="py-2">
                        <button
                          type="button"
                          onClick={() => toggleTask(proj, t.id)}
                          className="flex items-center gap-2.5 text-sm text-left cursor-pointer w-full"
                        >
                          {t.done ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className={t.done ? 'line-through text-slate-400' : ''}>
                            {t.title} — <span className="text-xs text-slate-500">{t.assignee}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex gap-2 pt-3 lk-hairline-t">
                  <input
                    value={newTaskByProject[proj.id] || ''}
                    onChange={(e) =>
                      setNewTaskByProject((prev) => ({ ...prev, [proj.id]: e.target.value }))
                    }
                    placeholder="Ajouter une tâche..."
                    className={`flex-1 ${lkInputClass} py-2 text-xs`}
                  />
                  <SecondaryButton className="text-xs py-2 px-3" onClick={() => addTask(proj)}>
                    Ajouter
                  </SecondaryButton>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PresentationsView() {
  const { db, upsertPresentation, deleteWithTrash, notifyFeedback } = useUniversity();

  const [showForm, setShowForm] = useState(db.presentations.length === 0 && db.subjects.length > 0);
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : db.subjects[0]?.id || '';
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [outline, setOutline] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSubjectId) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    if (!title.trim()) {
      notifyFeedback('error', 'Veuillez saisir le sujet de l’exposé.');
      return;
    }
    const sub = db.subjects.find((s) => s.id === effectiveSubjectId);
    upsertPresentation({
      id: generateUid('pres'),
      title: title.trim(),
      subjectId: effectiveSubjectId,
      professorId: sub?.professorId,
      date,
      durationMinutes: Number(durationMinutes) || 10,
      status: 'preparation',
      outline: outline.trim(),
      rehearsalNotes: '',
    });
    setTitle('');
    setOutline('');
    setShowForm(false);
    notifyFeedback('success', 'Exposé ajouté.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Oral"
        title="Exposés"
        subtitle="Structurez le plan de vos présentations orales, le minutage et vos notes de répétition."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouvel exposé'}</span>
          </PrimaryButton>
        }
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Programmer un exposé</h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Sujet de l’exposé"
                className={`sm:col-span-2 ${lkInputClass}`}
              />
              <select
                value={effectiveSubjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={lkSelectClass}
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
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`${lkInputClass} px-2.5`}
                />
                <input
                  type="number"
                  min={3}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  placeholder="Min"
                  className={`${lkInputClass} px-2.5`}
                />
              </div>
            </div>
            <textarea
              rows={4}
              value={outline}
              onChange={(e) => setOutline(e.target.value)}
              placeholder="Plan détaillé (I, II, III...)"
              className={`w-full ${lkTextareaClass}`}
            />
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Enregistrer l’exposé</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {db.presentations.length === 0 ? (
        <EmptyState
          title="Aucun exposé programmé"
          description="Ajoutez un exposé pour préparer votre plan, son minutage et vos répétitions."
          actionLabel={showForm ? undefined : 'Nouvel exposé'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <div className="space-y-4">
          {db.presentations.map((pres) => {
            const sub = db.subjects.find((s) => s.id === pres.subjectId);
            return (
              <Panel key={pres.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {pres.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {sub?.name ?? 'Matière'} ·{' '}
                      <span className="font-mono-nums">
                        {pres.date} · {pres.durationMinutes} min
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={pres.status}
                      onChange={(e) =>
                        upsertPresentation({
                          ...pres,
                          status: e.target.value as PresentationItem['status'],
                        })
                      }
                      className={`${lkSelectClass} py-1.5 text-xs`}
                    >
                      <option value="preparation">En préparation</option>
                      <option value="repetitions">En répétition</option>
                      <option value="pret">Prêt</option>
                      <option value="presente">Présenté</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Supprimer exposé ${pres.title}`}
                      onClick={() => deleteWithTrash('presentation', pres.id, pres.title)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {pres.outline && (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700 dark:text-slate-300 pt-3 lk-hairline-t">
                    {pres.outline}
                  </pre>
                )}
                {pres.rehearsalNotes && (
                  <p className="pt-3 lk-hairline-t text-xs text-slate-500 dark:text-slate-400">
                    Notes de répétition : {pres.rehearsalNotes}
                  </p>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FlashcardsView() {
  const { db, upsertQuestion, recordQuestionReview, deleteWithTrash, notifyFeedback } =
    useUniversity();

  const [studyIndex, setStudyIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : db.subjects[0]?.id || '';
  const [kind, setKind] = useState<QuestionItem['kind']>('flashcard');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');

  const activeCard = db.questions[studyIndex % Math.max(1, db.questions.length)];

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSubjectId) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    if (!question.trim() || !answer.trim()) {
      notifyFeedback('error', 'Renseignez la question et la réponse attendue.');
      return;
    }
    upsertQuestion({
      id: generateUid('q'),
      subjectId: effectiveSubjectId,
      kind,
      question: question.trim(),
      answer: answer.trim(),
      difficulty: 2,
      timesReviewed: 0,
      correctCount: 0,
    });
    setQuestion('');
    setAnswer('');
    setShowForm(false);
    notifyFeedback('success', 'Question ajoutée à la banque.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Mémorisation active"
        title="Questions & Flashcards"
        subtitle="Entraînez votre mémoire sur vos cours avec suivi du taux de réussite."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Ajouter une carte'}</span>
          </PrimaryButton>
        }
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter max-w-2xl mx-auto">
          <h2 className="text-base font-semibold mb-4">Nouvelle question / flashcard</h2>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={effectiveSubjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className={lkSelectClass}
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
                value={kind}
                onChange={(e) => setKind(e.target.value as QuestionItem['kind'])}
                className={lkSelectClass}
              >
                <option value="flashcard">Flashcard</option>
                <option value="ouverte">Question ouverte</option>
                <option value="qcm">QCM</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Intitulé de la question..."
              className={`w-full ${lkTextareaClass}`}
            />
            <textarea
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Réponse attendue..."
              className={`w-full ${lkTextareaClass}`}
            />
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Ajouter à la banque</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {/* Centered elevated study stage */}
      {db.questions.length > 0 && activeCard ? (
        <section className="lk-glass-elevated rounded-[32px] p-7 sm:p-10 max-w-2xl mx-auto">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-6">
            <span>
              Carte {(studyIndex % db.questions.length) + 1} / {db.questions.length} ·{' '}
              {db.subjects.find((s) => s.id === activeCard.subjectId)?.name ?? ''}
            </span>
            <span className="font-mono-nums">
              Réussite : {activeCard.correctCount}/{activeCard.timesReviewed}
            </span>
          </div>

          <div className="min-h-[150px] flex flex-col justify-center">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-snug">
              {activeCard.question}
            </h2>
            {activeCard.choices && activeCard.choices.length > 0 && (
              <ul className="mt-4 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {activeCard.choices.map((ch, idx) => (
                  <li key={idx}>
                    {idx + 1}. {ch}
                  </li>
                ))}
              </ul>
            )}
            {showAnswer && (
              <div className="lk-panel-enter mt-6 pt-5 lk-hairline-t text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                <div className="text-xs font-semibold mb-1" style={{ color: 'var(--lk-accent-text)' }}>
                  Réponse
                </div>
                {activeCard.answer}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 mt-8 pt-5 lk-hairline-t">
            <SecondaryButton onClick={() => setShowAnswer((v) => !v)}>
              {showAnswer ? 'Masquer la réponse' : 'Afficher la réponse'}
            </SecondaryButton>
            <div className="flex items-center gap-2">
              <SecondaryButton
                onClick={() => {
                  recordQuestionReview(activeCard.id, false);
                  setShowAnswer(false);
                  setStudyIndex((i) => (i + 1) % db.questions.length);
                }}
              >
                À revoir
              </SecondaryButton>
              <PrimaryButton
                onClick={() => {
                  recordQuestionReview(activeCard.id, true);
                  setShowAnswer(false);
                  setStudyIndex((i) => (i + 1) % db.questions.length);
                }}
              >
                Maîtrisée →
              </PrimaryButton>
            </div>
          </div>
        </section>
      ) : (
        <div className="max-w-2xl mx-auto">
          <EmptyState
            title="Banque de questions vide"
            description="Ajoutez une flashcard ou une question ouverte pour démarrer vos sessions de mémorisation active."
            actionLabel={showForm ? undefined : 'Ajouter une carte'}
            onAction={showForm ? undefined : () => setShowForm(true)}
          />
        </div>
      )}

      {db.questions.length > 0 && (
        <GlassGroup
          title={`Toutes les questions (${db.questions.length})`}
          className="max-w-2xl mx-auto"
        >
          {db.questions.map((q) => (
            <div key={q.id} className="px-5 py-3 flex items-center justify-between gap-3 lk-glass-hover">
              <div className="min-w-0">
                <div className="text-sm font-medium truncate text-slate-900 dark:text-slate-100">
                  {q.question}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {q.kind.toUpperCase()} · {q.correctCount}/{q.timesReviewed} réussites
                </div>
              </div>
              <button
                type="button"
                aria-label={`Supprimer question ${q.question}`}
                onClick={() => deleteWithTrash('question', q.id, q.question.slice(0, 40))}
                className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </GlassGroup>
      )}
    </div>
  );
}
