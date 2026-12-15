import { useMutation, useQuery } from '@tanstack/react-query';
import { Award, Lock, Settings, Shield, ShieldAlert, UserPlus } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Skeleton,
  StatCard,
  TerritoryCard,
} from '@/design-system';
import { formatArea } from '@/lib/formatters';
import { useAuthStore } from '@/features/auth/authStore';
import { MOCK_ATUL_USER, MOCK_MY_TERRITORIES } from '@/mocks/mockWorld';

export function ProfilePage() {
  const { username } = useParams<{ username?: string }>();
  const navigate = useNavigate();
  const viewer = useAuthStore((s) => s.user);
  const targetUsername = username ?? viewer?.username ?? 'atul_runner';
  const isOwnProfile = !username || username === viewer?.username;

  const profileQuery = useQuery({
    queryKey: queryKeys.playerProfile(targetUsername),
    queryFn: async () => {
      if (USE_MOCKS) {
        return {
          user: { ...MOCK_ATUL_USER, username: targetUsername },
          stats: { territoryAreaM2: 12_840_000, activitiesCount: 14, capturesCount: 7 },
          territories: MOCK_MY_TERRITORIES,
          visibilityRestricted: false,
        };
      }
      return apiClient.getUserProfile(targetUsername);
    },
  });

  const friendMutation = useMutation({
    mutationFn: (targetUserId: string) => apiClient.sendFriendRequest(targetUserId),
  });

  const blockMutation = useMutation({
    mutationFn: (targetUserId: string) => apiClient.blockUser(targetUserId),
    onSuccess: () => navigate('/home'),
  });

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <div className="p-4">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6" />}
          title="Profile unavailable"
          description="This player does not exist or has restricted access."
          actionLabel="Back to Home"
          onAction={() => navigate('/home')}
        />
      </div>
    );
  }

  const { user, stats, territories, visibilityRestricted } = profileQuery.data;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-bg-surface p-6 shadow-card">
        <div className="flex items-center gap-4">
          <Avatar src={user.avatarUrl} name={user.displayName} size="xl" online />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold">{user.displayName}</h1>
              <Badge tone="player">Lv {user.level}</Badge>
            </div>
            <p className="text-sm text-text-muted">@{user.username}</p>
            {!visibilityRestricted && (
              <p className="mt-1 font-mono text-xs text-territory-captured">
                {user.xp.toLocaleString()} XP · {user.streakDays}d streak
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isOwnProfile ? (
            <>
              <Link to="/territories">
                <Button variant="secondary" leftIcon={<Shield className="h-4 w-4" />}>
                  My Territories
                </Button>
              </Link>
              <Link to="/achievements">
                <Button variant="secondary" leftIcon={<Award className="h-4 w-4" />}>
                  Achievements
                </Button>
              </Link>
              <Link to="/settings">
                <Button variant="ghost" leftIcon={<Settings className="h-4 w-4" />}>
                  Settings
                </Button>
              </Link>
            </>
          ) : (
            <>
              <Button
                variant="primary"
                loading={friendMutation.isPending}
                leftIcon={<UserPlus className="h-4 w-4" />}
                onClick={() => !USE_MOCKS && friendMutation.mutate(user.id)}
              >
                Add Friend
              </Button>
              <Button
                variant="danger"
                loading={blockMutation.isPending}
                onClick={() => !USE_MOCKS && blockMutation.mutate(user.id)}
              >
                Block
              </Button>
            </>
          )}
        </div>
      </div>

      {visibilityRestricted ? (
        <EmptyState
          icon={<Lock className="h-6 w-6" />}
          title="Private Profile"
          description="This player restricts their territory and activity details."
        />
      ) : (
        <>
          {stats && (
            <div className="grid grid-cols-3 gap-3">
              <StatCard label="Territory" value={formatArea(stats.territoryAreaM2)} />
              <StatCard label="Activities" value={String(stats.activitiesCount)} />
              <StatCard label="Captures" value={String(stats.capturesCount)} />
            </div>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Territories</h2>
            {territories.length === 0 ? (
              <EmptyState
                icon={<Shield className="h-6 w-6" />}
                title="No visible territories"
                description="Territories are hidden by privacy settings or none have been claimed yet."
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {territories.map((t) => (
                  <TerritoryCard
                    key={t.id}
                    territory={t}
                    onSelect={() => navigate(`/territories/${t.id}/history`)}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
