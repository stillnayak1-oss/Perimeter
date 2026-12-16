import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { USE_MOCKS, WS_BASE_URL } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/features/auth/authStore';

export interface RealtimeState {
  connected: boolean;
  lastEventId: number;
  liveCaptureProgress: {
    captureId: string;
    state: string;
    progressPct: number;
    capturedAreaM2: number;
    targetAreaM2: number;
  } | null;
  underAttackAlert: { territoryId: string; territoryName: string } | null;
  emitLocationUpdate: (payload: {
    activityId: string;
    lat: number;
    lng: number;
    distanceM?: number;
    paceSecPerKm?: number;
  }) => void;
  subscribeMapBbox: (bbox: string) => void;
}

export function useRealtime(): RealtimeState {
  const accessToken = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const socketRef = useRef<Socket | null>(null);
  const lastEventIdRef = useRef<number>(0);

  const [connected, setConnected] = useState(false);
  const [liveCaptureProgress, setLiveCaptureProgress] =
    useState<RealtimeState['liveCaptureProgress']>(null);
  const [underAttackAlert, setUnderAttackAlert] =
    useState<RealtimeState['underAttackAlert']>(null);

  useEffect(() => {
    if (USE_MOCKS || !accessToken || accessToken === 'mock-access-token') {
      return;
    }

    const socket = io(`${WS_BASE_URL}/realtime`, {
      auth: {
        token: accessToken,
        lastEventId: lastEventIdRef.current,
      },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    const trackId = (envelope: { eventId?: number }) => {
      if (envelope && typeof envelope.eventId === 'number') {
        lastEventIdRef.current = Math.max(lastEventIdRef.current, envelope.eventId);
      }
    };

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('capture:progress', (env: { eventId?: number; payload: NonNullable<RealtimeState['liveCaptureProgress']> }) => {
      trackId(env);
      setLiveCaptureProgress(env.payload);
    });

    socket.on('capture:state', (env: { eventId?: number; payload: { captureId: string; state: string } }) => {
      trackId(env);
      setLiveCaptureProgress((prev) =>
        prev && prev.captureId === env.payload.captureId ? { ...prev, state: env.payload.state } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.home });
    });

    socket.on('territory:under_attack', (env: { eventId?: number; payload: { territoryId: string; territoryName: string } }) => {
      trackId(env);
      setUnderAttackAlert(env.payload);
      void queryClient.invalidateQueries({ queryKey: queryKeys.home });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTerritories() });
    });

    socket.on('territory:captured', (env: { eventId?: number }) => {
      trackId(env);
      void queryClient.invalidateQueries({ queryKey: ['map', 'territories'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.home });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTerritories() });
    });

    socket.on('territory:expanded', (env: { eventId?: number }) => {
      trackId(env);
      void queryClient.invalidateQueries({ queryKey: ['map', 'territories'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.home });
    });

    socket.on('notification:new', (env: { eventId?: number }) => {
      trackId(env);
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
    });

    socket.on('friends:updated', (env: { eventId?: number }) => {
      trackId(env);
      void queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [accessToken, queryClient]);

  const emitLocationUpdate = useCallback<RealtimeState['emitLocationUpdate']>((payload) => {
    socketRef.current?.emit('location:update', payload);
  }, []);

  const subscribeMapBbox = useCallback<RealtimeState['subscribeMapBbox']>((bbox) => {
    socketRef.current?.emit('map:subscribe', { bbox });
  }, []);

  return useMemo(
    () => ({
      connected,
      lastEventId: lastEventIdRef.current,
      liveCaptureProgress,
      underAttackAlert,
      emitLocationUpdate,
      subscribeMapBbox,
    }),
    [connected, liveCaptureProgress, underAttackAlert, emitLocationUpdate, subscribeMapBbox],
  );
}
