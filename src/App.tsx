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
import { UniversityProvider, useUniversity } from './state/UniversityContext';

function ActiveModuleRouter() {
  const { activeModule, loaded } = useUniversity();

  if (!loaded) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Chargement de LK University OS depuis le stockage local...
      </div>
    );
  }

  switch (activeModule) {
    case 'dashboard':
      return <DashboardModule />;
    case 'years':
      return <YearsView />;
    case 'institutions':
      return <InstitutionsView />;
    case 'structure':
      return <StructureView />;
    case 'subjects':
      return <SubjectsView />;
    case 'professors':
      return <ProfessorsView />;
    case 'sessions':
      return <CourseSessionsModule />;
    case 'schedule':
      return <ScheduleView />;
    case 'activities':
      return <ActivitiesView />;
    case 'grades':
      return <GradesView />;
    case 'credits':
      return <CreditsView />;
    case 'retakes':
      return <RetakesView />;
    case 'revisions':
      return <RevisionsModule />;
    case 'documents':
      return <DocumentsView />;
    case 'viewer':
      return <ViewerView />;
    case 'search':
      return <SearchView />;
    case 'notifications':
      return <NotificationsView />;
    case 'projects':
      return <ProjectsView />;
    case 'presentations':
      return <PresentationsView />;
    case 'flashcards':
      return <FlashcardsView />;
    case 'statistics':
      return <StatisticsView />;
    case 'journal':
      return <JournalView />;
    case 'vault':
      return <VaultView />;
    case 'ai':
      return <AIView />;
    case 'settings':
      return <SettingsView />;
    case 'security':
      return <SecurityView />;
    case 'backup':
      return <BackupAndSyncView />;
    default:
      return <DashboardModule />;
  }
}

export default function App() {
  return (
    <UniversityProvider>
      <LayoutShell>
        <ActiveModuleRouter />
      </LayoutShell>
    </UniversityProvider>
  );
}
