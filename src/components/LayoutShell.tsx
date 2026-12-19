import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  NotebookPen,
  Search,
  Sun,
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
    updateSettings,
    bannerFeedback,
    clearBannerFeedback,
  } = useUniversity();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const unreadNotifs = db.notifications.filter((n) => !n.read).length;
  const pendingSyncCount = db.syncQueue.filter((q) => q.status !== 'synced').length;
  const currentNav = MODULE_NAV_ITEMS.find((m) => m.id === activeModule);
  const groups = Array.from(new Set(MODULE_NAV_ITEMS.map((m) => m.group)));
  const isDark = db.settings.theme === 'dark';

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
    if (!bannerFeedback || bannerFeedback.type === 'error') return;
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

  const toggleTheme = () => {
    updateSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  return (
    <div className="lk-canvas flex text-slate-900 dark:text-slate-100">
      {isLocked && <LockScreen />}

      {/* Desktop Floating Liquid Glass Sidebar */}
      <div className="hidden lg:block lg:w-[272px] lg:shrink-0 p-3.5 pr-0">
        <aside className="lk-glass-chrome sticky top-3.5 h-[calc(100vh-1.75rem)] rounded-[28px] flex flex-col overflow-hidden">
          <div className="px-5 pt-5 pb-3.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="flex items-center gap-2.5 text-left cursor-pointer shrink-0 whitespace-nowrap group"
            >
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center text-white text-xs font-bold tracking-tight shadow-sm transition-transform duration-200 group-hover:scale-105"
                style={{ background: 'linear-gradient(145deg, var(--lk-accent), var(--lk-accent-hover))' }}
              >
                LK
              </span>
              <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 font-display">
                University OS
              </span>
            </button>
          </div>

          <div className="px-4 pb-3">
            <label htmlFor="sidebar-year-select" className="sr-only">
              Année active
            </label>
            <select
              id="sidebar-year-select"
              value={activeYearId}
              disabled={db.years.length === 0}
              onChange={(e) => setYearActive(e.target.value)}
              className="lk-input px-3 py-2 text-xs font-medium disabled:opacity-60 cursor-pointer"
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
            className="flex-1 overflow-y-auto lk-scroll px-3 pb-4 space-y-5"
          >
            {groups.map((group) => (
              <div key={group}>
                <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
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
                          aria-current={active ? 'page' : undefined}
                          className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl text-[13px] transition-all duration-150 cursor-pointer whitespace-nowrap ${
                            active
                              ? 'lk-nav-active font-semibold'
                              : 'text-slate-600 dark:text-slate-300/90 hover:bg-white/45 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0 truncate">
                            <Icon
                              className={`w-[15px] h-[15px] shrink-0 transition-colors ${
                                active ? '' : 'opacity-70'
                              }`}
                              style={active ? { color: 'var(--lk-accent-text)' } : undefined}
                              strokeWidth={active ? 2.2 : 1.75}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.id === 'notifications' && unreadNotifs > 0 && (
                            <span
                              className="text-[11px] font-mono-nums font-semibold"
                              style={{ color: 'var(--lk-accent-text)' }}
                            >
                              {unreadNotifs}
                            </span>
                          )}
                          {item.id === 'backup' && pendingSyncCount > 0 && (
                            <span className="text-[11px] font-mono-nums text-amber-700 dark:text-amber-400">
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

          <div className="px-5 py-3 lk-hairline-t text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>{isOnline ? 'En ligne' : 'Hors ligne'}</span>
            <span aria-hidden="true">·</span>
            <span>{db.settings.sync.workerUrl ? 'Cloud configuré' : 'Local'}</span>
          </div>
        </aside>
      </div>

      {/* Mobile Slide-Over Liquid Glass Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative m-2.5 w-[290px] max-w-[85vw] lk-glass-elevated rounded-[28px] flex flex-col z-50 lk-panel-enter overflow-hidden">
            <div className="h-14 px-5 flex items-center justify-between lk-hairline-b">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-7 h-7 rounded-xl flex items-center justify-center text-white text-xs font-bold"
                  style={{ background: 'linear-gradient(145deg, var(--lk-accent), var(--lk-accent-hover))' }}
                >
                  LK
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-display">
                  University OS
                </span>
              </div>
              <button
                type="button"
                aria-label="Fermer le menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-3 lk-hairline-b">
              <label htmlFor="mobile-year-select" className="sr-only">
                Année active
              </label>
              <select
                id="mobile-year-select"
                value={activeYearId}
                disabled={db.years.length === 0}
                onChange={(e) => setYearActive(e.target.value)}
                className="lk-input px-3 py-2 text-xs font-medium disabled:opacity-60"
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
            <nav aria-label="Menu mobile" className="flex-1 overflow-y-auto lk-scroll px-3 py-3 space-y-4">
              {groups.map((group) => (
                <div key={group}>
                  <div className="px-3 mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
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
                            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-sm cursor-pointer ${
                              active
                                ? 'lk-nav-active font-semibold'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <Icon
                              className="w-4 h-4 shrink-0"
                              style={active ? { color: 'var(--lk-accent-text)' } : undefined}
                              strokeWidth={active ? 2.2 : 1.75}
                            />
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
        {/* Floating Liquid Glass Top Header */}
        <div className="sticky top-0 z-30 px-3 sm:px-6 lg:px-8 pt-3 sm:pt-3.5 pb-2 pointer-events-none">
          <header className="lk-glass-chrome pointer-events-auto h-12 sm:h-13 rounded-2xl sm:rounded-[20px] px-3 sm:px-5 flex items-center justify-between gap-4 sm:gap-8">
            {/* Zone 1: Menu + Breadcrumb */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="Ouvrir la navigation"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-1 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-2">
                <span className="hidden sm:inline whitespace-nowrap">
                  {currentNav?.group || 'Espace'}
                </span>
                <span className="hidden sm:inline opacity-45" aria-hidden="true">
                  /
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-50 truncate font-display">
                  {currentNav?.label || 'Tableau de bord'}
                </span>
              </div>
            </div>

            {/* Zone 3: Quick Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleNavClick('search')}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Rechercher</span>
                <kbd className="hidden md:inline font-mono text-[10px] opacity-55">⌘K</kbd>
              </button>
              <button
                type="button"
                aria-label={isDark ? 'Passer au mode clair' : 'Passer au mode sombre'}
                onClick={toggleTheme}
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                aria-label={`Notifications (${unreadNotifs} non lues)`}
                onClick={() => handleNavClick('notifications')}
                className="relative p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span
                    className="w-1.5 h-1.5 rounded-full absolute top-2 right-2"
                    style={{ backgroundColor: 'var(--lk-accent)' }}
                    aria-hidden="true"
                  />
                )}
              </button>
              {db.settings.security.pinEnabled && (
                <button
                  type="button"
                  aria-label="Verrouiller l'application"
                  onClick={lockNow}
                  className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
            </div>
          </header>
        </div>

        {bannerFeedback && (
          <div className="px-3 sm:px-6 lg:px-8 pt-2">
            <div
              role="status"
              className={`lk-glass-elevated lk-toast-enter max-w-xl mx-auto px-4 py-2.5 rounded-2xl text-sm flex items-center justify-between gap-4 ${
                bannerFeedback.type === 'error'
                  ? 'text-rose-700 dark:text-rose-300'
                  : bannerFeedback.type === 'success'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              <span className="font-medium">{bannerFeedback.text}</span>
              <button
                type="button"
                onClick={clearBannerFeedback}
                aria-label="Fermer le message"
                className="text-xs opacity-70 hover:opacity-100 underline shrink-0 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-24 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Floating Liquid Glass Dock (compact <= 15% viewport height) */}
      <div className="lg:hidden fixed bottom-2.5 inset-x-3 z-30 pointer-events-none">
        <nav
          aria-label="Raccourcis mobiles"
          className="lk-glass-elevated pointer-events-auto h-14 rounded-[22px] flex items-center justify-around px-2"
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
                className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 rounded-2xl text-[11px] font-medium cursor-pointer transition-all duration-150 ${
                  active ? 'lk-nav-active font-semibold' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon
                  className="w-4 h-4"
                  style={active ? { color: 'var(--lk-accent-text)' } : undefined}
                  strokeWidth={active ? 2.2 : 1.75}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
