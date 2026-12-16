import { motion } from 'framer-motion';
import { cn } from '@/lib/a11y';

export type ProgressTone = 'player' | 'captured' | 'capture' | 'attack' | 'protected';

const toneFill: Record<ProgressTone, string> = {
  player: 'bg-territory-player',
  captured: 'bg-territory-captured',
  capture: 'bg-territory-capture',
  attack: 'bg-territory-attack',
  protected: 'bg-territory-protected',
};

export interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: ProgressTone;
  label?: string;
  valueLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeHeight = {
  sm: 'h-1.5',
  md: 'h-2.5',
  lg: 'h-3.5',
};

export function ProgressBar({
  value,
  max = 100,
  tone = 'player',
  label,
  valueLabel,
  size = 'md',
  className,
}: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

  return (
    <div className={cn('w-full', className)}>
      {(label || valueLabel) && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          {label && <span className="font-medium text-text-secondary">{label}</span>}
          {valueLabel && (
            <span className="font-mono font-semibold tabular-nums text-text-primary">
              {valueLabel}
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? 'Progress'}
        className={cn('w-full overflow-hidden rounded-full bg-bg-elevated', sizeHeight[size])}
      >
        <motion.div
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className={cn('h-full rounded-full', toneFill[tone])}
        />
      </div>
    </div>
  );
}
