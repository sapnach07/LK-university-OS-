import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { calculateAnnualResult } from '../core/academicEngine';
import { AcademicYear, UE } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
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

export function YearsView() {
  const { db, activeYearId, setYearActive, upsertYear, deleteWithTrash, notifyFeedback } =
    useUniversity();
  const currentYear = new Date().getFullYear();
  const [showForm, setShowForm] = useState(db.years.length === 0);
  const [label, setLabel] = useState('');
  const [levelLabel, setLevelLabel] = useState('');
  const [programId, setProgramId] = useState(db.programs[0]?.id || '');
  const [startDate, setStartDate] = useState(`${currentYear}-09-01`);
  const [endDate, setEndDate] = useState(`${currentYear + 1}-06-30`);
  const [status, setStatus] = useState<AcademicYear['status']>('planifiee');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !levelLabel.trim()) {
      notifyFeedback('error', 'Veuillez saisir le libellé et le niveau de l’année.');
      return;
    }
    const id = generateUid('yr');
    upsertYear({
      id,
      programId: programId || db.programs[0]?.id || '',
      label: label.trim(),
      levelLabel: levelLabel.trim(),
      startDate,
      endDate,
      status,
      isActive: db.years.length === 0,
    });
    setLabel('');
    setLevelLabel('');
    setShowForm(false);
    notifyFeedback('success', 'Année universitaire ajoutée avec ses semestres par défaut.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Parcours"
        title="Années universitaires"
        subtitle="Pilotez l’ensemble de votre cursus (années archivées, en cours et à venir) avec conservation intégrale des historiques."
        action={
          <PrimaryButton onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouvelle année'}</span>
          </PrimaryButton>
        }
      />

      {showForm && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Créer une année universitaire
          </h2>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="yr-label" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Année académique
              </label>
              <input
                id="yr-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="ex. 2027-2028"
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label htmlFor="yr-level" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Niveau / Intitulé
              </label>
              <input
                id="yr-level"
                value={levelLabel}
                onChange={(e) => setLevelLabel(e.target.value)}
                placeholder="ex. Licence 3 — Informatique"
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label htmlFor="yr-prog" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Programme rattaché
              </label>
              <select
                id="yr-prog"
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className={`w-full ${lkSelectClass}`}
              >
                <option value="">Sans programme rattaché (optionnel)</option>
                {db.programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="yr-start" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Début
              </label>
              <input
                id="yr-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label htmlFor="yr-end" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Fin
              </label>
              <input
                id="yr-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label htmlFor="yr-status" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Statut initial
              </label>
              <select
                id="yr-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AcademicYear['status'])}
                className={`w-full ${lkSelectClass}`}
              >
                <option value="planifiee">Planifiée</option>
                <option value="en_cours">En cours</option>
                <option value="terminee">Terminée</option>
              </select>
            </div>
            <div className="md:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-1">
              <SecondaryButton onClick={() => setShowForm(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Créer l’année</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {db.years.length === 0 ? (
        <EmptyState
          title="Aucune année universitaire"
          description="Ajoutez votre première année universitaire pour organiser vos semestres, UE et matières."
          actionLabel={showForm ? undefined : 'Créer une année'}
          onAction={showForm ? undefined : () => setShowForm(true)}
        />
      ) : (
        <GlassGroup
          title={`Chronologie du cursus (${db.years.length})`}
          description="Sélectionnez une année comme année active pour filtrer le tableau de bord et la structure."
        >
          {db.years.map((yr) => {
            const prog = db.programs.find((p) => p.id === yr.programId);
            const annual = calculateAnnualResult(
              yr,
              db.semesters,
              db.ues,
              db.subjects,
              db.grades,
              db.settings.academicRules
            );
            const isCurrent = yr.id === activeYearId;
            return (
              <div
                key={yr.id}
                className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 lk-glass-hover"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {yr.label} — {yr.levelLabel}
                    </span>
                    {isCurrent && (
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--lk-accent-text)' }}
                      >
                        · Active
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5">
                    <span>{prog?.name ?? 'Programme non rattaché'}</span>
                    <span>·</span>
                    <span className="font-mono-nums">
                      {yr.startDate} → {yr.endDate}
                    </span>
                    <span>·</span>
                    <span className="font-mono-nums">
                      {annual.creditsEarned}/{annual.creditsTotal} crédits
                    </span>
                    {annual.average !== null && (
                      <>
                        <span>·</span>
                        <span className="font-mono-nums">Moy. {annual.average.toFixed(2)}/20</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isCurrent && (
                    <SecondaryButton onClick={() => setYearActive(yr.id)}>
                      Activer
                    </SecondaryButton>
                  )}
                  <select
                    aria-label={`Statut de ${yr.label}`}
                    value={yr.status}
                    onChange={(e) =>
                      upsertYear({ ...yr, status: e.target.value as AcademicYear['status'] })
                    }
                    className={`${lkSelectClass} py-1.5 text-xs`}
                  >
                    <option value="planifiee">Planifiée</option>
                    <option value="en_cours">En cours</option>
                    <option value="terminee">Terminée</option>
                  </select>
                  {db.years.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Supprimer ${yr.label}`}
                      onClick={() => deleteWithTrash('year', yr.id, `${yr.label} ${yr.levelLabel}`)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </GlassGroup>
      )}
    </div>
  );
}

export function InstitutionsView() {
  const { db, upsertInstitution, upsertFaculty, upsertProgram, notifyFeedback } = useUniversity();

  const [openTier, setOpenTier] = useState<'inst' | 'fac' | 'prog' | null>(
    db.institutions.length === 0 ? 'inst' : null
  );

  const [instName, setInstName] = useState('');
  const [instCity, setInstCity] = useState('');
  const [instCountry, setInstCountry] = useState('');

  const [facName, setFacName] = useState('');
  const [facInstId, setFacInstId] = useState(db.institutions[0]?.id || '');

  const [progName, setProgName] = useState('');
  const [progFacId, setProgFacId] = useState(db.faculties[0]?.id || '');
  const [progLevel, setProgLevel] = useState('');
  const [progCredits, setProgCredits] = useState(180);

  const handleAddInst = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instName.trim()) {
      notifyFeedback('error', 'Veuillez saisir le nom de l’établissement.');
      return;
    }
    const id = generateUid('inst');
    upsertInstitution({
      id,
      name: instName.trim(),
      city: instCity.trim() || 'Non précisée',
      country: instCountry.trim() || 'Non précisé',
    });
    setFacInstId(id);
    setInstName('');
    setInstCity('');
    setInstCountry('');
    setOpenTier(null);
    notifyFeedback('success', 'Établissement ajouté.');
  };

  const handleAddFac = (e: React.FormEvent) => {
    e.preventDefault();
    const targetInstId = facInstId || db.institutions[0]?.id || '';
    if (!targetInstId) {
      notifyFeedback('error', 'Ajoutez d’abord un établissement.');
      return;
    }
    if (!facName.trim()) {
      notifyFeedback('error', 'Veuillez saisir le nom de la faculté.');
      return;
    }
    const id = generateUid('fac');
    upsertFaculty({
      id,
      institutionId: targetInstId,
      name: facName.trim(),
    });
    setProgFacId(id);
    setFacName('');
    setOpenTier(null);
    notifyFeedback('success', 'Faculté ajoutée.');
  };

  const handleAddProg = (e: React.FormEvent) => {
    e.preventDefault();
    const targetFacId = progFacId || db.faculties[0]?.id || '';
    if (!targetFacId) {
      notifyFeedback('error', 'Ajoutez d’abord une faculté.');
      return;
    }
    if (!progName.trim()) {
      notifyFeedback('error', 'Veuillez saisir le nom du programme.');
      return;
    }
    upsertProgram({
      id: generateUid('prog'),
      facultyId: targetFacId,
      name: progName.trim(),
      degreeLevel: progLevel.trim() || 'Non précisé',
      totalCreditsTarget: Number(progCredits) || 180,
      durationYears: 3,
    });
    setProgName('');
    setProgLevel('');
    setOpenTier(null);
    notifyFeedback('success', 'Programme d’études ajouté.');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Structure institutionnelle"
        title="Établissements, facultés & programmes"
        subtitle="Une hiérarchie claire en trois niveaux pour rattacher vos universités, composantes et diplômes."
      />

      {/* Tier 1: Institutions */}
      <Panel className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-slate-400 font-mono-nums">01</div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Établissements ({db.institutions.length})
            </h2>
          </div>
          <SecondaryButton onClick={() => setOpenTier(openTier === 'inst' ? null : 'inst')}>
            {openTier === 'inst' ? 'Fermer' : '+ Ajouter'}
          </SecondaryButton>
        </div>

        {db.institutions.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Aucun établissement enregistré.
          </p>
        ) : (
          <ul className="lk-divide-y">
            {db.institutions.map((i) => (
              <li key={i.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {i.name}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {i.city} · {i.country}
                </span>
              </li>
            ))}
          </ul>
        )}

        {openTier === 'inst' && (
          <form onSubmit={handleAddInst} className="lk-panel-enter pt-4 lk-hairline-t grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              value={instName}
              onChange={(e) => setInstName(e.target.value)}
              placeholder="Nom de l’université ou école"
              className={`sm:col-span-2 ${lkInputClass}`}
            />
            <input
              value={instCity}
              onChange={(e) => setInstCity(e.target.value)}
              placeholder="Ville"
              className={lkInputClass}
            />
            <input
              value={instCountry}
              onChange={(e) => setInstCountry(e.target.value)}
              placeholder="Pays"
              className={lkInputClass}
            />
            <div className="sm:col-span-4 flex justify-end">
              <PrimaryButton type="submit">Ajouter l’établissement</PrimaryButton>
            </div>
          </form>
        )}
      </Panel>

      {/* Tier 2: Faculties */}
      <Panel variant="subtle" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-slate-400 font-mono-nums">02</div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Facultés / UFR ({db.faculties.length})
            </h2>
          </div>
          <SecondaryButton onClick={() => setOpenTier(openTier === 'fac' ? null : 'fac')}>
            {openTier === 'fac' ? 'Fermer' : '+ Ajouter'}
          </SecondaryButton>
        </div>

        {db.faculties.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Aucune faculté enregistrée.</p>
        ) : (
          <ul className="lk-divide-y">
            {db.faculties.map((f) => {
              const inst = db.institutions.find((i) => i.id === f.institutionId);
              return (
                <li key={f.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {f.name}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {inst?.name ?? 'Établissement'}
                    {f.building ? ` · ${f.building}` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {openTier === 'fac' && (
          <form onSubmit={handleAddFac} className="lk-panel-enter pt-4 lk-hairline-t grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={facInstId || db.institutions[0]?.id || ''}
              onChange={(e) => setFacInstId(e.target.value)}
              className={lkSelectClass}
            >
              {db.institutions.length === 0 ? (
                <option value="">Ajoutez d’abord un établissement</option>
              ) : (
                db.institutions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))
              )}
            </select>
            <input
              value={facName}
              onChange={(e) => setFacName(e.target.value)}
              placeholder="Nom de la faculté ou département"
              className={`sm:col-span-2 ${lkInputClass}`}
            />
            <div className="sm:col-span-3 flex justify-end">
              <PrimaryButton type="submit">Ajouter la faculté</PrimaryButton>
            </div>
          </form>
        )}
      </Panel>

      {/* Tier 3: Programs */}
      <Panel variant="subtle" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-slate-400 font-mono-nums">03</div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Programmes & Filières ({db.programs.length})
            </h2>
          </div>
          <SecondaryButton onClick={() => setOpenTier(openTier === 'prog' ? null : 'prog')}>
            {openTier === 'prog' ? 'Fermer' : '+ Ajouter'}
          </SecondaryButton>
        </div>

        {db.programs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Aucun programme enregistré.
          </p>
        ) : (
          <ul className="lk-divide-y">
            {db.programs.map((p) => {
              const fac = db.faculties.find((f) => f.id === p.facultyId);
              return (
                <li key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {p.name}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                    {p.degreeLevel} · {p.totalCreditsTarget} crédits{fac ? ` · ${fac.name}` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {openTier === 'prog' && (
          <form onSubmit={handleAddProg} className="lk-panel-enter pt-4 lk-hairline-t grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={progFacId || db.faculties[0]?.id || ''}
              onChange={(e) => setProgFacId(e.target.value)}
              className={lkSelectClass}
            >
              {db.faculties.length === 0 ? (
                <option value="">Ajoutez d’abord une faculté</option>
              ) : (
                db.faculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))
              )}
            </select>
            <input
              value={progName}
              onChange={(e) => setProgName(e.target.value)}
              placeholder="Nom du programme (ex. Master IA)"
              className={lkInputClass}
            />
            <input
              value={progLevel}
              onChange={(e) => setProgLevel(e.target.value)}
              placeholder="Niveau"
              className={lkInputClass}
            />
            <input
              type="number"
              value={progCredits}
              onChange={(e) => setProgCredits(Number(e.target.value))}
              placeholder="Crédits"
              className={lkInputClass}
            />
            <div className="sm:col-span-4 flex justify-end">
              <PrimaryButton type="submit">Ajouter le programme</PrimaryButton>
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}

export function StructureView() {
  const {
    db,
    activeYearId,
    setActiveModule,
    upsertSemester,
    upsertUE,
    upsertSubject,
    deleteWithTrash,
    notifyFeedback,
  } = useUniversity();

  const effectiveYearId = db.years.some((y) => y.id === activeYearId)
    ? activeYearId
    : db.years[0]?.id || '';

  const yearSemesters = db.semesters
    .filter((s) => s.yearId === effectiveYearId)
    .sort((a, b) => a.number - b.number);

  const [selectedSemId, setSelectedSemId] = useState(yearSemesters[0]?.id || '');
  const activeSemId = yearSemesters.some((s) => s.id === selectedSemId)
    ? selectedSemId
    : yearSemesters[0]?.id || '';

  const [composerMode, setComposerMode] = useState<'none' | 'ue' | 'ec'>('none');

  const [ueCode, setUeCode] = useState('');
  const [ueTitle, setUeTitle] = useState('');
  const [ueCredits, setUeCredits] = useState(6);
  const [ueCompensable, setUeCompensable] = useState(true);
  const [ueCategory, setUeCategory] = useState<UE['category']>('fondamentale');

  const [subUeId, setSubUeId] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subCredits, setSubCredits] = useState(3);
  const [subCoeff, setSubCoeff] = useState(2);

  const semUes = db.ues.filter((u) => u.semesterId === activeSemId);

  const handleAddSemester = () => {
    if (!effectiveYearId) {
      notifyFeedback('error', 'Créez d’abord une année universitaire.');
      return;
    }
    const nextNum = yearSemesters.length + 1;
    const id = generateUid('sem');
    upsertSemester({
      id,
      yearId: effectiveYearId,
      number: nextNum,
      label: `Semestre ${nextNum}`,
      targetCredits: db.settings.academicRules.creditsPerSemester,
    });
    setSelectedSemId(id);
    notifyFeedback('success', `Semestre ${nextNum} ajouté.`);
  };

  const handleAddUE = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSemId || !ueCode.trim() || !ueTitle.trim()) return;
    const id = generateUid('ue');
    upsertUE({
      id,
      semesterId: activeSemId,
      code: ueCode.trim().toUpperCase(),
      title: ueTitle.trim(),
      credits: Number(ueCredits) || 0,
      category: ueCategory,
      compensable: ueCompensable,
    });
    setSubUeId(id);
    setUeCode('');
    setUeTitle('');
    setComposerMode('ec');
    notifyFeedback('success', 'Unité d’Enseignement (UE) ajoutée.');
  };

  const handleAddEC = (e: React.FormEvent) => {
    e.preventDefault();
    const targetUe = semUes.find((u) => u.id === subUeId) || semUes[0];
    if (!targetUe || !subCode.trim() || !subName.trim()) {
      notifyFeedback('error', 'Créez d’abord une UE puis renseignez le code et le nom de l’EC.');
      return;
    }
    upsertSubject({
      id: generateUid('sub'),
      ueId: targetUe.id,
      semesterId: activeSemId,
      yearId: effectiveYearId,
      code: subCode.trim().toUpperCase(),
      name: subName.trim(),
      credits: Number(subCredits) || 1,
      coefficient: Number(subCoeff) || 1,
      difficulty: 3,
      color: '#1D4ED8',
      hoursCm: 0,
      hoursTd: 0,
      hoursTp: 0,
    });
    setSubCode('');
    setSubName('');
    notifyFeedback('success', 'EC / Matière ajouté à l’UE.');
  };

  if (!effectiveYearId) {
    return (
      <div>
        <SectionHeader
          kicker="Maquette pédagogique"
          title="Semestres, UE & EC"
          subtitle="Organisez chaque année en semestres, unités d’enseignement (UE) et éléments constitutifs (EC)."
        />
        <EmptyState
          title="Aucune année universitaire enregistrée"
          description="Commencez par créer une année universitaire afin de structurer ses semestres, UE et matières."
          actionLabel="Ajouter une année"
          onAction={() => setActiveModule('years')}
        />
      </div>
    );
  }

  const semOptions = yearSemesters.map((sem) => {
    const totalUeCredits = db.ues
      .filter((u) => u.semesterId === sem.id)
      .reduce((acc, u) => acc + u.credits, 0);
    return {
      value: sem.id,
      label: `${sem.label} · ${totalUeCredits}/${sem.targetCredits} cr.`,
    };
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Maquette pédagogique"
        title="Semestres, UE & EC"
        subtitle="Structurez vos unités d’enseignement, coefficients et crédits avec compensation configurable."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={handleAddSemester}>+ Semestre</SecondaryButton>
            <SecondaryButton onClick={() => setComposerMode(composerMode === 'ue' ? 'none' : 'ue')}>
              Nouvelle UE
            </SecondaryButton>
            <PrimaryButton onClick={() => setComposerMode(composerMode === 'ec' ? 'none' : 'ec')}>
              Nouvel EC
            </PrimaryButton>
          </div>
        }
      />

      {semOptions.length > 0 && (
        <SegmentedControl
          ariaLabel="Sélection du semestre"
          options={semOptions}
          value={activeSemId}
          onChange={setSelectedSemId}
        />
      )}

      {composerMode === 'ue' && (
        <Panel variant="elevated" className="lk-panel-enter">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Nouvelle Unité d’Enseignement (UE)</h2>
            <button
              type="button"
              onClick={() => setComposerMode('none')}
              className="p-1.5 rounded-xl lk-glass-hover text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleAddUE} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <input
              value={ueCode}
              onChange={(e) => setUeCode(e.target.value)}
              placeholder="Code (UE33)"
              className={lkInputClass}
            />
            <input
              value={ueTitle}
              onChange={(e) => setUeTitle(e.target.value)}
              placeholder="Intitulé de l’UE"
              className={`lg:col-span-2 ${lkInputClass}`}
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Crédits UE</label>
              <input
                type="number"
                min={1}
                max={30}
                value={ueCredits}
                onChange={(e) => setUeCredits(Number(e.target.value))}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Catégorie</label>
              <select
                value={ueCategory}
                onChange={(e) => setUeCategory(e.target.value as UE['category'])}
                className={`w-full ${lkSelectClass}`}
              >
                <option value="fondamentale">Fondamentale</option>
                <option value="methodologie">Méthodologie</option>
                <option value="decouverte">Découverte</option>
                <option value="transversale">Transversale</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ueCompensable}
                  onChange={(e) => setUeCompensable(e.target.checked)}
                />
                <span>UE compensable entre ses EC</span>
              </label>
              <PrimaryButton type="submit">Ajouter l’UE</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {composerMode === 'ec' && (
        <Panel variant="elevated" className="lk-panel-enter">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Nouvel EC / Matière</h2>
            <button
              type="button"
              onClick={() => setComposerMode('none')}
              className="p-1.5 rounded-xl lk-glass-hover text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleAddEC} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <select
              value={subUeId || semUes[0]?.id || ''}
              onChange={(e) => setSubUeId(e.target.value)}
              className={`lg:col-span-2 ${lkSelectClass}`}
            >
              {semUes.length === 0 ? (
                <option value="">Créez d’abord une UE</option>
              ) : (
                semUes.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} · {u.title}
                  </option>
                ))
              )}
            </select>
            <input
              value={subCode}
              onChange={(e) => setSubCode(e.target.value)}
              placeholder="Code"
              className={lkInputClass}
            />
            <input
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              placeholder="Nom de la matière"
              className={lkInputClass}
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Crédits EC</label>
              <input
                type="number"
                min={1}
                max={30}
                value={subCredits}
                onChange={(e) => setSubCredits(Number(e.target.value))}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Coefficient</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={subCoeff}
                onChange={(e) => setSubCoeff(Number(e.target.value))}
                className={`w-full ${lkInputClass}`}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
              <PrimaryButton type="submit">Ajouter l’EC</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {semUes.length === 0 ? (
        <EmptyState
          title="Aucune UE dans ce semestre"
          description="Ajoutez une Unité d’Enseignement (UE) pour structurer vos matières (EC) et crédits."
          actionLabel="Nouvelle UE"
          onAction={() => setComposerMode('ue')}
        />
      ) : (
        <div className="space-y-4">
          {semUes.map((ue) => {
            const ecs = db.subjects.filter((s) => s.ueId === ue.id);
            const ecSum = ecs.reduce((s, e) => s + e.credits, 0);
            return (
              <Panel key={ue.id} className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs mr-2" style={{ color: 'var(--lk-accent-text)' }}>
                        {ue.code}
                      </span>
                      {ue.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {ue.credits} crédits UE · {ue.category} ·{' '}
                      {ue.compensable ? 'Compensable' : 'Non compensable'} · Somme EC : {ecSum} cr.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SecondaryButton
                      className="text-xs px-3 py-1.5"
                      onClick={() => {
                        setSubUeId(ue.id);
                        setComposerMode('ec');
                      }}
                    >
                      + EC
                    </SecondaryButton>
                    <button
                      type="button"
                      aria-label={`Supprimer ${ue.code}`}
                      onClick={() => deleteWithTrash('ue', ue.id, `${ue.code} ${ue.title}`)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {ecs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 italic pt-2 lk-hairline-t">
                    Aucun EC rattaché à cette UE.
                  </p>
                ) : (
                  <div className="overflow-x-auto lk-hairline-t pt-2">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-medium">Code</th>
                          <th className="py-2 pr-3 font-medium">Matière (EC)</th>
                          <th className="py-2 pr-3 font-medium text-right">Crédits</th>
                          <th className="py-2 font-medium text-right">Coeff.</th>
                        </tr>
                      </thead>
                      <tbody className="lk-divide-y">
                        {ecs.map((ec) => (
                          <tr key={ec.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                              {ec.code}
                            </td>
                            <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                              {ec.name}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono-nums">{ec.credits}</td>
                            <td className="py-2.5 text-right font-mono-nums">{ec.coefficient}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
