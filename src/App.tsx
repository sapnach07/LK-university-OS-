import { LayoutShell } from './components/LayoutShell';
import {
  InstitutionsView,
  StructureView,
  YearsView,
} from './modules/AcademicOrgModules';
import {
  AIView,
  BackupAndSyncView,
  SecurityView,
  SettingsView,
} from './modules/AIAndSystemModules';
import { CourseSessionsModule } from './modules/CourseSessionsModule';
import { DashboardModule } from './modules/DashboardModule';
import {
  DocumentsView,
  ViewerView,
} from './modules/DocumentsAndViewerModules';
import {
  CreditsView,
  GradesView,
  RetakesView,
} from './modules/GradesCreditsRetakesModules';
import {
  FlashcardsView,
  PresentationsView,
  ProjectsView,
} from './modules/ProjectsPresentationsFlashcardsModules';
import { RevisionsModule } from './modules/RevisionsModule';
import {
  ActivitiesView,
  ScheduleView,
} from './modules/ScheduleAndActivitiesModules';
import {
  NotificationsView,
  SearchView,
} from './modules/SearchAndNotificationsModules';
import {
  JournalView,
  StatisticsView,
  VaultView,
} from './modules/StatsJournalVaultModules';
import {
  ProfessorsView,
  SubjectsView,
} from './modules/SubjectsAndProfsModules';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UniversityProvider, useUniversity } from './state/UniversityContext';

function ActiveModuleRouter() {
  const { activeModule, loaded } = useUniversity();

  if (!loaded) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center">
        <div
          className="w-10 h-10 rounded-2xl mb-4 flex items-center justify-center text-white text-xs font-bold animate-pulse"
          style={{ background: 'linear-gradient(145deg, var(--lk-accent), var(--lk-accent-hover))' }}
        >
          LK
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Chargement de LK University OS…
        </p>
      </div>
    );
  }

  let view: React.ReactNode;
  switch (activeModule) {
    case 'dashboard':
      view = <DashboardModule />;
      break;
    case 'years':
      view = <YearsView />;
      break;
    case 'institutions':
      view = <InstitutionsView />;
      break;
    case 'structure':
      view = <StructureView />;
      break;
    case 'subjects':
      view = <SubjectsView />;
      break;
    case 'professors':
      view = <ProfessorsView />;
      break;
    case 'sessions':
      view = <CourseSessionsModule />;
      break;
    case 'schedule':
      view = <ScheduleView />;
      break;
    case 'activities':
      view = <ActivitiesView />;
      break;
    case 'grades':
      view = <GradesView />;
      break;
    case 'credits':
      view = <CreditsView />;
      break;
    case 'retakes':
      view = <RetakesView />;
      break;
    case 'revisions':
      view = <RevisionsModule />;
      break;
    case 'documents':
      view = <DocumentsView />;
      break;
    case 'viewer':
      view = <ViewerView />;
      break;
    case 'search':
      view = <SearchView />;
      break;
    case 'notifications':
      view = <NotificationsView />;
      break;
    case 'projects':
      view = <ProjectsView />;
      break;
    case 'presentations':
      view = <PresentationsView />;
      break;
    case 'flashcards':
      view = <FlashcardsView />;
      break;
    case 'statistics':
      view = <StatisticsView />;
      break;
    case 'journal':
      view = <JournalView />;
      break;
    case 'vault':
      view = <VaultView />;
      break;
    case 'ai':
      view = <AIView />;
      break;
    case 'settings':
      view = <SettingsView />;
      break;
    case 'security':
      view = <SecurityView />;
      break;
    case 'backup':
      view = <BackupAndSyncView />;
      break;
    default:
      view = <DashboardModule />;
  }

  return (
    <div key={activeModule} className="lk-view-enter">
      {view}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UniversityProvider>
        <LayoutShell>
          <ActiveModuleRouter />
        </LayoutShell>
      </UniversityProvider>
    </ErrorBoundary>
  );
}
