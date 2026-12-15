import { useQuery } from '@tanstack/react-query';
import { Shield } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button, EmptyState, Skeleton, TerritoryCard } from '@/design-system';
import { MOCK_MY_TERRITORIES } from '@/mocks/mockWorld';

const STATUS_FILTERS = ['all', 'active', 'under_attack', 'protected'] as const;

export function MyTerritoriesPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('all');

  const query = useQuery({
    queryKey: queryKeys.myTerritories(statusFilter),
    queryFn: async () => {
      if (USE_MOCKS) {
        return statusFilter === 'all'
          ? MOCK_MY_TERRITORIES
          : MOCK_MY_TERRITORIES.filter((t) => t.status === statusFilter);
      }
      return apiClient.listMyTerritories(statusFilter === 'all' ? undefined : statusFilter);
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">My Territories</h1>
          <p className="text-sm text-text-muted">Manage sectors, check shields, and inspect history.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? 'primary' : 'secondary'}
              onClick={() => setStatusFilter(st)}
            >
              {st === 'all' ? 'All' : st.replace('_', ' ')}
            </Button>
          ))}
        </div>
      </div>

      {query.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : (query.data ?? []).length === 0 ? (
        <EmptyState
          icon={<Shield className="h-6 w-6" />}
          title="No territories in this filter"
          description="Start an outdoor loop to claim new ground or clear the status filter."
          actionLabel="Start Activity"
          onAction={() => navigate('/activity/start')}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {(query.data ?? []).map((t) => (
            <TerritoryCard
              key={t.id}
              territory={t}
              onSelect={() => navigate(`/territories/${t.id}/history`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
