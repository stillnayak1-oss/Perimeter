import type { LeaderboardCategory, LeaderboardEntryDto, UnitsSystem } from '@perimeter/shared';
import { cn } from '@/lib/a11y';
import { formatArea, formatDistance } from '@/lib/formatters';
import { Avatar } from './Avatar';

export interface LeaderboardRowProps {
  entry: LeaderboardEntryDto;
  category: LeaderboardCategory;
  units?: UnitsSystem;
  onSelect?: (entry: LeaderboardEntryDto) => void;
}

export function LeaderboardRow({
  entry,
  category,
  units = 'metric',
  onSelect,
}: LeaderboardRowProps) {
  const formattedValue =
    category === 'territory'
      ? formatArea(entry.value, units)
      : category === 'distance'
        ? formatDistance(entry.value, units)
        : String(Math.round(entry.value));

  return (
    <button
      type="button"
      onClick={() => onSelect?.(entry)}
      className={cn(
        'flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left transition-all duration-micro min-h-[44px]',
        entry.isViewer
          ? 'border-territory-player bg-emerald-500/10'
          : 'border-border-subtle bg-bg-surface hover:border-border-strong hover:bg-bg-elevated',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold',
            entry.rank === 1 && 'bg-amber-400 text-slate-950',
            entry.rank === 2 && 'bg-slate-300 text-slate-950',
            entry.rank === 3 && 'bg-amber-700 text-white',
            entry.rank > 3 && 'bg-bg-elevated text-text-secondary',
          )}
        >
          {entry.rank}
        </span>
        <Avatar src={entry.avatarUrl} name={entry.displayName} size="sm" />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-text-primary">
            {entry.displayName} {entry.isViewer && <span className="text-territory-player">(You)</span>}
          </div>
          <div className="text-xs text-text-muted">
            @{entry.username} · Lv {entry.level}
          </div>
        </div>
      </div>

      <span className="shrink-0 font-mono text-sm font-semibold text-text-primary">
        {formattedValue}
      </span>
    </button>
  );
}
