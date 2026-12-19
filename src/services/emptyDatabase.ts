import { DEFAULT_ACADEMIC_RULES } from '../core/academicEngine';
import { DashboardWidgetConfig, UniversityDatabase } from '../core/types';
import { generateUid } from '../lk-core';

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'annual_progress', title: 'Progression annuelle & Crédits', visible: true, order: 0, span: 2 },
  { id: 'upcoming_activities', title: 'Prochaines échéances', visible: true, order: 1, span: 1 },
  { id: 'subject_averages', title: 'Moyennes par matière', visible: true, order: 2, span: 1 },
  { id: 'recent_sessions', title: 'Dernières séances de cours', visible: true, order: 3, span: 1 },
  { id: 'revision_next', title: 'Prochaines révisions planifiées', visible: true, order: 4, span: 1 },
  { id: 'retakes_alert', title: 'Matières à rattraper', visible: true, order: 5, span: 1 },
  { id: 'neglected_subjects', title: 'Matières négligées', visible: true, order: 6, span: 1 },
  { id: 'quick_journal', title: 'Journal universitaire récent', visible: true, order: 7, span: 2 },
];

export function createEmptyDatabase(): UniversityDatabase {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  return {
    schemaVersion: 2,
    updatedAt: now,
    institutions: [],
    faculties: [],
    programs: [],
    years: [],
    semesters: [],
    ues: [],
    subjects: [],
    chapters: [],
    professors: [],
    sessions: [],
    scheduleSlots: [],
    activities: [],
    grades: [],
    gradeHistory: [],
    retakes: [],
    availabilities: [],
    revisionPlan: [],
    folders: [],
    documents: [],
    projects: [],
    presentations: [],
    questions: [],
    journal: [],
    notifications: [],
    auditLog: [],
    favorites: [],
    trash: [],
    syncQueue: [],
    syncHistory: [],
    settings: {
      studentName: '',
      theme: 'light',
      accentColor: 'cobalt',
      startPage: 'dashboard',
      academicRules: DEFAULT_ACADEMIC_RULES,
      dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
      notificationsByCategory: {
        echeance: true,
        cours: true,
        revision: true,
        rattrapage: true,
        sync: true,
        systeme: true,
      },
      sync: {
        autoSyncOnReconnect: true,
        autoSyncEnabled: true,
        workerUrl: '',
        namespace: 'default',
        conflictStrategy: 'ask',
        syncedFileHashes: {},
        syncedFilesCount: 0,
        deviceId: generateUid('dev'),
      },
      ai: {
        enabled: true,
        providers: [
          {
            id: 'gemini_server',
            name: 'Gemini (Proxy Serveur)',
            enabled: true,
            priority: 1,
            modelName: 'gemini-4-hydrogen',
            dailyQuotaLimit: 50,
            dailyQuotaUsed: 0,
            lastQuotaResetDate: today,
          },
          {
            id: 'openai_compatible',
            name: 'Fournisseur Compatible OpenAI / Ollama',
            enabled: false,
            priority: 2,
            endpointUrl: '',
            modelName: 'llama-3.1-8b-instruct',
            dailyQuotaLimit: 100,
            dailyQuotaUsed: 0,
            lastQuotaResetDate: today,
          },
          {
            id: 'custom_webhook',
            name: 'Passerelle IA Personnalisée',
            enabled: false,
            priority: 3,
            endpointUrl: '',
            modelName: 'custom-model',
            dailyQuotaLimit: 100,
            dailyQuotaUsed: 0,
            lastQuotaResetDate: today,
          },
        ],
      },
      security: {
        pinEnabled: false,
        autoLockMinutes: 15,
        preferBiometryWhenAvailable: true,
      },
      updates: {
        currentVersion: '1.0.0',
        manifestUrl: '',
      },
    },
  };
}

