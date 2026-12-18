import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { calculateAnnualResult } from '../core/academicEngine';
import { AcademicYear, UE } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function YearsView() {
  const { db, activeYearId, setYearActive, upsertYear, deleteWithTrash, notifyFeedback } =
    useUniversity();
  const currentYear = new Date().getFullYear();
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
    notifyFeedback('success', 'Année universitaire ajoutée avec ses semestres par défaut.');
  };

  return (
    <div>
      <SectionHeader
        title="Années universitaires"
        subtitle="Pilotez l’ensemble de votre cursus (années archivées, en cours et à venir) avec conservation intégrale des historiques."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="lg:col-span-2 space-y-4">
          <h2 className="text-base font-semibold">Années enregistrées ({db.years.length})</h2>
          {db.years.length === 0 ? (
            <EmptyState
              title="Aucune année universitaire"
              description="Ajoutez votre première année universitaire pour organiser vos semestres et UE."
            />
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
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
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {yr.label} — {yr.levelLabel}
                        </span>
                        {isCurrent && (
                          <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                            · Active
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2">
                        <span>{prog?.name ?? 'Programme non rattaché'}</span>
                        <span>·</span>
                        <span>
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
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
                          className="p-2 text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel>
          <h2 className="text-base font-semibold mb-4">Ajouter une année</h2>
          <form onSubmit={handleCreate} className="space-y-3.5">
            <div>
              <label htmlFor="yr-label" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Année académique
              </label>
              <input
                id="yr-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="ex. 2027-2028"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="yr-level" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Niveau / Intitulé
              </label>
              <input
                id="yr-level"
                value={levelLabel}
                onChange={(e) => setLevelLabel(e.target.value)}
                placeholder="ex. Licence 3 — Informatique"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="yr-prog" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Programme rattaché
              </label>
              <select
                id="yr-prog"
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="">Sans programme rattaché (optionnel)</option>
                {db.programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="yr-start" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Début
                </label>
                <input
                  id="yr-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label htmlFor="yr-end" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Fin
                </label>
                <input
                  id="yr-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label htmlFor="yr-status" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Statut initial
              </label>
              <select
                id="yr-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AcademicYear['status'])}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="planifiee">Planifiée</option>
                <option value="en_cours">En cours</option>
                <option value="terminee">Terminée</option>
              </select>
            </div>
            <PrimaryButton type="submit" className="w-full">
              Créer l’année
            </PrimaryButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}

export function InstitutionsView() {
  const { db, upsertInstitution, upsertFaculty, upsertProgram, notifyFeedback } = useUniversity();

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
    notifyFeedback('success', 'Programme d’études ajouté.');
  };

  return (
    <div>
      <SectionHeader
        title="Établissements, facultés & programmes"
        subtitle="Structurez vos universités, composantes et diplômes suivis tout au long de votre parcours."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel>
          <h2 className="text-base font-semibold mb-3">Établissements ({db.institutions.length})</h2>
          {db.institutions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              Aucun établissement enregistré.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 mb-4">
              {db.institutions.map((i) => (
                <li key={i.id} className="py-2.5">
                  <div className="text-sm font-medium">{i.name}</div>
                  <div className="text-xs text-slate-500">
                    {i.city} · {i.country}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={handleAddInst} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <input
              value={instName}
              onChange={(e) => setInstName(e.target.value)}
              placeholder="Nom de l’université ou école"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={instCity}
                onChange={(e) => setInstCity(e.target.value)}
                placeholder="Ville"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                value={instCountry}
                onChange={(e) => setInstCountry(e.target.value)}
                placeholder="Pays"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <SecondaryButton type="submit" className="w-full">
              Ajouter l’établissement
            </SecondaryButton>
          </form>
        </Panel>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Facultés / UFR ({db.faculties.length})</h2>
          {db.faculties.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              Aucune faculté enregistrée.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 mb-4">
              {db.faculties.map((f) => {
                const inst = db.institutions.find((i) => i.id === f.institutionId);
                return (
                  <li key={f.id} className="py-2.5">
                    <div className="text-sm font-medium">{f.name}</div>
                    <div className="text-xs text-slate-500">
                      {inst?.name ?? 'Établissement'}{f.building ? ` · ${f.building}` : ''}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <form onSubmit={handleAddFac} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <select
              value={facInstId || db.institutions[0]?.id || ''}
              onChange={(e) => setFacInstId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <SecondaryButton type="submit" className="w-full">
              Ajouter la faculté
            </SecondaryButton>
          </form>
        </Panel>

        <Panel>
          <h2 className="text-base font-semibold mb-3">Programmes & Filières ({db.programs.length})</h2>
          {db.programs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              Aucun programme enregistré.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 mb-4">
              {db.programs.map((p) => {
                const fac = db.faculties.find((f) => f.id === p.facultyId);
                return (
                  <li key={p.id} className="py-2.5">
                    <div className="text-sm font-medium">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      {p.degreeLevel} · {p.totalCreditsTarget} crédits · {fac?.name ?? ''}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <form onSubmit={handleAddProg} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <select
              value={progFacId || db.faculties[0]?.id || ''}
              onChange={(e) => setProgFacId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={progLevel}
                onChange={(e) => setProgLevel(e.target.value)}
                placeholder="Niveau"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <input
                type="number"
                value={progCredits}
                onChange={(e) => setProgCredits(Number(e.target.value))}
                placeholder="Crédits"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <PrimaryButton type="submit" className="w-full">
              Ajouter le programme
            </PrimaryButton>
          </form>
        </Panel>
      </div>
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
          title="Organisation académique : Semestres, UE & EC"
          subtitle="Organisez chaque année en semestres, unités d’enseignement (UE) et éléments constitutifs (EC) avec crédits et règles de compensation."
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

  return (
    <div>
      <SectionHeader
        title="Organisation académique : Semestres, UE & EC"
        subtitle="Organisez chaque année en semestres, unités d’enseignement (UE) et éléments constitutifs (EC) avec crédits et règles de compensation."
        action={<SecondaryButton onClick={handleAddSemester}>+ Ajouter un semestre</SecondaryButton>}
      />

      <div className="flex flex-wrap gap-2 mb-6">
        {yearSemesters.map((sem) => {
          const totalUeCredits = db.ues
            .filter((u) => u.semesterId === sem.id)
            .reduce((acc, u) => acc + u.credits, 0);
          return (
            <button
              key={sem.id}
              type="button"
              onClick={() => setSelectedSemId(sem.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                activeSemId === sem.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-transparent'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
              }`}
            >
              {sem.label} ({totalUeCredits}/{sem.targetCredits} cr.)
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {semUes.length === 0 ? (
            <EmptyState
              title="Aucune UE dans ce semestre"
              description="Ajoutez une Unité d’Enseignement (UE) ci-contre pour structurer vos matières (EC) et crédits."
            />
          ) : (
            semUes.map((ue) => {
              const ecs = db.subjects.filter((s) => s.ueId === ue.id);
              const ecSum = ecs.reduce((s, e) => s + e.credits, 0);
              return (
                <Panel key={ue.id}>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {ue.code} — {ue.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ue.credits} crédits UE · {ue.category} ·{' '}
                        {ue.compensable ? 'Compensable' : 'Non compensable'} · Somme EC : {ecSum} cr.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Supprimer ${ue.code}`}
                      onClick={() => deleteWithTrash('ue', ue.id, `${ue.code} ${ue.title}`)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {ecs.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">Aucun EC rattaché à cette UE.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                            <th className="py-2 pr-3 font-medium">Code</th>
                            <th className="py-2 pr-3 font-medium">Matière (EC)</th>
                            <th className="py-2 pr-3 font-medium text-right">Crédits</th>
                            <th className="py-2 font-medium text-right">Coeff.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {ecs.map((ec) => (
                            <tr key={ec.id}>
                              <td className="py-2 pr-3 font-mono text-xs">{ec.code}</td>
                              <td className="py-2 pr-3 font-medium">{ec.name}</td>
                              <td className="py-2 pr-3 text-right font-mono-nums">{ec.credits}</td>
                              <td className="py-2 text-right font-mono-nums">{ec.coefficient}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Panel>
              );
            })
          )}
        </div>

        <div className="space-y-6">
          <Panel>
            <h2 className="text-base font-semibold mb-3">Nouvelle UE</h2>
            <form onSubmit={handleAddUE} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={ueCode}
                  onChange={(e) => setUeCode(e.target.value)}
                  placeholder="Code (UE33)"
                  className="col-span-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  value={ueTitle}
                  onChange={(e) => setUeTitle(e.target.value)}
                  placeholder="Intitulé de l’UE"
                  className="col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Crédits UE</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={ueCredits}
                    onChange={(e) => setUeCredits(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Catégorie</label>
                  <select
                    value={ueCategory}
                    onChange={(e) => setUeCategory(e.target.value as UE['category'])}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="fondamentale">Fondamentale</option>
                    <option value="methodologie">Méthodologie</option>
                    <option value="decouverte">Découverte</option>
                    <option value="transversale">Transversale</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ueCompensable}
                  onChange={(e) => setUeCompensable(e.target.checked)}
                />
                <span>UE compensable entre ses EC</span>
              </label>
              <SecondaryButton type="submit" className="w-full">
                Ajouter l’UE
              </SecondaryButton>
            </form>
          </Panel>

          <Panel>
            <h2 className="text-base font-semibold mb-3">Nouvel EC / Matière</h2>
            <form onSubmit={handleAddEC} className="space-y-3">
              <select
                value={subUeId || semUes[0]?.id || ''}
                onChange={(e) => setSubUeId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {semUes.length === 0 ? (
                  <option value="">Créez d’abord une UE ci-dessus</option>
                ) : (
                  semUes.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} · {u.title}
                    </option>
                  ))
                )}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={subCode}
                  onChange={(e) => setSubCode(e.target.value)}
                  placeholder="Code"
                  className="col-span-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="Nom de la matière"
                  className="col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Crédits EC</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={subCredits}
                    onChange={(e) => setSubCredits(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Coefficient</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    value={subCoeff}
                    onChange={(e) => setSubCoeff(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <PrimaryButton type="submit" className="w-full">
                Ajouter l’EC
              </PrimaryButton>
            </form>
          </Panel>
        </div>
      </div>
    </div>
  );
}
