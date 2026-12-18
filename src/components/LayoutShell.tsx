import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  LayoutDashboard,
  Lock,
  Menu,
  NotebookPen,
  Search,
  X,
} from 'lucide-react';
import { useUniversity } from '../state/UniversityContext';
import { MODULE_NAV_ITEMS } from './navigation';
import { LockScreen } from './LockScreen';

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    db,
    activeModule,
    setActiveModule,
    activeYearId,
    setYearActive,
    isOnline,
    isLocked,
    lockNow,
    bannerFeedback,
    clearBannerFeedback,
  } = useUniversity();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const unreadNotifs = db.notifications.filter((n) => !n.read).length;
  const pendingSyncCount = db.syncQueue.filter((q) => q.status !== 'synced').length;
  const currentNav = MODULE_NAV_ITEMS.find((m) => m.id === activeModule);
  const groups = Array.from(new Set(MODULE_NAV_ITEMS.map((m) => m.group)));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveModule('search');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveModule]);

  useEffect(() => {
    if (!bannerFeedback) return;
    const t = setTimeout(clearBannerFeedback, 4500);
    return () => clearTimeout(t);
  }, [bannerFeedback, clearBannerFeedback]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeModule]);

  const handleNavClick = (id: typeof activeModule) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {isLocked && <LockScreen />}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[260px] lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            LK University OS
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <label
            htmlFor="sidebar-year-select"
            className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
          >
            Année active
          </label>
          <select
            id="sidebar-year-select"
            value={activeYearId}
            disabled={db.years.length === 0}
            onChange={(e) => setYearActive(e.target.value)}
            className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-60"
          >
            {db.years.length === 0 ? (
              <option value="">Aucune année enregistrée</option>
            ) : (
              db.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label} · {y.levelLabel}
                </option>
              ))
            )}
          </select>
        </div>

        <nav
          aria-label="Navigation principale"
          className="flex-1 overflow-y-auto px-3 py-3 space-y-5"
        >
          {groups.map((group) => (
            <div key={group}>
              <div className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                {group}
              </div>
              <ul className="space-y-0.5">
                {MODULE_NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNavClick(item.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0 truncate">
                          <Icon
                            className="w-4 h-4 shrink-0"
                            style={active ? { color: 'var(--lk-accent)' } : undefined}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'notifications' && unreadNotifs > 0 && (
                          <span className="text-xs font-mono-nums text-blue-700 dark:text-blue-400 font-semibold">
                            {unreadNotifs}
                          </span>
                        )}
                        {item.id === 'backup' && pendingSyncCount > 0 && (
                          <span className="text-xs font-mono-nums text-amber-700 dark:text-amber-400">
                            {pendingSyncCount}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span>{isOnline ? 'En ligne' : 'Hors ligne'}</span>
          <span aria-hidden="true">·</span>
          <span>{db.settings.sync.workerUrl ? 'Cloud configuré' : 'Local'}</span>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-50">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                LK University OS
              </span>
              <button
                type="button"
                aria-label="Fermer le menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <label
                htmlFor="mobile-year-select"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Année active
              </label>
              <select
                id="mobile-year-select"
                value={activeYearId}
                disabled={db.years.length === 0}
                onChange={(e) => setYearActive(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 disabled:opacity-60"
              >
                {db.years.length === 0 ? (
                  <option value="">Aucune année enregistrée</option>
                ) : (
                  db.years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label} · {y.levelLabel}
                    </option>
                  ))
                )}
              </select>
            </div>
            <nav aria-label="Menu mobile" className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
              {groups.map((group) => (
                <div key={group}>
                  <div className="px-2.5 mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {group}
                  </div>
                  <ul className="space-y-0.5">
                    {MODULE_NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                      const Icon = item.icon;
                      const active = activeModule === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleNavClick(item.id)}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm cursor-pointer ${
                              active
                                ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{item.label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (3-zone contract) */}
        <header className="h-14 sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Ouvrir la navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate flex items-center gap-2">
              <span className="hidden sm:inline font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {currentNav?.group || 'Espace'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNav?.label || 'Tableau de bord'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('search')}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rechercher</span>
            </button>
            <button
              type="button"
              aria-label={`Notifications (${unreadNotifs} non lues)`}
              onClick={() => handleNavClick('notifications')}
              className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="sr-only">{unreadNotifs} non lues</span>
              )}
            </button>
            {db.settings.security.pinEnabled && (
              <button
                type="button"
                aria-label="Verrouiller l'application"
                onClick={lockNow}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {bannerFeedback && (
          <div
            role="status"
            className={`mx-4 sm:mx-6 mt-4 px-4 py-2.5 rounded-lg border text-sm flex items-center justify-between gap-4 ${
              bannerFeedback.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : bannerFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
            }`}
          >
            <span>{bannerFeedback.text}</span>
            <button
              type="button"
              onClick={clearBannerFeedback}
              aria-label="Fermer le message"
              className="text-xs underline shrink-0 cursor-pointer"
            >
              Fermer
            </button>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation (<=15% viewport height) */}
      <nav
        aria-label="Raccourcis mobiles"
        className="lg:hidden fixed bottom-0 inset-x-0 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-around px-2 z-30"
      >
        {[
          { id: 'dashboard' as const, label: 'Accueil', icon: LayoutDashboard },
          { id: 'sessions' as const, label: 'Cours', icon: NotebookPen },
          { id: 'schedule' as const, label: 'Agenda', icon: Calendar },
          { id: 'subjects' as const, label: 'Matières', icon: BookOpen },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium cursor-pointer ${
                active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
