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
import { loadDatabaseFromStorage, saveDatabaseToStorage } from '../services/storage/indexedDbAdapter';
import { detectPlatformCapabilities, PlatformCapabilities, triggerSystemNotification } from '../services/native/capacitorBridge';
import { enqueueSyncOperation, runCloudflareSync, SyncExecutionResult } from '../services/sync/syncEngine';

interface UniversityContextValue {
  db: UniversityDatabase;
  loaded: boolean;
  storageBackend: string;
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
  replaceFullDatabase: (nextDb: UniversityDatabase, reason: string) => void;
  resetToEmptyDatabase: () => void;
  triggerSyncNow: (bearerToken?: string) => Promise<SyncExecutionResult>;
  resolveAllSyncConflicts: (choice: 'keep_local' | 'discard_queue') => void;
}

const UniversityContext = createContext<UniversityContextValue | null>(null);

export function UniversityProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<UniversityDatabase>(() => createEmptyDatabase());
  const [loaded, setLoaded] = useState(false);
  const [storageBackend, setStorageBackend] = useState('initialisation');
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
  const lastInteractionRef = useRef<string>(nowIso());

  const notifyFeedback = useCallback((type: 'info' | 'success' | 'error', text: string) => {
    setBannerFeedback({ type, text });
  }, []);

  const clearBannerFeedback = useCallback(() => setBannerFeedback(null), []);

  // Load persisted IndexedDB state on mount (without creating any fictional seed data)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [{ db: storedDb, backend }, caps] = await Promise.all([
        loadDatabaseFromStorage(),
        detectPlatformCapabilities(),
      ]);
      if (!mounted) return;
      setCapabilities(caps);
      if (storedDb) {
        const { cleaned, modified } = stripDemoDataIfPresent(storedDb);
        if (modified) {
          await saveDatabaseToStorage(cleaned);
        }
        if (!mounted) return;
        setDb(cleaned);
        setStorageBackend(backend === 'indexeddb' ? 'IndexedDB' : 'LocalStorage');
        const activeYr = cleaned.years.find((y) => y.isActive) || cleaned.years[0];
        setActiveYearId(activeYr?.id || '');
        setActiveModule(cleaned.settings.startPage || 'dashboard');
        if (cleaned.settings.security.pinEnabled) {
          setIsLocked(true);
        }
      } else {
        const emptyDb = createEmptyDatabase();
        const savedTo = await saveDatabaseToStorage(emptyDb);
        if (!mounted) return;
        setDb(emptyDb);
        setStorageBackend(savedTo === 'indexeddb' ? 'IndexedDB' : 'LocalStorage');
        setActiveYearId('');
      }
      setLoaded(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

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

  // Persist to IndexedDB whenever db changes after load
  useEffect(() => {
    if (!loaded) return;
    saveDatabaseToStorage(db).then((backend) => {
      setStorageBackend(backend === 'indexeddb' ? 'IndexedDB' : 'LocalStorage');
    });
  }, [db, loaded]);

  // Online/offline listeners & auto-sync on reconnect
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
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
        undefined,
        { entityType: 'trash', entityId: trashId, entityLabel: 'Élément restauré', action: 'restauration', details: 'Restauré depuis la corbeille' }
      );
    },
    [mutateDb]
  );

  const purgeTrashItem = useCallback(
    (trashId: string) => {
      mutateDb((prev) => ({
        ...prev,
        trash: prev.trash.filter((t) => t.id !== trashId),
      }));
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
      mutateDb((prev) => {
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
      });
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
      mutateDb((prev) => {
        const exists = prev.availabilities.some((a) => a.id === av.id);
        return {
          ...prev,
          availabilities: exists
            ? prev.availabilities.map((a) => (a.id === av.id ? av : a))
            : [...prev.availabilities, av],
        };
      });
    },
    [mutateDb]
  );

  const deleteAvailability = useCallback(
    (id: string) => {
      mutateDb((prev) => ({
        ...prev,
        availabilities: prev.availabilities.filter((a) => a.id !== id),
      }));
    },
    [mutateDb]
  );

  const regenerateRevisionPlan = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    mutateDb((prev) => {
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
    });
  }, [activeYearId, mutateDb]);

  const toggleRevisionSessionCompleted = useCallback(
    (sessionId: string) => {
      const now = nowIso();
      mutateDb((prev) => {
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
      });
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
      mutateDb((prev) => ({ ...prev, folders: [...prev.folders, folder] }));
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
      mutateDb((prev) => ({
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
      }));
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
      mutateDb((prev) => {
        const exists = prev.favorites.some((f) => f.entityType === entityType && f.entityId === entityId);
        return {
          ...prev,
          favorites: exists
            ? prev.favorites.filter((f) => !(f.entityType === entityType && f.entityId === entityId))
            : [{ id: generateUid('fav'), entityType, entityId, label, addedAt: nowIso() }, ...prev.favorites],
        };
      });
    },
    [mutateDb]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      mutateDb((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
    },
    [mutateDb]
  );

  const markAllNotificationsRead = useCallback(() => {
    mutateDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, [mutateDb]);

  const addNotification = useCallback(
    (notif: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => {
      const item: NotificationItem = {
        ...notif,
        id: generateUid('notif'),
        createdAt: nowIso(),
        read: false,
      };
      mutateDb((prev) => ({
        ...prev,
        notifications: [item, ...prev.notifications],
      }));
    },
    [mutateDb]
  );

  const updateSettings = useCallback(
    (updater: (prev: AppSettings) => AppSettings) => {
      const now = nowIso();
      mutateDb((prev) => {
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
      });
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

  const replaceFullDatabase = useCallback((nextDb: UniversityDatabase, reason: string) => {
    const now = nowIso();
    setDb({
      ...nextDb,
      updatedAt: now,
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
    });
    const yr = nextDb.years.find((y) => y.isActive) || nextDb.years[0];
    setActiveYearId(yr?.id || '');
    notifyFeedback('success', reason);
  }, [notifyFeedback]);

  const resetToEmptyDatabase = useCallback(() => {
    const empty = createEmptyDatabase();
    replaceFullDatabase(empty, 'Base universitaire réinitialisée à zéro (aucune donnée préremplie).');
  }, [replaceFullDatabase]);

  const triggerSyncNow = useCallback(
    async (bearerToken?: string): Promise<SyncExecutionResult> => {
      const res = await runCloudflareSync({ db, bearerToken });
      setDb((prev) => {
        if (res.pulledDatabase) {
          return {
            ...res.pulledDatabase,
            syncQueue: res.updatedQueue,
            syncHistory: [res.historyEntry, ...prev.syncHistory].slice(0, 50),
            settings: {
              ...res.pulledDatabase.settings,
              sync: {
                ...prev.settings.sync,
                lastSyncedAt: res.syncedAt || prev.settings.sync.lastSyncedAt,
              },
            },
          };
        }
        return {
          ...prev,
          syncQueue: res.updatedQueue,
          syncHistory: [res.historyEntry, ...prev.syncHistory].slice(0, 50),
          settings: {
            ...prev.settings,
            sync: {
              ...prev.settings.sync,
              lastSyncedAt: res.syncedAt || prev.settings.sync.lastSyncedAt,
            },
          },
        };
      });
      if (res.status === 'synced') {
        lkBus.emit('sync:completed', { syncedAt: res.syncedAt || nowIso(), count: res.historyEntry.itemsProcessed });
      }
      return res;
    },
    [db]
  );

  const resolveAllSyncConflicts = useCallback((choice: 'keep_local' | 'discard_queue') => {
    mutateDb((prev) => ({
      ...prev,
      syncQueue:
        choice === 'discard_queue'
          ? []
          : prev.syncQueue.map((q) => ({ ...q, status: 'pending' })),
    }));
  }, [mutateDb]);

  const openDocumentInViewer = useCallback((docId: string) => {
    setViewerDocumentId(docId);
    setActiveModule('viewer');
  }, []);

  const value = useMemo<UniversityContextValue>(
    () => ({
      db,
      loaded,
      storageBackend,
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
    }),
    [
      db,
      loaded,
      storageBackend,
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
