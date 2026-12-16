import type { UpdateUserSettings } from '@perimeter/shared';
import * as Switch from '@radix-ui/react-switch';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Bell,
  HelpCircle,
  Info,
  Lock,
  LogOut,
  Shield,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Badge, Button, Modal, Skeleton } from '@/design-system';
import { useAuthStore } from '@/features/auth/authStore';
import { MOCK_SETTINGS } from '@/mocks/mockWorld';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user, refreshToken, clearSession } = useAuthStore();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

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
    onSuccess: (res) => {
      if (typeof window !== 'undefined' && res.exportData) {
        const blob = new Blob([JSON.stringify(res.exportData, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'perimeter-account-export.json';
        a.click();
        URL.revokeObjectURL(url);
      }
      clearSession();
      queryClient.clear();
      navigate('/login', { replace: true });
    },
  });

  const handleEnableWebPush = async () => {
    if (USE_MOCKS) {
      setPushStatus('Demo alerts enabled');
      return;
    }
    if (typeof Notification === 'undefined') {
      setPushStatus('Browser notifications not supported');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setPushStatus('Notification permission denied');
      return;
    }
    const tokenKey = 'perimeter_web_device_token_v1';
    let token = window.localStorage.getItem(tokenKey);
    if (!token) {
      token = `web-${crypto.randomUUID()}`;
      window.localStorage.setItem(tokenKey, token);
    }
    await apiClient.registerDeviceToken({ platform: 'web', token });
    setPushStatus('Device registered for alerts');
  };

  const handleLogout = async () => {
    if (refreshToken && !USE_MOCKS) {
      await apiClient.logout(refreshToken).catch(() => {});
    }
    clearSession();
    queryClient.clear();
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
    <div className="mx-auto max-w-2xl space-y-5 p-4">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-text-muted">
          Account, privacy, map, tracking, units, and preferences.
        </p>
      </div>

      {/* Account & Privacy & Notifications Quick Links */}
      <section className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-bg-surface">
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <UserCheck className="h-4 w-4 text-territory-player" />
            <div>
              <p className="text-sm font-medium">Account</p>
              <p className="text-xs text-text-muted">@{user?.username ?? 'atul_runner'}</p>
            </div>
          </div>
          <Link to="/profile">
            <Button variant="ghost" size="sm">
              View Profile
            </Button>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <Shield className="h-4 w-4 text-territory-protected" />
            <div>
              <p className="text-sm font-medium">Privacy</p>
              <p className="text-xs text-text-muted">
                Visibility &amp; live location controls
              </p>
            </div>
          </div>
          <Link to="/privacy">
            <Button variant="secondary" size="sm">
              Manage
            </Button>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <Bell className="h-4 w-4 text-territory-capture" />
            <div>
              <p className="text-sm font-medium">Notifications</p>
              <p className="text-xs text-text-muted">
                {pushStatus ?? 'Attack alerts & capture updates'}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => void handleEnableWebPush()}>
              Enable Push
            </Button>
            <Link to="/notifications">
              <Button variant="ghost" size="sm">
                View Alerts
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Map, Activity Tracking, Units & Appearance */}
      <section className="space-y-4 rounded-xl border border-border-subtle bg-bg-surface p-5">
        <h2 className="text-label">Map, Tracking &amp; Appearance</h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Units</p>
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
            <p className="text-xs text-text-muted">Dark-first tactical basemap preset</p>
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
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-territory-player" />
            <div>
              <p className="text-sm font-medium">Activity Tracking</p>
              <p className="text-xs text-text-muted">High-precision outdoor GPS &amp; wake lock</p>
            </div>
          </div>
          <Badge tone="player">Enabled</Badge>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-border-subtle pt-4">
          <div>
            <p className="text-sm font-medium">Appearance · Reduced Motion</p>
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

      {/* Security, Help, About */}
      <section className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-bg-surface">
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <Lock className="h-4 w-4 text-text-secondary" />
            <div>
              <p className="text-sm font-medium">Security</p>
              <p className="text-xs text-text-muted">200m home endpoint privacy trim active</p>
            </div>
          </div>
          <Badge tone="protected">Protected</Badge>
        </div>
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <HelpCircle className="h-4 w-4 text-text-secondary" />
            <div>
              <p className="text-sm font-medium">Help</p>
              <p className="text-xs text-text-muted">Replay territory &amp; capture briefing</p>
            </div>
          </div>
          <Link to="/onboarding">
            <Button variant="ghost" size="sm">
              View Guide
            </Button>
          </Link>
        </div>
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <Info className="h-4 w-4 text-text-secondary" />
            <div>
              <p className="text-sm font-medium">About Perimeter</p>
              <p className="text-xs text-text-muted">v0.1.0 · GPS Territory Control</p>
            </div>
          </div>
        </div>
      </section>

      {/* Log Out / Delete */}
      <section className="space-y-3 rounded-xl border border-border-subtle bg-bg-surface p-5">
        <h2 className="text-label">Session</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" leftIcon={<LogOut className="h-4 w-4" />} onClick={handleLogout}>
            Log Out
          </Button>
          <Button
            variant="danger"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => setDeleteOpen(true)}
          >
            Export &amp; Delete Account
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
