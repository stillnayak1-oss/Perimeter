import type { ActivityDto } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Map, ShieldAlert, Sparkles, Swords } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  StatCard,
  TerritoryMiniMap,
} from '@/design-system';
import { formatArea, formatDistance, formatDuration, formatPace } from '@/lib/formatters';
import { MOCK_ACTIVITIES, MOCK_SETTINGS, MOCK_TERRITORY_FEATURES } from '@/mocks/mockWorld';
import { useActivityStore } from './activityStore';

export function ActivityResultPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const resetMachine = useActivityStore((s) => s.dispatch);

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });
  const units = settingsQuery.data?.units ?? 'metric';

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
  const beforeGeom =
    activity.beforeGeometry ?? (USE_MOCKS ? MOCK_TERRITORY_FEATURES[0]?.geometry : null);
  const afterGeom =
    activity.afterGeometry ?? (USE_MOCKS ? MOCK_TERRITORY_FEATURES[2]?.geometry : null);
  const expansionPct = activity.territoryExpansionPct ?? (USE_MOCKS ? 18 : null);

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <div className="rounded-2xl border border-border-strong bg-bg-surface p-6 text-center shadow-floating">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-territory-player">
          {isFlagged ? (
            <ShieldAlert className="h-7 w-7 text-territory-capture" />
          ) : (
            <CheckCircle2 className="h-7 w-7" />
          )}
        </div>
        <p className="mt-3 font-mono text-xs font-bold uppercase tracking-widest text-territory-player">
          ACTIVITY COMPLETE · {activity.type.toUpperCase()}
        </p>
        <h1 className="mt-1 text-2xl font-bold">
          {isFlagged ? 'Activity under review' : `${formatDistance(activity.distanceM, units)} Logged`}
        </h1>
        <p className="mt-1 text-xs text-text-muted">
          {isFlagged
            ? 'Your track has been saved while verification completes.'
            : activity.isSynced
              ? 'Territory boundaries updated and synced.'
              : 'Saved locally — queued for automatic sync.'}
        </p>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {activity.territoryDeltaM2 ? (
            <Badge tone="player" icon={<Sparkles className="h-3.5 w-3.5" />}>
              Territory gained +{formatArea(activity.territoryDeltaM2, units)}
            </Badge>
          ) : null}
          {expansionPct !== null && expansionPct > 0 && (
            <Badge tone="captured">Territory expanded +{expansionPct}%</Badge>
          )}
          {activity.xpEarned ? <Badge tone="neutral">+{activity.xpEarned} XP</Badge> : null}
          {activity.captureResult?.state === 'captured' && (
            <Badge tone="captured" icon={<Swords className="h-3.5 w-3.5" />}>
              Sector Captured
            </Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Distance" value={formatDistance(activity.distanceM, units)} />
        <StatCard label="Duration" value={formatDuration(activity.durationS)} />
        <StatCard label="Pace" value={formatPace(activity.avgPaceSecPerKm, units)} />
      </div>

      {/* Before -> After Territory Preview (§20) */}
      {(beforeGeom || afterGeom || activity.routeGeoJson) && (
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-card">
          <p className="text-label">Territory Expansion · Before → After</p>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div>
              <p className="mb-1.5 text-xs text-text-muted">Before</p>
              <TerritoryMiniMap geometry={beforeGeom} ownershipClass="own" className="h-28 w-full" />
            </div>
            <ArrowRight className="h-5 w-5 text-territory-player" aria-hidden="true" />
            <div>
              <p className="mb-1.5 text-xs font-medium text-territory-player">
                {expansionPct ? `After (+${expansionPct}%)` : 'After'}
              </p>
              <TerritoryMiniMap
                geometry={afterGeom}
                route={activity.routeGeoJson}
                ownershipClass="captured"
                className="h-28 w-full border-territory-player/40"
              />
            </div>
          </div>
        </div>
      )}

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
          View Territory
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