const V1_DEMO_IDS = {
  institutions: new Set(['inst_1']),
  faculties: new Set(['fac_1']),
  programs: new Set(['prog_1']),
  years: new Set(['yr_l1', 'yr_l2']),
  semesters: new Set(['sem_l1_1', 'sem_l1_2', 'sem_l2_3', 'sem_l2_4']),
  ues: new Set(['ue_l1_1', 'ue_l1_2', 'ue_l2_3a', 'ue_l2_3b', 'ue_l2_4a', 'ue_l2_4b']),
  subjects: new Set([
    'sub_l1_prog',
    'sub_l1_alg',
    'sub_l1_sys',
    'sub_algo2',
    'sub_bdd',
    'sub_os',
    'sub_ang',
    'sub_gl',
    'sub_proba',
  ]),
  chapters: new Set(['ch_1', 'ch_2', 'ch_3', 'ch_4', 'ch_5', 'ch_6', 'ch_7', 'ch_8']),
  professors: new Set(['prof_1', 'prof_2', 'prof_3', 'prof_4']),
  sessions: new Set(['sess_1', 'sess_2', 'sess_3']),
  scheduleSlots: new Set(['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5', 'slot_6']),
  activities: new Set(['act_1', 'act_2', 'act_3', 'act_4']),
  grades: new Set(['gr_l1_1', 'gr_l1_2', 'gr_l1_3', 'gr_1', 'gr_2', 'gr_3', 'gr_4']),
  gradeHistory: new Set(['gh_1']),
  retakes: new Set(['ret_sub_l1_alg', 'ret_sub_os']),
  availabilities: new Set(['av_1', 'av_2', 'av_3', 'av_4', 'av_5']),
  folders: new Set(['fol_root_algo', 'fol_root_os', 'fol_root_bdd']),
  documents: new Set(['doc_1', 'doc_2']),
  projects: new Set(['proj_1']),
  presentations: new Set(['pres_1']),
  questions: new Set(['q_1', 'q_2', 'q_3']),
  journal: new Set(['jour_1']),
  notifications: new Set(['notif_1', 'notif_2']),
  auditLog: new Set(['aud_1']),
  favorites: new Set(['fav_1', 'fav_2']),
};

/**
 * Supprime uniquement les enregistrements de démonstration de la v1 si une base existante est chargée,
 * tout en conservant intégralement les données réelles saisies par l'utilisateur.
 */
export function stripDemoDataIfPresent(db: UniversityDatabase): {
  cleaned: UniversityDatabase;
  modified: boolean;
} {
  if ((db.schemaVersion ?? 1) >= 2) {
    return { cleaned: db, modified: false };
  }

  const filterIds = <T extends { id: string }>(arr: T[], demoSet: Set<string>): T[] =>
    (arr || []).filter((item) => !demoSet.has(item.id));

  const cleaned: UniversityDatabase = {
    ...db,
    schemaVersion: 2,
    institutions: filterIds(db.institutions, V1_DEMO_IDS.institutions),
    faculties: filterIds(db.faculties, V1_DEMO_IDS.faculties),
    programs: filterIds(db.programs, V1_DEMO_IDS.programs),
    years: filterIds(db.years, V1_DEMO_IDS.years),
    semesters: filterIds(db.semesters, V1_DEMO_IDS.semesters),
    ues: filterIds(db.ues, V1_DEMO_IDS.ues),
    subjects: filterIds(db.subjects, V1_DEMO_IDS.subjects),
    chapters: filterIds(db.chapters, V1_DEMO_IDS.chapters),
    professors: filterIds(db.professors, V1_DEMO_IDS.professors),
    sessions: filterIds(db.sessions, V1_DEMO_IDS.sessions),
    scheduleSlots: filterIds(db.scheduleSlots, V1_DEMO_IDS.scheduleSlots),
    activities: filterIds(db.activities, V1_DEMO_IDS.activities),
    grades: filterIds(db.grades, V1_DEMO_IDS.grades),
    gradeHistory: filterIds(db.gradeHistory, V1_DEMO_IDS.gradeHistory),
    retakes: filterIds(db.retakes, V1_DEMO_IDS.retakes),
    availabilities: filterIds(db.availabilities, V1_DEMO_IDS.availabilities),
    folders: filterIds(db.folders, V1_DEMO_IDS.folders),
    documents: filterIds(db.documents, V1_DEMO_IDS.documents),
    projects: filterIds(db.projects, V1_DEMO_IDS.projects),
    presentations: filterIds(db.presentations, V1_DEMO_IDS.presentations),
    questions: filterIds(db.questions, V1_DEMO_IDS.questions),
    journal: filterIds(db.journal, V1_DEMO_IDS.journal),
    notifications: filterIds(db.notifications, V1_DEMO_IDS.notifications),
    auditLog: filterIds(db.auditLog, V1_DEMO_IDS.auditLog),
    favorites: filterIds(db.favorites, V1_DEMO_IDS.favorites),
    settings: {
      ...db.settings,
      studentName:
        db.settings?.studentName === 'Étudiant L2 Informatique' ? '' : db.settings?.studentName || '',
    },
  };

  return { cleaned, modified: true };
}
