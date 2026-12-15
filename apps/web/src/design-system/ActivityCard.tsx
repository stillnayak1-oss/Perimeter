import type { ActivityDto, UnitsSystem } from '@perimeter/shared';
import { Footprints, Bike, PersonStanding, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/a11y';
import { formatArea, formatDistance, formatDuration, formatPace } from '@/lib/formatters';
import { Badge } from './Badge';

export interface ActivityCardProps {
  activity: ActivityDto;
  units?: UnitsSystem;
  selected?: boolean;
  onSelect?: (activity: ActivityDto) => void;
  className?: string;
}

const typeIcon = {
  run: Footprints,
  walk: PersonStanding,
  ride: Bike,
};

export function ActivityCard({
  activity,
  units = 'metric',
  selected = false,
  onSelect,
  className,
}: ActivityCardProps) {
  const Icon = typeIcon[activity.type];
  const isFlagged = activity.status === 'flagged';

  return (
    <button
      type="button"
      onClick={() => onSelect?.(activity)}
      className={cn(
        'w-full rounded-lg border border-border-subtle bg-bg-surface p-4 text-left shadow-card transition-all duration-micro',
        'hover:border-border-strong hover:bg-bg-elevated active:scale-[0.99] min-h-[44px]',
        selected && 'border-territory-player ring-1 ring-territory-player',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-bg-elevated text-territory-player">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold capitalize text-text-primary">
                {activity.type}
              </span>
              {isFlagged ? (
                <Badge tone="capturing" icon={<ShieldAlert className="h-3 w-3" />}>
                  Activity under review
                </Badge>
              ) : (
                <Badge tone="player" icon={<CheckCircle2 className="h-3 w-3" />}>
                  {activity.isSynced ? 'Synced' : 'Pending Sync'}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-text-muted">
              {new Date(activity.startedAt).toLocaleString()}
            </p>
          </div>
        </div>
        {activity.territoryDeltaM2 ? (
          <Badge tone="player">+{formatArea(activity.territoryDeltaM2, units)}</Badge>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border-subtle pt-3 text-xs">
        <div>
          <span className="text-text-muted">Distance</span>
          <div className="font-mono text-sm font-semibold text-text-primary">
            {formatDistance(activity.distanceM, units)}
          </div>
        </div>
        <div>
          <span className="text-text-muted">Duration</span>
          <div className="font-mono text-sm font-semibold text-text-primary">
            {formatDuration(activity.durationS)}
          </div>
        </div>
        <div>
          <span className="text-text-muted">Pace</span>
          <div className="font-mono text-sm font-semibold text-text-primary">
            {formatPace(activity.avgPaceSecPerKm, units)}
          </div>
        </div>
      </div>
    </button>
  );
}
