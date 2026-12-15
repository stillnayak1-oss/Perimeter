import type { AchievementDto } from '@perimeter/shared';
import { Award, Lock } from 'lucide-react';
import { cn } from '@/lib/a11y';
import { Badge } from './Badge';

export interface AchievementCardProps {
  achievement: AchievementDto;
  className?: string;
}

export function AchievementCard({ achievement, className }: AchievementCardProps) {
  const unlocked = Boolean(achievement.unlockedAt);
  const pct =
    achievement.target > 0
      ? Math.min(100, Math.round((achievement.progress / achievement.target) * 100))
      : unlocked
        ? 100
        : 0;

  return (
    <div
      className={cn(
        'rounded-lg border p-4 transition-all duration-micro',
        unlocked
          ? 'border-territory-player/50 bg-bg-surface shadow-card'
          : 'border-border-subtle bg-bg-surface/70 opacity-85',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-md border',
              unlocked
                ? 'border-territory-player/40 bg-emerald-500/15 text-territory-player'
                : 'border-border-subtle bg-bg-elevated text-text-muted',
            )}
          >
            {unlocked ? <Award className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <h4 className="text-sm font-semibold text-text-primary">{achievement.title}</h4>
            <p className="mt-0.5 text-xs text-text-muted">{achievement.description}</p>
          </div>
        </div>
        <Badge tone={unlocked ? 'player' : 'neutral'}>+{achievement.xpReward} XP</Badge>
      </div>

      <div className="mt-3">
        <div className="mb-1 flex justify-between text-xs text-text-muted">
          <span>{unlocked ? 'Unlocked' : 'Progress'}</span>
          <span className="font-mono">{pct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-bg-elevated">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-sheet',
              unlocked ? 'bg-territory-player' : 'bg-territory-captured',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
