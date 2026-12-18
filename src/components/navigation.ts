import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Building2,
  Calendar,
  Compass,
  FileSearch,
  FolderOpen,
  GraduationCap,
  HardDriveDownload,
  History,
  Layers,
  LayoutDashboard,
  NotebookPen,
  Presentation,
  RefreshCw,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  Brain,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ModuleId } from '../core/types';

export interface NavItem {
  id: ModuleId;
  label: string;
  icon: LucideIcon;
  group: string;
}

export const MODULE_NAV_ITEMS: NavItem[] = [
  // Vue d'ensemble
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, group: 'Vue d’ensemble' },
  { id: 'schedule', label: 'Emploi du temps', icon: Calendar, group: 'Vue d’ensemble' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'Vue d’ensemble' },
  { id: 'search', label: 'Recherche globale', icon: Search, group: 'Vue d’ensemble' },

  // Parcours académique
  { id: 'years', label: 'Années universitaires', icon: GraduationCap, group: 'Parcours académique' },
  { id: 'institutions', label: 'Établissements & Filières', icon: Building2, group: 'Parcours académique' },
  { id: 'structure', label: 'Semestres, UE & EC', icon: Layers, group: 'Parcours académique' },
  { id: 'subjects', label: 'Matières & Chapitres', icon: BookOpen, group: 'Parcours académique' },
  { id: 'professors', label: 'Professeurs', icon: Users, group: 'Parcours académique' },

  // Cours & Évaluations
  { id: 'sessions', label: 'Séances de cours', icon: NotebookPen, group: 'Cours & Évaluations' },
  { id: 'activities', label: 'Évaluations & Travaux', icon: Activity, group: 'Cours & Évaluations' },
  { id: 'grades', label: 'Notes & Moyennes', icon: Award, group: 'Cours & Évaluations' },
  { id: 'credits', label: 'Crédits & Progression', icon: Compass, group: 'Cours & Évaluations' },
  { id: 'retakes', label: 'Rattrapages & Dettes', icon: RefreshCw, group: 'Cours & Évaluations' },

  // Révisions & Projets
  { id: 'revisions', label: 'Planificateur révisions', icon: Brain, group: 'Révisions & Projets' },
  { id: 'flashcards', label: 'Questions & Flashcards', icon: Sparkles, group: 'Révisions & Projets' },
  { id: 'projects', label: 'Projets de groupe', icon: Users, group: 'Révisions & Projets' },
  { id: 'presentations', label: 'Exposés', icon: Presentation, group: 'Révisions & Projets' },

  // Documents & Mémoire
  { id: 'documents', label: 'Bibliothèque documents', icon: FolderOpen, group: 'Documents & Mémoire' },
  { id: 'viewer', label: 'Visionneuse', icon: FileSearch, group: 'Documents & Mémoire' },
  { id: 'statistics', label: 'Statistiques & Rapports', icon: BarChart3, group: 'Documents & Mémoire' },
  { id: 'journal', label: 'Journal universitaire', icon: ScrollText, group: 'Documents & Mémoire' },
  { id: 'vault', label: 'Favoris, Corbeille & Audit', icon: History, group: 'Documents & Mémoire' },

  // Système & IA
  { id: 'ai', label: 'Assistant LK AI', icon: Bot, group: 'Système & Outils' },
  { id: 'backup', label: 'Sauvegarde & Sync Cloud', icon: HardDriveDownload, group: 'Système & Outils' },
  { id: 'security', label: 'Centre de sécurité', icon: ShieldCheck, group: 'Système & Outils' },
  { id: 'settings', label: 'Paramètres & APK', icon: Settings, group: 'Système & Outils' },
];

// Keep Video imported cleanly if needed or remove unused
export const _unusedIconCheck = Video;
