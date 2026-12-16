import type { LiveLocationMode, UpdateUserSettings, VisibilityLevel } from '@perimeter/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Badge, Skeleton } from '@/design-system';
import { MOCK_SETTINGS } from '@/mocks/mockWorld';

const VISIBILITY_OPTIONS: Array<{ value: VisibilityLevel; label: string }> = [
  { value: 'public', label: 'Public' },
  { value: 'friends', label: 'Friends' },
  { value: 'private', label: 'Private' },
];

const LIVE_MODE_OPTIONS: Array<{ value: LiveLocationMode; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'friends', label: 'Friends' },
  { value: 'during_activity', label: 'Only during activity' },
];

export function PrivacyPage() {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });

  const updateMutation = useMutation({
    mutationFn: async (patch: UpdateUserSettings) => {
      if (USE_MOCKS) return { ...(settingsQuery.data ?? MOCK_SETTINGS), ...patch };
      return apiClient.updateSettings(patch);
    },
    onSuccess: (next) => {
      queryClient.setQueryData(queryKeys.settings, next);
    },
  });

  if (settingsQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const settings = settingsQuery.data ?? MOCK_SETTINGS;

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Privacy</h1>
          <p className="text-sm text-text-muted">
            Control what other players can see. Start and end zones are always trimmed by 200 m.
          </p>
        </div>
        <Badge tone="protected" icon={<Lock className="h-3 w-3" />}>
          200m Endpoint Trim Active
        </Badge>
      </div>

      <section className="space-y-5 rounded-xl border border-border-subtle bg-bg-surface p-5">
        <div>
          <label htmlFor="profile-vis" className="block text-sm font-medium">
            Profile visibility
          </label>
          <p className="mt-0.5 text-xs text-text-muted">
            Controls who can view your total distance, level, and achievement badges.
          </p>
          <select
            id="profile-vis"
            value={settings.profileVisibility}
            onChange={(e) =>
              updateMutation.mutate({ profileVisibility: e.target.value as VisibilityLevel })
            }
            className="mt-2 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
          >
            {VISIBILITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="border-t border-border-subtle pt-4">
          <label htmlFor="territory-vis" className="block text-sm font-medium">
            Territory visibility
          </label>
          <p className="mt-0.5 text-xs text-text-muted">
            Controls whether your claimed zones show your username on the public map.
          </p>
          <select
            id="territory-vis"
            value={settings.territoryVisibility}
            onChange={(e) =>
              updateMutation.mutate({ territoryVisibility: e.target.value as VisibilityLevel })
            }
            className="mt-2 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
          >
            {VISIBILITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="border-t border-border-subtle pt-4">
          <label htmlFor="activity-vis" className="block text-sm font-medium">
            Activity visibility
          </label>
          <p className="mt-0.5 text-xs text-text-muted">
            Controls who can inspect your activity routes; exact start and finish points stay hidden.
          </p>
          <select
            id="activity-vis"
            value={settings.activityVisibility}
            onChange={(e) =>
              updateMutation.mutate({ activityVisibility: e.target.value as VisibilityLevel })
            }
            className="mt-2 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
          >
            {VISIBILITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="border-t border-border-subtle pt-4">
          <label htmlFor="live-loc" className="block text-sm font-medium">
            Live location
          </label>
          <p className="mt-0.5 text-xs text-text-muted">
            When enabled, only a coarsened (~110 m) presence beacon is shared—never exact coordinates.
          </p>
          <select
            id="live-loc"
            value={settings.liveLocationMode}
            onChange={(e) =>
              updateMutation.mutate({ liveLocationMode: e.target.value as LiveLocationMode })
            }
            className="mt-2 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
          >
            {LIVE_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </section>
    </div>
  );
}
