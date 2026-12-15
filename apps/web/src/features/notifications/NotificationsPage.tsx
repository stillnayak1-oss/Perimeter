import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button, EmptyState, NotificationItem, Skeleton } from '@/design-system';
import { MOCK_NOTIFICATIONS } from '@/mocks/mockWorld';

export function NotificationsPage() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: async () => (USE_MOCKS ? MOCK_NOTIFICATIONS : apiClient.getNotifications()),
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      if (USE_MOCKS) return;
      await apiClient.markNotificationRead(id);
    },
    onSuccess: (_data, id) => {
      queryClient.setQueryData(queryKeys.notifications, (prev: typeof MOCK_NOTIFICATIONS | undefined) =>
        (prev ?? []).map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => {
      if (USE_MOCKS) return;
      await apiClient.markAllNotificationsRead();
    },
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.notifications, (prev: typeof MOCK_NOTIFICATIONS | undefined) =>
        (prev ?? []).map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      );
    },
  });

  const list = query.data ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Alerts</h1>
          <p className="text-sm text-text-muted">Territory challenges, captures, and achievements.</p>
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

      {query.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="All clear"
          description="No perimeter alerts right now."
        />
      ) : (
        <div className="space-y-2.5">
          {list.map((n) => (
            <NotificationItem
              key={n.id}
              notification={n}
              onMarkRead={(id) => markReadMutation.mutate(id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
