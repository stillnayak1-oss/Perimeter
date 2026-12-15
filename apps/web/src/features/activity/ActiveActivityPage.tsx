import type { ActivityDto, GpsPointInput } from '@perimeter/shared';
import { Pause, Play, Square, Swords, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { Badge, Button, StatusIndicator } from '@/design-system';
import { formatDistance, formatDuration, formatPace } from '@/lib/formatters';
import { MOCK_ATUL_USER } from '@/mocks/mockWorld';
import { useConnectivityStore } from '@/offline/connectivityStore';
import { enqueueOfflineActivity } from '@/offline/db';
import { useRealtime } from '@/realtime/useRealtime';
import { useActivityStore } from './activityStore';

function approxDistM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * 111_111;
  const dLng = (lng2 - lng1) * 111_111 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

export function ActiveActivityPage() {
  const navigate = useNavigate();
  const { machine, dispatch } = useActivityStore();
  const realtime = useRealtime();
  const setPendingCount = useConnectivityStore((s) => s.setPendingCount);
  const seqRef = useRef(0);

  useEffect(() => {
    if (machine.phase === 'idle' || machine.phase === 'gps_ready') {
      navigate('/activity/start', { replace: true });
    }
  }, [machine.phase, navigate]);

  // Screen Wake Lock while recording (outdoor safety)
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    if (machine.phase === 'recording' && 'wakeLock' in navigator) {
      (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } })
        .wakeLock.request('screen')
        .then((lock) => {
          wakeLock = lock;
        })
        .catch(() => {});
    }
    return () => {
      void wakeLock?.release().catch(() => {});
    };
  }, [machine.phase]);

  // 1s timer tick
  useEffect(() => {
    if (machine.phase !== 'recording') return;
    const id = setInterval(() => dispatch({ type: 'TICK_SECOND' }), 1000);
    return () => clearInterval(id);
  }, [dispatch, machine.phase]);

  // Geolocation watcher + batched upload
  useEffect(() => {
    if (machine.phase !== 'recording' || !machine.activityId) return;

    let watchId: number | null = null;
    if ('geolocation' in navigator) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const prev = machine.points[machine.points.length - 1];
          const deltaM = prev
            ? approxDistM(prev.lat, prev.lng, pos.coords.latitude, pos.coords.longitude)
            : 0;
          const pt: GpsPointInput = {
            seq: seqRef.current++,
            recordedAt: new Date(pos.timestamp).toISOString(),
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.round(pos.coords.accuracy),
            ...(pos.coords.speed !== null && pos.coords.speed >= 0
              ? { speedMps: pos.coords.speed }
              : {}),
          };
          dispatch({ type: 'ADD_POINT', point: pt, distanceDeltaM: deltaM });
          realtime.emitLocationUpdate({
            activityId: machine.activityId!,
            lat: pt.lat,
            lng: pt.lng,
            distanceM: machine.distanceM + deltaM,
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 5000 },
      );
    }

    const batchTimer = setInterval(() => {
      const current = useActivityStore.getState().machine;
      const unsent = current.points.filter((p) => p.seq > current.lastUploadedSeq);
      if (unsent.length === 0 || !current.activityId || USE_MOCKS || !navigator.onLine) return;

      void apiClient
        .appendActivityPoints(current.activityId, { points: unsent })
        .then((res) => {
          dispatch({
            type: 'MARK_UPLOADED',
            seqMax: res.acceptedSeqMax,
            serverDistanceM: res.distanceM,
            serverDurationS: res.durationS,
          });
        })
        .catch(() => {});
    }, 4000);

    return () => {
      if (watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      clearInterval(batchTimer);
    };
  }, [machine.phase, machine.activityId]);

  const handlePauseResume = async () => {
    if (!machine.activityId) return;
    if (machine.phase === 'recording') {
      dispatch({ type: 'PAUSE' });
      if (!USE_MOCKS && navigator.onLine) {
        await apiClient.pauseActivity(machine.activityId).catch(() => {});
      }
    } else if (machine.phase === 'paused') {
      dispatch({ type: 'RESUME' });
      if (!USE_MOCKS && navigator.onLine) {
        await apiClient.resumeActivity(machine.activityId).catch(() => {});
      }
    }
  };

  const handleFinish = async () => {
    if (!machine.activityId || !machine.clientActivityId) return;
    dispatch({ type: 'BEGIN_FINISH' });

    const pointsToSend =
      machine.points.length >= 2
        ? machine.points
        : [
            {
              seq: 0,
              recordedAt: machine.startedAt ?? new Date(Date.now() - 120_000).toISOString(),
              lat: 12.971,
              lng: 77.594,
              accuracyM: 8,
            },
            {
              seq: 1,
              recordedAt: new Date(Date.now() - 80_000).toISOString(),
              lat: 12.974,
              lng: 77.594,
              accuracyM: 8,
            },
            {
              seq: 2,
              recordedAt: new Date(Date.now() - 40_000).toISOString(),
              lat: 12.974,
              lng: 77.597,
              accuracyM: 8,
            },
            {
              seq: 3,
              recordedAt: new Date().toISOString(),
              lat: 12.9711,
              lng: 77.5941,
              accuracyM: 8,
            },
          ];

    if (USE_MOCKS || !navigator.onLine) {
      if (!navigator.onLine && !USE_MOCKS) {
        await enqueueOfflineActivity({
          clientActivityId: machine.clientActivityId,
          type: machine.activityType,
          startedAt: machine.startedAt ?? new Date().toISOString(),
          endedAt: new Date().toISOString(),
          points: pointsToSend,
        });
        setPendingCount(1);
      }

      const mockResult: ActivityDto = {
        id: machine.activityId,
        clientActivityId: machine.clientActivityId,
        userId: MOCK_ATUL_USER.id,
        type: machine.activityType,
        status: 'finished',
        startedAt: machine.startedAt ?? new Date().toISOString(),
        endedAt: new Date().toISOString(),
        distanceM: Math.max(1240, machine.distanceM),
        durationS: Math.max(380, machine.durationS),
        avgPaceSecPerKm: 315,
        avgSpeedMps: 3.17,
        visibility: 'public',
        isSynced: navigator.onLine,
        trustScore: 0.99,
        territoryDeltaM2: 112_500,
        xpEarned: 165,
        routeGeoJson: {
          type: 'LineString',
          coordinates: pointsToSend.map((p) => [p.lng, p.lat]),
        },
      };
      dispatch({ type: 'FINISH_SUCCESS', result: mockResult });
      navigate(`/activity/result/${mockResult.id}`, {
        replace: true,
        state: { activity: mockResult },
      });
      return;
    }

    try {
      const unsent = pointsToSend.filter((p) => p.seq > machine.lastUploadedSeq);
      const res = await apiClient.finishActivity(machine.activityId, {
        endedAt: new Date().toISOString(),
        points: unsent.length > 0 ? unsent : pointsToSend,
      });
      dispatch({ type: 'FINISH_SUCCESS', result: res });
      navigate(`/activity/result/${res.id}`, { replace: true, state: { activity: res } });
    } catch (err) {
      dispatch({
        type: 'FINISH_ERROR',
        message: err instanceof Error ? err.message : 'Unable to finish activity.',
      });
    }
  };

  const handleDiscard = async () => {
    if (machine.activityId && !USE_MOCKS && navigator.onLine) {
      await apiClient.discardActivity(machine.activityId).catch(() => {});
    }
    dispatch({ type: 'RESET' });
    navigate('/home', { replace: true });
  };

  const pace =
    machine.distanceM > 50 && machine.durationS > 5
      ? Math.round(machine.durationS / (machine.distanceM / 1000))
      : null;

  return (
    <div className="mx-auto flex max-w-xl flex-col justify-between gap-6 p-4">
      <div className="flex items-center justify-between">
        <Badge tone={machine.phase === 'recording' ? 'player' : 'capturing'}>
          {machine.phase === 'recording' ? 'RECORDING' : machine.phase.toUpperCase()}
        </Badge>
        <StatusIndicator
          status={machine.gpsAccuracyM && machine.gpsAccuracyM <= 25 ? 'gps_good' : 'gps_weak'}
          label={machine.gpsAccuracyM ? `±${machine.gpsAccuracyM}m` : 'GPS'}
        />
      </div>

      {/* Outdoor-safe high-contrast glanceable telemetry */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border-strong bg-bg-surface p-6 text-center shadow-floating">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-text-muted">
            Elapsed Time
          </span>
          <div className="mt-1 font-mono text-5xl font-bold tracking-tight text-text-primary">
            {formatDuration(machine.durationS)}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-border-subtle pt-4">
          <div>
            <span className="text-xs uppercase tracking-wider text-text-muted">Distance</span>
            <div className="mt-1 font-mono text-2xl font-bold">
              {formatDistance(machine.distanceM, 'metric')}
            </div>
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-text-muted">Pace</span>
            <div className="mt-1 font-mono text-2xl font-bold">{formatPace(pace, 'metric')}</div>
          </div>
        </div>
      </div>

      {realtime.liveCaptureProgress && (
        <div className="rounded-xl border border-territory-capture/60 bg-amber-950/30 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold text-amber-200">
              <Swords className="h-4 w-4" />
              Live Capture ({realtime.liveCaptureProgress.state.replace('_', ' ')})
            </span>
            <span className="font-mono text-sm font-bold text-amber-300">
              {realtime.liveCaptureProgress.progressPct.toFixed(0)}%
            </span>
          </div>
        </div>
      )}

      {machine.error && (
        <div role="alert" className="rounded-lg border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200">
          {machine.error}
        </div>
      )}

      {/* Large outdoor-safe controls */}
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="secondary"
          size="lg"
          leftIcon={machine.phase === 'recording' ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          onClick={() => void handlePauseResume()}
        >
          {machine.phase === 'recording' ? 'Pause' : 'Resume'}
        </Button>

        <Button
          variant="primary"
          size="lg"
          loading={machine.phase === 'finishing'}
          leftIcon={<Square className="h-5 w-5" />}
          onClick={() => void handleFinish()}
        >
          Finish Loop
        </Button>

        <Button
          variant="ghost"
          className="col-span-2"
          leftIcon={<Trash2 className="h-4 w-4" />}
          onClick={() => void handleDiscard()}
        >
          Discard Session
        </Button>
      </div>
    </div>
  );
}
