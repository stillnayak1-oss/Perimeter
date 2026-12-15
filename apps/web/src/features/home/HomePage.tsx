import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Map,
  Plus,
  Shield,
  Swords,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  ActivityCard,
  Badge,
  Button,
  EmptyState,
  Skeleton,
  StatCard,
} from '@/design-system';
import { formatArea, formatDistance, formatDuration } from '@/lib/formatters';
import { MOCK_HOME_SUMMARY, MOCK_SETTINGS } from '@/mocks/mockWorld';
import { useRealtime } from '@/realtime/useRealtime';

export function HomePage() {
  const navigate = useNavigate();
  const realtime = useRealtime();

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });

  const homeQuery = useQuery({
    queryKey: queryKeys.home,
    queryFn: async () => (USE_MOCKS ? MOCK_HOME_SUMMARY : apiClient.getHome()),
  });

  const units = settingsQuery.data?.units ?? 'metric';

  if (homeQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-28 w-full" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (homeQuery.isError && !USE_MOCKS) {
    return (
      <div className="p-4">
        <EmptyState
          tone="error"
          icon={<AlertTriangle className="h-6 w-6" />}
          title="Unable to load command feed"
          description="Check your connection or retry syncing with the Perimeter server."
          actionLabel="Retry"
          onAction={() => void homeQuery.refetch()}
        />
      </div>
    );
  }

  const home = homeQuery.data ?? MOCK_HOME_SUMMARY;
  const underAttack = realtime.underAttackAlert ?? home.nearbySummary.underAttackAlert;

  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-bg-surface p-5 shadow-card">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-territory-player">
            COMMAND OVERVIEW · @{home.user.username}
          </p>
          <h1 className="mt-1 text-2xl font-bold">
            {formatArea(home.territorySummary.totalAreaM2, units)} Controlled
          </h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="player">Level {home.user.level}</Badge>
            <Badge tone="neutral">{home.user.streakDays}d Streak</Badge>
            {home.territorySummary.rankGlobal && (
              <Badge tone="captured">Global #{home.territorySummary.rankGlobal}</Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            leftIcon={<Map className="h-4 w-4" />}
            onClick={() => navigate('/map')}
          >
            Open Map
          </Button>
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/activity/start')}
          >
            Start Activity
          </Button>
        </div>
      </div>

      {underAttack && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-territory-attack/60 bg-red-950/30 p-4"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-territory-attack" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-red-200">
                Perimeter Alert: { 'territoryName' in underAttack ? underAttack.territoryName : underAttack.name } is under attack!
              </p>
              <p className="text-xs text-red-300/80">
                Inspect your border on the tactical map or start a defense run.
              </p>
            </div>
          </div>
          <Link to="/map">
            <Button variant="danger" size="sm">
              Inspect Map
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Territories"
          value={String(home.territorySummary.territoryCount)}
          delta={`${home.territorySummary.protectedCount} shielded`}
          icon={<Shield className="h-4 w-4" />}
          onClick={() => navigate('/territories')}
        />
        <StatCard
          label="Weekly Captures"
          value={String(home.weeklyStats.capturesCount)}
          delta={`${home.nearbySummary.availableCapturesCount} available nearby`}
          deltaTone="positive"
          icon={<Swords className="h-4 w-4" />}
          onClick={() => navigate('/capture')}
        />
        <StatCard
          label="Today Distance"
          value={formatDistance(home.todayStats.distanceM, units)}
          delta={formatDuration(home.todayStats.durationS)}
        />
        <StatCard
          label="Nearby Players"
          value={String(home.nearbySummary.nearbyPlayersCount)}
          delta="Live coarsened grid"
          icon={<Users className="h-4 w-4" />}
          onClick={() => navigate('/map')}
        />
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent Activities</h2>
          <Link
            to="/territories"
            className="inline-flex items-center gap-1 text-xs font-medium text-territory-player hover:underline"
          >
            <span>My Territories</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {home.recentActivities.length === 0 ? (
          <EmptyState
            icon={<Plus className="h-6 w-6" />}
            title="No activities recorded yet"
            description="Start your first outdoor loop to claim territory."
            actionLabel="Start Activity"
            onAction={() => navigate('/activity/start')}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {home.recentActivities.map((act) => (
              <ActivityCard
                key={act.id}
                activity={act}
                units={units}
                onSelect={() => navigate(`/activity/result/${act.id}`, { state: { activity: act } })}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
