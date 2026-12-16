import type { CaptureState, UnitsSystem } from '@perimeter/shared';
import { CheckCircle2, Lock, Swords, XCircle } from 'lucide-react';
import { cn } from '@/lib/a11y';
import { formatArea } from '@/lib/formatters';
import { Badge, type BadgeTone } from './Badge';
import { ProgressBar, type ProgressTone } from './ProgressBar';

export interface CaptureProgressProps {
  territoryName: string;
  state: CaptureState;
  progressPct: number;
  capturedAreaM2: number;
  targetAreaM2: number;
  units?: UnitsSystem;
  compact?: boolean;
  className?: string;
}

const STATE_CONFIG: Record<
  CaptureState,
  { label: string; badgeTone: BadgeTone; barTone: ProgressTone; helper: string }
> = {
  locked: {
    label: 'LOCKED',
    badgeTone: 'protected',
    barTone: 'protected',
    helper: 'Protected by capture shield.',
  },
  available: {
    label: 'AVAILABLE',
    badgeTone: 'capturing',
    barTone: 'capture',
    helper: 'Enter territory to begin capture.',
  },
  in_progress: {
    label: 'IN PROGRESS',
    badgeTone: 'capturing',
    barTone: 'capture',
    helper: 'Keep moving to capture territory.',
  },
  nearly_complete: {
    label: 'NEARLY COMPLETE',
    badgeTone: 'attack',
    barTone: 'attack',
    helper: 'Close your loop to lock in capture.',
  },
  captured: {
    label: 'CAPTURED',
    badgeTone: 'captured',
    barTone: 'captured',
    helper: 'Territory ownership transferred.',
  },
  failed: {
    label: 'FAILED',
    badgeTone: 'neutral',
    barTone: 'attack',
    helper: 'Defender retained territory.',
  },
  expired: {
    label: 'EXPIRED',
    badgeTone: 'neutral',
    barTone: 'neutral' as ProgressTone,
    helper: 'Capture window timed out.',
  },
};

export function CaptureProgress({
  territoryName,
  state,
  progressPct,
  capturedAreaM2,
  targetAreaM2,
  units = 'metric',
  compact = false,
  className,
}: CaptureProgressProps) {
  const cfg = STATE_CONFIG[state];
  const barTone = state === 'expired' ? 'protected' : cfg.barTone;

  return (
    <div
      className={cn(
        'rounded-xl border bg-bg-surface p-4 shadow-card transition-colors',
        state === 'nearly_complete'
          ? 'border-territory-attack/60'
          : state === 'captured'
            ? 'border-territory-captured/60'
            : state === 'in_progress'
              ? 'border-territory-capture/60'
              : 'border-border-strong',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-label">Territory Contest</p>
          <h3 className="mt-0.5 truncate text-base font-bold text-text-primary">{territoryName}</h3>
        </div>
        <Badge
          tone={cfg.badgeTone}
          icon={
            state === 'locked' ? (
              <Lock className="h-3 w-3" />
            ) : state === 'captured' ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : state === 'failed' || state === 'expired' ? (
              <XCircle className="h-3 w-3" />
            ) : (
              <Swords className="h-3 w-3" />
            )
          }
        >
          {cfg.label}
        </Badge>
      </div>

      <div className="mt-4">
        <ProgressBar
          value={progressPct}
          max={100}
          tone={barTone}
          size={compact ? 'md' : 'lg'}
          label="Capture Progress"
          valueLabel={`${Math.round(progressPct)}%`}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span className="font-mono font-semibold tabular-nums text-text-primary">
          {formatArea(capturedAreaM2, units)} / {formatArea(targetAreaM2, units)}
        </span>
        <span className="text-text-muted">{cfg.helper}</span>
      </div>
    </div>
  );
}
