import type { ReactNode } from 'react';
import { cn } from '@/lib/a11y';

export interface ActivityMetricProps {
  label: string;
  value: string;
  unit?: string;
  icon?: ReactNode;
  highlight?: boolean;
  size?: 'md' | 'lg';
  className?: string;
}

export function ActivityMetric({
  label,
  value,
  unit,
  icon,
  highlight = false,
  size = 'md',
  className,
}: ActivityMetricProps) {
  return (
    <div className={cn('flex flex-col', className)}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
        {icon && <span className="text-text-secondary">{icon}</span>}
        <span>{label}</span>
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span
          className={cn(
            'text-metric',
            size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-2xl',
            highlight ? 'text-territory-player' : 'text-text-primary',
          )}
        >
          {value}
        </span>
        {unit && <span className="text-xs font-medium text-text-muted">{unit}</span>}
      </div>
    </div>
  );
}
