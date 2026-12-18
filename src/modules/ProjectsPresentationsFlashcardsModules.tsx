import React, { useState } from 'react';
import { CheckSquare, Square, Trash2 } from 'lucide-react';
import { GroupProject, PresentationItem, QuestionItem } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function ProjectsView() {
  const { db, upsertProject, deleteWithTrash, notifyFeedback } = useUniversity();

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
    <div>
      <SectionHeader
        title="Projets de groupe"
        subtitle="Coordonnez les membres, la répartition des tâches et les échéances de rendu."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {db.projects.length === 0 ? (
            <EmptyState
              title="Aucun projet de groupe"
              description="Créez votre premier projet collaboratif ci-contre."
            />
          ) : (
            db.projects.map((proj) => {
              const sub = db.subjects.find((s) => s.id === proj.subjectId);
              const doneCount = proj.tasks.filter((t) => t.done).length;
              return (
                <Panel key={proj.id}>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <h3 className="text-base font-semibold">{proj.title}</h3>
                      <p className="text-xs text-slate-500">
                        {sub?.name ?? 'Matière'} · Échéance{' '}
                        <span className="font-mono-nums">{proj.dueDate}</span> ·{' '}
                        <span className="font-mono-nums">
                          {doneCount}/{proj.tasks.length} tâches
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={proj.status}
                        onChange={(e) =>
                          upsertProject({ ...proj, status: e.target.value as GroupProject['status'] })
                        }
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {proj.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
                      {proj.description}
                    </p>
                  )}

                  <div className="text-xs text-slate-500 mb-3">
                    Membres : {proj.members.map((m) => `${m.name} (${m.role})`).join(' · ')}
                  </div>

                  <ul className="space-y-1.5 mb-3">
                    {proj.tasks.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => toggleTask(proj, t.id)}
                          className="flex items-center gap-2 text-sm text-left cursor-pointer"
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

                  <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <input
                      value={newTaskByProject[proj.id] || ''}
                      onChange={(e) =>
                        setNewTaskByProject((prev) => ({ ...prev, [proj.id]: e.target.value }))
                      }
                      placeholder="Ajouter une tâche..."
                      className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <SecondaryButton className="text-xs py-1.5" onClick={() => addTask(proj)}>
                      Ajouter
                    </SecondaryButton>
                  </div>
                </Panel>
              );
            })
          )}
        </div>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Nouveau projet</h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre du projet"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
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
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Objectifs et livrables..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <PrimaryButton type="submit" className="w-full">
              Créer le projet
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}

export function PresentationsView() {
  const { db, upsertPresentation, deleteWithTrash, notifyFeedback } = useUniversity();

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
    notifyFeedback('success', 'Exposé ajouté.');
  };

  return (
    <div>
      <SectionHeader
        title="Gestion des exposés"
        subtitle="Structurez le plan de vos présentations orales, le minutage et vos notes de répétition."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {db.presentations.length === 0 ? (
            <EmptyState
              title="Aucun exposé programmé"
              description="Ajoutez un exposé pour préparer votre plan et vos répétitions."
            />
          ) : (
            db.presentations.map((pres) => {
              const sub = db.subjects.find((s) => s.id === pres.subjectId);
              return (
                <Panel key={pres.id}>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <h3 className="text-base font-semibold">{pres.title}</h3>
                      <p className="text-xs text-slate-500">
                        {sub?.name ?? 'Matière'} ·{' '}
                        <span className="font-mono-nums">
                          {pres.date} · {pres.durationMinutes} min
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={pres.status}
                        onChange={(e) =>
                          upsertPresentation({
                            ...pres,
                            status: e.target.value as PresentationItem['status'],
                          })
                        }
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {pres.outline && (
                    <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 dark:text-slate-300 mt-2">
                      {pres.outline}
                    </pre>
                  )}
                  {pres.rehearsalNotes && (
                    <p className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                      Notes de répétition : {pres.rehearsalNotes}
                    </p>
                  )}
                </Panel>
              );
            })
          )}
        </div>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Nouvel exposé</h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Sujet de l’exposé"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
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
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                type="number"
                min={3}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                placeholder="Durée (min)"
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <textarea
              rows={4}
              value={outline}
              onChange={(e) => setOutline(e.target.value)}
              placeholder="Plan détaillé (I, II, III...)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <PrimaryButton type="submit" className="w-full">
              Enregistrer l’exposé
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}

export function FlashcardsView() {
  const { db, upsertQuestion, recordQuestionReview, deleteWithTrash, notifyFeedback } =
    useUniversity();

  const [studyIndex, setStudyIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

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
    notifyFeedback('success', 'Question ajoutée à la banque.');
  };

  return (
    <div>
      <SectionHeader
        title="Banque de questions & Flashcards"
        subtitle="Entraînez votre mémorisation active matière par matière."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {db.questions.length > 0 && activeCard ? (
            <Panel>
              <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
                <span>
                  Carte {(studyIndex % db.questions.length) + 1} / {db.questions.length} ·{' '}
                  {db.subjects.find((s) => s.id === activeCard.subjectId)?.name ?? ''}
                </span>
                <span className="font-mono-nums">
                  Réussite : {activeCard.correctCount}/{activeCard.timesReviewed}
                </span>
              </div>

              <div className="min-h-[140px] flex flex-col justify-center py-4">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {activeCard.question}
                </h2>
                {activeCard.choices && activeCard.choices.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                    {activeCard.choices.map((ch, idx) => (
                      <li key={idx}>
                        {idx + 1}. {ch}
                      </li>
                    ))}
                  </ul>
                )}
                {showAnswer && (
                  <div className="mt-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm">
                    <strong>Réponse :</strong> {activeCard.answer}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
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
            </Panel>
          ) : (
            <EmptyState
              title="Banque de questions vide"
              description="Ajoutez une flashcard ou une question ci-contre pour démarrer l’entraînement."
            />
          )}

          {db.questions.length > 0 && (
            <Panel>
              <h2 className="text-base font-semibold mb-3">
                Toutes les questions ({db.questions.length})
              </h2>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.questions.map((q) => (
                  <li key={q.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{q.question}</div>
                      <div className="text-xs text-slate-500">
                        {q.kind.toUpperCase()} · {q.correctCount}/{q.timesReviewed} réussites
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Supprimer question ${q.question}`}
                      onClick={() => deleteWithTrash('question', q.id, q.question.slice(0, 40))}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Ajouter une question</h2>
          <form onSubmit={handleAdd} className="space-y-3">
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
              value={kind}
              onChange={(e) => setKind(e.target.value as QuestionItem['kind'])}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="flashcard">Flashcard</option>
              <option value="ouverte">Question ouverte</option>
              <option value="qcm">QCM</option>
            </select>
            <textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Intitulé de la question..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <textarea
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Réponse attendue..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <PrimaryButton type="submit" className="w-full">
              Ajouter à la banque
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}
