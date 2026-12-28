import {
  Activity, BadgeCheck, Banknote, CalendarCheck, Crown, Flag, KeyRound, LayoutDashboard, MessageSquareText, Scale, Server, Users, type LucideIcon,
} from 'lucide-react';

export type Section = 'overview' | 'revenue' | 'users' | 'behaviour' | 'visits' | 'plans' | 'licences' | 'reported' | 'conduct' | 'feedback' | 'admins' | 'system';
export type WorkSection = 'plans' | 'licences' | 'reported' | 'conduct' | 'feedback';

export const ABOUT: Record<Section, { label: string; sub: string; icon: LucideIcon }> = {
  overview: { label: 'Overview', sub: 'What needs you, and how the app is doing.', icon: LayoutDashboard },
  revenue: { label: 'Revenue', sub: 'Plan payments you confirmed, visit fees, and what the AI costs.', icon: Banknote },
  users: { label: 'Users', sub: 'Every account. What people log and write is private and not shown here.', icon: Users },
  behaviour: { label: 'Behaviour', sub: 'Who comes back, what they use, and where they stop.', icon: Activity },
  visits: { label: 'Visits and safety', sub: 'Bookings, how quickly doctors answer, and SOS alerts.', icon: CalendarCheck },
  plans: { label: 'Plans', sub: 'Turn a plan on after the payment has reached you.', icon: Crown },
  licences: { label: 'Licences', sub: 'Check each licence number with the medical council before verifying.', icon: BadgeCheck },
  reported: { label: 'Reported posts', sub: 'Posts and replies that members reported on the community board.', icon: Flag },
  conduct: { label: 'Conduct', sub: 'What patients and doctors privately say about each other. The person rated never sees it.', icon: Scale },
  feedback: { label: 'Feedback', sub: 'What users say about the app, sent from their profile.', icon: MessageSquareText },
  admins: { label: 'Admins', sub: 'Only an admin can add another. Nobody can sign up as one.', icon: KeyRound },
  system: { label: 'System', sub: 'What is switched on, the AI budget, and what admins decided.', icon: Server },
};

export const GROUPS: { label: string | null; items: Section[] }[] = [
  { label: null, items: ['overview'] },
  { label: 'Business', items: ['revenue', 'users', 'behaviour', 'visits'] },
  { label: 'To do', items: ['plans', 'licences', 'reported', 'conduct', 'feedback'] },
  { label: null, items: ['admins', 'system'] },
];
export const isSection = (s: string | null): s is Section => s !== null && s in ABOUT;
