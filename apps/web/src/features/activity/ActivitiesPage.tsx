import type { ActivityType } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { Footprints, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { ActivityCard, Button, EmptyState, Skeleton, TerritoryMiniMap } from '@/design-system';
import { MOCK_ACTIVITIES, MOCK_SETTINGS } from '@/mocks/mockWorld';

const TYPE_FILTERS: Array<'all' | ActivityType> = ['all', 'run', 'walk', 'ride'];

export function ActivitiesPage() {
  const navigate = useNavigate();
  const [typeFilter, setTypeFilter] = useState<'all' | ActivityType>('all');

  const activitiesQuery = useQuery({
    queryKey: ['activities', 'list', typeFilter],
    queryFn: async () => {
      const list = USE_MOCKS ? MOCK_ACTIVITIES : await apiClient.listActivities(undefined, 50);
      return typeFilter === 'all' ? list : list.filter((a) => a.type === typeFilter);
    },
  });

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });

  const units = settingsQuery.data?.units ?? 'metric';
  const items = activitiesQuery.data ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Activities</h1>
          <p className="text-sm text-text-muted">
            Every logged run, walk, and ride that shaped your territory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {TYPE_FILTERS.map((f) => (
            <Button
              key={f}
              size="sm"
              variant={typeFilter === f ? 'primary' : 'secondary'}
              onClick={() => setTypeFilter(f)}
            >
              {f === 'all' ? 'All' : f.toUpperCase()}
            </Button>
          ))}
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/activity/start')}
          >
            New Activity
          </Button>
        </div>
      </div>

      {activitiesQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Footprints className="h-6 w-6" />}
          title="No activities yet."
          description="Your next adventure starts here."
          actionLabel="Start Activity"
          onAction={() => navigate('/activity/start')}
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((act) => (
            <div key={act.id} className="min-w-0 flex items-stretch gap-2">
              <ActivityCard
                activity={act}
                units={units}
                className="min-w-0 flex-1"
                onSelect={() => navigate(`/activity/result/${act.id}`, { state: { activity: act } })}
              />
              <TerritoryMiniMap
                route={act.routeGeoJson}
                ownershipClass="own"
                className="hidden w-24 shrink-0 sm:block"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
