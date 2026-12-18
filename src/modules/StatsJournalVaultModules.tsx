import React, { useMemo, useState } from 'react';
import { Download, Plus, RotateCcw, Star, Trash2, X } from 'lucide-react';
import { calculateAnnualResult, calculateSubjectResult, getEffectiveRules } from '../core/academicEngine';
import { JournalEntry, MasteryLevel } from '../core/types';
import { generateUid } from '../lk-core';
import { downloadTextFile } from '../services/native/capacitorBridge';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  lkTextareaClass,
  MASTERY_BAR_COLORS,
  MASTERY_LABELS,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  SegmentedControl,
} from '../components/ui/SharedPrimitives';

export function StatisticsView() {
  const { db, activeYearId, setActiveModule, notifyFeedback } = useUniversity();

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

  const masteryCounts = useMemo(() => {
    const counts: Record<MasteryLevel, number> = {
      non_compris: 0,
      difficile: 0,
      moyen: 0,
      bien_compris: 0,
      parfaitement_maitrise: 0,
    };
    const subIds = new Set(yearSubjects.map((s) => s.id));
    for (const ch of db.chapters) {
      if (subIds.has(ch.subjectId)) counts[ch.mastery]++;
    }
    return counts;
  }, [db.chapters, yearSubjects]);

  const totalHours = yearSubjects.reduce(
    (acc, s) => acc + s.hoursCm + s.hoursTd + s.hoursTp,
    0
  );

  const handleExportReport = () => {
    const lines = [
      `# Rapport universitaire — ${activeYear?.label ?? 'Aucune année'} (${activeYear?.levelLabel ?? ''})`,
      `Étudiant : ${db.settings.studentName || 'Non renseigné'}`,
      `Moyenne annuelle : ${annual?.average !== null && annual?.average !== undefined ? annual.average.toFixed(2) : 'N/A'} / ${rules.gradeScaleMax}`,
      `Crédits validés : ${annual?.creditsEarned ?? 0} / ${annual?.creditsTotal ?? rules.creditsPerYear} (seuil ${rules.passingCreditsThreshold})`,
      '',
      '## Détail par matière',
      ...yearSubjects.map((s) => {
        const res = calculateSubjectResult(s, db.grades, rules);
        return `- ${s.code} ${s.name} : ${res.average !== null ? `${res.average.toFixed(2)}/${rules.gradeScaleMax}` : 'Non notée'} (${res.creditsEarned}/${s.credits} cr.)`;
      }),
    ];
    downloadTextFile(
      `rapport_universitaire_${activeYear?.label || 'export'}.md`,
      lines.join('\n'),
      'text/markdown'
    );
    notifyFeedback('success', 'Rapport universitaire exporté en Markdown.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Synthèse"
        title="Statistiques & Rapports"
        subtitle="Vue synthétique des résultats, de la maîtrise des chapitres et du volume horaire annuel."
        action={
          <SecondaryButton onClick={handleExportReport}>
            <Download className="w-4 h-4" />
            <span>Exporter (.md)</span>
          </SecondaryButton>
        }
      />

      {yearSubjects.length === 0 ? (
        <EmptyState
          title="Aucune statistique disponible"
          description="Ajoutez une année universitaire, vos matières et vos premières notes pour générer vos graphiques et rapports."
          actionLabel="Configurer mes cours"
          onAction={() => setActiveModule(db.years.length === 0 ? 'years' : 'structure')}
        />
      ) : (
        <>
          <div className="lk-glass rounded-3xl px-6 py-5 grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-slate-900/10 dark:divide-white/10">
            <div className="lg:pr-6">
              <div className="text-xs text-slate-500 dark:text-slate-400">Moyenne annuelle</div>
              <div className="mt-1 text-2xl sm:text-3xl font-semibold font-mono-nums">
                {annual?.average !== null && annual?.average !== undefined
                  ? `${annual.average.toFixed(2)}`
                  : '—'}
                {annual?.average !== null && annual?.average !== undefined && (
                  <span className="text-xs font-normal text-slate-500"> / {rules.gradeScaleMax}</span>
                )}
              </div>
            </div>
            <div className="lg:px-6">
              <div className="text-xs text-slate-500 dark:text-slate-400">Crédits acquis</div>
              <div className="mt-1 text-2xl sm:text-3xl font-semibold font-mono-nums">
                {annual ? `${annual.creditsEarned}` : '—'}
                {annual && (
                  <span className="text-xs font-normal text-slate-500"> / {annual.creditsTotal}</span>
                )}
              </div>
            </div>
            <div className="lg:px-6">
              <div className="text-xs text-slate-500 dark:text-slate-400">Volume horaire</div>
              <div className="mt-1 text-2xl sm:text-3xl font-semibold font-mono-nums">{totalHours} h</div>
            </div>
            <div className="lg:pl-6">
              <div className="text-xs text-slate-500 dark:text-slate-400">Séances consignées</div>
              <div className="mt-1 text-2xl sm:text-3xl font-semibold font-mono-nums">
                {db.sessions.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Moyennes par matière
              </h2>
              <div className="space-y-3.5">
                {yearSubjects.map((sub) => {
                  const res = calculateSubjectResult(sub, db.grades, rules);
                  const pct =
                    res.average !== null
                      ? Math.min(100, Math.round((res.average / rules.gradeScaleMax) * 100))
                      : 0;
                  return (
                    <div key={sub.id}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium truncate pr-2">
                          <span className="font-mono text-xs text-slate-400 mr-2">{sub.code}</span>
                          {sub.name}
                        </span>
                        <span className="font-mono-nums text-xs font-semibold shrink-0">
                          {res.average !== null ? `${res.average.toFixed(2)}/${rules.gradeScaleMax}` : '—'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: res.validated ? '#059669' : 'var(--lk-accent)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel variant="subtle" className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Répartition de maîtrise des chapitres
              </h2>
              {Object.values(masteryCounts).reduce((a, b) => a + b, 0) === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Aucun chapitre enregistré sur les matières actives.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {(Object.keys(MASTERY_LABELS) as MasteryLevel[]).map((lvl) => {
                    const count = masteryCounts[lvl];
                    const total = Object.values(masteryCounts).reduce((a, b) => a + b, 0) || 1;
                    const pct = Math.round((count / total) * 100);
                    return (
                      <div key={lvl}>
                        <div className="flex justify-between text-sm mb-1.5">
                          <span>{MASTERY_LABELS[lvl]}</span>
                          <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                            {count} chap. ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: MASTERY_BAR_COLORS[lvl] }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

const MOOD_LABELS: Record<JournalEntry['mood'], string> = {
  serein: 'Serein',
  motive: 'Motivé',
  fatigue: 'Fatigué',
  stresse: 'Stressé',
  fier: 'Satisfait',
};

export function JournalView() {
  const { db, upsertJournalEntry, deleteWithTrash, notifyFeedback } = useUniversity();

  const [showForm, setShowForm] = useState(db.journal.length === 0);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [mood, setMood] = useState<JournalEntry['mood']>('serein');
  const [content, setContent] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    upsertJournalEntry({
      id: generateUid('jour'),
      date,
      title: title.trim(),
      mood,
      content: content.trim(),
      subjectIds: [],
      tags: tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setTitle('');
    setContent('');
    setTagsRaw('');
    setShowForm(false);
    notifyFeedback('success', 'Entrée enregistrée dans le journal universitaire.');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <SectionHeader
        kicker="Réflexion"
        title="Journal universitaire"
        subtitle="Gardez une trace personnelle de votre progression, de vos bilans hebdomadaires et de vos objectifs."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouvelle entrée'}</span>
          </PrimaryButton>
        }
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre de l’entrée"
              className={`w-full ${lkInputClass} text-base font-medium`}
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={lkInputClass}
              />
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value as JournalEntry['mood'])}
                className={lkSelectClass}
              >
                {(Object.keys(MOOD_LABELS) as JournalEntry['mood'][]).map((m) => (
                  <option key={m} value={m}>
                    {MOOD_LABELS[m]}
                  </option>
                ))}
              </select>
              <input
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="Mots-clés (virgule)"
                className={`col-span-2 sm:col-span-1 ${lkInputClass}`}
              />
            </div>
            <textarea
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Votre bilan, difficultés ou objectifs..."
              className={`w-full ${lkTextareaClass}`}
            />
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Enregistrer</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {db.journal.length === 0 ? (
        <EmptyState
          title="Journal vide"
          description="Rédigez votre première note de suivi personnel."
          actionLabel={showForm ? undefined : 'Écrire une entrée'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <div className="space-y-4">
          {db.journal.map((j) => (
            <Panel key={j.id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {j.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums mt-0.5">
                    {j.date} · {MOOD_LABELS[j.mood]}
                    {j.tags.length > 0 ? ` · ${j.tags.join(', ')}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Supprimer entrée ${j.title}`}
                  onClick={() => deleteWithTrash('journal', j.id, j.title)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed pt-2 lk-hairline-t">
                {j.content}
              </p>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

export function VaultView() {
  const {
    db,
    toggleFavorite,
    restoreFromTrash,
    purgeTrashItem,
    setActiveModule,
    openDocumentInViewer,
  } = useUniversity();

  const [tab, setTab] = useState<'favoris' | 'corbeille' | 'historique'>('favoris');

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Archives"
        title="Favoris, Corbeille & Audit"
        subtitle="Retrouvez vos éléments épinglés, restaurez les suppressions récentes et consultez l’historique."
        action={
          <SegmentedControl
            ariaLabel="Section des archives"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'favoris', label: 'Favoris', count: db.favorites.length },
              { value: 'corbeille', label: 'Corbeille', count: db.trash.length },
              { value: 'historique', label: 'Historique', count: db.auditLog.length },
            ]}
          />
        }
      />

      {tab === 'favoris' &&
        (db.favorites.length === 0 ? (
          <EmptyState
            title="Aucun favori"
            description="Épinglez vos matières, professeurs ou documents importants pour y accéder rapidement."
          />
        ) : (
          <GlassGroup>
            {db.favorites.map((fav) => (
              <div key={fav.id} className="px-5 py-3.5 flex items-center justify-between gap-3 lk-glass-hover">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{fav.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{fav.entityType}</div>
                </div>
                <div className="flex items-center gap-2">
                  <SecondaryButton
                    className="text-xs py-1.5 px-3"
                    onClick={() => {
                      if (fav.entityType === 'document') openDocumentInViewer(fav.entityId);
                      else if (fav.entityType === 'subject') setActiveModule('subjects');
                      else if (fav.entityType === 'professor') setActiveModule('professors');
                    }}
                  >
                    Ouvrir
                  </SecondaryButton>
                  <button
                    type="button"
                    aria-label={`Retirer ${fav.label} des favoris`}
                    onClick={() => toggleFavorite(fav.entityType, fav.entityId, fav.label)}
                    className="p-1.5 rounded-xl text-amber-500 lk-glass-hover cursor-pointer"
                  >
                    <Star className="w-4 h-4 fill-amber-500" />
                  </button>
                </div>
              </div>
            ))}
          </GlassGroup>
        ))}

      {tab === 'corbeille' &&
        (db.trash.length === 0 ? (
          <EmptyState
            title="Corbeille vide"
            description="Les éléments supprimés sont conservés ici avant suppression définitive."
          />
        ) : (
          <GlassGroup>
            {db.trash.map((tr) => (
              <div key={tr.id} className="px-5 py-3.5 flex items-center justify-between gap-3 lk-glass-hover">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{tr.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                    {tr.entityType} · Supprimé le {tr.deletedAt.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <SecondaryButton
                    className="text-xs py-1.5 px-3"
                    onClick={() => restoreFromTrash(tr.id)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurer</span>
                  </SecondaryButton>
                  <button
                    type="button"
                    aria-label={`Supprimer définitivement ${tr.label}`}
                    onClick={() => purgeTrashItem(tr.id)}
                    className="p-1.5 rounded-xl text-rose-600 lk-glass-hover cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </GlassGroup>
        ))}

      {tab === 'historique' &&
        (db.auditLog.length === 0 ? (
          <EmptyState
            title="Aucune modification enregistrée"
            description="Vos créations, modifications et suppressions apparaîtront automatiquement ici."
          />
        ) : (
          <GlassGroup title="Journal d’audit complet">
            {db.auditLog.slice(0, 50).map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {entry.entityLabel}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                    {entry.action} · {entry.details}
                  </span>
                </div>
                <span className="text-xs font-mono-nums text-slate-400 shrink-0">
                  {entry.timestamp.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
            ))}
          </GlassGroup>
        ))}
    </div>
  );
}
