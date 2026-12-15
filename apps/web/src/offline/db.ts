import type { OfflineActivityUpload } from '@perimeter/shared';
import { openDB, type DBSchema } from 'idb';

interface PerimeterOfflineDB extends DBSchema {
  queuedActivities: {
    key: string;
    value: OfflineActivityUpload & { queuedAt: string };
  };
}

const DB_NAME = 'perimeter-offline-v1';

async function getDb() {
  return openDB<PerimeterOfflineDB>(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('queuedActivities')) {
        db.createObjectStore('queuedActivities', { keyPath: 'clientActivityId' });
      }
    },
  });
}

export async function enqueueOfflineActivity(activity: OfflineActivityUpload): Promise<void> {
  const db = await getDb();
  await db.put('queuedActivities', {
    ...activity,
    queuedAt: new Date().toISOString(),
  });
}

export async function getQueuedOfflineActivities(): Promise<
  Array<OfflineActivityUpload & { queuedAt: string }>
> {
  const db = await getDb();
  const items = await db.getAll('queuedActivities');
  return items.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

export async function removeQueuedOfflineActivity(clientActivityId: string): Promise<void> {
  const db = await getDb();
  await db.delete('queuedActivities', clientActivityId);
}
