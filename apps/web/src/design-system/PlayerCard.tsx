import type { ReactNode } from 'react';
import type { PublicUserSummary, UnitsSystem } from '@perimeter/shared';
import { Flame, Swords } from 'lucide-react';
import { cn } from '@/lib/a11y';
import { formatArea } from '@/lib/formatters';
import { Avatar } from './Avatar';
import { Badge } from './Badge';

export interface PlayerCardProps {
  player: PublicUserSummary;
  territoryAreaM2?: number;
  units?: UnitsSystem;
  isActive?: boolean;
  selected?: boolean;
  onSelect?: (player: PublicUserSummary) => void;
  action?: ReactNode;
  className?: string;
}

export function PlayerCard({
  player,
  territoryAreaM2,
  units = 'metric',
  isActive,
  selected = false,
  onSelect,
  action,
  className,
}: PlayerCardProps) {
  const cardBody = (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <Avatar src={player.avatarUrl} name={player.displayName} size="md" online={isActive} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-text-primary">
              {player.displayName}
            </span>
            <Badge tone="neutral">Lv {player.level}</Badge>
          </div>
          <div className="mt-0.5 flex items-center gap-3 text-xs text-text-muted">
            <span>@{player.username}</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Flame className="h-3 w-3" aria-hidden="true" />
              {player.streakDays}d
            </span>
          </div>
        </div>
      </div>

      {territoryAreaM2 !== undefined && (
        <div className="shrink-0 text-right">
          <div className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-territory-opponent">
            <Swords className="h-3.5 w-3.5" aria-hidden="true" />
            {formatArea(territoryAreaM2, units)}
          </div>
        </div>
      )}
    </>
  );

  if (action) {
    return (
      <div
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-surface pr-2.5 transition-all duration-micro',
          'hover:border-border-strong hover:bg-bg-elevated',
          selected && 'border-territory-player ring-1 ring-territory-player',
          className,
        )}
      >
        <button
          type="button"
          onClick={() => onSelect?.(player)}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 p-3.5 text-left min-h-[44px]"
        >
          {cardBody}
        </button>
        <div className="shrink-0">{action}</div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect?.(player)}
      className={cn(
        'flex w-full items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface p-3.5 text-left transition-all duration-micro',
        'hover:border-border-strong hover:bg-bg-elevated active:scale-[0.99] min-h-[44px]',
        selected && 'border-territory-player ring-1 ring-territory-player',
        className,
      )}
    >
      {cardBody}
    </button>
  );
}
