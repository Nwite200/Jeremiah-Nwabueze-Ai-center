import {
  Bell,
  Briefcase,
  Calendar,
  FileText,
  FolderGit2,
  GraduationCap,
  LayoutDashboard,
  Mail,
  MonitorPlay,
  PenTool,
  Plug,
  Share2,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
  Video,
} from 'lucide-react';
import type { NavItem } from '@/lib/navigation';

export function NavIcon({ name, size = 16 }: { name: NavItem['icon']; size?: number }) {
  const sw = 1.4;
  switch (name) {
    case 'layout':
      return <LayoutDashboard size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'terminal':
      return <Terminal size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'folder':
      return <FolderGit2 size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'share':
      return <Share2 size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'pen':
      return <PenTool size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'calendar':
      return <Calendar size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'video':
      return <Video size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'graduation':
      return <GraduationCap size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'users':
      return <Users size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'monitor':
      return <MonitorPlay size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'briefcase':
      return <Briefcase size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'mail':
      return <Mail size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'bell':
      return <Bell size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'filetext':
      return <FileText size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'plug':
      return <Plug size={size} strokeWidth={sw} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck size={size} strokeWidth={sw} aria-hidden="true" />;
  }
}
