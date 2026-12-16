import {
  Activity,
  Award,
  Bell,
  Home,
  Map,
  Plus,
  Settings,
  Shield,
  Trophy,
  User,
  Users,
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
  { to: '/territories', label: 'Territories', icon: Shield },
  { to: '/activities', label: 'Activities', icon: Activity },
  { to: '/players', label: 'Players', icon: Users },
  { to: '/achievements', label: 'Achievements', icon: Award },
  { to: '/notifications', label: 'Alerts', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];
