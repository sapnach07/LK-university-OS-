import React, { useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { calculateAnnualResult, getEffectiveRules } from '../core/academicEngine';
import { GradeEntry, RetakeItem } from '../core/types';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function GradesView() {
  const { db, activeYearId, addGrade, updateGrade, deleteGrade, notifyFeedback } = useUniversity();

  const activeYear = db.years.find((y) => y.id === activeYearId) || db.years[0];
  const rules = getEffectiveRules(db.settings.academicRules, activeYear);
  const yearSubjects = db.subjects.filter((s) => s.yearId === activeYear?.id);

  const annual = useMemo(
    () =>
      activeYear
        ? calculateAnnualResult(
            activeYear,
            db.semesters,
            db.ues,
            db.subjects,
            db.grades,
            db.settings.academicRules
          )
        : null,
    [activeYear, db.semesters, db.ues, db.subjects, db.grades, db.settings.academicRules]
  );

  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : yearSubjects[0]?.id || db.subjects[0]?.id || '';
  const [title, setTitle] = useState('');
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState(String(rules.gradeScaleMax));
  const [coefficient, setCoefficient] = useState('1');
  const [sessionType, setSessionType] = useState<'normale' | 'rattrapage'>('normale');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const [editingGrade, setEditingGrade] = useState<GradeEntry | null>(null);
  const [editScore, setEditScore] = useState('');
  const [editReason, setEditReason] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSubjectId) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    const numScore = Number(score);
    const numMax = Number(maxScore);
    const numCoeff = Number(coefficient);
    if (
      !title.trim() ||
      score.trim() === '' ||
      Number.isNaN(numScore) ||
      numMax <= 0 ||
      numScore < 0 ||
      numScore > numMax
    ) {
      notifyFeedback('error', 'Veuillez saisir un intitulé et une note valide comprise entre 0 et le barème.');
      return;
    }
    addGrade({
      subjectId: effectiveSubjectId,
      title: title.trim(),
      score: numScore,
      maxScore: numMax,
      coefficient: numCoeff > 0 ? numCoeff : 1,
      date,
      sessionType,
    });
    setTitle('');
    setScore('');
    notifyFeedback('success', 'Note enregistrée et moyennes recalculées.');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGrade) return;
    const val = Number(editScore);
    if (Number.isNaN(val) || val < 0 || val > editingGrade.maxScore) {
      notifyFeedback('error', 'Valeur de note invalide.');
      return;
    }
    updateGrade(
      { ...editingGrade, score: val },
      editReason.trim() || 'Correction manuelle'
    );
    setEditingGrade(null);
    setEditReason('');
    notifyFeedback('success', 'Note modifiée ; ancienne et nouvelle valeurs archivées.');
  };

  const yearGrades = db.grades.filter((g) => yearSubjects.some((s) => s.id === g.subjectId));

  return (
    <div>
      <SectionHeader
        title="Notes, coefficients, moyennes & historique"
        subtitle={`Échelle configurée sur ${rules.gradeScaleMax} · Seuil de validation ${rules.passGradeThreshold}/${rules.gradeScaleMax} · Compensation : ${rules.compensationMode}`}
      />

      {annual && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Panel>
            <div className="text-xs text-slate-500">Moyenne annuelle réelle</div>
            <div className="mt-1 text-2xl font-semibold font-mono-nums">
              {annual.average !== null ? `${annual.average.toFixed(2)} / ${rules.gradeScaleMax}` : '—'}
            </div>
          </Panel>
          <Panel>
            <div className="text-xs text-slate-500">Crédits acquis sur l’année</div>
            <div className="mt-1 text-2xl font-semibold font-mono-nums">
              {annual.creditsEarned} / {annual.creditsTotal}
            </div>
          </Panel>
          <Panel>
            <div className="text-xs text-slate-500">Matières sous le seuil</div>
            <div className="mt-1 text-2xl font-semibold font-mono-nums">
              {annual.nonValidatedSubjectIds.length}
            </div>
          </Panel>
        </div>
      )}

      {editingGrade && (
        <Panel className="mb-6">
          <h2 className="text-base font-semibold mb-3">
            Modifier la note : {editingGrade.title}
          </h2>
          <form onSubmit={handleSaveEdit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="edit-grade-score" className="block text-xs text-slate-500 mb-1">
                Nouvelle note (/ {editingGrade.maxScore})
              </label>
              <input
                id="edit-grade-score"
                type="number"
                step="0.25"
                value={editScore}
                onChange={(e) => setEditScore(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="edit-grade-reason" className="block text-xs text-slate-500 mb-1">
                Motif de la modification
              </label>
              <input
                id="edit-grade-reason"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="ex. Relecture de copie"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="flex items-end gap-2">
              <PrimaryButton type="submit">Enregistrer</PrimaryButton>
              <SecondaryButton onClick={() => setEditingGrade(null)}>Annuler</SecondaryButton>
            </div>
          </form>
        </Panel>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <Panel className="lg:col-span-2">
          <h2 className="text-base font-semibold mb-4">Relevé des notes ({yearGrades.length})</h2>
          {yearGrades.length === 0 ? (
            <EmptyState
              title="Aucune note enregistrée"
              description="Ajoutez vos notes réelles au fur et à mesure de leur réception."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Matière</th>
                    <th className="py-2 pr-3 font-medium">Évaluation</th>
                    <th className="py-2 pr-3 font-medium">Session</th>
                    <th className="py-2 pr-3 font-medium text-right">Note</th>
                    <th className="py-2 pr-3 font-medium text-right">Coeff.</th>
                    <th className="py-2 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {yearGrades.map((g) => {
                    const sub = db.subjects.find((s) => s.id === g.subjectId);
                    return (
                      <tr key={g.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-medium">{sub?.code ?? g.subjectId}</td>
                        <td className="py-2.5 pr-3">
                          <div>{g.title}</div>
                          <div className="text-xs text-slate-400 font-mono-nums">{g.date}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-xs capitalize">{g.sessionType}</td>
                        <td className="py-2.5 pr-3 text-right font-mono-nums font-semibold">
                          {g.score} / {g.maxScore}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-nums">{g.coefficient}</td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Modifier note ${g.title}`}
                              onClick={() => {
                                setEditingGrade(g);
                                setEditScore(String(g.score));
                              }}
                              className="p-1.5 text-slate-500 hover:text-blue-600 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Supprimer note ${g.title}`}
                              onClick={() => deleteGrade(g.id, 'Suppression depuis relevé')}
                              className="p-1.5 text-slate-500 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Saisir une note reçue</h2>
          <form onSubmit={handleAdd} className="space-y-3">
            <select
              aria-label="Matière de la note"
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
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Intitulé de l’évaluation"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Note</label>
                <input
                  type="number"
                  step="0.25"
                  placeholder="Note"
                  value={score}
                  onChange={(e) => setScore(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Sur</label>
                <input
                  type="number"
                  value={maxScore}
                  onChange={(e) => setMaxScore(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Coeff.</label>
                <input
                  type="number"
                  step="0.5"
                  value={coefficient}
                  onChange={(e) => setCoefficient(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value as 'normale' | 'rattrapage')}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="normale">Session normale</option>
                <option value="rattrapage">Rattrapage</option>
              </select>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <PrimaryButton type="submit" className="w-full">
              Enregistrer la note
            </PrimaryButton>
          </form>
        </Panel>
      </div>

      <Panel>
        <h2 className="text-base font-semibold mb-3">
          Historique des modifications de notes ({db.gradeHistory.length})
        </h2>
        {db.gradeHistory.length === 0 ? (
          <p className="text-sm text-slate-500">Aucune modification enregistrée.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {db.gradeHistory.slice(0, 15).map((h) => (
              <div key={h.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-medium">{h.gradeTitle}</span>
                  <span className="text-xs text-slate-500 ml-2">({h.field})</span>
                  {h.reason && <span className="text-xs text-slate-500"> · {h.reason}</span>}
                </div>
                <div className="font-mono-nums text-xs">
                  <span className="text-slate-500">{h.oldValue}</span> →{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{h.newValue}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

export function CreditsView() {
  const { db, activeYearId, setActiveModule } = useUniversity();

  const yearlySummaries = db.years.map((y) => ({
    year: y,
    result: calculateAnnualResult(
      y,
      db.semesters,
      db.ues,
      db.subjects,
      db.grades,
      db.settings.academicRules
    ),
  }));

  const currentSummary =
    yearlySummaries.find((ys) => ys.year.id === activeYearId) || yearlySummaries[0];

  return (
    <div>
      <SectionHeader
        title="Suivi des crédits & progression annuelle"
        subtitle={`Seuil annuel configuré : ${db.settings.academicRules.passingCreditsThreshold} / ${db.settings.academicRules.creditsPerYear} crédits combinés sur les semestres.`}
      />

      {yearlySummaries.length === 0 ? (
        <EmptyState
          title="Aucune année universitaire enregistrée"
          description="Ajoutez une année universitaire, vos semestres et vos notes pour suivre vos crédits et décisions annuelles."
          actionLabel="Créer une année"
          onAction={() => setActiveModule('years')}
        />
      ) : (
        <>
          {currentSummary && (
        <div className="space-y-6 mb-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {currentSummary.result.semesterResults.map((sr) => {
              const sem = db.semesters.find((s) => s.id === sr.semesterId);
              return (
                <Panel key={sr.semesterId}>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-semibold">{sem?.label ?? 'Semestre'}</h2>
                    <span className="text-sm font-mono-nums font-semibold">
                      {sr.creditsEarned} / {sr.creditsTarget} crédits
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sr.ueResults.map((ur) => {
                      const ue = db.ues.find((u) => u.id === ur.ueId);
                      return (
                        <div key={ur.ueId} className="py-2.5">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium">
                              {ue?.code} · {ue?.title}
                            </span>
                            <span className="font-mono-nums text-xs font-semibold">
                              {ur.average !== null ? `${ur.average.toFixed(2)}/20` : '—'} ·{' '}
                              {ur.creditsEarned}/{ur.creditsTotal} cr.
                            </span>
                          </div>
                          <div className="mt-1 space-y-0.5 pl-3">
                            {ur.subjectResults.map((subR) => {
                              const sub = db.subjects.find((s) => s.id === subR.subjectId);
                              return (
                                <div
                                  key={subR.subjectId}
                                  className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400"
                                >
                                  <span>
                                    {sub?.name}
                                    {subR.validatedWithCompensation ? ' (Compensée)' : ''}
                                  </span>
                                  <span className="font-mono-nums">
                                    {subR.average !== null ? `${subR.average.toFixed(2)}/20` : '—'} ·{' '}
                                    {subR.creditsEarned}/{subR.creditsTotal} cr.
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
              );
            })}
          </div>
        </div>
      )}

      <Panel>
        <h2 className="text-base font-semibold mb-3">Comparatif multi-annuel & Dettes reportées</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                <th className="py-2 pr-3 font-medium">Année</th>
                <th className="py-2 pr-3 font-medium">Niveau</th>
                <th className="py-2 pr-3 font-medium text-right">Crédits acquis</th>
                <th className="py-2 pr-3 font-medium text-right">Seuil</th>
                <th className="py-2 pr-3 font-medium text-right">Dette à solder</th>
                <th className="py-2 font-medium text-right">Décision calculée</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {yearlySummaries.map(({ year, result }) => (
                <tr key={year.id}>
                  <td className="py-2.5 pr-3 font-medium">{year.label}</td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">{year.levelLabel}</td>
                  <td className="py-2.5 pr-3 text-right font-mono-nums font-semibold">
                    {result.creditsEarned} / {result.creditsTotal}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono-nums">{result.passingThreshold}</td>
                  <td className="py-2.5 pr-3 text-right font-mono-nums">
                    {result.carryOverCreditsNeeded} cr.
                  </td>
                  <td className="py-2.5 text-right text-xs font-medium">
                    {result.status.replace(/_/g, ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
        </>
      )}
    </div>
  );
}

export function RetakesView() {
  const { db, updateRetakeStatus, setActiveModule, notifyFeedback } = useUniversity();

  return (
    <div>
      <SectionHeader
        title="Matières non validées & Rattrapages"
        subtitle="Suivi continu des matières sous le seuil de validation et des crédits reportés d’une année à l’autre."
        action={
          <SecondaryButton onClick={() => setActiveModule('grades')}>
            Saisir une note de rattrapage
          </SecondaryButton>
        }
      />

      {db.retakes.length === 0 ? (
        <EmptyState
          title="Aucun rattrapage en cours"
          description="Toutes vos matières notées respectent actuellement le seuil de validation."
        />
      ) : (
        <div className="space-y-4">
          {db.retakes.map((ret) => {
            const sub = db.subjects.find((s) => s.id === ret.subjectId);
            const yr = db.years.find((y) => y.id === ret.yearId);
            return (
              <Panel key={ret.id}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {sub?.code} · {sub?.name ?? ret.subjectId}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {yr?.label ?? ''} · {ret.creditsAtStake} crédits en jeu · Moyenne enregistrée :{' '}
                      <span className="font-mono-nums font-semibold">
                        {ret.originalAverage !== null ? `${ret.originalAverage.toFixed(2)}/20` : '—'}
                      </span>
                    </p>
                    {ret.notes && (
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{ret.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="date"
                      aria-label={`Date de rattrapage pour ${sub?.name ?? ''}`}
                      value={ret.retakeDate || ''}
                      onChange={(e) =>
                        updateRetakeStatus(ret.id, ret.status, ret.notes, e.target.value)
                      }
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <select
                      aria-label={`Statut rattrapage ${sub?.name ?? ''}`}
                      value={ret.status}
                      onChange={(e) => {
                        updateRetakeStatus(ret.id, e.target.value as RetakeItem['status']);
                        notifyFeedback('success', 'Statut de rattrapage mis à jour.');
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="a_rattraper">À rattraper</option>
                      <option value="inscrit">Inscrit à la session</option>
                      <option value="reporte_annee_suivante">Reporté année suivante</option>
                      <option value="valide">Validé</option>
                    </select>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
