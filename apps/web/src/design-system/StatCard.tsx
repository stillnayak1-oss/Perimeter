import type { ReactNode } from 'react';
import { cn } from '@/lib/a11y';
import { Skeleton } from './Skeleton';

export interface StatCardProps {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  icon?: ReactNode;
  loading?: boolean;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

export function StatCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  icon,
  loading = false,
  selected = false,
  onClick,
  className,
}: StatCardProps) {
  if (loading) {
    return (
      <div className={cn('rounded-lg border border-border-subtle bg-bg-surface p-4', className)}>
        <Skeleton className="h-3 w-20" />
        <Skeleton className="mt-3 h-7 w-24" />
      </div>
    );
  }

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex flex-col rounded-lg border border-border-subtle bg-bg-surface p-4 text-left shadow-card transition-all duration-micro',
        onClick && 'hover:border-border-strong hover:bg-bg-elevated active:scale-[0.99] min-h-[44px]',
        selected && 'border-territory-player ring-1 ring-territory-player',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
        <span>{label}</span>
        {icon && <span className="text-text-secondary">{icon}</span>}
      </div>
      <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-text-primary">
        {value}
      </div>
      {delta && (
        <div
          className={cn(
            'mt-1 text-xs font-medium',
            deltaTone === 'positive' && 'text-territory-player',
            deltaTone === 'negative' && 'text-territory-attack',
            deltaTone === 'neutral' && 'text-text-muted',
          )}
        >
          {delta}
        </div>
      )}
    </Tag>
  );
}
