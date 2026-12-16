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
import { bboxAround, getSavedLocation, haversineMeters, saveLocation } from '@/lib/geo';
import {
  MOCK_ATUL_USER,
  MOCK_CURRENT_LOCATION,
  MOCK_LIVE_ROUTE,
  MOCK_SETTINGS,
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

export function ActiveActivityPage() {
  const navigate = useNavigate();
  const { machine, dispatch } = useActivityStore();
  const viewer = useAuthStore((s) => s.user);
  const realtime = useRealtime();
  const setPendingCount = useConnectivityStore((s) => s.setPendingCount);
  const simSeqRef = useRef(0);

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });
  const units = settingsQuery.data?.units ?? 'metric';

  const fallbackSavedLocation = useMemo(() => (USE_MOCKS ? null : getSavedLocation()), []);
  const lastPoint = machine.points[machine.points.length - 1];
  const currentPos: [number, number] | null = useMemo(() => {
    if (lastPoint) return [lastPoint.lng, lastPoint.lat];
    if (machine.initialLocation) return machine.initialLocation;
    if (fallbackSavedLocation) return fallbackSavedLocation;
    return USE_MOCKS ? MOCK_CURRENT_LOCATION : null;
  }, [fallbackSavedLocation, lastPoint, machine.initialLocation]);

  const liveBbox = currentPos ? bboxAround(currentPos[0], currentPos[1], 0.03) : null;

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

  // Wall-clock synced 1s timer tick (resilient to background throttling)
  useEffect(() => {
    if (machine.phase !== 'recording') return;
    dispatch({ type: 'TICK_SECOND' });
    const id = setInterval(() => dispatch({ type: 'TICK_SECOND' }), 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        dispatch({ type: 'TICK_SECOND' });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [dispatch, machine.phase]);

  // Mock route progression for visual live-map demo when USE_MOCKS is active
  useEffect(() => {
    if (!USE_MOCKS || machine.phase !== 'recording') return;
    const simTimer = setInterval(() => {
      const idx = simSeqRef.current % SIM_LOOP.length;
      const [lng, lat] = SIM_LOOP[idx]!;
      const prev = useActivityStore.getState().machine.points.slice(-1)[0];
      const deltaM = prev ? Math.max(48, haversineMeters(prev.lat, prev.lng, lat, lng)) : 65;
      dispatch({
        type: 'ADD_POINT',
        point: {
          seq: simSeqRef.current++,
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
      const handlePosition = (pos: GeolocationPosition) => {
        const current = useActivityStore.getState().machine;
        if (current.phase !== 'recording') return;

        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracyM = Math.max(1, Math.round(pos.coords.accuracy || 10));
        saveLocation([lng, lat]);

        const prev = current.points[current.points.length - 1];
        if (prev) {
          // Reject coarse network jumps once a GPS fix already exists
          if (accuracyM > 90 && (prev.accuracyM ?? 20) <= 50) {
            return;
          }
          const deltaM = haversineMeters(prev.lat, prev.lng, lat, lng);
          const speed = pos.coords.speed;
          // Ignore micro GPS drift while stationary, but capture real walking/zig-zag movement (>= 2.5m)
          const minMoveM = Math.max(2.5, Math.min(8, accuracyM * 0.25));
          if (deltaM < minMoveM && (speed === null || speed < 0.4)) {
            return;
          }

          const prevTs = Date.parse(prev.recordedAt);
          const rawTs = pos.timestamp || Date.now();
          const monotonicTs = Math.max(rawTs, Number.isFinite(prevTs) ? prevTs + 1 : rawTs);

          const pt: GpsPointInput = {
            seq: prev.seq + 1,
            recordedAt: new Date(monotonicTs).toISOString(),
            lat,
            lng,
            accuracyM,
            ...(speed !== null && speed >= 0 ? { speedMps: speed } : {}),
            ...(pos.coords.altitude !== null ? { altitudeM: pos.coords.altitude } : {}),
          };
          dispatch({ type: 'ADD_POINT', point: pt, distanceDeltaM: deltaM });
          realtime.emitLocationUpdate({
            activityId: current.activityId!,
            lat: pt.lat,
            lng: pt.lng,
            distanceM: current.distanceM + deltaM,
          });
        } else {
          const pt: GpsPointInput = {
            seq: 0,
            recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
            lat,
            lng,
            accuracyM,
            ...(pos.coords.speed !== null && pos.coords.speed >= 0
              ? { speedMps: pos.coords.speed }
              : {}),
            ...(pos.coords.altitude !== null ? { altitudeM: pos.coords.altitude } : {}),
          };
          dispatch({ type: 'ADD_POINT', point: pt, distanceDeltaM: 0 });
          realtime.emitLocationUpdate({
            activityId: current.activityId!,
            lat: pt.lat,
            lng: pt.lng,
            distanceM: current.distanceM,
          });
        }
      };

      // Request an immediate fix so map & starting point appear right away
      navigator.geolocation.getCurrentPosition(handlePosition, () => {}, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 10_000,
      });

      watchId = navigator.geolocation.watchPosition(
        handlePosition,
        () => {},
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10_000 },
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
  }, [dispatch, machine.phase, machine.activityId, realtime]);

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
    const nowMs = Date.now();
    dispatch({ type: 'BEGIN_FINISH', nowMs });

    const latestState = useActivityStore.getState().machine;
    const finalDurationS = latestState.durationS;
    const pointsToSend =
      USE_MOCKS && latestState.points.length < 2
        ? SIM_LOOP.slice(0, 5).map(([lng, lat], idx) => ({
            seq: idx,
            recordedAt: new Date(nowMs - (4 - idx) * 30_000).toISOString(),
            lat,
            lng,
            accuracyM: 8,
          }))
        : latestState.points;

    if (USE_MOCKS || !navigator.onLine) {
      if (!navigator.onLine && !USE_MOCKS) {
        await enqueueOfflineActivity({
          clientActivityId: latestState.clientActivityId!,
          type: latestState.activityType,
          startedAt: latestState.startedAt ?? new Date().toISOString(),
          endedAt: new Date(nowMs).toISOString(),
          points: pointsToSend,
        });
        setPendingCount(1);
      }

      const offlineDistanceM = USE_MOCKS
        ? Math.max(8720, latestState.distanceM)
        : latestState.distanceM;
      const offlineDurationS = USE_MOCKS
        ? Math.max(3138, finalDurationS)
        : finalDurationS;

      const offlineResult: ActivityDto = {
        id: latestState.activityId!,
        clientActivityId: latestState.clientActivityId!,
        userId: USE_MOCKS ? MOCK_ATUL_USER.id : viewer?.id ?? 'offline',
        type: latestState.activityType,
        status: 'finished',
        startedAt: latestState.startedAt ?? new Date().toISOString(),
        endedAt: new Date(nowMs).toISOString(),
        distanceM: offlineDistanceM,
        durationS: offlineDurationS,
        avgPaceSecPerKm:
          offlineDistanceM >= 20 && offlineDurationS >= 5
            ? Math.round(offlineDurationS / (offlineDistanceM / 1000))
            : null,
        avgSpeedMps:
          offlineDurationS > 0
            ? Math.round((offlineDistanceM / offlineDurationS) * 100) / 100
            : null,
        visibility: 'public',
        isSynced: USE_MOCKS ? navigator.onLine : false,
        trustScore: 1.0,
        territoryDeltaM2: USE_MOCKS ? 3_420_000 : 0,
        xpEarned: USE_MOCKS ? 245 : 0,
        routeGeoJson:
          pointsToSend.length >= 2
            ? {
                type: 'LineString',
                coordinates: pointsToSend.map((p) => [p.lng, p.lat]),
              }
            : null,
      };
      dispatch({ type: 'FINISH_SUCCESS', result: offlineResult });
      navigate(`/activity/result/${offlineResult.id}`, {
        replace: true,
        state: { activity: offlineResult },
      });
      return;
    }

    try {
      const unsent = pointsToSend.filter((p) => p.seq > latestState.lastUploadedSeq);
      const res = await apiClient.finishActivity(latestState.activityId!, {
        endedAt: new Date(nowMs).toISOString(),
        durationS: finalDurationS,
        ...(unsent.length > 0 ? { points: unsent } : {}),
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
    machine.distanceM >= 20 && machine.durationS >= 5
      ? Math.round(machine.durationS / (machine.distanceM / 1000))
      : null;

  const liveRouteGeometry: GeoJsonGeometry | null = useMemo(() => {
    if (machine.points.length >= 2) {
      return {
        type: 'LineString',
        coordinates: machine.points.map((p) => [p.lng, p.lat]),
      };
    }
    return USE_MOCKS ? MOCK_LIVE_ROUTE : null;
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
            center={currentPos ?? undefined}
            zoom={15.2}
            followLocation
            mapStyle={settingsQuery.data?.mapStyle}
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
            value={formatDistance(machine.distanceM, units)}
            highlight
          />
          <ActivityMetric label="Time" value={formatDuration(machine.durationS)} />
          <ActivityMetric label="Pace" value={formatPace(pace, units)} />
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
