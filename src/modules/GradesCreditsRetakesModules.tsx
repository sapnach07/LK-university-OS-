import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { calculateAnnualResult, getEffectiveRules } from '../core/academicEngine';
import { GradeEntry, RetakeItem } from '../core/types';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  Panel,
  PrimaryButton,
  ProgressRing,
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

  const [showForm, setShowForm] = useState(db.grades.length === 0 && db.subjects.length > 0);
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
    setShowForm(false);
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

  const COMPENSATION_LABELS: Record<string, string> = {
    none: 'Aucune',
    within_ue: 'Au sein de l’UE',
    within_semester: 'Au sein du semestre',
    annual: 'Annuelle',
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Évaluations"
        title="Notes & Moyennes"
        subtitle={`Barème sur ${rules.gradeScaleMax} · Seuil ${rules.passGradeThreshold}/${rules.gradeScaleMax} · Compensation : ${COMPENSATION_LABELS[rules.compensationMode] ?? rules.compensationMode}`}
        action={
          yearGrades.length > 0 || showForm ? (
            <PrimaryButton onClick={() => setShowForm((v) => !v)}>
              {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showForm ? 'Fermer' : 'Ajouter une note'}</span>
            </PrimaryButton>
          ) : undefined
        }
      />

      {annual && (
        <div className="lk-glass rounded-3xl px-6 py-5 grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-0 sm:divide-x divide-slate-900/10 dark:divide-white/10">
          <div className="sm:pr-6">
            <div className="text-xs text-slate-500 dark:text-slate-400">Moyenne annuelle réelle</div>
            <div className="mt-1 text-3xl font-semibold font-mono-nums text-slate-900 dark:text-slate-50">
              {annual.average !== null ? `${annual.average.toFixed(2)}` : '—'}
              {annual.average !== null && (
                <span className="text-sm font-normal text-slate-500"> / {rules.gradeScaleMax}</span>
              )}
            </div>
          </div>
          <div className="sm:px-6">
            <div className="text-xs text-slate-500 dark:text-slate-400">Crédits acquis</div>
            <div className="mt-1 text-3xl font-semibold font-mono-nums text-slate-900 dark:text-slate-50">
              {annual.creditsEarned}
              <span className="text-sm font-normal text-slate-500"> / {annual.creditsTotal}</span>
            </div>
          </div>
          <div className="sm:pl-6">
            <div className="text-xs text-slate-500 dark:text-slate-400">Matières sous le seuil</div>
            <div className="mt-1 text-3xl font-semibold font-mono-nums text-slate-900 dark:text-slate-50">
              {annual.nonValidatedSubjectIds.length}
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Saisir une note reçue</h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <select
              aria-label="Matière de la note"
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
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Intitulé de l’évaluation"
              className={`lg:col-span-2 ${lkInputClass}`}
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Note</label>
              <input
                type="number"
                step="0.25"
                placeholder="Note"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Sur</label>
              <input
                type="number"
                value={maxScore}
                onChange={(e) => setMaxScore(e.target.value)}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Coeff.</label>
              <input
                type="number"
                step="0.5"
                value={coefficient}
                onChange={(e) => setCoefficient(e.target.value)}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <select
              value={sessionType}
              onChange={(e) => setSessionType(e.target.value as 'normale' | 'rattrapage')}
              className={lkSelectClass}
            >
              <option value="normale">Session normale</option>
              <option value="rattrapage">Rattrapage</option>
            </select>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={lkInputClass}
            />
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Enregistrer la note</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {editingGrade && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-3">
            Modifier la note : {editingGrade.title}
          </h2>
          <form onSubmit={handleSaveEdit} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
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
                className={`w-full ${lkInputClass}`}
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
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div className="flex gap-2">
              <PrimaryButton type="submit">Enregistrer</PrimaryButton>
              <SecondaryButton onClick={() => setEditingGrade(null)}>Annuler</SecondaryButton>
            </div>
          </form>
        </Panel>
      )}

      {yearGrades.length === 0 ? (
        <EmptyState
          title="Aucune note enregistrée"
          description="Ajoutez vos notes réelles au fur et à mesure de leur réception pour calculer vos moyennes automatiquement."
          actionLabel={showForm ? undefined : 'Ajouter une note'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <Panel className="overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Relevé des notes ({yearGrades.length})
          </h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="lk-hairline-b text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Matière</th>
                <th className="py-2.5 pr-3 font-medium">Évaluation</th>
                <th className="py-2.5 pr-3 font-medium">Session</th>
                <th className="py-2.5 pr-3 font-medium text-right">Note</th>
                <th className="py-2.5 pr-3 font-medium text-right">Coeff.</th>
                <th className="py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="lk-divide-y">
              {yearGrades.map((g) => {
                const sub = db.subjects.find((s) => s.id === g.subjectId);
                return (
                  <tr key={g.id} className="lk-glass-hover">
                    <td className="py-3 pr-3 font-mono text-xs font-medium text-slate-700 dark:text-slate-300">
                      {sub?.code ?? g.subjectId}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{g.title}</div>
                      <div className="text-xs text-slate-400 font-mono-nums">{g.date}</div>
                    </td>
                    <td className="py-3 pr-3 text-xs capitalize text-slate-600 dark:text-slate-400">
                      {g.sessionType}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-nums font-semibold text-slate-900 dark:text-slate-100">
                      {g.score} / {g.maxScore}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-nums text-slate-600 dark:text-slate-400">
                      {g.coefficient}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Modifier note ${g.title}`}
                          onClick={() => {
                            setEditingGrade(g);
                            setEditScore(String(g.score));
                          }}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-blue-600 lk-glass-hover cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Supprimer note ${g.title}`}
                          onClick={() => deleteGrade(g.id, 'Suppression depuis relevé')}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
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
        </Panel>
      )}

      <GlassGroup
        title={`Historique des modifications (${db.gradeHistory.length})`}
        description="Traçabilité complète des anciennes et nouvelles valeurs."
      >
        {db.gradeHistory.length === 0 ? (
          <div className="px-5 sm:px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
            Aucune modification enregistrée.
          </div>
        ) : (
          db.gradeHistory.slice(0, 15).map((h) => (
            <div
              key={h.id}
              className="px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
            >
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">{h.gradeTitle}</span>
                <span className="text-xs text-slate-500 ml-2">({h.field})</span>
                {h.reason && <span className="text-xs text-slate-500"> · {h.reason}</span>}
              </div>
              <div className="font-mono-nums text-xs">
                <span className="text-slate-500">{h.oldValue}</span> →{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">{h.newValue}</span>
              </div>
            </div>
          ))
        )}
      </GlassGroup>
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
    <div className="space-y-6">
      <SectionHeader
        kicker="Validation"
        title="Crédits & Progression"
        subtitle={`Seuil annuel configuré : ${db.settings.academicRules.passingCreditsThreshold} / ${db.settings.academicRules.creditsPerYear} crédits combinés.`}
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {currentSummary.result.semesterResults.map((sr) => {
                const sem = db.semesters.find((s) => s.id === sr.semesterId);
                return (
                  <Panel key={sr.semesterId} className="space-y-4">
                    <div className="flex items-center justify-between gap-4 pb-4 lk-hairline-b">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {sem?.label ?? 'Semestre'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums mt-0.5">
                          {sr.creditsEarned} / {sr.creditsTarget} crédits validés
                        </p>
                      </div>
                      <ProgressRing
                        value={sr.creditsEarned}
                        max={Math.max(1, sr.creditsTarget)}
                        size={74}
                        strokeWidth={7}
                        label={`${sr.creditsTarget > 0 ? Math.round((sr.creditsEarned / sr.creditsTarget) * 100) : 0}%`}
                      />
                    </div>

                    <div className="lk-divide-y">
                      {sr.ueResults.map((ur) => {
                        const ue = db.ues.find((u) => u.id === ur.ueId);
                        return (
                          <div key={ur.ueId} className="py-3">
                            <div className="flex items-center justify-between text-sm gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {ue?.code} · {ue?.title}
                              </span>
                              <span className="font-mono-nums text-xs font-semibold shrink-0">
                                {ur.average !== null ? `${ur.average.toFixed(2)}/20` : '—'} ·{' '}
                                {ur.creditsEarned}/{ur.creditsTotal} cr.
                              </span>
                            </div>
                            <div className="mt-1.5 space-y-1 pl-3">
                              {ur.subjectResults.map((subR) => {
                                const sub = db.subjects.find((s) => s.id === subR.subjectId);
                                return (
                                  <div
                                    key={subR.subjectId}
                                    className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400"
                                  >
                                    <span className="truncate">
                                      {sub?.name}
                                      {subR.validatedWithCompensation ? ' (Compensée)' : ''}
                                    </span>
                                    <span className="font-mono-nums shrink-0 ml-2">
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
          )}

          <Panel className="overflow-x-auto">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Comparatif multi-annuel & Dettes reportées
            </h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="lk-hairline-b text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Année</th>
                  <th className="py-2.5 pr-3 font-medium">Niveau</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Crédits acquis</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Seuil</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Dette à solder</th>
                  <th className="py-2.5 font-medium text-right">Décision calculée</th>
                </tr>
              </thead>
              <tbody className="lk-divide-y">
                {yearlySummaries.map(({ year, result }) => (
                  <tr key={year.id}>
                    <td className="py-3 pr-3 font-semibold">{year.label}</td>
                    <td className="py-3 pr-3 text-slate-600 dark:text-slate-400">{year.levelLabel}</td>
                    <td className="py-3 pr-3 text-right font-mono-nums font-semibold">
                      {result.creditsEarned} / {result.creditsTotal}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-nums">{result.passingThreshold}</td>
                    <td className="py-3 pr-3 text-right font-mono-nums">
                      {result.carryOverCreditsNeeded} cr.
                    </td>
                    <td className="py-3 text-right text-xs font-medium capitalize">
                      {result.status.replace(/_/g, ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  );
}

export function RetakesView() {
  const { db, updateRetakeStatus, setActiveModule, notifyFeedback } = useUniversity();

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Dettes & Sessions"
        title="Rattrapages"
        subtitle="Suivi continu des matières sous le seuil de validation et des crédits reportés."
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
        <GlassGroup title={`Matières suivies (${db.retakes.length})`}>
          {db.retakes.map((ret) => {
            const sub = db.subjects.find((s) => s.id === ret.subjectId);
            const yr = db.years.find((y) => y.id === ret.yearId);
            return (
              <div
                key={ret.id}
                className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 lk-glass-hover"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {sub?.code} · {sub?.name ?? ret.subjectId}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {yr?.label ?? ''} · {ret.creditsAtStake} crédits en jeu · Moyenne :{' '}
                    <span className="font-mono-nums font-semibold">
                      {ret.originalAverage !== null ? `${ret.originalAverage.toFixed(2)}/20` : '—'}
                    </span>
                  </p>
                  {ret.notes && (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{ret.notes}</p>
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
                    className={`${lkInputClass} py-1.5 text-xs`}
                  />
                  <select
                    aria-label={`Statut rattrapage ${sub?.name ?? ''}`}
                    value={ret.status}
                    onChange={(e) => {
                      updateRetakeStatus(ret.id, e.target.value as RetakeItem['status']);
                      notifyFeedback('success', 'Statut de rattrapage mis à jour.');
                    }}
                    className={`${lkSelectClass} py-1.5 text-xs font-medium`}
                  >
                    <option value="a_rattraper">À rattraper</option>
                    <option value="inscrit">Inscrit à la session</option>
                    <option value="reporte_annee_suivante">Reporté année suivante</option>
                    <option value="valide">Validé</option>
                  </select>
                </div>
              </div>
            );
          })}
        </GlassGroup>
      )}
    </div>
  );
}
