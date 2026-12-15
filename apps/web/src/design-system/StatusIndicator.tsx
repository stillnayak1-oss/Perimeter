import { Wifi, WifiOff, RefreshCw, AlertTriangle, Radio } from 'lucide-react';
import { cn } from '@/lib/a11y';

export type StatusKind =
  | 'gps_good'
  | 'gps_weak'
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'realtime_live'
  | 'error';

const statusConfig: Record<
  StatusKind,
  { label: string; toneClass: string; Icon: typeof Radio }
> = {
  gps_good: { label: 'GPS Locked', toneClass: 'text-emerald-300 bg-emerald-500/15', Icon: Radio },
  gps_weak: { label: 'GPS Weak', toneClass: 'text-amber-300 bg-amber-500/15', Icon: AlertTriangle },
  offline: { label: 'Offline', toneClass: 'text-slate-300 bg-slate-700/60', Icon: WifiOff },
  syncing: { label: 'Syncing', toneClass: 'text-cyan-300 bg-cyan-500/15', Icon: RefreshCw },
  synced: { label: 'Synced', toneClass: 'text-emerald-300 bg-emerald-500/15', Icon: Wifi },
  realtime_live: { label: 'Live', toneClass: 'text-emerald-300 bg-emerald-500/15', Icon: Radio },
  error: { label: 'Attention', toneClass: 'text-red-300 bg-red-500/15', Icon: AlertTriangle },
};

export interface StatusIndicatorProps {
  status: StatusKind;
  label?: string;
  pulse?: boolean;
  className?: string;
}

export function StatusIndicator({ status, label, pulse, className }: StatusIndicatorProps) {
  const cfg = statusConfig[status];
  const Icon = cfg.Icon;

  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        cfg.toneClass,
        className,
      )}
    >
      <Icon
        className={cn(
          'h-3.5 w-3.5',
          status === 'syncing' && 'animate-spin',
          pulse && 'animate-pulse',
        )}
        aria-hidden="true"
      />
      <span>{label ?? cfg.label}</span>
    </span>
  );
}
