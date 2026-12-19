import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AcademicYear,
  Activity,
  ActivityDateChange,
  AppSettings,
  AuditLogEntry,
  Chapter,
  CourseSession,
  DocumentFolder,
  DocumentItem,
  Faculty,
  FavoriteItem,
  GradeEntry,
  GradeHistoryEntry,
  GroupProject,
  Institution,
  JournalEntry,
  MasteryLevel,
  ModuleId,
  NotificationItem,
  PresentationItem,
  Professor,
  Program,
  QuestionItem,
  RetakeItem,
  RevisionAvailability,
  RevisionSession,
  ScheduleSlot,
  Semester,
  Subject,
  UE,
  UniversityDatabase,
} from '../core/types';
import { syncRetakesFromAcademicState } from '../core/academicEngine';
import { applyActivityScheduleUpdate } from '../core/activityEngine';
import { generateSmartRevisionPlan } from '../core/revisionPlanner';
import { verifyPin, hashPin, shouldAutoLock } from '../core/security';
import { generateUid, lkBus, nowIso } from '../lk-core';
import { createEmptyDatabase, stripDemoDataIfPresent } from '../services/emptyDatabase';
import {
  hasPendingStorageWrites,
  loadDatabaseFromStorage,
  requestPersistentStorage,
  saveDatabaseToStorage,
  saveRollbackSnapshot,
} from '../services/storage/indexedDbAdapter';
import { detectPlatformCapabilities, PlatformCapabilities, triggerSystemNotification } from '../services/native/capacitorBridge';
import {
  CloudStatusResponse,
  CloudUser,
  fetchCloudStatus,
  loginCloudAccount,
  logoutCloudAccount,
  registerCloudAccount,
} from '../services/sync/cloudClient';
import {
  createDebouncedBatchScheduler,
  enqueueSyncOperation,
  mergeQueueAfterSync,
  runCloudflareSync,
  SyncExecutionResult,
} from '../services/sync/syncEngine';

export interface CloudSessionState {
  isAuthenticated: boolean;
  user: CloudUser | null;
  expiresAt: string | null;
  isSyncing: boolean;
  autoSyncScheduled: boolean;
  statusSummary: CloudStatusResponse | null;
  lastError: string | null;
  statusCheckedAt: string | null;
}

interface UniversityContextValue {
  db: UniversityDatabase;
  loaded: boolean;
  storageBackend: string;
  storageError: string | null;
  storagePersisted: boolean | null;
  storageLastSavedAt: string | null;
  requestStoragePersistenceNow: () => Promise<boolean>;
  activeModule: ModuleId;
  setActiveModule: (module: ModuleId) => void;
  activeYearId: string;
  setActiveYearId: (yearId: string) => void;
  viewerDocumentId: string | null;
  openDocumentInViewer: (docId: string) => void;
  isOnline: boolean;
  isLocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  lockNow: () => void;
  capabilities: PlatformCapabilities | null;
  bannerFeedback: { type: 'info' | 'success' | 'error'; text: string } | null;
  clearBannerFeedback: () => void;
  notifyFeedback: (type: 'info' | 'success' | 'error', text: string) => void;

  // Academic Entities CRUD
  upsertInstitution: (item: Omit<Institution, 'updatedAt'>) => void;
  upsertFaculty: (item: Omit<Faculty, 'updatedAt'>) => void;
  upsertProgram: (item: Omit<Program, 'updatedAt'>) => void;
  upsertYear: (item: Omit<AcademicYear, 'updatedAt'>) => void;
  setYearActive: (yearId: string) => void;
  upsertSemester: (item: Omit<Semester, 'updatedAt'>) => void;
  upsertUE: (item: Omit<UE, 'updatedAt'>) => void;
  upsertSubject: (item: Omit<Subject, 'updatedAt'>) => void;
  deleteWithTrash: (entityType: string, entityId: string, label: string) => void;
  restoreFromTrash: (trashId: string) => void;
  purgeTrashItem: (trashId: string) => void;

  // Chapters & Mastery
  upsertChapter: (item: Omit<Chapter, 'updatedAt'>) => void;
  updateChapterMastery: (chapterId: string, mastery: MasteryLevel) => void;

  // Professors
  upsertProfessor: (item: Omit<Professor, 'updatedAt'>) => void;

  // Course Sessions
  addCourseSession: (session: Omit<CourseSession, 'id' | 'updatedAt'>) => void;
  updateCourseSession: (session: CourseSession) => void;

  // Schedule & Activities
  upsertScheduleSlot: (slot: Omit<ScheduleSlot, 'updatedAt'>) => void;
  upsertActivity: (activity: Omit<Activity, 'updatedAt'>) => void;
  rescheduleActivity: (params: {
    activityId: string;
    newDate: string;
    newTime?: string;
    reason: string;
    changeKind: ActivityDateChange['kind'];
  }) => void;

  // Grades & History & Retakes
  addGrade: (grade: Omit<GradeEntry, 'id' | 'updatedAt'>, reason?: string) => void;
  updateGrade: (grade: GradeEntry, reason?: string) => void;
  deleteGrade: (gradeId: string, reason?: string) => void;
  updateRetakeStatus: (retakeId: string, status: RetakeItem['status'], notes?: string, retakeDate?: string) => void;

  // Revisions
  upsertAvailability: (av: RevisionAvailability) => void;
  deleteAvailability: (id: string) => void;
  regenerateRevisionPlan: () => void;
  toggleRevisionSessionCompleted: (sessionId: string) => void;

  // Documents & Folders
  createFolder: (name: string, parentId: string | null, subjectId?: string) => void;
  addDocument: (doc: Omit<DocumentItem, 'id' | 'createdAt' | 'updatedAt'>) => DocumentItem;

  // Projects, Presentations, Flashcards, Journal
  upsertProject: (project: Omit<GroupProject, 'updatedAt'>) => void;
  upsertPresentation: (pres: Omit<PresentationItem, 'updatedAt'>) => void;
  upsertQuestion: (q: Omit<QuestionItem, 'updatedAt'>) => void;
  recordQuestionReview: (questionId: string, correct: boolean) => void;
  upsertJournalEntry: (entry: Omit<JournalEntry, 'updatedAt'>) => void;

