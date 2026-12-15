import type { UpdateUserSettings } from '@perimeter/shared';
import * as Switch from '@radix-ui/react-switch';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield, LogOut, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button, Modal, Skeleton } from '@/design-system';
import { useAuthStore } from '@/features/auth/authStore';
import { MOCK_SETTINGS } from '@/mocks/mockWorld';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { refreshToken, clearSession } = useAuthStore();
  const [deleteOpen, setDeleteOpen] = useState(false);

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

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (USE_MOCKS) return { exportData: {}, deletedAt: new Date().toISOString() };
      return apiClient.exportAndDeleteAccount();
    },
    onSuccess: () => {
      clearSession();
      navigate('/login', { replace: true });
    },
  });

  const handleLogout = async () => {
    if (refreshToken && !USE_MOCKS) {
      await apiClient.logout(refreshToken).catch(() => {});
    }
    clearSession();
    navigate('/login', { replace: true });
  };

  if (settingsQuery.isLoading) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const settings = settingsQuery.data ?? MOCK_SETTINGS;

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-sm text-text-muted">Units, tactical map style, and account controls.</p>
        </div>
        <Link to="/privacy">
          <Button variant="secondary" leftIcon={<Shield className="h-4 w-4" />}>
            Privacy Center
          </Button>
        </Link>
      </div>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-bg-surface p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-text-muted">
          Display & Units
        </h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Measurement Units</p>
            <p className="text-xs text-text-muted">Choose km / km² or miles / mi²</p>
          </div>
          <div className="flex gap-2">
            {(['metric', 'imperial'] as const).map((unit) => (
              <Button
                key={unit}
                size="sm"
                variant={settings.units === unit ? 'primary' : 'secondary'}
                onClick={() => updateMutation.mutate({ units: unit })}
              >
                {unit === 'metric' ? 'Metric' : 'Imperial'}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-border-subtle pt-4">
          <div>
            <p className="text-sm font-medium">Map Style</p>
            <p className="text-xs text-text-muted">Dark vector basemap preset</p>
          </div>
          <select
            aria-label="Map style"
            value={settings.mapStyle}
            onChange={(e) =>
              updateMutation.mutate({
                mapStyle: e.target.value as typeof settings.mapStyle,
              })
            }
            className="min-h-[44px] rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
          >
            <option value="tactical_dark">Tactical Dark</option>
            <option value="obsidian">Obsidian</option>
            <option value="satellite_hybrid">Satellite Hybrid</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-border-subtle pt-4">
          <div>
            <p className="text-sm font-medium">Reduced Motion</p>
            <p className="text-xs text-text-muted">Minimize territory and sheet animations</p>
          </div>
          <Switch.Root
            aria-label="Reduced motion"
            checked={settings.reducedMotion}
            onCheckedChange={(checked) => updateMutation.mutate({ reducedMotion: checked })}
            className="relative h-7 w-12 rounded-full bg-slate-700 transition-colors data-[state=checked]:bg-territory-player"
          >
            <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white transition-transform data-[state=checked]:translate-x-6" />
          </Switch.Root>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border-subtle bg-bg-surface p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-text-muted">Session</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" leftIcon={<LogOut className="h-4 w-4" />} onClick={handleLogout}>
            Sign Out
          </Button>
          <Button
            variant="danger"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => setDeleteOpen(true)}
          >
            Export & Delete Account
          </Button>
        </div>
      </section>

      <Modal
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete account & export data?"
        description="Your activity history export will be generated and your profile will be permanently anonymized."
      >
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate()}
          >
            Confirm Deletion
          </Button>
        </div>
      </Modal>
    </div>
  );
}
