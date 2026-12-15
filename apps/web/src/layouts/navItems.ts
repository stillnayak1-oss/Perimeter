import {
  Home,
  Map,
  Plus,
  Trophy,
  User,
  Shield,
  Award,
  Bell,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  isPrimaryAction?: boolean;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/map', label: 'Map', icon: Map },
  { to: '/activity/start', label: 'Start', icon: Plus, isPrimaryAction: true },
  { to: '/leaderboard', label: 'Ranks', icon: Trophy },
  { to: '/profile', label: 'Profile', icon: User },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  { to: '/territories', label: 'My Territories', icon: Shield },
  { to: '/achievements', label: 'Achievements', icon: Award },
  { to: '/notifications', label: 'Alerts', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];
