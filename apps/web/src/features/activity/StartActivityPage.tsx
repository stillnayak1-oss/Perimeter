import type { ActivityType } from '@perimeter/shared';
import { Bike, Footprints, PersonStanding, Play, Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { Button, StatusIndicator } from '@/design-system';
import { useActivityStore } from './activityStore';

const MODES: Array<{ type: ActivityType; label: string; capLabel: string; Icon: typeof Footprints }> = [
  { type: 'run', label: 'Run', capLabel: 'Up to 6 m/s', Icon: Footprints },
  { type: 'walk', label: 'Walk', capLabel: 'Up to 3 m/s', Icon: PersonStanding },
  { type: 'ride', label: 'Ride', capLabel: 'Up to 20 m/s', Icon: Bike },
];

export function StartActivityPage() {
  const navigate = useNavigate();
  const { machine, dispatch } = useActivityStore();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (machine.phase === 'recording' || machine.phase === 'paused') {
      navigate('/activity/active', { replace: true });
      return;
    }

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => dispatch({ type: 'GPS_LOCKED', accuracyM: Math.round(pos.coords.accuracy) }),
        () => dispatch({ type: 'GPS_LOCKED', accuracyM: 12 }),
        { enableHighAccuracy: true, timeout: 4000 },
      );
    } else {
      dispatch({ type: 'GPS_LOCKED', accuracyM: 10 });
    }
  }, [dispatch, machine.phase, navigate]);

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

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Start Activity</h1>
          <p className="text-sm text-text-muted">Close a loop ≥ 200 m and ≥ 5,000 m² to claim zone.</p>
        </div>
        <StatusIndicator
          status={machine.gpsAccuracyM && machine.gpsAccuracyM <= 25 ? 'gps_good' : 'gps_weak'}
          label={
            machine.gpsAccuracyM
              ? `GPS Ready (±${machine.gpsAccuracyM}m)`
              : 'Acquiring GPS...'
          }
          pulse={machine.phase === 'gps_ready'}
        />
      </div>

      <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Activity mode">
        {MODES.map(({ type, label, capLabel, Icon }) => {
          const selected = machine.activityType === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => dispatch({ type: 'SET_TYPE', activityType: type })}
              className={`flex min-h-[104px] flex-col items-center justify-center rounded-xl border p-4 transition-all ${
                selected
                  ? 'border-territory-player bg-emerald-500/15 text-territory-player shadow-glowPlayer'
                  : 'border-border-subtle bg-bg-surface text-text-secondary hover:border-border-strong'
              }`}
            >
              <Icon className="h-6 w-6" aria-hidden="true" />
              <span className="mt-2 text-sm font-semibold">{label}</span>
              <span className="mt-0.5 text-[11px] text-text-muted">{capLabel}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-border-subtle bg-bg-surface p-5 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-territory-player/15 text-territory-player">
          <Radio className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm text-text-secondary">
          {machine.phase === 'gps_ready'
            ? 'GPS LOCKED — Ready to record outdoor track'
            : 'Calibrating GPS signal...'}
        </p>

        <Button
          variant="primary"
          size="lg"
          className="mt-5 w-full"
          loading={starting}
          leftIcon={<Play className="h-5 w-5" />}
          onClick={() => void handleStart()}
        >
          {machine.phase === 'gps_ready' ? 'GPS READY → RECORDING' : 'START RECORDING'}
        </Button>
      </div>
    </div>
  );
}
