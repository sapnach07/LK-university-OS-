export type ModuleId =
  | 'dashboard'
  | 'years'
  | 'institutions'
  | 'structure'
  | 'subjects'
  | 'professors'
  | 'sessions'
  | 'schedule'
  | 'activities'
  | 'grades'
  | 'credits'
  | 'retakes'
  | 'revisions'
  | 'documents'
  | 'viewer'
  | 'search'
  | 'notifications'
  | 'projects'
  | 'presentations'
  | 'flashcards'
  | 'statistics'
  | 'journal'
  | 'vault'
  | 'ai'
  | 'settings'
  | 'security'
  | 'backup';

export type MasteryLevel =
  | 'non_compris'
  | 'difficile'
  | 'moyen'
  | 'bien_compris'
  | 'parfaitement_maitrise';

export type ActivityKind = 'interrogation' | 'tp' | 'devoir' | 'examen' | 'presentation';

export type ActivityStatus =
  | 'a_faire'
  | 'commence'
  | 'termine'
  | 'remis'
  | 'corrige'
  | 'note_recue'
  | 'annule';

export type CompensationMode = 'none' | 'within_ue' | 'within_semester' | 'annual';

export interface AcademicRulesConfig {
  semestersPerYear: number;
  creditsPerSemester: number;
  creditsPerYear: number;
  passingCreditsThreshold: number;
  gradeScaleMax: number;
  passGradeThreshold: number;
  compensationMode: CompensationMode;
  allowCarryOverDebt: boolean;
  retakeReplacesOriginal: 'best' | 'latest' | 'average';
}

export interface Institution {
  id: string;
  name: string;
  city: string;
  country: string;
  website?: string;
  notes?: string;
  updatedAt: string;
}

export interface Faculty {
  id: string;
  institutionId: string;
  name: string;
  dean?: string;
  building?: string;
  updatedAt: string;
}

export interface Program {
  id: string;
  facultyId: string;
  name: string;
  degreeLevel: string;
  totalCreditsTarget: number;
  durationYears: number;
  updatedAt: string;
}

export interface AcademicYear {
  id: string;
  programId: string;
  label: string;
  levelLabel: string;
  startDate: string;
  endDate: string;
  status: 'en_cours' | 'terminee' | 'planifiee';
  isActive: boolean;
  rulesOverride?: Partial<AcademicRulesConfig>;
  updatedAt: string;
}

export interface Semester {
  id: string;
  yearId: string;
  number: number;
  label: string;
  targetCredits: number;
  startDate?: string;
  endDate?: string;
  updatedAt: string;
}

export interface UE {
  id: string;
  semesterId: string;
  code: string;
  title: string;
  credits: number;
  category: 'fondamentale' | 'methodologie' | 'decouverte' | 'transversale';
  compensable: boolean;
  updatedAt: string;
}

export interface Subject {
  id: string;
  ueId: string;
  semesterId: string;
  yearId: string;
  code: string;
  name: string;
  credits: number;
  coefficient: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  color: string;
  professorId?: string;
  hoursCm: number;
  hoursTd: number;
  hoursTp: number;
  syllabusNotes?: string;
  updatedAt: string;
}

export interface Chapter {
  id: string;
  subjectId: string;
  order: number;
  title: string;
  description?: string;
  mastery: MasteryLevel;
  lastStudiedAt?: string;
  estimatedMinutes: number;
  updatedAt: string;
}

export interface Professor {
  id: string;
  name: string;
  title: string;
  department: string;
  email?: string;
  phone?: string;
  office?: string;
  officeHours?: string;
  teachingStyleNotes?: string;
  expectationsNotes?: string;
  updatedAt: string;
}

export interface SessionAttachmentRef {
  id: string;
  documentId?: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl?: string;
  durationSec?: number;
  kind: 'photo' | 'pdf' | 'file' | 'audio';
}

export interface CourseSession {
  id: string;
  subjectId: string;
  professorId?: string;
  date: string;
  startTime: string;
  endTime: string;
  room?: string;
  sessionType: 'CM' | 'TD' | 'TP' | 'Seminaire';
  chapterIds: string[];
  personalNotes: string;
  announcements: string;
  assignedWork: string;
  personalSummary: string;
  masteryAtSession: MasteryLevel;
  attachments: SessionAttachmentRef[];
  updatedAt: string;
}

