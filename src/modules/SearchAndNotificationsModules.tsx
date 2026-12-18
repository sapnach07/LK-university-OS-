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
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function SearchView() {
  const { db, setActiveModule, openDocumentInViewer } = useUniversity();
  const [query, setQuery] = useState('');

  const hits = useMemo(() => runGlobalSearch(db, query), [db, query]);

  return (
    <div>
      <SectionHeader
        title="Recherche globale"
        subtitle="Retrouvez instantanément une matière, un chapitre, un professeur, une séance, une évaluation, un document ou une flashcard."
      />

      <Panel className="mb-6">
        <label htmlFor="global-search-input" className="sr-only">
          Rechercher dans LK University OS
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="global-search-input"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tapez un mot-clé (matière, chapitre, professeur, séance, document...)"
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>
      </Panel>

      {!query.trim() ? (
        <EmptyState
          title="Saisissez un terme de recherche"
          description="La recherche explore l’ensemble de vos données locales hors ligne."
        />
      ) : hits.length === 0 ? (
        <EmptyState
          title="Aucun résultat trouvé"
          description={`Aucun élément ne correspond à « ${query} ».`}
        />
      ) : (
        <Panel>
          <h2 className="text-sm font-semibold text-slate-500 mb-3">
            {hits.length} résultat(s)
          </h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {hits.map((hit) => (
              <li key={hit.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {hit.title}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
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
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

const CAT_LABELS: Record<NotificationCategory, string> = {
  echeance: 'Échéances',
  cours: 'Cours',
  revision: 'Révisions',
  rattrapage: 'Rattrapages',
  sync: 'Synchronisation',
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

  return (
    <div>
      <SectionHeader
        title="Centre de notifications"
        subtitle="Alertes sur les reports d’échéances, rattrapages, révisions et synchronisations."
        action={
          <div className="flex items-center gap-2">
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

      <div className="flex flex-wrap gap-1.5 mb-5">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
            categoryFilter === 'all'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
          }`}
        >
          Toutes ({db.notifications.length})
        </button>
        {(Object.keys(CAT_LABELS) as NotificationCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              categoryFilter === cat
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {CAT_LABELS[cat]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="Aucune notification"
          description="Vos alertes académiques apparaîtront ici."
        />
      ) : (
        <div className="space-y-3">
          {visible.map((notif) => (
            <Panel key={notif.id}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3
                      className={`text-sm ${
                        notif.read ? 'font-medium text-slate-600 dark:text-slate-400' : 'font-semibold'
                      }`}
                    >
                      {notif.title}
                    </h3>
                    {!notif.read && (
                      <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                        · Non lue
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {notif.message}
                  </p>
                  <p className="mt-1 text-xs text-slate-400 font-mono-nums">
                    {CAT_LABELS[notif.category]} · {notif.createdAt.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {notif.targetModule && (
                    <SecondaryButton
                      className="text-xs py-1.5 px-2.5"
                      onClick={() => {
                        markNotificationRead(notif.id);
                        setActiveModule(notif.targetModule!);
                      }}
                    >
                      Voir le module
                    </SecondaryButton>
                  )}
                  {!notif.read && (
                    <SecondaryButton
                      className="text-xs py-1.5 px-2.5"
                      onClick={() => markNotificationRead(notif.id)}
                    >
                      Marquer lu
                    </SecondaryButton>
                  )}
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
