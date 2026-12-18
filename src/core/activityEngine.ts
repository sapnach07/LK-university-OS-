import {
  Activity,
  ActivityDateChange,
  ActivityStatus,
  AuditLogEntry,
  NotificationItem,
} from './types';
import { generateUid } from '../lk-core';

export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  a_faire: 'À faire',
  commence: 'Commencé',
  termine: 'Terminé',
  remis: 'Remis',
  corrige: 'Corrigé',
  note_recue: 'Note reçue',
  annule: 'Annulé',
};

export const ACTIVITY_KIND_LABELS: Record<Activity['kind'], string> = {
  interrogation: 'Interrogation',
  tp: 'Travaux pratiques',
  devoir: 'Devoir',
  examen: 'Examen',
  presentation: 'Présentation',
};

export function applyActivityScheduleUpdate(params: {
  activity: Activity;
  newDate: string;
  newTime?: string;
  reason: string;
  changeKind: ActivityDateChange['kind'];
  subjectName: string;
  now: string;
}): {
  updatedActivity: Activity;
  notification: NotificationItem;
  auditEntry: AuditLogEntry;
} {
  const { activity, newDate, newTime, reason, changeKind, subjectName, now } = params;
  const oldDate = activity.dueDate;

  const historyItem: ActivityDateChange = {
    changedAt: now,
    oldDate,
    newDate: changeKind === 'annulation' ? oldDate : newDate,
    reason,
    kind: changeKind,
  };

  const updatedActivity: Activity = {
    ...activity,
    dueDate: changeKind === 'annulation' ? oldDate : newDate,
    dueTime: newTime !== undefined ? newTime : activity.dueTime,
    status: changeKind === 'annulation' ? 'annule' : activity.status,
    dateHistory: [historyItem, ...activity.dateHistory],
    updatedAt: now,
  };

  const verb =
    changeKind === 'annulation'
      ? 'annulée'
      : changeKind === 'report'
      ? `reportée au ${newDate}`
      : `modifiée (${newDate})`;

  const notification: NotificationItem = {
    id: generateUid('notif'),
    category: 'echeance',
    title: `${ACTIVITY_KIND_LABELS[activity.kind]} ${verb}`,
    message: `${activity.title} (${subjectName}) : ${reason || 'Changement enregistré'}. Vérifiez votre planning de révision.`,
    createdAt: now,
    read: false,
    targetModule: 'activities',
    targetId: activity.id,
  };

  const auditEntry: AuditLogEntry = {
    id: generateUid('audit'),
    entityType: 'activity',
    entityId: activity.id,
    entityLabel: activity.title,
    action: 'modification',
    details: `Changement d'échéance (${changeKind}) : ${reason}`,
    oldValue: oldDate,
    newValue: updatedActivity.dueDate,
    timestamp: now,
  };

  return { updatedActivity, notification, auditEntry };
}