export interface ScheduleSlot {
  id: string;
  yearId: string;
  semesterId: string;
  subjectId: string;
  professorId?: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startTime: string;
  endTime: string;
  room: string;
  slotType: 'CM' | 'TD' | 'TP' | 'Autre';
  updatedAt: string;
}

export interface ActivityDateChange {
  changedAt: string;
  oldDate: string;
  newDate: string;
  reason: string;
  kind: 'report' | 'annulation' | 'modification';
}

export interface Activity {
  id: string;
  subjectId: string;
  professorId?: string;
  title: string;
  kind: ActivityKind;
  dueDate: string;
  dueTime?: string;
  status: ActivityStatus;
  coefficient: number;
  maxScore: number;
  description?: string;
  linkedSessionId?: string;
  dateHistory: ActivityDateChange[];
  updatedAt: string;
}

export interface GradeEntry {
  id: string;
  subjectId: string;
  activityId?: string;
  title: string;
  score: number;
  maxScore: number;
  coefficient: number;
  date: string;
  sessionType: 'normale' | 'rattrapage';
  notes?: string;
  updatedAt: string;
}

export interface GradeHistoryEntry {
  id: string;
  gradeId: string;
  subjectId: string;
  gradeTitle: string;
  field: 'score' | 'maxScore' | 'coefficient' | 'sessionType' | 'creation' | 'suppression';
  oldValue: string;
  newValue: string;
  changedAt: string;
  reason?: string;
}

export interface RetakeItem {
  id: string;
  subjectId: string;
  yearId: string;
  semesterId: string;
  originalAverage: number | null;
  creditsAtStake: number;
  status: 'a_rattraper' | 'inscrit' | 'valide' | 'reporte_annee_suivante';
  retakeDate?: string;
  notes?: string;
  autoDetected: boolean;
  updatedAt: string;
}

export interface RevisionAvailability {
  id: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startTime: string;
  endTime: string;
  label: string;
}

export interface RevisionSession {
  id: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  subjectId: string;
  chapterId?: string;
  priorityScore: number;
  reason: string;
  completed: boolean;
  completedAt?: string;
}

export interface DocumentFolder {
  id: string;
  name: string;
  parentId: string | null;
  subjectId?: string;
  createdAt: string;
}

export interface DocumentItem {
  id: string;
  folderId: string | null;
  subjectId?: string;
  sessionId?: string;
  name: string;
  mimeType: string;
  size: number;
  textContent?: string;
  dataUrl?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  pendingCloudUpload?: boolean;
  cloudSha256?: string;
  cloudSyncedAt?: string;
}

export interface ProjectMember {
  id: string;
  name: string;
  role: string;
  contact?: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  assignee: string;
  dueDate?: string;
  done: boolean;
}

export interface GroupProject {
  id: string;
  title: string;
  subjectId: string;
  dueDate: string;
  status: 'planifie' | 'en_cours' | 'finalisation' | 'remis';
  description: string;
  members: ProjectMember[];
  tasks: ProjectTask[];
  updatedAt: string;
}

export interface PresentationItem {
  id: string;
  title: string;
  subjectId: string;
  professorId?: string;
  date: string;
  durationMinutes: number;
  status: 'preparation' | 'repetitions' | 'pret' | 'presente';
  outline: string;
  rehearsalNotes: string;
  documentId?: string;
  updatedAt: string;
}

export interface QuestionItem {
  id: string;
  subjectId: string;
  chapterId?: string;
  kind: 'flashcard' | 'qcm' | 'ouverte';
  question: string;
  answer: string;
  choices?: string[];
  correctChoiceIndex?: number;
  difficulty: 1 | 2 | 3;
  timesReviewed: number;
  correctCount: number;
  lastReviewedAt?: string;
  updatedAt: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  title: string;
  mood: 'serein' | 'motive' | 'fatigue' | 'stresse' | 'fier';
  content: string;
  subjectIds: string[];
  tags: string[];
  updatedAt: string;
}

export type NotificationCategory =
  | 'echeance'
  | 'cours'
  | 'revision'
  | 'rattrapage'
  | 'sync'
  | 'systeme';

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  targetModule?: ModuleId;
  targetId?: string;
}

