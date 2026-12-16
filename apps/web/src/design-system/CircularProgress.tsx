import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { cn } from '@/lib/a11y';
import type { ProgressTone } from './ProgressBar';

const toneStroke: Record<ProgressTone, string> = {
  player: 'stroke-territory-player',
  captured: 'stroke-territory-captured',
  capture: 'stroke-territory-capture',
  attack: 'stroke-territory-attack',
  protected: 'stroke-territory-protected',
};

export interface CircularProgressProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  tone?: ProgressTone;
  label?: string;
  children?: ReactNode;
  className?: string;
}

export function CircularProgress({
  value,
  max = 100,
  size = 88,
  strokeWidth = 7,
  tone = 'player',
  label,
  children,
  className,
}: CircularProgressProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Circular progress'}
      style={{ width: size, height: size }}
      className={cn('relative inline-flex items-center justify-center', className)}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-bg-elevated"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className={toneStroke[tone]}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children ?? (
          <span className="font-mono text-sm font-bold tabular-nums text-text-primary">
            {Math.round(pct)}%
          </span>
        )}
      </div>
    </div>
  );
}
