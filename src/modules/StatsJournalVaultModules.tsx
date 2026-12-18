import React, { useMemo, useState } from 'react';
import { Download, RotateCcw, Star, Trash2 } from 'lucide-react';
import { calculateAnnualResult, calculateSubjectResult, getEffectiveRules } from '../core/academicEngine';
import { JournalEntry, MasteryLevel } from '../core/types';
import { generateUid } from '../lk-core';
import { downloadTextFile } from '../services/native/capacitorBridge';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  MASTERY_LABELS,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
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
    <div>
      <SectionHeader
        title="Statistiques & Rapports universitaires"
        subtitle="Vue synthétique des résultats, de la maîtrise des chapitres et du volume horaire annuel."
        action={
          <SecondaryButton onClick={handleExportReport}>
            <Download className="w-4 h-4" />
            <span>Exporter le rapport (.md)</span>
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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Panel>
              <div className="text-xs text-slate-500">Moyenne annuelle</div>
              <div className="mt-1 text-2xl font-semibold font-mono-nums">
                {annual?.average !== null && annual?.average !== undefined
                  ? `${annual.average.toFixed(2)}/${rules.gradeScaleMax}`
                  : '—'}
              </div>
            </Panel>
            <Panel>
              <div className="text-xs text-slate-500">Crédits acquis</div>
              <div className="mt-1 text-2xl font-semibold font-mono-nums">
                {annual ? `${annual.creditsEarned} / ${annual.creditsTotal}` : '—'}
              </div>
            </Panel>
            <Panel>
              <div className="text-xs text-slate-500">Volume horaire annuel</div>
              <div className="mt-1 text-2xl font-semibold font-mono-nums">{totalHours} h</div>
            </Panel>
            <Panel>
              <div className="text-xs text-slate-500">Séances consignées</div>
              <div className="mt-1 text-2xl font-semibold font-mono-nums">{db.sessions.length}</div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel>
              <h2 className="text-base font-semibold mb-4">Moyennes par matière</h2>
              <div className="space-y-3">
                {yearSubjects.map((sub) => {
                  const res = calculateSubjectResult(sub, db.grades, rules);
                  const pct =
                    res.average !== null
                      ? Math.min(100, Math.round((res.average / rules.gradeScaleMax) * 100))
                      : 0;
                  return (
                    <div key={sub.id}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium truncate pr-2">
                          {sub.code} · {sub.name}
                        </span>
                        <span className="font-mono-nums text-xs font-semibold shrink-0">
                          {res.average !== null ? `${res.average.toFixed(2)}/${rules.gradeScaleMax}` : '—'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: res.validated ? '#047857' : 'var(--lk-accent)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel>
              <h2 className="text-base font-semibold mb-4">Répartition de maîtrise des chapitres</h2>
              {Object.values(masteryCounts).reduce((a, b) => a + b, 0) === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Aucun chapitre enregistré sur les matières actives.
                </p>
              ) : (
                <div className="space-y-3">
                  {(Object.keys(MASTERY_LABELS) as MasteryLevel[]).map((lvl) => {
                    const count = masteryCounts[lvl];
                    const total = Object.values(masteryCounts).reduce((a, b) => a + b, 0) || 1;
                    const pct = Math.round((count / total) * 100);
                    return (
                      <div key={lvl}>
                        <div className="flex justify-between text-sm mb-1">
                          <span>{MASTERY_LABELS[lvl]}</span>
                          <span className="font-mono-nums text-xs">
                            {count} chap. ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-slate-700 dark:bg-slate-300"
                            style={{ width: `${pct}%` }}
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
    notifyFeedback('success', 'Entrée enregistrée dans le journal universitaire.');
  };

  return (
    <div>
      <SectionHeader
        title="Journal universitaire"
        subtitle="Gardez une trace personnelle de votre progression, de vos bilans hebdomadaires et de vos réflexions."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {db.journal.length === 0 ? (
            <EmptyState
              title="Journal vide"
              description="Rédigez votre première note de suivi personnel."
            />
          ) : (
            db.journal.map((j) => (
              <Panel key={j.id}>
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <h3 className="text-base font-semibold">{j.title}</h3>
                    <p className="text-xs text-slate-500 font-mono-nums">
                      {j.date} · État : {MOOD_LABELS[j.mood]}
                      {j.tags.length > 0 ? ` · ${j.tags.join(', ')}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Supprimer entrée ${j.title}`}
                    onClick={() => deleteWithTrash('journal', j.id, j.title)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                  {j.content}
                </p>
              </Panel>
            ))
          )}
        </div>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Nouvelle entrée</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre de l’entrée"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value as JournalEntry['mood'])}
                className="px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {(Object.keys(MOOD_LABELS) as JournalEntry['mood'][]).map((m) => (
                  <option key={m} value={m}>
                    {MOOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Votre bilan, difficultés ou objectifs..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="Mots-clés (séparés par virgule)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <PrimaryButton type="submit" className="w-full">
              Enregistrer
            </PrimaryButton>
          </form>
        </Panel>
      </div>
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
    <div>
      <SectionHeader
        title="Favoris, Corbeille & Historique des modifications"
        subtitle="Retrouvez vos éléments épinglés, restaurez les suppressions récentes et auditez chaque changement."
        action={
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('favoris')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'favoris' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Favoris ({db.favorites.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('corbeille')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'corbeille' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Corbeille ({db.trash.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('historique')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'historique' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Historique ({db.auditLog.length})
            </button>
          </div>
        }
      />

      {tab === 'favoris' && (
        <Panel>
          {db.favorites.length === 0 ? (
            <EmptyState
              title="Aucun favori"
              description="Épinglez vos matières, professeurs ou documents importants."
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.favorites.map((fav) => (
                <li key={fav.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">{fav.label}</div>
                    <div className="text-xs text-slate-500">{fav.entityType}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <SecondaryButton
                      className="text-xs py-1 px-2.5"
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
                      className="p-1.5 text-amber-500 cursor-pointer"
                    >
                      <Star className="w-4 h-4 fill-amber-500" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'corbeille' && (
        <Panel>
          {db.trash.length === 0 ? (
            <EmptyState
              title="Corbeille vide"
              description="Les éléments supprimés sont conservés ici avant suppression définitive."
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.trash.map((tr) => (
                <li key={tr.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">{tr.label}</div>
                    <div className="text-xs text-slate-500 font-mono-nums">
                      {tr.entityType} · Supprimé le {tr.deletedAt.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <SecondaryButton
                      className="text-xs py-1 px-2.5"
                      onClick={() => restoreFromTrash(tr.id)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurer</span>
                    </SecondaryButton>
                    <button
                      type="button"
                      aria-label={`Supprimer définitivement ${tr.label}`}
                      onClick={() => purgeTrashItem(tr.id)}
                      className="p-1.5 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'historique' && (
        <Panel>
          <h2 className="text-base font-semibold mb-3">Journal d’audit complet</h2>
          {db.auditLog.length === 0 ? (
            <EmptyState
              title="Aucune modification enregistrée"
              description="Vos créations, modifications et suppressions apparaîtront automatiquement ici."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.auditLog.slice(0, 50).map((entry) => (
                <div key={entry.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-medium">{entry.entityLabel}</span>
                    <span className="text-xs text-slate-500 ml-2">
                      {entry.action} · {entry.details}
                    </span>
                  </div>
                  <span className="text-xs font-mono-nums text-slate-400">
                    {entry.timestamp.slice(0, 19).replace('T', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
