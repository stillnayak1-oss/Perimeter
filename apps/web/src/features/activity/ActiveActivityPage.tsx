import type { ActivityDto, GeoJsonGeometry, GpsPointInput, TerritoryFeatureCollection } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play, Square, Swords, Trash2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { ActivityMetric, Badge, Button, Skeleton, StatusIndicator } from '@/design-system';
import { useAuthStore } from '@/features/auth/authStore';
import { formatDistance, formatDuration, formatPace } from '@/lib/formatters';
import {
  MOCK_ATUL_USER,
  MOCK_CURRENT_LOCATION,
  MOCK_LIVE_ROUTE,
  MOCK_TERRITORIES_COLLECTION,
} from '@/mocks/mockWorld';
import { useConnectivityStore } from '@/offline/connectivityStore';
import { enqueueOfflineActivity } from '@/offline/db';
import { useRealtime } from '@/realtime/useRealtime';
import { useActivityStore } from './activityStore';

const LazyMapView = lazy(() => import('@/map/MapView').then((m) => ({ default: m.MapView })));

const SIM_LOOP: Array<[number, number]> = [
  [77.593, 12.973],
  [77.597, 12.972],
  [77.601, 12.973],
  [77.605, 12.974],
  [77.608, 12.976],
  [77.606, 12.979],
  [77.601, 12.98],
  [77.596, 12.978],
  [77.593, 12.974],
];

function approxDistM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * 111_111;
  const dLng = (lng2 - lng1) * 111_111 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

