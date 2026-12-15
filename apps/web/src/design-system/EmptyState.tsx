import type { ReactNode } from 'react';
import { cn } from '@/lib/a11y';
import { Button } from './Button';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'default' | 'error';
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  tone = 'default',
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border border-border-subtle bg-bg-surface p-6 text-center',
        tone === 'error' && 'border-red-500/40 bg-red-950/20',
        className,
      )}
    >
      <div
        className={cn(
          'mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-bg-elevated text-text-secondary',
          tone === 'error' && 'bg-red-500/15 text-red-300',
        )}
      >
        {icon}
      </div>
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-text-muted">{description}</p>
      {actionLabel && onAction && (
        <Button variant={tone === 'error' ? 'danger' : 'primary'} className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
