import type { ReactNode } from 'react';
import { cn } from '@/lib/a11y';

export type BadgeTone =
  | 'neutral'
  | 'player'
  | 'opponent'
  | 'attack'
  | 'capturing'
  | 'captured'
  | 'protected';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-slate-800/90 text-text-secondary border-border-subtle',
  player: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  opponent: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  attack: 'bg-red-500/15 text-red-300 border-red-500/40',
  capturing: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  captured: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  protected: 'bg-blue-500/15 text-blue-300 border-blue-500/40',
};

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', icon, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium leading-none',
        toneClasses[tone],
        className,
      )}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}
