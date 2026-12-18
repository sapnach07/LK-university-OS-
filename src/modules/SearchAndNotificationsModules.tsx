import React, { useMemo, useState } from 'react';
import { BellRing, Check, Search } from 'lucide-react';
import { runGlobalSearch } from '../core/search';
import { NotificationCategory } from '../core/types';
import {
  requestSystemNotificationPermission,
  triggerSystemNotification,
} from '../services/native/capacitorBridge';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  GlassGroup,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  SegmentedControl,
} from '../components/ui/SharedPrimitives';

export function SearchView() {
  const { db, setActiveModule, openDocumentInViewer } = useUniversity();
  const [query, setQuery] = useState('');

  const hits = useMemo(() => runGlobalSearch(db, query), [db, query]);

  return (
    <div className="max-w-3xl mx-auto space-y-6 pt-2">
      <div className="text-center mb-6">
        <div className="text-xs font-medium tracking-wide mb-1.5" style={{ color: 'var(--lk-accent-text)' }}>
          Spotlight local
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Recherche globale
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Explorez instantanément vos matières, chapitres, professeurs, séances, documents et flashcards.
        </p>
      </div>

      <div className="lk-glass-elevated rounded-full px-5 py-3 flex items-center gap-3">
        <Search className="w-5 h-5 shrink-0" style={{ color: 'var(--lk-accent-text)' }} />
        <label htmlFor="global-search-input" className="sr-only">
          Rechercher dans LK University OS
        </label>
        <input
          id="global-search-input"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un cours, un professeur, une évaluation, un fichier..."
          className="w-full bg-transparent text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-400 focus:outline-none"
        />
      </div>

      {!query.trim() ? (
        <p className="text-center text-sm text-slate-500 dark:text-slate-400 pt-4">
          Tapez un mot-clé pour filtrer l’ensemble de vos données locales hors ligne.
        </p>
      ) : hits.length === 0 ? (
        <EmptyState
          title="Aucun résultat trouvé"
          description={`Aucun élément ne correspond à « ${query} ».`}
        />
      ) : (
        <GlassGroup title={`${hits.length} résultat(s)`}>
          {hits.map((hit) => (
            <div
              key={hit.id}
              className="px-5 py-3.5 flex items-center justify-between gap-4 lk-glass-hover"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {hit.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {hit.category} · {hit.subtitle}
                </div>
              </div>
              <SecondaryButton
                className="text-xs py-1.5 px-3 shrink-0"
                onClick={() => {
                  if (hit.module === 'documents') {
                    openDocumentInViewer(hit.targetId);
                  } else {
                    setActiveModule(hit.module);
                  }
                }}
              >
                Ouvrir
              </SecondaryButton>
            </div>
          ))}
        </GlassGroup>
      )}
    </div>
  );
}

const CAT_LABELS: Record<NotificationCategory, string> = {
  echeance: 'Échéances',
  cours: 'Cours',
  revision: 'Révisions',
  rattrapage: 'Rattrapages',
  sync: 'Sync',
  systeme: 'Système',
};

export function NotificationsView() {
  const {
    db,
    markNotificationRead,
    markAllNotificationsRead,
    setActiveModule,
    notifyFeedback,
  } = useUniversity();

  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const [permState, setPermState] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const visible = db.notifications.filter(
    (n) => categoryFilter === 'all' || n.category === categoryFilter
  );

  const handleEnableSystemNotifications = async () => {
    const res = await requestSystemNotificationPermission();
    setPermState(res);
    if (res === 'granted') {
      triggerSystemNotification(
        'LK University OS',
        'Les notifications locales sont activées sur cet appareil.'
      );
      notifyFeedback('success', 'Notifications système activées.');
    } else {
      notifyFeedback('info', `Statut de permission système : ${res}.`);
    }
  };

  const options: { value: 'all' | NotificationCategory; label: string; count?: number }[] = [
    { value: 'all', label: 'Toutes', count: db.notifications.length },
    ...(Object.keys(CAT_LABELS) as NotificationCategory[]).map((cat) => ({
      value: cat,
      label: CAT_LABELS[cat],
    })),
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Alertes"
        title="Notifications"
        subtitle="Alertes sur les reports d’échéances, rattrapages, révisions et synchronisations."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={handleEnableSystemNotifications}>
              <BellRing className="w-4 h-4" />
              <span>Permissions ({permState})</span>
            </SecondaryButton>
            <PrimaryButton onClick={markAllNotificationsRead}>
              <Check className="w-4 h-4" />
              <span>Tout marquer lu</span>
            </PrimaryButton>
          </div>
        }
      />

      <SegmentedControl
        ariaLabel="Filtrer les notifications par catégorie"
        options={options}
        value={categoryFilter}
        onChange={setCategoryFilter}
      />

      {visible.length === 0 ? (
        <EmptyState
          title="Aucune notification"
          description="Vos alertes académiques apparaîtront ici."
        />
      ) : (
        <GlassGroup>
          {visible.map((notif) => (
            <div
              key={notif.id}
              className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 lk-glass-hover"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {!notif.read && (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--lk-accent)' }}
                    />
                  )}
                  <h3
                    className={`text-sm truncate ${
                      notif.read
                        ? 'font-medium text-slate-600 dark:text-slate-400'
                        : 'font-semibold text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {notif.title}
                  </h3>
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {notif.message}
                </p>
                <p className="mt-1 text-xs text-slate-400 font-mono-nums">
                  {CAT_LABELS[notif.category]} · {notif.createdAt.slice(0, 16).replace('T', ' ')}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {notif.targetModule && (
                  <SecondaryButton
                    className="text-xs py-1.5 px-3"
                    onClick={() => {
                      markNotificationRead(notif.id);
                      setActiveModule(notif.targetModule!);
                    }}
                  >
                    Voir
                  </SecondaryButton>
                )}
                {!notif.read && (
                  <SecondaryButton
                    className="text-xs py-1.5 px-3"
                    onClick={() => markNotificationRead(notif.id)}
                  >
                    Lu
                  </SecondaryButton>
                )}
              </div>
            </div>
          ))}
        </GlassGroup>
      )}
    </div>
  );
}