export function ActiveActivityPage() {
  const navigate = useNavigate();
  const { machine, dispatch } = useActivityStore();
  const viewer = useAuthStore((s) => s.user);
  const realtime = useRealtime();
  const setPendingCount = useConnectivityStore((s) => s.setPendingCount);
  const seqRef = useRef(0);

  const lastPoint = machine.points[machine.points.length - 1];
  const liveBbox = lastPoint
    ? `${(lastPoint.lng - 0.03).toFixed(4)},${(lastPoint.lat - 0.03).toFixed(4)},${(lastPoint.lng + 0.03).toFixed(4)},${(lastPoint.lat + 0.03).toFixed(4)}`
    : null;

  const territoriesQuery = useQuery({
    queryKey: queryKeys.mapTerritories(liveBbox ?? 'default', 14),
    enabled: !USE_MOCKS && Boolean(liveBbox),
    queryFn: () => apiClient.getMapTerritories({ bbox: liveBbox!, zoom: 14 }),
  });

  useEffect(() => {
    if (machine.phase === 'idle' || machine.phase === 'gps_ready') {
      navigate('/activity/start', { replace: true });
    }
  }, [machine.phase, navigate]);

  // Screen Wake Lock while recording (outdoor safety)
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    if (machine.phase === 'recording' && 'wakeLock' in navigator) {
      (
        navigator as unknown as {
          wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
        }
      ).wakeLock
        .request('screen')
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

  // Mock route progression for visual live-map demo when USE_MOCKS is active
  useEffect(() => {
    if (!USE_MOCKS || machine.phase !== 'recording') return;
    const simTimer = setInterval(() => {
      const idx = seqRef.current % SIM_LOOP.length;
      const [lng, lat] = SIM_LOOP[idx]!;
      const prev = useActivityStore.getState().machine.points.slice(-1)[0];
      const deltaM = prev ? Math.max(48, approxDistM(prev.lat, prev.lng, lat, lng)) : 65;
      dispatch({
        type: 'ADD_POINT',
        point: {
          seq: seqRef.current++,
          recordedAt: new Date().toISOString(),
          lat,
          lng,
          accuracyM: 6,
          speedMps: 3.1,
        },
        distanceDeltaM: deltaM,
      });
    }, 2000);
    return () => clearInterval(simTimer);
  }, [dispatch, machine.phase]);

  // Geolocation watcher + batched upload when using live API
  useEffect(() => {
    if (USE_MOCKS || machine.phase !== 'recording' || !machine.activityId) return;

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
      if (unsent.length === 0 || !current.activityId || !navigator.onLine) return;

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
        : SIM_LOOP.slice(0, 5).map(([lng, lat], idx) => ({
            seq: idx,
            recordedAt: new Date(Date.now() - (4 - idx) * 30_000).toISOString(),
            lat,
            lng,
            accuracyM: 8,
          }));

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

      const offlineResult: ActivityDto = {
        id: machine.activityId,
        clientActivityId: machine.clientActivityId,
        userId: USE_MOCKS ? MOCK_ATUL_USER.id : viewer?.id ?? 'offline',
        type: machine.activityType,
        status: 'finished',
        startedAt: machine.startedAt ?? new Date().toISOString(),
        endedAt: new Date().toISOString(),
        distanceM: USE_MOCKS ? Math.max(8720, machine.distanceM) : machine.distanceM,
        durationS: USE_MOCKS ? Math.max(3138, machine.durationS) : machine.durationS,
        avgPaceSecPerKm:
          machine.distanceM > 50 && machine.durationS > 5
            ? Math.round(machine.durationS / (machine.distanceM / 1000))
            : null,
        avgSpeedMps:
          machine.durationS > 0 ? Math.round((machine.distanceM / machine.durationS) * 100) / 100 : null,
        visibility: 'public',
        isSynced: USE_MOCKS ? navigator.onLine : false,
        trustScore: 1.0,
        territoryDeltaM2: USE_MOCKS ? 3_420_000 : 0,
        xpEarned: USE_MOCKS ? 245 : 0,
        routeGeoJson: {
          type: 'LineString',
          coordinates: pointsToSend.map((p) => [p.lng, p.lat]),
        },
      };
      dispatch({ type: 'FINISH_SUCCESS', result: offlineResult });
      navigate(`/activity/result/${offlineResult.id}`, {
        replace: true,
        state: { activity: offlineResult },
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
      : 360;

  const liveRouteGeometry: GeoJsonGeometry | null = useMemo(() => {
    if (machine.points.length >= 2) {
      return {
        type: 'LineString',
        coordinates: machine.points.map((p) => [p.lng, p.lat]),
      };
    }
    return USE_MOCKS ? MOCK_LIVE_ROUTE : null;
  }, [machine.points]);

  const currentPos: [number, number] | null = useMemo(() => {
    const last = machine.points[machine.points.length - 1];
    if (last) return [last.lng, last.lat];
    return USE_MOCKS ? MOCK_CURRENT_LOCATION : null;
  }, [machine.points]);

  const emptyCollection: TerritoryFeatureCollection = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: [],
      meta: { zoom: 14, simplifiedTolerance: 0.0001, truncated: false },
    }),
    [],
  );

  const modeTitle =
    machine.activityType === 'run'
      ? 'RUNNING'
      : machine.activityType === 'walk'
        ? 'WALKING'
        : 'RIDING';

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 p-2 sm:p-4">
      {/* Top Status Bar (§17) */}
      <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-bold tracking-wider text-text-primary">
            {modeTitle}
          </span>
          <Badge tone={machine.phase === 'recording' ? 'player' : 'capturing'}>
            {machine.phase === 'recording' ? '● LIVE' : 'PAUSED'}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <StatusIndicator
            status={machine.gpsAccuracyM && machine.gpsAccuracyM <= 25 ? 'gps_good' : 'gps_weak'}
            label={machine.gpsAccuracyM ? `±${machine.gpsAccuracyM}m` : 'GPS'}
          />
          <Button
            variant="capture"
            size="sm"
            leftIcon={<Swords className="h-4 w-4" />}
            onClick={() => navigate('/capture')}
          >
            Capture Zone
          </Button>
        </div>
      </div>

      {/* Main Live Map (§17) */}
      <div className="relative h-64 overflow-hidden rounded-2xl border border-border-strong bg-bg-canvas sm:h-80">
        <Suspense fallback={<Skeleton className="h-full w-full" label="Loading live route map" />}>
          <LazyMapView
            territories={USE_MOCKS ? MOCK_TERRITORIES_COLLECTION : territoriesQuery.data ?? emptyCollection}
            activeRoute={liveRouteGeometry}
            currentLocation={currentPos}
            showPlayers={false}
          />
        </Suspense>
      </div>

      {realtime.liveCaptureProgress && (
        <div className="rounded-xl border border-territory-capture/60 bg-amber-950/30 p-3">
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

      {/* Outdoor-Safe Glanceable Telemetry (§17 & §42) */}
      <div className="rounded-2xl border border-border-strong bg-bg-surface p-5 shadow-floating">
        <div className="grid grid-cols-3 gap-4 text-center sm:text-left">
          <ActivityMetric
            label="Distance"
            value={formatDistance(machine.distanceM, 'metric')}
            highlight
          />
          <ActivityMetric label="Time" value={formatDuration(machine.durationS)} />
          <ActivityMetric label="Pace" value={formatPace(pace, 'metric')} />
        </div>

        {machine.error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200"
          >
            {machine.error}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button
            variant="secondary"
            size="lg"
            leftIcon={
              machine.phase === 'recording' ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5" />
              )
            }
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
            Finish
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
    </div>
  );
}
