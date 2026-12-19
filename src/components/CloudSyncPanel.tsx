import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { StorageEstimateInfo } from '../services/storage/indexedDbAdapter';
import { useUniversity } from '../state/UniversityContext';
import {
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  PrimaryButton,
  SecondaryButton,
} from './ui/SharedPrimitives';

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0,00 Mo';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Jamais';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function CloudSyncPanel({
  storageInfo,
  showHistoryInline = true,
}: {
  storageInfo?: StorageEstimateInfo | null;
  showHistoryInline?: boolean;
}) {
  const {
    db,
    isOnline,
    capabilities,
    storageBackend,
    storagePersisted,
    storageError,
    storageLastSavedAt,
    requestStoragePersistenceNow,
    updateSettings,
    triggerSyncNow,
    resolveAllSyncConflicts,
    cloudState,
    loginCloud,
    registerCloud,
    logoutCloud,
    refreshCloudStatus,
    notifyFeedback,
  } = useUniversity();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(db.settings.sync.cloudUserEmail || '');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const workerConfigured = Boolean(db.settings.sync.workerUrl.trim());
  const pendingCount = useMemo(
    () => db.syncQueue.filter((q) => q.status === 'pending').length,
    [db.syncQueue]
  );
  const conflictCount = useMemo(
    () => db.syncQueue.filter((q) => q.status === 'conflict').length,
    [db.syncQueue]
  );

  // Nombre réel de fichiers binaires vs synchronisés sur R2 (vérifiés par SHA-256)
  const binaryDocs = useMemo(
    () =>
      db.documents.filter(
        (d) => (d.textContent === undefined && d.size > 0) || Boolean(d.dataUrl)
      ),
    [db.documents]
  );
  const syncedFileHashes = db.settings.sync.syncedFileHashes || {};
  const syncedFilesLocalCount = useMemo(() => {
    const matching = binaryDocs.filter((d) => Boolean(syncedFileHashes[d.id] || d.cloudSha256)).length;
    return matching;
  }, [binaryDocs, syncedFileHashes]);

  const statusSummary = cloudState.statusSummary;
  const r2QuotaLimit = statusSummary?.limits?.maxUserR2Bytes ?? 500 * 1024 * 1024;
  const r2UsedBytes = statusSummary?.userTotalR2Bytes ?? 0;
  const r2Percent = r2QuotaLimit > 0 ? Math.min(100, Math.round((r2UsedBytes / r2QuotaLimit) * 100)) : 0;

  const connectionInfo = useMemo(() => {
    if (!workerConfigured) {
      return {
        label: 'Mode local autonome (Worker non configuré)',
        tone: 'text-slate-600 dark:text-slate-400',
        Icon: CloudOff,
      };
    }
    if (!isOnline) {
      return {
        label: 'Hors ligne (reprise automatique au retour d’Internet)',
        tone: 'text-amber-700 dark:text-amber-400',
        Icon: WifiOff,
      };
    }
    if (cloudState.isSyncing) {
      return {
        label: 'Synchronisation en cours...',
        tone: 'text-blue-700 dark:text-blue-400',
        Icon: RefreshCw,
      };
    }
    if (conflictCount > 0) {
      return {
        label: `Conflit détecté (${conflictCount} élément(s) à arbitrer)`,
        tone: 'text-amber-700 dark:text-amber-400',
        Icon: AlertTriangle,
      };
    }
    if (!cloudState.isAuthenticated) {
      return {
        label: 'Worker configuré — connexion requise',
        tone: 'text-slate-700 dark:text-slate-300',
        Icon: Cloud,
      };
    }
    if (cloudState.lastError) {
      return {
        label: 'Connecté avec erreur récente',
        tone: 'text-rose-700 dark:text-rose-400',
        Icon: AlertTriangle,
      };
    }
    return {
      label: cloudState.autoSyncScheduled
        ? 'Connecté — envoi regroupé imminent'
        : 'Connecté à Cloudflare (D1 + R2)',
      tone: 'text-emerald-700 dark:text-emerald-400',
      Icon: CheckCircle2,
    };
  }, [
    workerConfigured,
    isOnline,
    cloudState.isSyncing,
    cloudState.isAuthenticated,
    cloudState.lastError,
    cloudState.autoSyncScheduled,
    conflictCount,
  ]);

  const StatusIcon = connectionInfo.Icon;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      notifyFeedback('error', 'Veuillez saisir votre adresse e-mail et votre mot de passe.');
      return;
    }
    setAuthBusy(true);
    try {
      const res =
        authMode === 'login'
          ? await loginCloud(email.trim(), password)
          : await registerCloud(email.trim(), password, displayName.trim());
      if (res.ok) {
        setPassword('');
        notifyFeedback(
          'success',
          authMode === 'login'
            ? 'Session Cloudflare ouverte (jeton en mémoire uniquement).'
            : 'Compte Cloudflare créé et session ouverte.'
        );
      } else {
        notifyFeedback('error', res.error || 'Authentification refusée.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleManualSync = async () => {
    const res = await triggerSyncNow();
    notifyFeedback(
      res.status === 'synced'
        ? 'success'
        : res.status === 'error' || res.status === 'conflict'
        ? 'error'
        : 'info',
      res.message
    );
  };

  return (
    <div className="space-y-5 scroll-mt-24">
      <GlassGroup
        title="Stockage et synchronisation"
        description="Toutes les données structurées (D1) et vos fichiers binaires (R2 avec SHA-256) sont regroupés automatiquement sans écrasement silencieux."
      >
        {/* État & indicateurs essentiels */}
        <div className="px-5 sm:px-6 py-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className={`inline-flex items-center gap-2 text-sm font-medium ${connectionInfo.tone}`}>
              <StatusIcon
                className={`w-4 h-4 shrink-0 ${cloudState.isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{connectionInfo.label}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {cloudState.isAuthenticated && (
                <SecondaryButton
                  onClick={() => void refreshCloudStatus()}
                  className="text-xs py-1.5 px-3"
                >
                  Actualiser
                </SecondaryButton>
              )}
              <PrimaryButton
                onClick={() => void handleManualSync()}
                disabled={cloudState.isSyncing}
                className="text-xs py-2 px-3.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cloudState.isSyncing ? 'animate-spin' : ''}`} />
                <span>{cloudState.isSyncing ? 'Synchronisation...' : 'Synchroniser maintenant'}</span>
              </PrimaryButton>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="lk-hairline rounded-2xl px-3.5 py-2.5">
              <div className="text-slate-500 dark:text-slate-400">Dernière synchro</div>
              <div className="mt-1 font-medium font-mono-nums text-slate-900 dark:text-slate-100">
                {formatDateTime(db.settings.sync.lastSyncedAt)}
              </div>
              {db.settings.sync.lastSyncedVersion !== undefined && (
                <div className="text-[11px] font-mono-nums text-slate-500">
                  D1 v{db.settings.sync.lastSyncedVersion}
                </div>
              )}
            </div>

            <div className="lk-hairline rounded-2xl px-3.5 py-2.5">
              <div className="text-slate-500 dark:text-slate-400">Éléments en attente</div>
              <div className="mt-1 font-medium font-mono-nums text-slate-900 dark:text-slate-100">
                {pendingCount}
                {conflictCount > 0 ? ` (${conflictCount} conflit)` : ''}
              </div>
              <div className="text-[11px] text-slate-500">
                {db.settings.sync.autoSyncEnabled !== false ? 'Envoi regroupé actif' : 'Mode manuel'}
              </div>
            </div>

            <div className="lk-hairline rounded-2xl px-3.5 py-2.5">
              <div className="text-slate-500 dark:text-slate-400">Fichiers synchronisés</div>
              <div className="mt-1 font-medium font-mono-nums text-slate-900 dark:text-slate-100">
                {syncedFilesLocalCount} / {binaryDocs.length}
              </div>
              <div className="text-[11px] text-slate-500">
                {statusSummary ? `${statusSummary.filesCount} actif(s) sur R2` : 'Vérifiés SHA-256'}
              </div>
            </div>

            <div className="lk-hairline rounded-2xl px-3.5 py-2.5">
              <div className="text-slate-500 dark:text-slate-400">Espace utilisé</div>
              <div className="mt-1 font-medium font-mono-nums text-slate-900 dark:text-slate-100">
                {storageInfo
                  ? formatBytes((storageInfo.dbBytes || 0) + (storageInfo.mediaBytes || 0))
                  : 'Local'}
              </div>
              <div className="text-[11px] font-mono-nums text-slate-500">
                {statusSummary
                  ? `Cloud : ${formatBytes(r2UsedBytes)} (${r2Percent} %)`
                  : `Local : ${storageInfo?.mediaCount ?? 0} média(s)`}
              </div>
            </div>
          </div>

          {storageError && (
            <div className="p-3 rounded-2xl bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-medium">
              Alerte stockage local : {storageError}
            </div>
          )}

          {(cloudState.lastError || db.settings.sync.lastSyncError) && (
            <div className="p-3 rounded-2xl bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs">
              {cloudState.lastError || db.settings.sync.lastSyncError}
            </div>
          )}

          {statusSummary && statusSummary.warnings.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs space-y-1">
              {statusSummary.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          {/* Détails locaux & persistance Android/Navigateur */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 pt-1">
            <div className="flex flex-wrap gap-x-3.5 gap-y-1 min-w-0">
              <span>
                {storageBackend} ({storageInfo?.backendLabel || 'actif'})
              </span>
              <span>
                {capabilities?.isNativeCapacitor ? 'Capacitor Android' : 'Web / PWA'}
              </span>
              <span>
                Persistance :{' '}
                <strong className={storagePersisted ? 'text-emerald-700 dark:text-emerald-400' : ''}>
                  {storagePersisted === true
                    ? 'Confirmée'
                    : storagePersisted === false
                    ? 'Standard'
                    : 'Non signalée'}
                </strong>
              </span>
              {storageLastSavedAt && (
                <span className="font-mono-nums">{storageLastSavedAt.slice(11, 19)}</span>
              )}
            </div>
            {storagePersisted === false && (
              <SecondaryButton
                className="text-xs py-1.5 px-3 shrink-0 whitespace-nowrap"
                onClick={() => void requestStoragePersistenceNow()}
              >
                Demander la persistance
              </SecondaryButton>
            )}
          </div>
        </div>

        {/* Configuration Worker & options de synchronisation automatique */}
        <div className="px-5 sm:px-6 py-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={db.settings.sync.workerUrl}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  sync: { ...p.sync, workerUrl: e.target.value },
                }))
              }
              placeholder="https://lk-university-os-sync.votre-compte.workers.dev"
              className={`sm:col-span-2 ${lkInputClass} text-xs`}
            />
            <input
              value={db.settings.sync.namespace}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  sync: { ...p.sync, namespace: e.target.value },
                }))
              }
              placeholder="Namespace (default)"
              className={`${lkInputClass} text-xs`}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={db.settings.sync.autoSyncEnabled !== false}
                  onChange={(e) =>
                    updateSettings((p) => ({
                      ...p,
                      sync: { ...p.sync, autoSyncEnabled: e.target.checked },
                    }))
                  }
                />
                <span>Synchronisation automatique (regroupée)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={db.settings.sync.autoSyncOnReconnect}
                  onChange={(e) =>
                    updateSettings((p) => ({
                      ...p,
                      sync: { ...p.sync, autoSyncOnReconnect: e.target.checked },
                    }))
                  }
                />
                <span>Reprendre au retour d’Internet</span>
              </label>
            </div>
            <select
              value={db.settings.sync.conflictStrategy}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  sync: {
                    ...p.sync,
                    conflictStrategy: e.target.value as 'ask' | 'prefer_local' | 'prefer_remote',
                  },
                }))
              }
              className={`sm:w-56 ${lkSelectClass} text-xs`}
            >
              <option value="ask">Demander en cas de conflit</option>
              <option value="prefer_local">Priorité appareil local</option>
              <option value="prefer_remote">Priorité cloud distant</option>
            </select>
          </div>

          {conflictCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-amber-700 dark:text-amber-400">
                Résolution de conflit ({conflictCount}) :
              </span>
              <SecondaryButton
                onClick={() => resolveAllSyncConflicts('keep_local')}
                className="text-xs py-1.5 px-3"
              >
                Garder la version locale
              </SecondaryButton>
              <SecondaryButton
                onClick={() => resolveAllSyncConflicts('discard_queue')}
                className="text-xs py-1.5 px-3"
              >
                Mettre en attente / vider la file
              </SecondaryButton>
            </div>
          )}
        </div>

        {/* Authentification réelle (jeton conservé en mémoire vive uniquement) */}
        <div className="px-5 sm:px-6 py-4">
          {cloudState.isAuthenticated && cloudState.user ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{cloudState.user.email}</span>
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Session en mémoire uniquement · Expire le {formatDateTime(cloudState.expiresAt)}
                  {statusSummary?.devices?.length
                    ? ` · ${statusSummary.devices.length} appareil(s) relié(s)`
                    : ''}
                </div>
              </div>
              <SecondaryButton onClick={() => void logoutCloud()} className="text-xs py-1.5 px-3">
                <LogOut className="w-3.5 h-3.5" />
                <span>Se déconnecter</span>
              </SecondaryButton>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {authMode === 'login'
                    ? 'Connexion à votre compte Cloudflare Worker'
                    : 'Créer le compte propriétaire du Worker'}
                </span>
                <button
                  type="button"
                  onClick={() => setAuthMode((m) => (m === 'login' ? 'register' : 'login'))}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {authMode === 'login' ? 'Créer un compte' : 'J’ai déjà un compte'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Votre adresse e-mail"
                  className={`${lkInputClass} text-xs`}
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    authMode === 'register'
                      ? 'Mot de passe (min. 10 caractères)'
                      : 'Mot de passe'
                  }
                  className={`${lkInputClass} text-xs`}
                />
              </div>
              {authMode === 'register' && (
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nom affiché (optionnel)"
                  className={`w-full sm:w-1/2 ${lkInputClass} text-xs`}
                />
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Forfait gratuit Cloudflare (non illimité) · Aucun mot de passe ni jeton stocké sur le disque.
                </span>
                <PrimaryButton
                  type="submit"
                  disabled={authBusy || !workerConfigured}
                  className="text-xs py-2 px-4"
                >
                  {authBusy
                    ? 'Vérification...'
                    : authMode === 'login'
                    ? 'Se connecter'
                    : 'Créer le compte'}
                </PrimaryButton>
              </div>
            </form>
          )}
        </div>
      </GlassGroup>

      {showHistoryInline && (
        <GlassGroup
          title={`Historique des synchronisations (${db.syncHistory.length})`}
          description="Journal des échanges D1 et transferts binaires R2 vérifiés par SHA-256."
        >
          {db.syncHistory.length === 0 ? (
            <div className="px-5 sm:px-6 py-4 text-sm text-slate-500 dark:text-slate-400">
              Aucune synchronisation exécutée pour le moment.
            </div>
          ) : (
            db.syncHistory.slice(0, 12).map((h) => (
              <div
                key={h.id}
                className="px-5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-slate-800 dark:text-slate-200">{h.message}</div>
                  {(h.filesTransferred || h.bytesTransferred) ? (
                    <div className="text-[11px] font-mono-nums text-slate-500">
                      {h.filesTransferred ?? 0} fichier(s) · {formatBytes(h.bytesTransferred)}
                    </div>
                  ) : null}
                </div>
                <span
                  className={`font-mono-nums shrink-0 ${
                    h.status === 'succes'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : h.status === 'conflit'
                      ? 'text-amber-700 dark:text-amber-400'
                      : h.status === 'hors_ligne'
                      ? 'text-slate-500'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {h.status} · {formatDateTime(h.timestamp)}
                </span>
              </div>
            ))
          )}
        </GlassGroup>
      )}
    </div>
  );
}
