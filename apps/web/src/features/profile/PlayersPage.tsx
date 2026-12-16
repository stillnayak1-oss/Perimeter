import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search, UserCheck, UserMinus, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Avatar, Badge, Button, EmptyState, PlayerCard, Skeleton } from '@/design-system';
import { getSavedLocation, saveLocation } from '@/lib/geo';
import { MOCK_NEARBY_PLAYERS } from '@/mocks/mockWorld';

export function PlayersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'discover' | 'friends'>('discover');
  const [search, setSearch] = useState('');
  const [coords, setCoords] = useState<[number, number] | null>(() => {
    if (USE_MOCKS) return [27.988, 76.382];
    const saved = getSavedLocation();
    return saved ? [saved[1], saved[0]] : null;
  });

  useEffect(() => {
    if (USE_MOCKS || typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (!USE_MOCKS) setCoords((prev) => prev ?? [27.988, 76.382]);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        saveLocation([pos.coords.longitude, pos.coords.latitude]);
        setCoords([pos.coords.latitude, pos.coords.longitude]);
      },
      () => setCoords((prev) => prev ?? [27.988, 76.382]),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 30_000 },
    );
  }, []);

  const playersQuery = useQuery({
    queryKey: queryKeys.nearbyPlayers(coords?.[0] ?? 0, coords?.[1] ?? 0),
    enabled: USE_MOCKS || Boolean(coords),
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_NEARBY_PLAYERS;
      return apiClient.getNearbyPlayers({ lat: coords![0], lng: coords![1], radius: 10000 });
    },
  });

  const trimmed = search.trim();
  const searchQuery = useQuery({
    queryKey: ['users', 'search', trimmed],
    enabled: !USE_MOCKS && trimmed.length >= 2,
    queryFn: () => apiClient.searchUsers(trimmed),
  });

  const friendsQuery = useQuery({
    queryKey: queryKeys.friends,
    enabled: !USE_MOCKS && tab === 'friends',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: tab === 'friends' ? 8_000 : false,
    queryFn: () => apiClient.listFriends(),
  });

  const acceptMutation = useMutation({
    mutationFn: (id: string) => apiClient.acceptFriendRequest(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => apiClient.removeFriend(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const filteredNearby = useMemo(() => {
    const q = trimmed.toLowerCase();
    return (playersQuery.data ?? []).filter(
      (p) =>
        !q ||
        p.username.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q),
    );
  }, [playersQuery.data, trimmed]);

  const showGlobalResults = !USE_MOCKS && trimmed.length >= 2;

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Players</h1>
          <p className="text-sm text-text-muted">
            Discover nearby rivals, search runners, and manage your friends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={tab === 'discover' ? 'primary' : 'secondary'}
            leftIcon={<Users className="h-4 w-4" />}
            onClick={() => setTab('discover')}
          >
            Discover
          </Button>
          <Button
            size="sm"
            variant={tab === 'friends' ? 'primary' : 'secondary'}
            leftIcon={<UserCheck className="h-4 w-4" />}
            onClick={() => setTab('friends')}
          >
            Friends
          </Button>
        </div>
      </div>

      {tab === 'discover' ? (
        <>
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search runners by username..."
              aria-label="Search players"
              className="min-h-[44px] w-full rounded-lg border border-border-strong bg-bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted"
            />
          </div>

          {showGlobalResults ? (
            searchQuery.isLoading ? (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            ) : (searchQuery.data ?? []).length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No matching runners"
                description={`No players matched "${trimmed}".`}
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {(searchQuery.data ?? []).map((u) => (
                  <PlayerCard
                    key={u.id}
                    player={u}
                    onSelect={() => navigate(`/profile/${u.username}`)}
                  />
                ))}
              </div>
            )
          ) : playersQuery.isLoading ? (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : filteredNearby.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="You're currently flying solo."
              description="No active players nearby right now. Try searching a username above."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filteredNearby.map((p) => (
                <PlayerCard
                  key={p.id}
                  player={{
                    ...p,
                    xp: p.level * 520,
                    streakDays: 0,
                  }}
                  territoryAreaM2={p.territoryAreaM2}
                  isActive={p.isActive}
                  onSelect={() => navigate(`/profile/${p.username}`)}
                />
              ))}
            </div>
          )}
        </>
      ) : USE_MOCKS ? (
        <EmptyState
          icon={<UserCheck className="h-6 w-6" />}
          title="Friends unavailable in offline demo"
          description="Sign in to the live server to send and accept friend requests."
        />
      ) : friendsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : (
        <div className="space-y-6">
          {(friendsQuery.data?.incomingRequests.length ?? 0) > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-label">Incoming Friend Requests</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {friendsQuery.data!.incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-surface p-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/profile/${req.user.username}`)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <Avatar src={req.user.avatarUrl} name={req.user.displayName} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{req.user.displayName}</p>
                        <p className="truncate text-xs text-text-muted">@{req.user.username}</p>
                      </div>
                    </button>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        loading={acceptMutation.isPending}
                        onClick={() => acceptMutation.mutate(req.id)}
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={removeMutation.isPending}
                        onClick={() => removeMutation.mutate(req.id)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(friendsQuery.data?.outgoingRequests.length ?? 0) > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-label">Sent Requests</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {friendsQuery.data!.outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-surface p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar src={req.user.avatarUrl} name={req.user.displayName} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{req.user.displayName}</p>
                        <p className="truncate text-xs text-text-muted">@{req.user.username}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">Pending</Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removeMutation.mutate(req.id)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <h2 className="text-label">Friends</h2>
            {(friendsQuery.data?.friends.length ?? 0) === 0 ? (
              <EmptyState
                icon={<UserCheck className="h-6 w-6" />}
                title="No friends yet"
                description="Search for runners in the Discover tab to add friends."
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {friendsQuery.data!.friends.map((f) => (
                  <PlayerCard
                    key={f.id}
                    player={f}
                    onSelect={() => navigate(`/profile/${f.username}`)}
                    action={
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-text-muted hover:text-territory-attack"
                        loading={removeMutation.isPending && removeMutation.variables === f.id}
                        aria-label={`Remove ${f.displayName}`}
                        leftIcon={<UserMinus className="h-4 w-4" />}
                        onClick={() => removeMutation.mutate(f.id)}
                      >
                        Remove
                      </Button>
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
