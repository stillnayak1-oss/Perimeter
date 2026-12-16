import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Footprints,
  Map,
  Plus,
  Shield,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  ActivityCard,
  Avatar,
  Badge,
  Button,
  EmptyState,
  ProgressBar,
  Skeleton,
  StatCard,
  TerritoryMiniMap,
} from '@/design-system';
import { formatArea, formatDistance, formatDuration } from '@/lib/formatters';
import {
  MOCK_HOME_SUMMARY,
  MOCK_LIVE_ROUTE,
  MOCK_SETTINGS,
  MOCK_TERRITORY_FEATURES,
} from '@/mocks/mockWorld';
import { useRealtime } from '@/realtime/useRealtime';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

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

  const myTerritoriesQuery = useQuery({
    queryKey: queryKeys.myTerritories('all'),
    enabled: !USE_MOCKS,
    queryFn: () => apiClient.listMyTerritories(),
  });

  const units = settingsQuery.data?.units ?? 'metric';

  if (homeQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-36 w-full" />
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
  const primaryGeometry = USE_MOCKS
    ? MOCK_TERRITORY_FEATURES[0]?.geometry
    : myTerritoriesQuery.data?.[0]?.geometry ?? null;
  const latestActivity = home.recentActivities[0];
  const latestRoute = USE_MOCKS ? MOCK_LIVE_ROUTE : latestActivity?.routeGeoJson ?? null;
  const levelTargetXp = (home.user.level + 1) * 500;
  const currentLevelXp = home.user.xp % 500;

  return (
    <div className="space-y-6 p-2 sm:p-4">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/profile" title="Open profile">
            <span className="sr-only">Open profile</span>
            <Avatar src={home.user.avatarUrl} name={home.user.displayName} size="lg" online />
          </Link>
          <div>
            <p className="text-caption">@{home.user.username}</p>
            <h1 className="text-h1 text-text-primary">
              {getGreeting()}, {home.user.displayName.split(' ')[0]}
            </h1>
          </div>
        </div>

        <Button
          variant="primary"
          size="lg"
          leftIcon={<Plus className="h-5 w-5" />}
          onClick={() => navigate('/activity/start')}
          className="w-full sm:w-auto"
        >
          Start Activity
        </Button>
      </div>

      {/* Under Attack Tactical Alert */}
      {underAttack && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-territory-attack/60 bg-red-950/30 p-4"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-territory-attack" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-red-200">
                {'territoryName' in underAttack ? underAttack.territoryName : underAttack.name} is
                under attack
              </p>
              <p className="text-xs text-red-300/80">
                {home.nearbySummary.nearbyPlayersCount} players nearby ·{' '}
                {home.territorySummary.underAttackCount} territory contested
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

      {/* Main Dashboard Grid (Desktop: 2-column map-first layout) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Hero Territory Card + Mini-Map */}
        <div className="flex flex-col justify-between rounded-2xl border border-border-strong bg-bg-surface p-5 shadow-card lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-label text-territory-player">YOUR TERRITORY</p>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-metric text-4xl text-text-primary sm:text-5xl">
                  {formatArea(home.territorySummary.totalAreaM2, units)}
                </span>
                {USE_MOCKS ? (
                  <Badge tone="player">+4.2% this week</Badge>
                ) : home.weeklyStats.areaGainedM2 > 0 ? (
                  <Badge tone="player">
                    +{formatArea(home.weeklyStats.areaGainedM2, units)} this week
                  </Badge>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone="neutral">{home.territorySummary.territoryCount} Sectors</Badge>
                <Badge tone="protected">{home.territorySummary.protectedCount} Shielded</Badge>
                {home.territorySummary.rankGlobal && (
                  <Badge tone="captured">Global #{home.territorySummary.rankGlobal}</Badge>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate('/map')}
              aria-label="Live Map"
              className="group relative h-28 w-44 overflow-hidden rounded-xl border border-border-strong transition-colors hover:border-territory-player"
            >
              <TerritoryMiniMap
                geometry={primaryGeometry}
                route={latestRoute}
                ownershipClass="own"
                className="h-full w-full"
              />
              <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-bg-overlay px-2 py-0.5 text-[11px] font-medium text-text-primary">
                <Map className="h-3 w-3 text-territory-player" />
                Live Map
              </span>
            </button>
          </div>

          <div className="mt-5 border-t border-border-subtle pt-4">
            <ProgressBar
              value={currentLevelXp}
              max={500}
              tone="captured"
              size="sm"
              label={`Level ${home.user.level} · ${home.user.streakDays}d Streak`}
              valueLabel={`${home.user.xp.toLocaleString()} / ${levelTargetXp.toLocaleString()} XP`}
            />
          </div>
        </div>

        {/* Today's Movement + Nearby Activity */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-label">Today&apos;s Movement</p>
              <Badge tone="player" icon={<Footprints className="h-3 w-3" />}>
                {latestActivity?.type.toUpperCase() ?? 'RUN'}
              </Badge>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <div>
                <p className="text-caption">Distance</p>
                <p className="text-metric mt-0.5 text-xl">
                  {formatDistance(home.todayStats.distanceM, units)}
                </p>
              </div>
              <div>
                <p className="text-caption">Duration</p>
                <p className="text-metric mt-0.5 text-xl">
                  {formatDuration(home.todayStats.durationS)}
                </p>
              </div>
              <div>
                <p className="text-caption">XP Earned</p>
                <p className="text-metric mt-0.5 text-xl text-territory-captured">
                  +{home.todayStats.xpEarned}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-label">Nearby Activity</p>
              <Sparkles className="h-4 w-4 text-territory-capture" aria-hidden="true" />
            </div>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-text-secondary">
                  <Users className="h-4 w-4 text-territory-opponent" />
                  {home.nearbySummary.nearbyPlayersCount} players nearby
                </span>
                <Link to="/players" className="text-xs font-medium text-territory-player hover:underline">
                  View
                </Link>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-text-secondary">
                  <Swords className="h-4 w-4 text-territory-capture" />
                  {home.nearbySummary.availableCapturesCount} capture opportunity nearby
                </span>
                <Link to="/capture" className="text-xs font-medium text-territory-capture hover:underline">
                  Contest
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Weekly Statistics */}
      <section className="space-y-3">
        <p className="text-label">Weekly Statistics</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Distance"
            value={formatDistance(home.weeklyStats.distanceM, units)}
            delta={`${home.todayStats.activitiesCount} today`}
            onClick={() => navigate('/activities')}
          />
          <StatCard
            label="Territory"
            value={`+${formatArea(home.weeklyStats.areaGainedM2, units)}`}
            delta={`${home.territorySummary.territoryCount} zones`}
            deltaTone="positive"
            icon={<Shield className="h-4 w-4" />}
            onClick={() => navigate('/territories')}
          />
          <StatCard
            label="Activities"
            value={String(home.recentActivities.length)}
            delta={formatDuration(home.weeklyStats.durationS)}
            onClick={() => navigate('/activities')}
          />
          <StatCard
            label="Captures"
            value={String(home.weeklyStats.capturesCount)}
            delta={`${home.nearbySummary.availableCapturesCount} available`}
            deltaTone="positive"
            icon={<Swords className="h-4 w-4" />}
            onClick={() => navigate('/capture')}
          />
        </div>
      </section>

      {/* Recent Activities */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-h2">Recent Activities</h2>
          <Link
            to="/activities"
            className="inline-flex items-center gap-1 text-xs font-medium text-territory-player hover:underline"
          >
            <span>All Activities</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {home.recentActivities.length === 0 ? (
          <EmptyState
            icon={<Plus className="h-6 w-6" />}
            title="No activities yet"
            description="Your next adventure starts here."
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
