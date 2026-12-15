import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, History } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Badge, Button, EmptyState, Skeleton, StatCard } from '@/design-system';
import { formatArea } from '@/lib/formatters';
import { MOCK_MY_TERRITORIES, MOCK_TERRITORY_HISTORY } from '@/mocks/mockWorld';

export function TerritoryHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const territoryQuery = useQuery({
    queryKey: queryKeys.territory(id ?? 'unknown'),
    enabled: Boolean(id),
    queryFn: async () => {
      if (USE_MOCKS) {
        return MOCK_MY_TERRITORIES.find((t) => t.id === id) ?? MOCK_MY_TERRITORIES[0]!;
      }
      return apiClient.getTerritory(id!);
    },
  });

  const historyQuery = useQuery({
    queryKey: queryKeys.territoryHistory(id ?? 'unknown'),
    enabled: Boolean(id),
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_TERRITORY_HISTORY;
      return apiClient.getTerritoryHistory(id!);
    },
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.territoryStats(id ?? 'unknown'),
    enabled: Boolean(id),
    queryFn: async () => {
      if (USE_MOCKS) {
        return { areaM2: 6_120_000, eventsCount: 3, capturesDefended: 1, ageDays: 14 };
      }
      return apiClient.getTerritoryStats(id!);
    },
  });

  if (territoryQuery.isLoading || historyQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const territory = territoryQuery.data;
  const events = historyQuery.data ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
          Back
        </Button>
        <div>
          <h1 className="text-2xl font-bold">{territory?.name ?? 'Territory History'}</h1>
          {territory && <p className="text-xs text-text-muted">Owner @{territory.ownerUsername}</p>}
        </div>
      </div>

      {statsQuery.data && (
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="Area" value={formatArea(statsQuery.data.areaM2)} />
          <StatCard label="Events" value={String(statsQuery.data.eventsCount)} />
          <StatCard label="Defended" value={String(statsQuery.data.capturesDefended)} />
        </div>
      )}

      {events.length === 0 ? (
        <EmptyState
          icon={<History className="h-6 w-6" />}
          title="No history events yet"
          description="Expansions, captures, and defenses appear here chronologically."
        />
      ) : (
        <ol className="space-y-3 border-l-2 border-border-strong pl-4">
          {events.map((ev) => (
            <li
              key={ev.id}
              className="rounded-lg border border-border-subtle bg-bg-surface p-4 shadow-card"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge
                  tone={
                    ev.type === 'captured'
                      ? 'captured'
                      : ev.type === 'shrunk'
                        ? 'attack'
                        : 'player'
                  }
                >
                  {ev.type.toUpperCase()}
                </Badge>
                <span className="text-xs text-text-muted">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="mt-2 text-sm text-text-secondary">
                Actor: <span className="font-medium text-text-primary">@{ev.actorUsername}</span>
              </p>
              {ev.areaDeltaM2 !== 0 && (
                <p className="mt-1 font-mono text-xs text-territory-player">
                  {ev.areaDeltaM2 > 0 ? '+' : ''}
                  {formatArea(Math.abs(ev.areaDeltaM2))}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
