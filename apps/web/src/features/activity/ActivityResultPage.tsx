import type { ActivityDto } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Map, ShieldAlert, Sparkles, Swords } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, StatCard } from '@/design-system';
import { formatArea, formatDistance, formatDuration, formatPace } from '@/lib/formatters';
import { MOCK_ACTIVITIES } from '@/mocks/mockWorld';
import { useActivityStore } from './activityStore';

export function ActivityResultPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const resetMachine = useActivityStore((s) => s.dispatch);

  const stateActivity = (location.state as { activity?: ActivityDto } | null)?.activity;

  const activityQuery = useQuery({
    queryKey: queryKeys.activity(id ?? 'unknown'),
    enabled: Boolean(id) && !stateActivity,
    queryFn: async () => {
      if (USE_MOCKS) {
        return MOCK_ACTIVITIES.find((a) => a.id === id) ?? MOCK_ACTIVITIES[0]!;
      }
      return apiClient.getActivity(id!);
    },
  });

  const activity = stateActivity ?? activityQuery.data;

  if (!activity && activityQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (!activity) {
    return (
      <div className="p-4">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6" />}
          title="Activity not found"
          description="This session may have been discarded or set to private."
          actionLabel="Back to Home"
          onAction={() => navigate('/home')}
        />
      </div>
    );
  }

  const isFlagged = activity.status === 'flagged';

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <div className="rounded-xl border border-border-strong bg-bg-surface p-6 text-center shadow-floating">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-territory-player">
          {isFlagged ? (
            <ShieldAlert className="h-7 w-7 text-territory-capture" />
          ) : (
            <CheckCircle2 className="h-7 w-7" />
          )}
        </div>
        <h1 className="mt-4 text-2xl font-bold capitalize">
          {isFlagged ? 'Activity under review' : `${activity.type} Complete`}
        </h1>
        <p className="mt-1 text-sm text-text-muted">
          {isFlagged
            ? 'Your track has been saved while automated verification finishes.'
            : activity.isSynced
              ? 'Server verified in PostGIS and synced.'
              : 'Saved offline — queued for automatic server sync.'}
        </p>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {activity.territoryDeltaM2 ? (
            <Badge tone="player" icon={<Sparkles className="h-3.5 w-3.5" />}>
              +{formatArea(activity.territoryDeltaM2)} Territory
            </Badge>
          ) : null}
          {activity.xpEarned ? <Badge tone="captured">+{activity.xpEarned} XP</Badge> : null}
          {activity.captureResult?.state === 'captured' && (
            <Badge tone="captured" icon={<Swords className="h-3.5 w-3.5" />}>
              Sector Captured
            </Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Distance" value={formatDistance(activity.distanceM)} />
        <StatCard label="Duration" value={formatDuration(activity.durationS)} />
        <StatCard label="Pace" value={formatPace(activity.avgPaceSecPerKm)} />
      </div>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          className="flex-1"
          leftIcon={<Map className="h-4 w-4" />}
          onClick={() => {
            resetMachine({ type: 'RESET' });
            navigate('/map');
          }}
        >
          View on Map
        </Button>
        <Button
          variant="secondary"
          className="flex-1"
          onClick={() => {
            resetMachine({ type: 'RESET' });
            navigate('/home');
          }}
        >
          Done
        </Button>
      </div>
    </div>
  );
}
