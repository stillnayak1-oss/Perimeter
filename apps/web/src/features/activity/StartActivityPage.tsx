import type { ActivityType } from '@perimeter/shared';
import {
  Bike,
  Check,
  ChevronDown,
  ChevronUp,
  Footprints,
  PersonStanding,
  Play,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { ActivityMetric, Button, StatusIndicator } from '@/design-system';
import {
  checkLocationPermission,
  classifyGeolocationError,
  getCurrentPositionWithFallback,
  getSavedLocation,
  saveLocation,
} from '@/lib/geo';
import { useActivityStore } from './activityStore';

const MODES: Array<{
  type: ActivityType;
  label: string;
  subtitle: string;
  Icon: typeof Footprints;
}> = [
  {
    type: 'run',
    label: 'RUN',
    subtitle: 'Create territory while running',
    Icon: Footprints,
  },
  {
    type: 'walk',
    label: 'WALK',
    subtitle: 'Create territory while walking',
    Icon: PersonStanding,
  },
  {
    type: 'ride',
    label: 'RIDE',
    subtitle: 'Create territory while riding',
    Icon: Bike,
  },
];

export function StartActivityPage() {
  const navigate = useNavigate();
  const { machine, dispatch } = useActivityStore();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'acquiring' | 'ready' | 'denied' | 'error'>(
    USE_MOCKS ? 'ready' : 'acquiring',
  );
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoPause, setAutoPause] = useState(true);
  const [audioCues, setAudioCues] = useState(true);

  const acquireGps = useCallback(async () => {
    if (USE_MOCKS) {
      dispatch({ type: 'GPS_LOCKED', accuracyM: 8 });
      setGpsStatus('ready');
      setGpsErrorMsg(null);
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('error');
      setGpsErrorMsg('Geolocation is not supported on this device/browser.');
      return;
    }

    setGpsStatus('acquiring');
    const perm = await checkLocationPermission();
    if (perm === 'denied') {
      const saved = getSavedLocation();
      if (saved) {
        dispatch({ type: 'GPS_LOCKED', accuracyM: 50, location: saved });
      }
      setGpsStatus('denied');
      setGpsErrorMsg(
        'Location permission blocked. Allow Location in your browser/site settings, then tap Retry GPS.',
      );
      return;
    }

    try {
      const pos = await getCurrentPositionWithFallback(10_000);
      const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
      saveLocation(coords);
      dispatch({
        type: 'GPS_LOCKED',
        accuracyM: Math.max(1, Math.round(pos.coords.accuracy || 10)),
        location: coords,
      });
      setGpsStatus('ready');
      setGpsErrorMsg(null);
    } catch (err) {
      const info = classifyGeolocationError(
        (err ?? {}) as { code?: number; message?: string },
      );
      const saved = getSavedLocation();
      if (saved) {
        dispatch({ type: 'GPS_LOCKED', accuracyM: 50, location: saved });
      }
      setGpsStatus(info.kind === 'denied' ? 'denied' : 'error');
      setGpsErrorMsg(info.message);
    }
  }, [dispatch]);

  useEffect(() => {
    if (machine.phase === 'recording' || machine.phase === 'paused') {
      navigate('/activity/active', { replace: true });
      return;
    }

    void acquireGps();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void acquireGps();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [acquireGps, machine.phase, navigate]);

  const handleStart = async () => {
    setStarting(true);
    setError(null);
    const clientActivityId = crypto.randomUUID();
    const startedAt = new Date().toISOString();

    try {
      if (USE_MOCKS || !navigator.onLine) {
        dispatch({
          type: 'START_RECORDING',
          activityId: clientActivityId,
          clientActivityId,
          startedAt,
        });
        navigate('/activity/active', { replace: true });
        return;
      }

      const created = await apiClient.startActivity({
        clientActivityId,
        type: machine.activityType,
        startedAt,
      });
      dispatch({
        type: 'START_RECORDING',
        activityId: created.id,
        clientActivityId,
        startedAt: created.startedAt,
      });
      navigate('/activity/active', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start activity.');
    } finally {
      setStarting(false);
    }
  };

  const selectedLabel = machine.activityType.toUpperCase();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-label text-territory-player">SELECT MOVEMENT</p>
          <h1 className="text-h1 mt-1">Start Activity</h1>
        </div>
        <StatusIndicator
          status={
            gpsStatus === 'denied' || gpsStatus === 'error'
              ? 'gps_weak'
              : machine.gpsAccuracyM && machine.gpsAccuracyM <= 25
                ? 'gps_good'
                : 'gps_weak'
          }
          label={
            gpsStatus === 'denied'
              ? 'GPS Blocked'
              : gpsStatus === 'error'
                ? 'GPS Unavailable'
                : gpsStatus === 'ready' && machine.gpsAccuracyM
                  ? `GPS Ready ✓ (±${machine.gpsAccuracyM}m)`
                  : 'Acquiring GPS...'
          }
          pulse={gpsStatus === 'acquiring'}
        />
      </div>

      {gpsErrorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5 text-xs text-amber-200"
        >
          <span>{gpsErrorMsg}</span>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void acquireGps()}
          >
            Retry GPS
          </Button>
        </div>
      )}

      {/* Mode Selection Cards (§15) */}
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Activity mode">
        {MODES.map(({ type, label, subtitle, Icon }) => {
          const selected = machine.activityType === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => dispatch({ type: 'SET_TYPE', activityType: type })}
              className={`flex min-h-[124px] flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all duration-micro ${
                selected
                  ? 'border-territory-player bg-emerald-500/15 shadow-glowPlayer'
                  : 'border-border-subtle bg-bg-surface hover:border-border-strong hover:bg-bg-elevated'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                    selected
                      ? 'bg-territory-player text-slate-950'
                      : 'bg-bg-elevated text-text-secondary'
                  }`}
                >
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </div>
                {selected && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-territory-player text-slate-950">
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                )}
              </div>

              <div className="mt-3">
                <p className="text-base font-bold tracking-wide text-text-primary">{label}</p>
                <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {/* Pre-Activity Telemetry Preview & Controls (§16) */}
      <div className="rounded-2xl border border-border-strong bg-bg-surface p-5 shadow-card">
        <div className="flex items-center justify-between border-b border-border-subtle pb-4">
          <div>
            <p className="text-label">Pre-Activity Ready</p>
            <h2 className="mt-0.5 text-lg font-bold">{selectedLabel}</h2>
          </div>
          <span className="font-mono text-xs font-semibold text-territory-player">
            {gpsStatus === 'ready'
              ? 'GPS Ready ✓'
              : gpsStatus === 'denied'
                ? 'Permission Needed'
                : gpsStatus === 'error'
                  ? 'GPS Weak'
                  : 'Connecting...'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <ActivityMetric label="Distance" value="0" unit="m" />
          <ActivityMetric label="Estimated Territory" value="—" />
        </div>

        <div className="mt-5 space-y-3">
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            loading={starting}
            leftIcon={<Play className="h-5 w-5" />}
            onClick={() => void handleStart()}
          >
            START {selectedLabel}
          </Button>

          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-border-subtle bg-bg-elevated/60 px-3 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Activity settings
            </span>
            {settingsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {settingsOpen && (
            <div className="space-y-2 rounded-lg border border-border-subtle bg-bg-canvas p-3 text-xs">
              <label className="flex min-h-[36px] cursor-pointer items-center justify-between">
                <span className="text-text-secondary">Auto-pause when stationary</span>
                <input
                  type="checkbox"
                  checked={autoPause}
                  onChange={(e) => setAutoPause(e.target.checked)}
                  className="h-4 w-4 accent-territory-player"
                />
              </label>
              <label className="flex min-h-[36px] cursor-pointer items-center justify-between">
                <span className="text-text-secondary">Capture zone cues</span>
                <input
                  type="checkbox"
                  checked={audioCues}
                  onChange={(e) => setAudioCues(e.target.checked)}
                  className="h-4 w-4 accent-territory-player"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