  // Favorites & Notifications
  toggleFavorite: (entityType: FavoriteItem['entityType'], entityId: string, label: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  addNotification: (notif: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => void;

  // Settings, Security, Backup & Sync
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  configurePin: (newPin: string | null) => Promise<void>;
  replaceFullDatabase: (nextDb: UniversityDatabase, reason: string) => Promise<{ ok: boolean; error?: string }>;
  resetToEmptyDatabase: () => Promise<{ ok: boolean; error?: string }>;
  triggerSyncNow: () => Promise<SyncExecutionResult>;
  resolveAllSyncConflicts: (choice: 'keep_local' | 'discard_queue') => void;
  cloudState: CloudSessionState;
  loginCloud: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerCloud: (email: string, password: string, displayName?: string) => Promise<{ ok: boolean; error?: string }>;
  logoutCloud: () => Promise<void>;
  refreshCloudStatus: () => Promise<void>;
}

const UniversityContext = createContext<UniversityContextValue | null>(null);

export function UniversityProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<UniversityDatabase>(() => createEmptyDatabase());
  const [loaded, setLoaded] = useState(false);
  const [storageBackend, setStorageBackend] = useState('initialisation');
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [storageLastSavedAt, setStorageLastSavedAt] = useState<string | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [activeYearId, setActiveYearId] = useState<string>('');
  const [viewerDocumentId, setViewerDocumentId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isLocked, setIsLocked] = useState(false);
  const [capabilities, setCapabilities] = useState<PlatformCapabilities | null>(null);
  const [bannerFeedback, setBannerFeedback] = useState<{
    type: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [cloudState, setCloudState] = useState<CloudSessionState>({
    isAuthenticated: false,
    user: null,
    expiresAt: null,
    isSyncing: false,
    autoSyncScheduled: false,
    statusSummary: null,
    lastError: null,
    statusCheckedAt: null,
  });
  const lastInteractionRef = useRef<string>(nowIso());
  const latestDbRef = useRef<UniversityDatabase>(db);
  const storageBlockedRef = useRef(false);
  const isSyncingRef = useRef(false);
  // IMPORTANT : le jeton de session reste UNIQUEMENT en mémoire vive (jamais dans localStorage / IndexedDB)
  const sessionSyncTokenRef = useRef<string | undefined>(undefined);
  const retryAttemptsRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchSchedulerRef = useRef<ReturnType<typeof createDebouncedBatchScheduler> | null>(null);
  const skipNextAutoSaveRef = useRef(false);
  const pendingPruneMediaRef = useRef(false);
  const capabilitiesRef = useRef<PlatformCapabilities | null>(null);

  latestDbRef.current = db;
  capabilitiesRef.current = capabilities;

  const notifyFeedback = useCallback((type: 'info' | 'success' | 'error', text: string) => {
    setBannerFeedback({ type, text });
  }, []);

  const clearBannerFeedback = useCallback(() => setBannerFeedback(null), []);

  const requestStoragePersistenceNow = useCallback(async () => {
    const res = await requestPersistentStorage();
    setStoragePersisted(res.supported ? res.persisted : null);
    if (res.persisted) {
      notifyFeedback('success', 'Stockage persistant confirmé par le navigateur.');
    } else if (res.supported) {
      notifyFeedback(
        'info',
        'Stockage en mode standard (best-effort). Exportez régulièrement une sauvegarde JSON.'
      );
    } else {
      notifyFeedback('info', 'API Storage Persistence non prise en charge sur cet environnement.');
    }
    return res.persisted;
  }, [notifyFeedback]);

  // Load persisted IndexedDB state on mount (never overwrite real data on transient read errors!)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadRes, caps, persistRes] = await Promise.all([
        loadDatabaseFromStorage(),
        detectPlatformCapabilities(),
        requestPersistentStorage(),
      ]);
      if (!mounted) return;
      setCapabilities(caps);
      setStoragePersisted(persistRes.supported ? persistRes.persisted : null);

      if (loadRes.status === 'error') {
        // CRITICAL: refuse to overwrite potentially intact IndexedDB records with an empty DB!
        storageBlockedRef.current = true;
        setStorageBackend('indisponible');
        setStorageError(loadRes.error || 'Impossible de lire IndexedDB.');
        notifyFeedback(
          'error',
          `Erreur de lecture du stockage local : ${loadRes.error || 'accès bloqué'}. Aucune donnée n’a été écrasée.`
        );
        setLoaded(true);
        return;
      }

