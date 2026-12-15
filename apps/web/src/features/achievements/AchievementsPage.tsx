import { useQuery } from '@tanstack/react-query';
import { Award } from 'lucide-react';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { AchievementCard, EmptyState, Skeleton } from '@/design-system';
import { MOCK_ACHIEVEMENTS } from '@/mocks/mockWorld';

export function AchievementsPage() {
  const query = useQuery({
    queryKey: queryKeys.achievements,
    queryFn: async () => (USE_MOCKS ? MOCK_ACHIEVEMENTS : apiClient.getAchievements()),
  });

  const list = query.data ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div>
        <h1 className="text-2xl font-bold">Achievements</h1>
        <p className="text-sm text-text-muted">
          Milestones automatically evaluated after every verified activity.
        </p>
      </div>

      {query.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Award className="h-6 w-6" />}
          title="No achievements found"
          description="Complete your first run to begin unlocking badges."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((ach) => (
            <AchievementCard key={ach.id} achievement={ach} />
          ))}
        </div>
      )}
    </div>
  );
}
