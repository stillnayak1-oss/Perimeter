import type { LeaderboardCategory, LeaderboardPeriod, LeaderboardScope } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button, EmptyState, LeaderboardRow, Skeleton } from '@/design-system';
import { MOCK_LEADERBOARD } from '@/mocks/mockWorld';

const SCOPES: LeaderboardScope[] = ['global', 'country', 'city', 'nearby'];
const PERIODS: LeaderboardPeriod[] = ['daily', 'weekly', 'monthly', 'season', 'all_time'];
const CATEGORIES: LeaderboardCategory[] = ['territory', 'distance', 'captures', 'activities'];

export function LeaderboardPage() {
  const navigate = useNavigate();
  const [scope, setScope] = useState<LeaderboardScope>('global');
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [category, setCategory] = useState<LeaderboardCategory>('territory');

  const query = useQuery({
    queryKey: queryKeys.leaderboard(scope, period, category),
    queryFn: async () => {
      if (USE_MOCKS) {
        return { ...MOCK_LEADERBOARD, scope, period, category };
      }
      return apiClient.getLeaderboard({ scope, period, category, limit: 25 });
    },
  });

  const data = query.data;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div>
        <h1 className="text-2xl font-bold">Leaderboard</h1>
        <p className="text-sm text-text-muted">Rankings updated from server-verified activity.</p>
      </div>

      {/* Filters mapped 1:1 to query params */}
      <div className="space-y-3 rounded-xl border border-border-subtle bg-bg-surface p-4">
        <div className="flex flex-wrap gap-2">
          {SCOPES.map((s) => (
            <Button
              key={s}
              size="sm"
              variant={scope === s ? 'primary' : 'secondary'}
              onClick={() => setScope(s)}
            >
              {s}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-3">
          {PERIODS.map((p) => (
            <Button
              key={p}
              size="sm"
              variant={period === p ? 'primary' : 'ghost'}
              onClick={() => setPeriod(p)}
            >
              {p.replace('_', ' ')}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-3">
          {CATEGORIES.map((c) => (
            <Button
              key={c}
              size="sm"
              variant={category === c ? 'capture' : 'secondary'}
              onClick={() => setCategory(c)}
            >
              {c}
            </Button>
          ))}
        </div>
      </div>

      {query.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : !data || data.entries.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title="No rankings yet"
          description="Be the first runner in this scope and period to claim territory."
        />
      ) : (
        <div className="space-y-2">
          {data.entries.map((entry) => (
            <LeaderboardRow
              key={entry.userId}
              entry={entry}
              category={category}
              onSelect={() => navigate(`/profile/${entry.username}`)}
            />
          ))}

          {data.viewerRank &&
            !data.entries.some((e) => e.userId === data.viewerRank!.userId) && (
              <div className="mt-4 border-t border-border-strong pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Your Position
                </p>
                <LeaderboardRow entry={data.viewerRank} category={category} />
              </div>
            )}
        </div>
      )}
    </div>
  );
}
