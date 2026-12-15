import { apiClient, USE_MOCKS } from '@/api/client';
import { useConnectivityStore } from './connectivityStore';
import { getQueuedOfflineActivities, removeQueuedOfflineActivity } from './db';

export async function flushOfflineQueue(): Promise<void> {
  const store = useConnectivityStore.getState();
  if (!navigator.onLine) {
    store.setSyncState('offline');
    return;
  }

  let queued: Awaited<ReturnType<typeof getQueuedOfflineActivities>> = [];
  try {
    queued = await getQueuedOfflineActivities();
  } catch {
    return;
  }

  store.setPendingCount(queued.length);
  if (queued.length === 0) {
    store.setSyncState('synced');
    return;
  }

  store.setSyncState('syncing');
  if (USE_MOCKS) {
    for (const item of queued) {
      await removeQueuedOfflineActivity(item.clientActivityId);
    }
    store.setPendingCount(0);
    store.setSyncState('synced');
    return;
  }

  try {
    const results = await apiClient.syncOfflineActivities({
      activities: queued.map(({ queuedAt: _q, ...rest }) => rest),
    });
    for (const res of results) {
      if (res.status === 'synced' || res.status === 'duplicate') {
        await removeQueuedOfflineActivity(res.clientActivityId);
      }
    }
    const remaining = await getQueuedOfflineActivities();
    store.setPendingCount(remaining.length);
    store.setSyncState(remaining.length === 0 ? 'synced' : 'offline');
  } catch {
    store.setSyncState('offline');
  }
}