      if (loadRes.status === 'ok' && loadRes.db) {
        const { cleaned, modified } = stripDemoDataIfPresent(loadRes.db);
        if (modified) {
          const saveRes = await saveDatabaseToStorage(cleaned);
          if (!saveRes.ok) {
            setStorageError(saveRes.error || 'Erreur sauvegarde migration.');
          } else {
            setStorageLastSavedAt(saveRes.savedAt || null);
          }
        }
        if (!mounted) return;
        skipNextAutoSaveRef.current = true;
        setDb(cleaned);
        setStorageBackend(loadRes.backend === 'indexeddb' ? 'IndexedDB v2' : 'LocalStorage (secours)');
        if (loadRes.backend === 'localstorage') {
          notifyFeedback(
            'info',
            'Données chargées depuis le secours LocalStorage (quota limité à ~5 Mo).'
          );
        }
        if (loadRes.missingMediaIds && loadRes.missingMediaIds.length > 0) {
          notifyFeedback(
            'error',
            `${loadRes.missingMediaIds.length} fichier(s) binaire(s) sont absents du stockage local.`
          );
        }
        const activeYr = cleaned.years.find((y) => y.isActive) || cleaned.years[0];
        setActiveYearId(activeYr?.id || '');
        setActiveModule(cleaned.settings.startPage || 'dashboard');
        if (cleaned.settings.security.pinEnabled) {
          setIsLocked(true);
        }
      } else {
        const emptyDb = createEmptyDatabase();
        const saveRes = await saveDatabaseToStorage(emptyDb);
        if (!mounted) return;
        skipNextAutoSaveRef.current = true;
        setDb(emptyDb);
        if (saveRes.ok) {
          setStorageBackend(saveRes.backend === 'indexeddb' ? 'IndexedDB v2' : 'LocalStorage (secours)');
          setStorageLastSavedAt(saveRes.savedAt || null);
        } else {
          setStorageBackend('indisponible');
          setStorageError(saveRes.error || 'Échec initialisation stockage.');
          notifyFeedback('error', saveRes.error || 'Impossible d’initialiser le stockage local.');
        }
        setActiveYearId('');
      }
      setLoaded(true);
    })();
    return () => {
      mounted = false;
    };
  }, [notifyFeedback]);

  // Sync theme & accent CSS tokens to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-accent', db.settings.accentColor || 'cobalt');
  }, [db.settings.theme, db.settings.accentColor]);

  // Persist to IndexedDB whenever db changes after load (serialized, error-surfaced)
  useEffect(() => {
    if (!loaded || storageBlockedRef.current) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    const pruneOrphanMedia = pendingPruneMediaRef.current;
    pendingPruneMediaRef.current = false;
    let active = true;
    saveDatabaseToStorage(db, { pruneOrphanMedia }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setStorageError(null);
        setStorageBackend(res.backend === 'indexeddb' ? 'IndexedDB v2' : 'LocalStorage (secours)');
        setStorageLastSavedAt(res.savedAt || null);
      } else {
        setStorageError(res.error || 'Erreur d’écriture dans le stockage local.');
        notifyFeedback('error', res.error || 'Erreur d’enregistrement local.');
      }
    });
    return () => {
      active = false;
    };
  }, [db, loaded, notifyFeedback]);

  // Flush latest DB on pagehide / visibilitychange and warn on unload if a write is in flight or failing
  useEffect(() => {
    const flushNow = () => {
      if (!loaded || storageBlockedRef.current) return;
      void saveDatabaseToStorage(latestDbRef.current);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasPendingStorageWrites() || storageError) {
        flushNow();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [loaded, storageError]);

  // Online/offline listeners (auto-sync logic is wired below after triggerSyncNow is defined)
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auto-lock timer
  useEffect(() => {
    const touch = () => {
      lastInteractionRef.current = nowIso();
    };
    window.addEventListener('pointerdown', touch, { passive: true });
    window.addEventListener('keydown', touch, { passive: true });
    const interval = setInterval(() => {
      if (
        db.settings.security.pinEnabled &&
        !isLocked &&
        shouldAutoLock(lastInteractionRef.current, nowIso(), db.settings.security.autoLockMinutes)
      ) {
        setIsLocked(true);
        lkBus.emit('security:locked', { reason: 'inactivity' });
      }
    }, 30000);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      clearInterval(interval);
    };
  }, [db.settings.security.pinEnabled, db.settings.security.autoLockMinutes, isLocked]);

  const mutateDb = useCallback(
    (
      updater: (prev: UniversityDatabase) => UniversityDatabase,
      syncMeta?: { entityType: string; entityId: string; operation: 'upsert' | 'delete'; payload?: unknown },
      audit?: Omit<AuditLogEntry, 'id' | 'timestamp'>
    ) => {
      const timestamp = nowIso();
      setDb((prev) => {
        const next = updater(prev);
        let nextQueue = next.syncQueue;
        if (syncMeta) {
          nextQueue = enqueueSyncOperation(
            nextQueue,
            syncMeta.entityType,
            syncMeta.entityId,
            syncMeta.operation,
            syncMeta.payload
          );
          lkBus.emit('data:mutated', {
            entityType: syncMeta.entityType,
            entityId: syncMeta.entityId,
            operation: syncMeta.operation,
          });
        }
        let nextAudit = next.auditLog;
        if (audit) {
          nextAudit = [{ ...audit, id: generateUid('aud'), timestamp }, ...nextAudit].slice(0, 500);
        }
        return {
          ...next,
          updatedAt: timestamp,
          syncQueue: nextQueue,
          auditLog: nextAudit,
        };
      });
    },
    []
  );

  const upsertList = <T extends { id: string; updatedAt: string }>(
    list: T[],
    item: T
  ): T[] => {
    const exists = list.some((x) => x.id === item.id);
    return exists ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list];
  };

  const upsertInstitution = useCallback(
    (item: Omit<Institution, 'updatedAt'>) => {
      const full: Institution = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, institutions: upsertList(prev.institutions, full) }),
        { entityType: 'institution', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'institution', entityId: full.id, entityLabel: full.name, action: 'modification', details: 'Établissement enregistré' }
      );
    },
    [mutateDb]
  );

  const upsertFaculty = useCallback(
    (item: Omit<Faculty, 'updatedAt'>) => {
      const full: Faculty = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, faculties: upsertList(prev.faculties, full) }),
        { entityType: 'faculty', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'faculty', entityId: full.id, entityLabel: full.name, action: 'modification', details: 'Faculté enregistrée' }
      );
    },
    [mutateDb]
  );

  const upsertProgram = useCallback(
    (item: Omit<Program, 'updatedAt'>) => {
      const full: Program = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, programs: upsertList(prev.programs, full) }),
        { entityType: 'program', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'program', entityId: full.id, entityLabel: full.name, action: 'modification', details: 'Programme enregistré' }
      );
    },
    [mutateDb]
  );

  const upsertYear = useCallback(
    (item: Omit<AcademicYear, 'updatedAt'>) => {
      const now = nowIso();
      const full: AcademicYear = { ...item, updatedAt: now };
      mutateDb(
        (prev) => {
          const existed = prev.years.some((y) => y.id === full.id);
          const shouldActivate = full.isActive || prev.years.length === 0;
          const nextFull = { ...full, isActive: shouldActivate };
          let nextYears = upsertList(prev.years, nextFull);
          if (shouldActivate) {
            nextYears = nextYears.map((y) => ({ ...y, isActive: y.id === nextFull.id }));
            setActiveYearId(nextFull.id);
          }
          let nextSemesters = prev.semesters;
          if (!existed) {
            const count = prev.settings.academicRules.semestersPerYear || 2;
            const createdSems: Semester[] = Array.from({ length: count }, (_, idx) => ({
              id: generateUid('sem'),
              yearId: nextFull.id,
              number: idx + 1,
              label: `Semestre ${idx + 1}`,
              targetCredits: prev.settings.academicRules.creditsPerSemester || 30,
              updatedAt: now,
            }));
            nextSemesters = [...prev.semesters, ...createdSems];
          }
          return { ...prev, years: nextYears, semesters: nextSemesters };
        },
        { entityType: 'year', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'year', entityId: full.id, entityLabel: `${full.label} (${full.levelLabel})`, action: 'modification', details: 'Année universitaire enregistrée' }
      );
    },
    [mutateDb]
  );

  const setYearActive = useCallback(
    (yearId: string) => {
      setActiveYearId(yearId);
      mutateDb(
        (prev) => ({
          ...prev,
          years: prev.years.map((y) => ({ ...y, isActive: y.id === yearId, updatedAt: nowIso() })),
        }),
        { entityType: 'year', entityId: yearId, operation: 'upsert', payload: { isActive: true } }
      );
    },
    [mutateDb]
  );

  const upsertSemester = useCallback(
    (item: Omit<Semester, 'updatedAt'>) => {
      const full: Semester = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, semesters: upsertList(prev.semesters, full) }),
        { entityType: 'semester', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const upsertUE = useCallback(
    (item: Omit<UE, 'updatedAt'>) => {
      const full: UE = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, ues: upsertList(prev.ues, full) }),
        { entityType: 'ue', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'ue', entityId: full.id, entityLabel: `${full.code} · ${full.title}`, action: 'modification', details: 'UE enregistrée' }
      );
    },
    [mutateDb]
  );

  const upsertSubject = useCallback(
    (item: Omit<Subject, 'updatedAt'>) => {
      const now = nowIso();
      const full: Subject = { ...item, updatedAt: now };
      mutateDb(
        (prev) => {
          const nextSubjects = upsertList(prev.subjects, full);
          const nextRetakes = syncRetakesFromAcademicState(
            prev.years,
            prev.semesters,
            prev.ues,
            nextSubjects,
            prev.grades,
            prev.retakes,
            prev.settings.academicRules,
            now
          );
          return { ...prev, subjects: nextSubjects, retakes: nextRetakes };
        },
        { entityType: 'subject', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'subject', entityId: full.id, entityLabel: `${full.code} · ${full.name}`, action: 'modification', details: 'Matière enregistrée' }
      );
    },
    [mutateDb]
  );

  const deleteWithTrash = useCallback(
    (entityType: string, entityId: string, label: string) => {
      const now = nowIso();
      mutateDb(
        (prev) => {
          let payload: unknown = null;
          const next = { ...prev };
          const removeFrom = <T extends { id: string }>(arr: T[]): T[] => {
            const found = arr.find((x) => x.id === entityId);
            if (found) payload = found;
            return arr.filter((x) => x.id !== entityId);
          };

          switch (entityType) {
            case 'subject': next.subjects = removeFrom(prev.subjects); break;
            case 'professor': next.professors = removeFrom(prev.professors); break;
            case 'session': next.sessions = removeFrom(prev.sessions); break;
            case 'activity': next.activities = removeFrom(prev.activities); break;
            case 'document': next.documents = removeFrom(prev.documents); break;
            case 'project': next.projects = removeFrom(prev.projects); break;
            case 'presentation': next.presentations = removeFrom(prev.presentations); break;
            case 'question': next.questions = removeFrom(prev.questions); break;
            case 'journal': next.journal = removeFrom(prev.journal); break;
            case 'slot': next.scheduleSlots = removeFrom(prev.scheduleSlots); break;
            case 'chapter': next.chapters = removeFrom(prev.chapters); break;
            case 'ue': next.ues = removeFrom(prev.ues); break;
            case 'year': next.years = removeFrom(prev.years); break;
            default: break;
          }

          if (!payload) return prev;

          next.trash = [
            { id: generateUid('tr'), entityType, entityId, label, deletedAt: now, payload },
            ...prev.trash,
          ];
          return next;
        },
        { entityType, entityId, operation: 'delete' },
        { entityType, entityId, entityLabel: label, action: 'suppression', details: 'Déplacé vers la corbeille' }
      );
    },
    [mutateDb]
  );

  const restoreFromTrash = useCallback(
    (trashId: string) => {
      const target = latestDbRef.current.trash.find((t) => t.id === trashId);
      mutateDb(
        (prev) => {
          const item = prev.trash.find((t) => t.id === trashId);
          if (!item) return prev;
          const next = { ...prev, trash: prev.trash.filter((t) => t.id !== trashId) };
          const obj = item.payload as Record<string, unknown>;
          switch (item.entityType) {
            case 'subject': next.subjects = [obj as unknown as Subject, ...prev.subjects]; break;
            case 'professor': next.professors = [obj as unknown as Professor, ...prev.professors]; break;
            case 'session': next.sessions = [obj as unknown as CourseSession, ...prev.sessions]; break;
            case 'activity': next.activities = [obj as unknown as Activity, ...prev.activities]; break;
            case 'document': next.documents = [obj as unknown as DocumentItem, ...prev.documents]; break;
            case 'project': next.projects = [obj as unknown as GroupProject, ...prev.projects]; break;
            case 'presentation': next.presentations = [obj as unknown as PresentationItem, ...prev.presentations]; break;
            case 'question': next.questions = [obj as unknown as QuestionItem, ...prev.questions]; break;
            case 'journal': next.journal = [obj as unknown as JournalEntry, ...prev.journal]; break;
            case 'slot': next.scheduleSlots = [obj as unknown as ScheduleSlot, ...prev.scheduleSlots]; break;
            case 'chapter': next.chapters = [obj as unknown as Chapter, ...prev.chapters]; break;
            case 'ue': next.ues = [obj as unknown as UE, ...prev.ues]; break;
            case 'year': next.years = [obj as unknown as AcademicYear, ...prev.years]; break;
            default: break;
          }
          return next;
        },
        target
          ? { entityType: target.entityType, entityId: target.entityId, operation: 'upsert' }
          : undefined,
        { entityType: 'trash', entityId: trashId, entityLabel: target?.label || 'Élément restauré', action: 'restauration', details: 'Restauré depuis la corbeille' }
      );
    },
    [mutateDb]
  );

  const purgeTrashItem = useCallback(
    (trashId: string) => {
      const target = latestDbRef.current.trash.find((t) => t.id === trashId);
      pendingPruneMediaRef.current = true;
      mutateDb(
        (prev) => {
          const nextQueue =
            target?.entityType === 'document'
              ? enqueueSyncOperation(prev.syncQueue, 'document', target.entityId, 'delete', undefined)
              : prev.syncQueue;
          return {
            ...prev,
            trash: prev.trash.filter((t) => t.id !== trashId),
            syncQueue: nextQueue,
          };
        },
        { entityType: 'trash', entityId: trashId, operation: 'delete' }
      );
    },
    [mutateDb]
  );

  const upsertChapter = useCallback(
    (item: Omit<Chapter, 'updatedAt'>) => {
      const full: Chapter = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, chapters: upsertList(prev.chapters, full) }),
        { entityType: 'chapter', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const updateChapterMastery = useCallback(
    (chapterId: string, mastery: MasteryLevel) => {
      const now = nowIso();
      mutateDb(
        (prev) => ({
          ...prev,
          chapters: prev.chapters.map((c) =>
            c.id === chapterId ? { ...c, mastery, lastStudiedAt: now.slice(0, 10), updatedAt: now } : c
          ),
        }),
        { entityType: 'chapter', entityId: chapterId, operation: 'upsert', payload: { mastery } }
      );
    },
    [mutateDb]
  );

  const upsertProfessor = useCallback(
    (item: Omit<Professor, 'updatedAt'>) => {
      const full: Professor = { ...item, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, professors: upsertList(prev.professors, full) }),
        { entityType: 'professor', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'professor', entityId: full.id, entityLabel: full.name, action: 'modification', details: 'Fiche professeur enregistrée' }
      );
    },
    [mutateDb]
  );

  const addCourseSession = useCallback(
    (session: Omit<CourseSession, 'id' | 'updatedAt'>) => {
      const now = nowIso();
      const full: CourseSession = { ...session, id: generateUid('sess'), updatedAt: now };
      mutateDb(
        (prev) => {
          const updatedChapters = prev.chapters.map((ch) =>
            full.chapterIds.includes(ch.id)
              ? { ...ch, mastery: full.masteryAtSession, lastStudiedAt: full.date, updatedAt: now }
              : ch
          );
          return {
            ...prev,
            sessions: [full, ...prev.sessions],
            chapters: updatedChapters,
          };
        },
        { entityType: 'session', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'session', entityId: full.id, entityLabel: `Séance du ${full.date}`, action: 'creation', details: 'Séance de cours enregistrée' }
      );
    },
    [mutateDb]
  );

  const updateCourseSession = useCallback(
    (session: CourseSession) => {
      const full = { ...session, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, sessions: upsertList(prev.sessions, full) }),
        { entityType: 'session', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const upsertScheduleSlot = useCallback(
    (slot: Omit<ScheduleSlot, 'updatedAt'>) => {
      const full: ScheduleSlot = { ...slot, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, scheduleSlots: upsertList(prev.scheduleSlots, full) }),
        { entityType: 'slot', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const upsertActivity = useCallback(
    (activity: Omit<Activity, 'updatedAt'>) => {
      const full: Activity = { ...activity, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, activities: upsertList(prev.activities, full) }),
        { entityType: 'activity', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'activity', entityId: full.id, entityLabel: full.title, action: 'modification', details: `Statut : ${full.status}` }
      );
    },
    [mutateDb]
  );

  const rescheduleActivity = useCallback(
    (params: {
      activityId: string;
      newDate: string;
      newTime?: string;
      reason: string;
      changeKind: ActivityDateChange['kind'];
    }) => {
      const now = nowIso();
      mutateDb(
        (prev) => {
          const target = prev.activities.find((a) => a.id === params.activityId);
          if (!target) return prev;
          const sub = prev.subjects.find((s) => s.id === target.subjectId);
          const { updatedActivity, notification, auditEntry } = applyActivityScheduleUpdate({
            activity: target,
            newDate: params.newDate,
            newTime: params.newTime,
            reason: params.reason,
            changeKind: params.changeKind,
            subjectName: sub?.name ?? 'Matière',
            now,
          });
          if (prev.settings.notificationsByCategory.echeance) {
            triggerSystemNotification(notification.title, notification.message);
          }
          return {
            ...prev,
            activities: prev.activities.map((a) => (a.id === target.id ? updatedActivity : a)),
            notifications: [notification, ...prev.notifications],
            auditLog: [auditEntry, ...prev.auditLog],
          };
        },
        { entityType: 'activity', entityId: params.activityId, operation: 'upsert' }
      );
    },
    [mutateDb]
  );

  const addGrade = useCallback(
    (grade: Omit<GradeEntry, 'id' | 'updatedAt'>, reason = 'Saisie initiale') => {
      const now = nowIso();
      const full: GradeEntry = { ...grade, id: generateUid('gr'), updatedAt: now };
      const hist: GradeHistoryEntry = {
        id: generateUid('gh'),
        gradeId: full.id,
        subjectId: full.subjectId,
        gradeTitle: full.title,
        field: 'creation',
        oldValue: '—',
        newValue: `${full.score} / ${full.maxScore} (coeff. ${full.coefficient})`,
        changedAt: now,
        reason,
      };
      mutateDb(
        (prev) => {
          const nextGrades = [full, ...prev.grades];
          const nextRetakes = syncRetakesFromAcademicState(
            prev.years,
            prev.semesters,
            prev.ues,
            prev.subjects,
            nextGrades,
            prev.retakes,
            prev.settings.academicRules,
            now
          );
          return {
            ...prev,
            grades: nextGrades,
            gradeHistory: [hist, ...prev.gradeHistory],
            retakes: nextRetakes,
          };
        },
        { entityType: 'grade', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'grade', entityId: full.id, entityLabel: full.title, action: 'creation', details: hist.newValue }
      );
    },
    [mutateDb]
  );

  const updateGrade = useCallback(
    (updated: GradeEntry, reason = 'Modification de note') => {
      const now = nowIso();
      const full: GradeEntry = { ...updated, updatedAt: now };
      mutateDb(
        (prev) => {
          const old = prev.grades.find((g) => g.id === full.id);
          const historyItems: GradeHistoryEntry[] = [];
          if (old) {
            if (old.score !== full.score || old.maxScore !== full.maxScore) {
              historyItems.push({
                id: generateUid('gh'),
                gradeId: full.id,
                subjectId: full.subjectId,
                gradeTitle: full.title,
                field: 'score',
                oldValue: `${old.score} / ${old.maxScore}`,
                newValue: `${full.score} / ${full.maxScore}`,
                changedAt: now,
                reason,
              });
            }
            if (old.coefficient !== full.coefficient) {
              historyItems.push({
                id: generateUid('gh'),
                gradeId: full.id,
                subjectId: full.subjectId,
                gradeTitle: full.title,
                field: 'coefficient',
                oldValue: String(old.coefficient),
                newValue: String(full.coefficient),
                changedAt: now,
                reason,
              });
            }
          }
          const nextGrades = prev.grades.map((g) => (g.id === full.id ? full : g));
          const nextRetakes = syncRetakesFromAcademicState(
            prev.years,
            prev.semesters,
            prev.ues,
            prev.subjects,
            nextGrades,
            prev.retakes,
            prev.settings.academicRules,
            now
          );
          return {
            ...prev,
            grades: nextGrades,
            gradeHistory: [...historyItems, ...prev.gradeHistory],
            retakes: nextRetakes,
          };
        },
        { entityType: 'grade', entityId: full.id, operation: 'upsert', payload: full },
        { entityType: 'grade', entityId: full.id, entityLabel: full.title, action: 'modification', details: `${full.score}/${full.maxScore} · ${reason}` }
      );
    },
    [mutateDb]
  );

  const deleteGrade = useCallback(
    (gradeId: string, reason = 'Suppression de note') => {
      const now = nowIso();
      mutateDb(
        (prev) => {
          const old = prev.grades.find((g) => g.id === gradeId);
          if (!old) return prev;
          const hist: GradeHistoryEntry = {
            id: generateUid('gh'),
            gradeId: old.id,
            subjectId: old.subjectId,
            gradeTitle: old.title,
            field: 'suppression',
            oldValue: `${old.score} / ${old.maxScore}`,
            newValue: 'Supprimée',
            changedAt: now,
            reason,
          };
          const nextGrades = prev.grades.filter((g) => g.id !== gradeId);
          const nextRetakes = syncRetakesFromAcademicState(
            prev.years,
            prev.semesters,
            prev.ues,
            prev.subjects,
            nextGrades,
            prev.retakes,
            prev.settings.academicRules,
            now
          );
          return {
            ...prev,
            grades: nextGrades,
            gradeHistory: [hist, ...prev.gradeHistory],
            retakes: nextRetakes,
          };
        },
        { entityType: 'grade', entityId: gradeId, operation: 'delete' },
        { entityType: 'grade', entityId: gradeId, entityLabel: 'Note supprimée', action: 'suppression', details: reason }
      );
    },
    [mutateDb]
  );

  const updateRetakeStatus = useCallback(
    (retakeId: string, status: RetakeItem['status'], notes?: string, retakeDate?: string) => {
      const now = nowIso();
      mutateDb(
        (prev) => ({
          ...prev,
          retakes: prev.retakes.map((r) =>
            r.id === retakeId
              ? { ...r, status, notes: notes ?? r.notes, retakeDate: retakeDate ?? r.retakeDate, updatedAt: now }
              : r
          ),
        }),
        { entityType: 'retake', entityId: retakeId, operation: 'upsert', payload: { status, notes, retakeDate } }
      );
    },
    [mutateDb]
  );

  const upsertAvailability = useCallback(
    (av: RevisionAvailability) => {
      mutateDb(
        (prev) => {
          const exists = prev.availabilities.some((a) => a.id === av.id);
          return {
            ...prev,
            availabilities: exists
              ? prev.availabilities.map((a) => (a.id === av.id ? av : a))
              : [...prev.availabilities, av],
          };
        },
        { entityType: 'availability', entityId: av.id, operation: 'upsert', payload: av }
      );
    },
    [mutateDb]
  );

  const deleteAvailability = useCallback(
    (id: string) => {
      mutateDb(
        (prev) => ({
          ...prev,
          availabilities: prev.availabilities.filter((a) => a.id !== id),
        }),
        { entityType: 'availability', entityId: id, operation: 'delete' }
      );
    },
    [mutateDb]
  );

  const regenerateRevisionPlan = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    mutateDb(
      (prev) => {
        const activeSubjects = prev.subjects.filter((s) => s.yearId === activeYearId);
        const nextPlan = generateSmartRevisionPlan({
          subjects: activeSubjects.length > 0 ? activeSubjects : prev.subjects,
          chapters: prev.chapters,
          activities: prev.activities,
          sessions: prev.sessions,
          availabilities: prev.availabilities,
          existingPlan: prev.revisionPlan,
          startDateIso: today,
          horizonDays: 7,
        });
        return { ...prev, revisionPlan: nextPlan };
      },
      { entityType: 'revisionPlan', entityId: activeYearId || 'global', operation: 'upsert' }
    );
  }, [activeYearId, mutateDb]);

  const toggleRevisionSessionCompleted = useCallback(
    (sessionId: string) => {
      const now = nowIso();
      mutateDb(
        (prev) => {
          const target = prev.revisionPlan.find((r) => r.id === sessionId);
          if (!target) return prev;
          const completed = !target.completed;
          const updatedPlan = prev.revisionPlan.map((r) =>
            r.id === sessionId ? { ...r, completed, completedAt: completed ? now : undefined } : r
          );
          const updatedChapters =
            completed && target.chapterId
              ? prev.chapters.map((c) =>
                  c.id === target.chapterId ? { ...c, lastStudiedAt: now.slice(0, 10), updatedAt: now } : c
                )
              : prev.chapters;
          return { ...prev, revisionPlan: updatedPlan, chapters: updatedChapters };
        },
        { entityType: 'revisionSession', entityId: sessionId, operation: 'upsert' }
      );
    },
    [mutateDb]
  );

  const createFolder = useCallback(
    (name: string, parentId: string | null, subjectId?: string) => {
      const folder: DocumentFolder = {
        id: generateUid('fol'),
        name,
        parentId,
        subjectId,
        createdAt: nowIso(),
      };
      mutateDb(
        (prev) => ({ ...prev, folders: [...prev.folders, folder] }),
        { entityType: 'folder', entityId: folder.id, operation: 'upsert', payload: folder }
      );
    },
    [mutateDb]
  );

  const addDocument = useCallback(
    (doc: Omit<DocumentItem, 'id' | 'createdAt' | 'updatedAt'>): DocumentItem => {
      const now = nowIso();
      const full: DocumentItem = {
        ...doc,
        id: generateUid('doc'),
        createdAt: now,
        updatedAt: now,
        pendingCloudUpload: true,
      };
      mutateDb(
        (prev) => ({ ...prev, documents: [full, ...prev.documents] }),
        { entityType: 'document', entityId: full.id, operation: 'upsert', payload: { id: full.id, name: full.name, mimeType: full.mimeType } },
        { entityType: 'document', entityId: full.id, entityLabel: full.name, action: 'creation', details: `${Math.max(1, Math.round(full.size / 1024))} Ko` }
      );
      return full;
    },
    [mutateDb]
  );

  const upsertProject = useCallback(
    (project: Omit<GroupProject, 'updatedAt'>) => {
      const full: GroupProject = { ...project, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, projects: upsertList(prev.projects, full) }),
        { entityType: 'project', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const upsertPresentation = useCallback(
    (pres: Omit<PresentationItem, 'updatedAt'>) => {
      const full: PresentationItem = { ...pres, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, presentations: upsertList(prev.presentations, full) }),
        { entityType: 'presentation', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const upsertQuestion = useCallback(
    (q: Omit<QuestionItem, 'updatedAt'>) => {
      const full: QuestionItem = { ...q, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, questions: upsertList(prev.questions, full) }),
        { entityType: 'question', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const recordQuestionReview = useCallback(
    (questionId: string, correct: boolean) => {
      const now = nowIso();
      mutateDb(
        (prev) => ({
          ...prev,
          questions: prev.questions.map((q) =>
            q.id === questionId
              ? {
                  ...q,
                  timesReviewed: q.timesReviewed + 1,
                  correctCount: q.correctCount + (correct ? 1 : 0),
                  lastReviewedAt: now.slice(0, 10),
                  updatedAt: now,
                }
              : q
          ),
        }),
        { entityType: 'question', entityId: questionId, operation: 'upsert' }
      );
    },
    [mutateDb]
  );

  const upsertJournalEntry = useCallback(
    (entry: Omit<JournalEntry, 'updatedAt'>) => {
      const full: JournalEntry = { ...entry, updatedAt: nowIso() };
      mutateDb(
        (prev) => ({ ...prev, journal: upsertList(prev.journal, full) }),
        { entityType: 'journal', entityId: full.id, operation: 'upsert', payload: full }
      );
    },
    [mutateDb]
  );

  const toggleFavorite = useCallback(
    (entityType: FavoriteItem['entityType'], entityId: string, label: string) => {
      mutateDb(
        (prev) => {
          const exists = prev.favorites.some((f) => f.entityType === entityType && f.entityId === entityId);
          return {
            ...prev,
            favorites: exists
              ? prev.favorites.filter((f) => !(f.entityType === entityType && f.entityId === entityId))
              : [{ id: generateUid('fav'), entityType, entityId, label, addedAt: nowIso() }, ...prev.favorites],
          };
        },
        { entityType: 'favorite', entityId: `${entityType}:${entityId}`, operation: 'upsert' }
      );
    },
    [mutateDb]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      mutateDb(
        (prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
        }),
        { entityType: 'notification', entityId: id, operation: 'upsert' }
      );
    },
    [mutateDb]
  );

  const markAllNotificationsRead = useCallback(() => {
    mutateDb(
      (prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => ({ ...n, read: true })),
      }),
      { entityType: 'notification', entityId: 'all', operation: 'upsert' }
    );
  }, [mutateDb]);

  const addNotification = useCallback(
    (notif: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => {
      const item: NotificationItem = {
        ...notif,
        id: generateUid('notif'),
        createdAt: nowIso(),
        read: false,
      };
      mutateDb(
        (prev) => ({
          ...prev,
          notifications: [item, ...prev.notifications],
        }),
        { entityType: 'notification', entityId: item.id, operation: 'upsert', payload: item }
      );
    },
    [mutateDb]
  );

  const updateSettings = useCallback(
    (updater: (prev: AppSettings) => AppSettings) => {
      const now = nowIso();
      mutateDb(
        (prev) => {
          const nextSettings = updater(prev.settings);
          const nextRetakes = syncRetakesFromAcademicState(
            prev.years,
            prev.semesters,
            prev.ues,
            prev.subjects,
            prev.grades,
            prev.retakes,
            nextSettings.academicRules,
            now
          );
          return {
            ...prev,
            settings: nextSettings,
            retakes: nextRetakes,
          };
        },
        { entityType: 'settings', entityId: 'app_settings', operation: 'upsert' }
      );
    },
    [mutateDb]
  );

  const configurePin = useCallback(
    async (newPin: string | null) => {
      if (!newPin) {
        updateSettings((s) => ({
          ...s,
          security: { ...s.security, pinEnabled: false, pinHash: undefined, pinSalt: undefined },
        }));
        setIsLocked(false);
        return;
      }
      const salt = generateUid('salt');
      const pinHash = await hashPin(newPin, salt);
      updateSettings((s) => ({
        ...s,
        security: { ...s.security, pinEnabled: true, pinHash, pinSalt: salt },
      }));
    },
    [updateSettings]
  );

  const unlockWithPin = useCallback(
    async (pin: string) => {
      const { pinHash, pinSalt } = db.settings.security;
      if (!pinHash || !pinSalt) {
        setIsLocked(false);
        return true;
      }
      const ok = await verifyPin(pin, pinSalt, pinHash);
      if (ok) {
        lastInteractionRef.current = nowIso();
        setIsLocked(false);
      }
      return ok;
    },
    [db.settings.security]
  );

  const lockNow = useCallback(() => {
    if (db.settings.security.pinEnabled) {
      setIsLocked(true);
    }
  }, [db.settings.security.pinEnabled]);

  const replaceFullDatabase = useCallback(
    async (nextDb: UniversityDatabase, reason: string): Promise<{ ok: boolean; error?: string }> => {
      const now = nowIso();
      const candidateDb: UniversityDatabase = {
        ...nextDb,
        updatedAt: now,
        syncQueue: enqueueSyncOperation(
          nextDb.syncQueue || [],
          'database',
          'restore',
          'upsert',
          { reason, restoredAt: now }
        ),
        auditLog: [
          {
            id: generateUid('aud'),
            entityType: 'database',
            entityId: 'root',
            entityLabel: 'Base universitaire complète',
            action: 'restauration',
            details: reason,
            timestamp: now,
          },
          ...(nextDb.auditLog || []),
        ],
      };

      // Save rollback snapshot of current data before replacing (if readable)
      if (!storageBlockedRef.current) {
        await saveRollbackSnapshot(latestDbRef.current);
      }

      // Write candidate database & all its binary media blobs FIRST before committing UI state
      const saveRes = await saveDatabaseToStorage(candidateDb, { pruneOrphanMedia: true });
      if (!saveRes.ok) {
        setStorageError(saveRes.error || 'Échec de restauration IndexedDB.');
        notifyFeedback(
          'error',
          `Restauration annulée : ${saveRes.error || 'écriture IndexedDB impossible'}. Vos données précédentes sont intactes.`
        );
        return { ok: false, error: saveRes.error };
      }

      storageBlockedRef.current = false;
      skipNextAutoSaveRef.current = true;
      setStorageError(null);
      setStorageBackend(saveRes.backend === 'indexeddb' ? 'IndexedDB v2' : 'LocalStorage (secours)');
      setStorageLastSavedAt(saveRes.savedAt || null);
      setDb(candidateDb);
      setViewerDocumentId((prevId) =>
        prevId && candidateDb.documents.some((d) => d.id === prevId) ? prevId : null
      );
      setIsLocked(Boolean(candidateDb.settings.security.pinEnabled));
      const yr = candidateDb.years.find((y) => y.isActive) || candidateDb.years[0];
      setActiveYearId(yr?.id || '');
      notifyFeedback('success', reason);
      return { ok: true };
    },
    [notifyFeedback]
  );

  const resetToEmptyDatabase = useCallback(async () => {
    const empty = createEmptyDatabase();
    return replaceFullDatabase(
      empty,
      'Base universitaire réinitialisée à zéro (aucune donnée préremplie).'
    );
  }, [replaceFullDatabase]);

  const refreshCloudStatus = useCallback(async () => {
    const token = sessionSyncTokenRef.current;
    const current = latestDbRef.current;
    if (!token || !current.settings.sync.workerUrl.trim()) {
      setCloudState((prev) => ({ ...prev, statusSummary: null }));
      return;
    }
    const res = await fetchCloudStatus({
      workerUrl: current.settings.sync.workerUrl,
      namespace: current.settings.sync.namespace.trim() || 'default',
      bearerToken: token,
      deviceId: current.settings.sync.deviceId,
    });
    if (res.ok) {
      setCloudState((prev) => ({
        ...prev,
        statusSummary: res,
        statusCheckedAt: nowIso(),
        lastError: null,
      }));
    } else if ('status' in res && res.status === 401) {
      sessionSyncTokenRef.current = undefined;
      setCloudState((prev) => ({
        ...prev,
        isAuthenticated: false,
        user: null,
        expiresAt: null,
        statusSummary: null,
        lastError: 'Session expirée. Veuillez vous reconnecter.',
      }));
    } else {
      setCloudState((prev) => ({ ...prev, lastError: res.error ?? null }));
    }
  }, []);

  const triggerSyncNow = useCallback(async (): Promise<SyncExecutionResult> => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    batchSchedulerRef.current?.cancel();
    setCloudState((prev) => ({ ...prev, autoSyncScheduled: false }));

    if (isSyncingRef.current) {
      return {
        status: 'error',
        message: 'Une synchronisation est déjà en cours.',
        updatedQueue: latestDbRef.current.syncQueue,
        sentOperationIds: [],
        historyEntry: {
          id: generateUid('sh'),
          timestamp: nowIso(),
          direction: 'push',
          status: 'echec',
          itemsProcessed: 0,
          message: 'Synchronisation concurrente ignorée',
        },
      };
    }

    isSyncingRef.current = true;
    setCloudState((prev) => ({ ...prev, isSyncing: true }));
    try {
      const snapshotDb = latestDbRef.current;
      const caps = capabilitiesRef.current;
      const res = await runCloudflareSync({
        db: snapshotDb,
        bearerToken: sessionSyncTokenRef.current,
        deviceLabel: caps?.isNativeCapacitor ? 'Android APK' : 'Navigateur Web',
        platform: caps?.platform || 'web',
      });
      const sentIds = new Set(res.sentOperationIds);

      if (res.requiresReauth) {
        sessionSyncTokenRef.current = undefined;
        setCloudState((prev) => ({
          ...prev,
          isAuthenticated: false,
          user: null,
          expiresAt: null,
          statusSummary: null,
          lastError: res.message,
        }));
      } else if (res.status === 'synced') {
        retryAttemptsRef.current = 0;
        setCloudState((prev) => ({ ...prev, lastError: null }));
      } else if (res.status === 'error' || res.status === 'conflict') {
        setCloudState((prev) => ({ ...prev, lastError: res.message }));
      }

      setDb((prev) => {
        const nextFileHashes = res.syncedFileHashes ?? prev.settings.sync.syncedFileHashes ?? {};
        const nextSyncedFilesCount =
          res.syncedFilesCount ?? prev.settings.sync.syncedFilesCount ?? Object.keys(nextFileHashes).length;
        const applyDocHashes = (docs: DocumentItem[]): DocumentItem[] =>
          docs.map((d) => {
            const hash = nextFileHashes[d.id];
            if (!hash) return d;
            return {
              ...d,
              pendingCloudUpload: false,
              cloudSha256: hash,
              cloudSyncedAt: d.cloudSyncedAt || res.syncedAt,
            };
          });

        const nextSyncSettings = {
          ...prev.settings.sync,
          lastSyncedAt: res.syncedAt || prev.settings.sync.lastSyncedAt,
          lastSyncedVersion: res.syncedVersion ?? prev.settings.sync.lastSyncedVersion,
          lastSyncedSnapshotChecksum:
            res.syncedSnapshotChecksum ?? prev.settings.sync.lastSyncedSnapshotChecksum,
          syncedFileHashes: nextFileHashes,
          syncedFilesCount: nextSyncedFilesCount,
          lastSyncError:
            res.status === 'error' || res.status === 'conflict' || res.status === 'unauthenticated'
              ? res.message
              : undefined,
        };

        if (res.pulledDatabase) {
          return {
            ...res.pulledDatabase,
            documents: applyDocHashes(res.pulledDatabase.documents || []),
            syncQueue: mergeQueueAfterSync(prev.syncQueue, sentIds, res),
            syncHistory: [res.historyEntry, ...prev.syncHistory].slice(0, 60),
            settings: {
              ...res.pulledDatabase.settings,
              sync: {
                ...nextSyncSettings,
                workerUrl: prev.settings.sync.workerUrl || res.pulledDatabase.settings?.sync?.workerUrl || '',
                namespace: prev.settings.sync.namespace || res.pulledDatabase.settings?.sync?.namespace || 'default',
                deviceId: prev.settings.sync.deviceId,
                conflictStrategy: prev.settings.sync.conflictStrategy,
                autoSyncEnabled: prev.settings.sync.autoSyncEnabled,
                autoSyncOnReconnect: prev.settings.sync.autoSyncOnReconnect,
                cloudUserEmail: prev.settings.sync.cloudUserEmail,
              },
            },
          };
        }

        return {
          ...prev,
          documents: res.status === 'synced' ? applyDocHashes(prev.documents) : prev.documents,
          syncQueue: mergeQueueAfterSync(prev.syncQueue, sentIds, res),
          syncHistory: [res.historyEntry, ...prev.syncHistory].slice(0, 60),
          settings: {
            ...prev.settings,
            sync: nextSyncSettings,
          },
        };
      });

      if (res.status === 'synced') {
        lkBus.emit('sync:completed', {
          syncedAt: res.syncedAt || nowIso(),
          count: res.historyEntry.itemsProcessed,
        });
        void refreshCloudStatus();
      } else if (
        res.status === 'error' &&
        retryAttemptsRef.current < 3 &&
        latestDbRef.current.settings.sync.autoSyncEnabled !== false &&
        sessionSyncTokenRef.current
      ) {
        // Reprise progressive (backoff exponentiel : 5s -> 15s -> 45s)
        const delays = [5_000, 15_000, 45_000];
        const delay = delays[retryAttemptsRef.current] ?? 45_000;
        retryAttemptsRef.current += 1;
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (
            typeof navigator !== 'undefined' &&
            navigator.onLine !== false &&
            sessionSyncTokenRef.current &&
            !isSyncingRef.current &&
            !latestDbRef.current.syncQueue.some((q) => q.status === 'conflict')
          ) {
            void triggerSyncNow();
          }
        }, delay);
      }

      return res;
    } finally {
      isSyncingRef.current = false;
      setCloudState((prev) => ({ ...prev, isSyncing: false }));
    }
  }, [refreshCloudStatus]);

  const loginCloud = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const current = latestDbRef.current;
      const workerUrl = current.settings.sync.workerUrl.trim();
      if (!workerUrl) {
        return { ok: false, error: 'Renseignez d’abord l’URL de votre Cloudflare Worker.' };
      }
      const caps = capabilitiesRef.current;
      const res = await loginCloudAccount({
        workerUrl,
        email,
        password,
        deviceId: current.settings.sync.deviceId,
        deviceLabel: caps?.isNativeCapacitor ? 'Android APK' : 'Navigateur Web',
        platform: caps?.platform || 'web',
      });
      if (!res.ok || !res.token || !res.user) {
        setCloudState((prev) => ({ ...prev, lastError: res.error || 'Connexion refusée.' }));
        return { ok: false, error: res.error || 'Connexion refusée.' };
      }
      sessionSyncTokenRef.current = res.token;
      retryAttemptsRef.current = 0;
      setCloudState({
        isAuthenticated: true,
        user: res.user,
        expiresAt: res.expiresAt || null,
        isSyncing: false,
        autoSyncScheduled: false,
        statusSummary: null,
        lastError: null,
        statusCheckedAt: null,
      });
      updateSettings((s) => ({
        ...s,
        sync: { ...s.sync, cloudUserEmail: res.user!.email, lastSyncError: undefined },
      }));
      void refreshCloudStatus();
      if (current.settings.sync.autoSyncEnabled !== false) {
        void triggerSyncNow();
      }
      return { ok: true };
    },
    [refreshCloudStatus, triggerSyncNow, updateSettings]
  );

  const registerCloud = useCallback(
    async (email: string, password: string, displayName?: string): Promise<{ ok: boolean; error?: string }> => {
      const current = latestDbRef.current;
      const workerUrl = current.settings.sync.workerUrl.trim();
      if (!workerUrl) {
        return { ok: false, error: 'Renseignez d’abord l’URL de votre Cloudflare Worker.' };
      }
      const caps = capabilitiesRef.current;
      const res = await registerCloudAccount({
        workerUrl,
        email,
        password,
        displayName,
        deviceId: current.settings.sync.deviceId,
        deviceLabel: caps?.isNativeCapacitor ? 'Android APK' : 'Navigateur Web',
        platform: caps?.platform || 'web',
      });
      if (!res.ok || !res.token || !res.user) {
        setCloudState((prev) => ({ ...prev, lastError: res.error || 'Inscription refusée.' }));
        return { ok: false, error: res.error || 'Inscription refusée.' };
      }
      sessionSyncTokenRef.current = res.token;
      retryAttemptsRef.current = 0;
      setCloudState({
        isAuthenticated: true,
        user: res.user,
        expiresAt: res.expiresAt || null,
        isSyncing: false,
        autoSyncScheduled: false,
        statusSummary: null,
        lastError: null,
        statusCheckedAt: null,
      });
      updateSettings((s) => ({
        ...s,
        sync: { ...s.sync, cloudUserEmail: res.user!.email, lastSyncError: undefined },
      }));
      void refreshCloudStatus();
      if (current.settings.sync.autoSyncEnabled !== false) {
        void triggerSyncNow();
      }
      return { ok: true };
    },
    [refreshCloudStatus, triggerSyncNow, updateSettings]
  );

  const logoutCloud = useCallback(async () => {
    const token = sessionSyncTokenRef.current;
    const current = latestDbRef.current;
    batchSchedulerRef.current?.cancel();
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    sessionSyncTokenRef.current = undefined;
    if (token && current.settings.sync.workerUrl.trim()) {
      await logoutCloudAccount({
        workerUrl: current.settings.sync.workerUrl,
        bearerToken: token,
        deviceId: current.settings.sync.deviceId,
      });
    }
    setCloudState({
      isAuthenticated: false,
      user: null,
      expiresAt: null,
      isSyncing: false,
      autoSyncScheduled: false,
      statusSummary: null,
      lastError: null,
      statusCheckedAt: null,
    });
  }, []);

  // Smart debounced batch auto-sync (4 s debounce, 15 s max-wait) on local mutations
  useEffect(() => {
    const scheduler = createDebouncedBatchScheduler(
      () => {
        const current = latestDbRef.current;
        if (
          current.settings.sync.autoSyncEnabled !== false &&
          current.settings.sync.workerUrl.trim() &&
          sessionSyncTokenRef.current &&
          typeof navigator !== 'undefined' &&
          navigator.onLine !== false &&
          !isSyncingRef.current &&
          !current.syncQueue.some((q) => q.status === 'conflict') &&
          current.syncQueue.some((q) => q.status === 'pending')
        ) {
          void triggerSyncNow();
        } else {
          setCloudState((prev) => ({ ...prev, autoSyncScheduled: false }));
        }
      },
      4_000,
      15_000
    );
    batchSchedulerRef.current = scheduler;
    return () => {
      scheduler.cancel();
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [triggerSyncNow]);

  const pendingSyncCount = useMemo(
    () => db.syncQueue.filter((q) => q.status === 'pending').length,
    [db.syncQueue]
  );
  const hasSyncConflict = useMemo(
    () => db.syncQueue.some((q) => q.status === 'conflict'),
    [db.syncQueue]
  );

  useEffect(() => {
    if (!loaded || !cloudState.isAuthenticated || !isOnline || hasSyncConflict) return;
    if (db.settings.sync.autoSyncEnabled === false) return;
    if (!db.settings.sync.workerUrl.trim()) return;
    if (pendingSyncCount === 0) return;
    setCloudState((prev) => ({ ...prev, autoSyncScheduled: true }));
    batchSchedulerRef.current?.schedule();
  }, [
    loaded,
    cloudState.isAuthenticated,
    isOnline,
    hasSyncConflict,
    pendingSyncCount,
    db.settings.sync.autoSyncEnabled,
    db.settings.sync.workerUrl,
  ]);

  // Auto-sync on reconnect and when returning to the app
  useEffect(() => {
    const tryAutoResume = () => {
      const current = latestDbRef.current;
      if (
        current.settings.sync.autoSyncOnReconnect &&
        current.settings.sync.autoSyncEnabled !== false &&
        current.settings.sync.workerUrl.trim() &&
        sessionSyncTokenRef.current &&
        typeof navigator !== 'undefined' &&
        navigator.onLine !== false &&
        !isSyncingRef.current &&
        !current.syncQueue.some((q) => q.status === 'conflict')
      ) {
        retryAttemptsRef.current = 0;
        void triggerSyncNow();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        tryAutoResume();
      }
    };
    window.addEventListener('online', tryAutoResume);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', tryAutoResume);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [triggerSyncNow]);

  const resolveAllSyncConflicts = useCallback(
    (choice: 'keep_local' | 'discard_queue') => {
      mutateDb((prev) => ({
        ...prev,
        syncQueue:
          choice === 'discard_queue'
            ? []
            : prev.syncQueue.map((q) => ({ ...q, status: 'pending' })),
      }));
    },
    [mutateDb]
  );

  const openDocumentInViewer = useCallback((docId: string) => {
    setViewerDocumentId(docId);
    setActiveModule('viewer');
  }, []);

  const value = useMemo<UniversityContextValue>(
    () => ({
      db,
      loaded,
      storageBackend,
      storageError,
      storagePersisted,
      storageLastSavedAt,
      requestStoragePersistenceNow,
      activeModule,
      setActiveModule,
      activeYearId,
      setActiveYearId,
      viewerDocumentId,
      openDocumentInViewer,
      isOnline,
      isLocked,
      unlockWithPin,
      lockNow,
      capabilities,
      bannerFeedback,
      clearBannerFeedback,
      notifyFeedback,
      upsertInstitution,
      upsertFaculty,
      upsertProgram,
      upsertYear,
      setYearActive,
      upsertSemester,
      upsertUE,
      upsertSubject,
      deleteWithTrash,
      restoreFromTrash,
      purgeTrashItem,
      upsertChapter,
      updateChapterMastery,
      upsertProfessor,
      addCourseSession,
      updateCourseSession,
      upsertScheduleSlot,
      upsertActivity,
      rescheduleActivity,
      addGrade,
      updateGrade,
      deleteGrade,
      updateRetakeStatus,
      upsertAvailability,
      deleteAvailability,
      regenerateRevisionPlan,
      toggleRevisionSessionCompleted,
      createFolder,
      addDocument,
      upsertProject,
      upsertPresentation,
      upsertQuestion,
      recordQuestionReview,
      upsertJournalEntry,
      toggleFavorite,
      markNotificationRead,
      markAllNotificationsRead,
      addNotification,
      updateSettings,
      configurePin,
      replaceFullDatabase,
      resetToEmptyDatabase,
      triggerSyncNow,
      resolveAllSyncConflicts,
      cloudState,
      loginCloud,
      registerCloud,
      logoutCloud,
      refreshCloudStatus,
    }),
    [
      db,
      loaded,
      storageBackend,
      storageError,
      storagePersisted,
      storageLastSavedAt,
      requestStoragePersistenceNow,
      activeModule,
      activeYearId,
      viewerDocumentId,
      openDocumentInViewer,
      isOnline,
      isLocked,
      unlockWithPin,
      lockNow,
      capabilities,
      bannerFeedback,
      clearBannerFeedback,
      notifyFeedback,
      upsertInstitution,
      upsertFaculty,
      upsertProgram,
      upsertYear,
      setYearActive,
      upsertSemester,
      upsertUE,
      upsertSubject,
      deleteWithTrash,
      restoreFromTrash,
      purgeTrashItem,
      upsertChapter,
      updateChapterMastery,
      upsertProfessor,
      addCourseSession,
      updateCourseSession,
      upsertScheduleSlot,
      upsertActivity,
      rescheduleActivity,
      addGrade,
      updateGrade,
      deleteGrade,
      updateRetakeStatus,
      upsertAvailability,
      deleteAvailability,
      regenerateRevisionPlan,
      toggleRevisionSessionCompleted,
      createFolder,
      addDocument,
      upsertProject,
      upsertPresentation,
      upsertQuestion,
      recordQuestionReview,
      upsertJournalEntry,
      toggleFavorite,
      markNotificationRead,
      markAllNotificationsRead,
      addNotification,
      updateSettings,
      configurePin,
      replaceFullDatabase,
      resetToEmptyDatabase,
      triggerSyncNow,
      resolveAllSyncConflicts,
      cloudState,
      loginCloud,
      registerCloud,
      logoutCloud,
      refreshCloudStatus,
    ]
  );

  return <UniversityContext.Provider value={value}>{children}</UniversityContext.Provider>;
}

export function useUniversity(): UniversityContextValue {
  const ctx = useContext(UniversityContext);
  if (!ctx) {
    throw new Error('useUniversity doit être utilisé dans UniversityProvider');
  }
  return ctx;
}
