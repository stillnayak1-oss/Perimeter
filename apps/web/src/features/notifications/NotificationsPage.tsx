import type { NotificationDto } from '@perimeter/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, UserCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Avatar, Badge, Button, EmptyState, NotificationItem, Skeleton } from '@/design-system';
import { MOCK_NOTIFICATIONS } from '@/mocks/mockWorld';

function getFriendAlertMeta(n: NotificationDto): {
  isFriendAlert: boolean;
  isAcceptedNotice: boolean;
  friendshipId?: string;
  requesterId?: string;
  username?: string;
} {
  if (n.type !== 'friend_request') {
    return { isFriendAlert: false, isAcceptedNotice: false };
  }
  const isAcceptedNotice =
    n.data?.kind === 'accepted' ||
    n.title === 'Friend Request Accepted' ||
    /accepted your friend request/i.test(n.body);
  const friendshipId = typeof n.data?.friendshipId === 'string' ? n.data.friendshipId : undefined;
  const requesterId = typeof n.data?.requesterId === 'string' ? n.data.requesterId : undefined;
  const dataUsername =
    typeof n.data?.requesterUsername === 'string'
      ? n.data.requesterUsername
      : typeof n.data?.username === 'string'
        ? n.data.username
        : undefined;
  const bodyMatch = n.body.match(/@([a-zA-Z0-9_.-]+)/);
  const username = dataUsername ?? bodyMatch?.[1];
  return { isFriendAlert: true, isAcceptedNotice, friendshipId, requesterId, username };
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [resolvedRequests, setResolvedRequests] = useState<Record<string, 'accepted' | 'declined'>>({});

  const query = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: async () => (USE_MOCKS ? MOCK_NOTIFICATIONS : apiClient.getNotifications()),
  });

  const friendsQuery = useQuery({
    queryKey: queryKeys.friends,
    enabled: !USE_MOCKS,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    queryFn: () => apiClient.listFriends(),
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      if (USE_MOCKS) return;
      await apiClient.markNotificationRead(id);
    },
    onSuccess: (_data, id) => {
      queryClient.setQueryData(queryKeys.notifications, (prev: NotificationDto[] | undefined) =>
        (prev ?? []).map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)),
      );
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => {
      if (USE_MOCKS) return;
      await apiClient.markAllNotificationsRead();
    },
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.notifications, (prev: NotificationDto[] | undefined) =>
        (prev ?? []).map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      );
    },
  });

  const acceptFriendMutation = useMutation({
    mutationFn: async (vars: { friendshipId: string; notificationId?: string }) => {
      await apiClient.acceptFriendRequest(vars.friendshipId);
      if (vars.notificationId) {
        await apiClient.markNotificationRead(vars.notificationId).catch(() => {});
      }
      return vars;
    },
    onSuccess: ({ friendshipId, notificationId }) => {
      setResolvedRequests((prev) => ({ ...prev, [friendshipId]: 'accepted' }));
      if (notificationId) {
        queryClient.setQueryData(queryKeys.notifications, (prev: NotificationDto[] | undefined) =>
          (prev ?? []).map((n) =>
            n.id === notificationId ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n,
          ),
        );
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const declineFriendMutation = useMutation({
    mutationFn: async (vars: { friendshipId: string; notificationId?: string }) => {
      await apiClient.removeFriend(vars.friendshipId);
      if (vars.notificationId) {
        await apiClient.markNotificationRead(vars.notificationId).catch(() => {});
      }
      return vars;
    },
    onSuccess: ({ friendshipId, notificationId }) => {
      setResolvedRequests((prev) => ({ ...prev, [friendshipId]: 'declined' }));
      if (notificationId) {
        queryClient.setQueryData(queryKeys.notifications, (prev: NotificationDto[] | undefined) =>
          (prev ?? []).map((n) =>
            n.id === notificationId ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n,
          ),
        );
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const list = query.data ?? [];
  const incomingRequests = friendsQuery.data?.incomingRequests ?? [];
  const acceptedFriends = friendsQuery.data?.friends ?? [];

  const matchedRequestIdsInAlerts = new Set(
    list
      .map((n) => getFriendAlertMeta(n))
      .filter((m) => m.isFriendAlert && !m.isAcceptedNotice)
      .flatMap((m) => {
        const hit = incomingRequests.find(
          (r) =>
            (m.friendshipId && r.id === m.friendshipId) ||
            (m.username && r.user.username === m.username),
        );
        return hit ? [hit.id] : [];
      }),
  );

  const extraIncomingRequests = incomingRequests.filter((r) => !matchedRequestIdsInAlerts.has(r.id));

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Alerts</h1>
          <p className="text-sm text-text-muted">
            Friend requests, territory challenges, captures, and achievements.
          </p>
        </div>

        {list.some((n) => !n.readAt) && (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<CheckCheck className="h-4 w-4" />}
            onClick={() => markAllMutation.mutate()}
          >
            Mark All Read
          </Button>
        )}
      </div>

      {!USE_MOCKS && extraIncomingRequests.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-label">Pending Friend Requests</h2>
          <div className="space-y-2">
            {extraIncomingRequests.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-territory-captured/40 bg-bg-elevated p-3.5"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/profile/${req.user.username}`)}
                  className="flex min-w-0 items-center gap-3 text-left"
                >
                  <Avatar src={req.user.avatarUrl} name={req.user.displayName} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text-primary">
                      {req.user.displayName}
                    </p>
                    <p className="truncate text-xs text-text-muted">@{req.user.username}</p>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    loading={
                      acceptFriendMutation.isPending &&
                      acceptFriendMutation.variables?.friendshipId === req.id
                    }
                    leftIcon={<Check className="h-4 w-4" />}
                    onClick={() => acceptFriendMutation.mutate({ friendshipId: req.id })}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={
                      declineFriendMutation.isPending &&
                      declineFriendMutation.variables?.friendshipId === req.id
                    }
                    leftIcon={<X className="h-4 w-4" />}
                    onClick={() => declineFriendMutation.mutate({ friendshipId: req.id })}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {query.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : list.length === 0 && extraIncomingRequests.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="All clear"
          description="No perimeter alerts right now."
        />
      ) : (
        <div className="space-y-2.5">
          {list.map((n) => {
            const meta = getFriendAlertMeta(n);
            let actions: React.ReactNode = null;

            if (meta.isFriendAlert && !USE_MOCKS) {
              const incomingMatch = !meta.isAcceptedNotice
                ? incomingRequests.find(
                    (r) =>
                      (meta.friendshipId && r.id === meta.friendshipId) ||
                      (meta.username && r.user.username === meta.username),
                  )
                : undefined;

              const friendMatch = acceptedFriends.find(
                (f) =>
                  (meta.requesterId && f.id === meta.requesterId) ||
                  (meta.username && f.username === meta.username),
              );

              const localState = meta.friendshipId ? resolvedRequests[meta.friendshipId] : undefined;
              const profileUsername = incomingMatch?.user.username ?? friendMatch?.username ?? meta.username;

              if (incomingMatch && localState !== 'declined') {
                actions = (
                  <>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={
                        acceptFriendMutation.isPending &&
                        acceptFriendMutation.variables?.friendshipId === incomingMatch.id
                      }
                      leftIcon={<Check className="h-4 w-4" />}
                      onClick={() =>
                        acceptFriendMutation.mutate({
                          friendshipId: incomingMatch.id,
                          notificationId: n.id,
                        })
                      }
                    >
                      Accept Request
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={
                        declineFriendMutation.isPending &&
                        declineFriendMutation.variables?.friendshipId === incomingMatch.id
                      }
                      leftIcon={<X className="h-4 w-4" />}
                      onClick={() =>
                        declineFriendMutation.mutate({
                          friendshipId: incomingMatch.id,
                          notificationId: n.id,
                        })
                      }
                    >
                      Decline
                    </Button>
                    {profileUsername && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/profile/${profileUsername}`)}
                      >
                        View Profile
                      </Button>
                    )}
                  </>
                );
              } else if (friendMatch || localState === 'accepted') {
                actions = (
                  <>
                    <Badge tone="player" icon={<UserCheck className="h-3 w-3" />}>
                      Friends
                    </Badge>
                    {profileUsername && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(`/profile/${profileUsername}`)}
                      >
                        View Profile
                      </Button>
                    )}
                  </>
                );
              } else if (localState === 'declined') {
                actions = <Badge tone="neutral">Declined</Badge>;
              } else if (profileUsername) {
                actions = (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => navigate(`/profile/${profileUsername}`)}
                  >
                    View Profile
                  </Button>
                );
              }
            }

            return (
              <NotificationItem
                key={n.id}
                notification={n}
                onMarkRead={(id) => markReadMutation.mutate(id)}
                actions={actions}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
