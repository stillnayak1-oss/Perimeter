import type { ActivityDto, GeoJsonGeometry, GpsPointInput, TerritoryFeatureCollection } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play, RefreshCw, Square, Swords, Trash2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { ActivityMetric, Badge, Button, Skeleton, StatusIndicator } from '@/design-system';
import { useAuthStore } from '@/features/auth/authStore';
import { formatDistance, formatDuration, formatPace } from '@/lib/formatters';
import {
  bboxAround,
  classifyGeolocationError,
  evaluateGpsMovement,
  getCurrentPositionWithFallback,
  getSavedLocation,
  haversineMeters,
  sanitizeGpsPoint,
  saveLocation,
} from '@/lib/geo';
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
  [76.378, 27.986],
  [76.381, 27.987],
  [76.384, 27.989],
  [76.387, 27.99],
  [76.389, 27.992],
  [76.386, 27.994],
  [76.382, 27.993],
  [76.379, 27.99],
  [76.378, 27.987],
];

export function ActiveActivityPage() {
  const navigate = useNavigate();
  const { machine, dispatch } = useActivityStore();
  const viewer = useAuthStore((s) => s.user);
  const realtime = useRealtime();
  const setPendingCount = useConnectivityStore((s) => s.setPendingCount);
  const simSeqRef = useRef(0);
  const emitLocationRef = useRef(realtime.emitLocationUpdate);
  emitLocationRef.current = realtime.emitLocationUpdate;
  const uploadInFlightRef = useRef(false);
  const [gpsStatus, setGpsStatus] = useState<'ok' | 'acquiring' | 'weak' | 'denied' | 'error'>(
    USE_MOCKS ? 'ok' : 'acquiring',
  );
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const [gpsRetryToken, setGpsRetryToken] = useState(0);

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

  // Screen Wake Lock while recording (re-acquired whenever returning from background)
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    let active = true;

    const requestWakeLock = () => {
      if (!active || machine.phase !== 'recording' || !('wakeLock' in navigator)) return;
      (
        navigator as unknown as {
          wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
        }
      ).wakeLock
        .request('screen')
        .then((lock) => {
          if (active) {
            wakeLock = lock;
          } else {
            void lock.release().catch(() => {});
          }
        })
        .catch(() => {});
    };

    requestWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      void wakeLock?.release().catch(() => {});
    };
  }, [machine.phase]);

  // Wall-clock synced timer tick (resilient to mobile sleep & tab throttling)
  useEffect(() => {
    if (machine.phase !== 'recording') return;
    const syncClock = () => dispatch({ type: 'TICK_SECOND', nowMs: Date.now() });
    syncClock();
    const id = setInterval(syncClock, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncClock);
    window.addEventListener('pageshow', syncClock);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncClock);
      window.removeEventListener('pageshow', syncClock);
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

  // Geolocation watcher + batched upload when using live API (never restart on render ticks!)
  useEffect(() => {
    if (USE_MOCKS || machine.phase !== 'recording' || !machine.activityId) return;

    let disposed = false;
    let watchId: number | null = null;
    let switchedToFallbackWatch = false;

    const handlePosition = (pos: GeolocationPosition) => {
      if (disposed) return;
      const current = useActivityStore.getState().machine;
      if (current.phase !== 'recording' || !current.activityId) return;

      const prev = current.points[current.points.length - 1];
      const prevTs = prev ? Date.parse(prev.recordedAt) : undefined;
      const pt = sanitizeGpsPoint({
        seq: prev ? prev.seq + 1 : 0,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        speed: pos.coords.speed,
        altitude: pos.coords.altitude,
        timestampMs: pos.timestamp,
        minTimestampMs: Number.isFinite(prevTs) ? prevTs : undefined,
      });
      if (!pt) return;

      saveLocation([pt.lng, pt.lat]);
      setGpsErrorMsg(null);
      setGpsStatus(pt.accuracyM <= 35 ? 'ok' : 'weak');

      if (prev) {
        const movement = evaluateGpsMovement(prev, pt, current.activityType);
        if (!movement.accepted) return;

        dispatch({ type: 'ADD_POINT', point: pt, distanceDeltaM: movement.deltaM });
        emitLocationRef.current({
          activityId: current.activityId,
          lat: pt.lat,
          lng: pt.lng,
          distanceM: current.distanceM + movement.deltaM,
        });
      } else {
        dispatch({ type: 'ADD_POINT', point: pt, distanceDeltaM: 0 });
        emitLocationRef.current({
          activityId: current.activityId,
          lat: pt.lat,
          lng: pt.lng,
          distanceM: current.distanceM,
        });
      }
    };

    const startWatcher = (highAccuracy: boolean) => {
      if (!('geolocation' in navigator) || disposed) return;
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
      watchId = navigator.geolocation.watchPosition(
        handlePosition,
        (err) => {
          if (disposed) return;
          const info = classifyGeolocationError(err);
          if (info.kind === 'denied') {
            setGpsStatus('denied');
            setGpsErrorMsg(info.message);
            return;
          }
          // Fall back to balanced accuracy if high-accuracy GPS fails or times out
          if (highAccuracy && !switchedToFallbackWatch) {
            switchedToFallbackWatch = true;
            startWatcher(false);
          } else {
            setGpsStatus('error');
            setGpsErrorMsg(info.message);
          }
        },
        {
          enableHighAccuracy: highAccuracy,
          maximumAge: highAccuracy ? 1000 : 5000,
          timeout: 15_000,
        },
      );
    };

    if ('geolocation' in navigator) {
      if (useActivityStore.getState().machine.points.length === 0) {
        void getCurrentPositionWithFallback(8000)
          .then(handlePosition)
          .catch((err) => {
            if (disposed) return;
            const info = classifyGeolocationError((err ?? {}) as { code?: number; message?: string });
            setGpsStatus(info.kind === 'denied' ? 'denied' : 'error');
            setGpsErrorMsg(info.message);
          });
      }
      startWatcher(true);
    } else {
      setGpsStatus('error');
      setGpsErrorMsg('Geolocation is not supported in this browser.');
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && watchId === null && 'geolocation' in navigator) {
        startWatcher(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const flushBatch = () => {
      if (uploadInFlightRef.current || !navigator.onLine) return;
      const current = useActivityStore.getState().machine;
      const targetId = current.activityId;
      if (!targetId || targetId === current.clientActivityId) return;
      const unsent = current.points
        .filter((p) => p.seq > current.lastUploadedSeq)
        .slice(0, 250);
      if (unsent.length === 0) return;

      uploadInFlightRef.current = true;
      void apiClient
        .appendActivityPoints(targetId, { points: unsent })
        .then((res) => {
          dispatch({
            type: 'MARK_UPLOADED',
            seqMax: res.acceptedSeqMax,
            serverDistanceM: res.distanceM,
          });
        })
        .catch(() => {})
        .finally(() => {
          uploadInFlightRef.current = false;
        });
    };

    const batchTimer = setInterval(flushBatch, 4000);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      clearInterval(batchTimer);
    };
  }, [dispatch, machine.phase, machine.activityId, gpsRetryToken]);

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
      let targetActivityId = latestState.activityId!;
      // If activity started while temporarily offline, create it on the server first before finishing
      if (targetActivityId === latestState.clientActivityId) {
        const created = await apiClient.startActivity({
          clientActivityId: latestState.clientActivityId!,
          type: latestState.activityType,
          startedAt: latestState.startedAt ?? new Date(nowMs).toISOString(),
        });
        targetActivityId = created.id;
      }

      const unsent = pointsToSend.filter((p) => p.seq > latestState.lastUploadedSeq);
      // Upload large point logs in chunks so /finish stays well below payload caps
      let cursor = 0;
      while (unsent.length - cursor > 250) {
        const chunk = unsent.slice(cursor, cursor + 250);
        await apiClient.appendActivityPoints(targetActivityId, { points: chunk });
        cursor += chunk.length;
      }
      const trailing = unsent.slice(cursor);

      const safeDurationS = Math.min(86_400 * 7, Math.max(0, Math.round(finalDurationS || 0)));
      const res = await apiClient.finishActivity(targetActivityId, {
        endedAt: new Date(nowMs).toISOString(),
        durationS: safeDurationS,
        ...(trailing.length > 0 ? { points: trailing } : {}),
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
                : machine.gpsAccuracyM
                  ? `±${machine.gpsAccuracyM}m`
                  : 'GPS'
            }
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
          <div>
            <ActivityMetric
              label="Distance"
              value={formatDistance(machine.distanceM, units)}
              highlight
            />
            {units === 'metric' && machine.distanceM >= 1000 && (
              <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                {Math.round(machine.distanceM).toLocaleString()} m
              </p>
            )}
          </div>
          <ActivityMetric label="Time" value={formatDuration(machine.durationS)} />
          <ActivityMetric label="Pace" value={formatPace(pace, units)} />
        </div>

        {gpsErrorMsg && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200"
          >
            <span>{gpsErrorMsg}</span>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => setGpsRetryToken((n) => n + 1)}
            >
              Retry GPS
            </Button>
          </div>
        )}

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