export interface AuditLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  action: 'creation' | 'modification' | 'suppression' | 'restauration';
  details: string;
  oldValue?: string;
  newValue?: string;
  timestamp: string;
}

export interface FavoriteItem {
  id: string;
  entityType: 'subject' | 'professor' | 'document' | 'session' | 'project';
  entityId: string;
  label: string;
  addedAt: string;
}

export interface TrashItem {
  id: string;
  entityType: string;
  entityId: string;
  label: string;
  deletedAt: string;
  payload: unknown;
}

export type DashboardWidgetId =
  | 'annual_progress'
  | 'upcoming_activities'
  | 'recent_sessions'
  | 'subject_averages'
  | 'revision_next'
  | 'retakes_alert'
  | 'neglected_subjects'
  | 'quick_journal';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  title: string;
  visible: boolean;
  order: number;
  span: 1 | 2;
}

export interface SyncQueueItem {
  id: string;
  entityType: string;
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
  attempts: number;
  lastError?: string;
  status: 'pending' | 'syncing' | 'conflict' | 'synced';
}

export interface SyncHistoryItem {
  id: string;
  timestamp: string;
  direction: 'push' | 'pull' | 'conflict';
  status: 'succes' | 'echec' | 'conflit' | 'hors_ligne';
  itemsProcessed: number;
  filesTransferred?: number;
  bytesTransferred?: number;
  message: string;
}

export type AIProviderId = 'gemini_server' | 'openai_compatible' | 'custom_webhook';

export interface AIProviderConfig {
  id: AIProviderId;
  name: string;
  enabled: boolean;
  priority: number;
  endpointUrl?: string;
  modelName: string;
  dailyQuotaLimit: number;
  dailyQuotaUsed: number;
  lastQuotaResetDate: string;
}

export interface AppSettings {
  studentName: string;
  theme: 'light' | 'dark';
  accentColor: 'cobalt' | 'emerald' | 'indigo' | 'amber' | 'crimson';
  startPage: ModuleId;
  academicRules: AcademicRulesConfig;
  dashboardWidgets: DashboardWidgetConfig[];
  notificationsByCategory: Record<NotificationCategory, boolean>;
  sync: {
    autoSyncOnReconnect: boolean;
    autoSyncEnabled?: boolean;
    workerUrl: string;
    namespace: string;
    conflictStrategy: 'ask' | 'prefer_local' | 'prefer_remote';
    lastSyncedAt?: string;
    lastSyncedVersion?: number;
    lastSyncedSnapshotChecksum?: string;
    syncedFileHashes?: Record<string, string>;
    syncedFilesCount?: number;
    cloudUserEmail?: string;
    lastSyncError?: string;
    deviceId: string;
  };
  ai: {
    enabled: boolean;
    providers: AIProviderConfig[];
  };
  security: {
    pinEnabled: boolean;
    pinHash?: string;
    pinSalt?: string;
    autoLockMinutes: number;
    preferBiometryWhenAvailable: boolean;
  };
  updates: {
    currentVersion: string;
    manifestUrl: string;
    lastCheckedAt?: string;
    availableVersion?: string;
    apkDownloadUrl?: string;
    releaseNotes?: string;
  };
}

export interface UniversityDatabase {
  schemaVersion: number;
  updatedAt: string;
  institutions: Institution[];
  faculties: Faculty[];
  programs: Program[];
  years: AcademicYear[];
  semesters: Semester[];
  ues: UE[];
  subjects: Subject[];
  chapters: Chapter[];
  professors: Professor[];
  sessions: CourseSession[];
  scheduleSlots: ScheduleSlot[];
  activities: Activity[];
  grades: GradeEntry[];
  gradeHistory: GradeHistoryEntry[];
  retakes: RetakeItem[];
  availabilities: RevisionAvailability[];
  revisionPlan: RevisionSession[];
  folders: DocumentFolder[];
  documents: DocumentItem[];
  projects: GroupProject[];
  presentations: PresentationItem[];
  questions: QuestionItem[];
  journal: JournalEntry[];
  notifications: NotificationItem[];
  auditLog: AuditLogEntry[];
  favorites: FavoriteItem[];
  trash: TrashItem[];
  syncQueue: SyncQueueItem[];
  syncHistory: SyncHistoryItem[];
  settings: AppSettings;
}
