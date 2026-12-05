export interface NavItem {
  id: string;
  label: string;
  href: string;
  group: 'command' | 'engineering' | 'brand' | 'meetings' | 'academy' | 'operations';
  icon:
    | 'layout'
    | 'sparkles'
    | 'terminal'
    | 'folder'
    | 'share'
    | 'pen'
    | 'calendar'
    | 'video'
    | 'graduation'
    | 'users'
    | 'monitor'
    | 'briefcase'
    | 'mail'
    | 'bell'
    | 'filetext'
    | 'plug'
    | 'shield';
  phase: number;
}

export const PRIMARY_NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', href: '/', group: 'command', icon: 'layout', phase: 1 },
  { id: 'assistant', label: 'AI Assistant', href: '/assistant', group: 'command', icon: 'sparkles', phase: 2 },
  { id: 'work-agent', label: 'Work Agent', href: '/work-agent', group: 'engineering', icon: 'terminal', phase: 3 },
  { id: 'projects', label: 'My Projects', href: '/projects', group: 'engineering', icon: 'folder', phase: 3 },
  { id: 'social', label: 'Social Media', href: '/social', group: 'brand', icon: 'share', phase: 6 },
  { id: 'content-studio', label: 'Content Studio', href: '/content-studio', group: 'brand', icon: 'pen', phase: 5 },
  { id: 'video-studio', label: 'Video Studio', href: '/video-studio', group: 'brand', icon: 'video', phase: 5 },
  { id: 'calendar', label: 'Publishing Calendar', href: '/calendar', group: 'brand', icon: 'calendar', phase: 5 },
  { id: 'meetings', label: 'Meetings', href: '/meetings', group: 'meetings', icon: 'video', phase: 8 },
  { id: 'academy', label: 'AI Academy', href: '/academy', group: 'academy', icon: 'graduation', phase: 10 },
  { id: 'students', label: 'Mentorship Students', href: '/students', group: 'academy', icon: 'users', phase: 10 },
  { id: 'classroom', label: 'Virtual Classroom', href: '/classroom', group: 'academy', icon: 'monitor', phase: 12 },
  { id: 'engagements', label: 'Engagements', href: '/engagements', group: 'operations', icon: 'briefcase', phase: 7 },
  { id: 'email', label: 'Email', href: '/email', group: 'operations', icon: 'mail', phase: 7 },
  { id: 'reminders', label: 'Reminders', href: '/reminders', group: 'operations', icon: 'bell', phase: 7 },
  { id: 'reports', label: 'Reports', href: '/reports', group: 'operations', icon: 'filetext', phase: 7 },
  { id: 'services', label: 'Connected Services', href: '/services', group: 'operations', icon: 'plug', phase: 1 },
  { id: 'settings', label: 'Security and Settings', href: '/settings', group: 'operations', icon: 'shield', phase: 1 },
];

export const NAV_GROUPS: Array<{ key: NavItem['group']; label: string }> = [
  { key: 'command', label: 'Command' },
  { key: 'engineering', label: 'Work & Engineering' },
  { key: 'brand', label: 'Personal Brand' },
  { key: 'meetings', label: 'Meetings & Representation' },
  { key: 'academy', label: 'Academy & Mentorship' },
  { key: 'operations', label: 'Operations & Governance' },
];
