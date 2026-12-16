import type { CaptureAttemptDto, CaptureState, TerritoryFeatureProperties } from '@perimeter/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { CheckCircle2, Lock, ShieldAlert, Sparkles, Swords, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  Badge,
  Button,
  CaptureProgress,
  EmptyState,
  StatCard,
  TerritoryMiniMap,
} from '@/design-system';
import { formatArea } from '@/lib/formatters';
import { MOCK_AVAILABLE_CAPTURE, MOCK_TERRITORY_FEATURES } from '@/mocks/mockWorld';
import { useActivityStore } from '@/features/activity/activityStore';
import { useAuthStore } from '@/features/auth/authStore';
import { useRealtime } from '@/realtime/useRealtime';

export function CapturePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const machine = useActivityStore((s) => s.machine);
  const viewer = useAuthStore((s) => s.user);
  const realtime = useRealtime();
  const targetFromMap = (location.state as { targetTerritory?: TerritoryFeatureProperties } | null)
    ?.targetTerritory;

  const [activeAttempt, setActiveAttempt] = useState<CaptureAttemptDto | null>(
    USE_MOCKS
      ? {
          ...MOCK_AVAILABLE_CAPTURE,
          ...(targetFromMap
            ? {
                territoryId: targetFromMap.id,
                territoryName: targetFromMap.name,
                targetAreaM2: targetFromMap.areaM2,
                state: targetFromMap.status === 'protected' ? 'locked' : 'available',
              }
            : {}),
        }
      : null,
  );

  const homeQuery = useQuery({
    queryKey: queryKeys.home,
    enabled: !USE_MOCKS,
    queryFn: () => apiClient.getHome(),
  });

  const activeActivityId =
    machine.activityId ??
    homeQuery.data?.recentActivities.find((a) => a.status === 'recording')?.id ??
    null;

  const availableQuery = useQuery({
    queryKey: ['captures', 'available', activeActivityId],
    enabled: Boolean(activeActivityId) && !USE_MOCKS,
    queryFn: () => apiClient.getAvailableCaptures(activeActivityId!),
  });

  const beginMutation = useMutation({
    mutationFn: async (territoryId: string) => {
      if (USE_MOCKS) {
        const base = activeAttempt ?? MOCK_AVAILABLE_CAPTURE;
        return {
          ...base,
          state: 'in_progress' as const,
          progressPct: 78,
          capturedAreaM2: Math.round(base.targetAreaM2 * 0.78),
        };
      }
      return apiClient.beginCapture({
        activityId: activeActivityId!,
        territoryId,
      });
    },
    onSuccess: (attempt) => setActiveAttempt(attempt),
  });

  const abortMutation = useMutation({
    mutationFn: async (captureId: string) => {
      if (USE_MOCKS) {
        return { ...(activeAttempt ?? MOCK_AVAILABLE_CAPTURE), state: 'failed' as const };
      }
      return apiClient.abortCapture(captureId);
    },
    onSuccess: (attempt) => setActiveAttempt(attempt),
  });

  const currentAttempt: CaptureAttemptDto | null =
    activeAttempt ??
    availableQuery.data?.[0] ??
      (targetFromMap
      ? {
          id: `${activeActivityId ?? 'preview'}:${targetFromMap.id}`,
          attackerId: viewer?.id ?? '',
          defenderId: targetFromMap.ownerId,
          territoryId: targetFromMap.id,
          territoryName: targetFromMap.name,
          activityId: activeActivityId ?? '',
          state: targetFromMap.status === 'protected' ? 'locked' : 'available',
          progressPct: 0,
          capturedAreaM2: 0,
          targetAreaM2: Math.min(targetFromMap.areaM2, 25_000),
          startedAt: new Date().toISOString(),
          resolvedAt: null,
        }
      : null);

  const targetTerritoryQuery = useQuery({
    queryKey: queryKeys.territory(currentAttempt?.territoryId ?? 'none'),
    enabled: !USE_MOCKS && Boolean(currentAttempt?.territoryId) && !targetFromMap?.geometry,
    queryFn: () => apiClient.getTerritory(currentAttempt!.territoryId),
  });

  if (!currentAttempt) {
    return (
      <div className="mx-auto max-w-xl p-4">
        <EmptyState
          icon={<Swords className="h-6 w-6" />}
          title="No capture targets nearby"
          description="Start an active run and enter an unprotected opponent sector to trigger a capture."
          actionLabel="Start Activity"
          onAction={() => navigate('/activity/start')}
        />
      </div>
    );
  }

  const liveProgressPct =
    realtime.liveCaptureProgress?.captureId === currentAttempt.id
      ? realtime.liveCaptureProgress.progressPct
      : currentAttempt.progressPct;
  const effectiveState = (realtime.liveCaptureProgress?.captureId === currentAttempt.id
    ? realtime.liveCaptureProgress.state
    : currentAttempt.state) as CaptureState;

  const targetGeometry = USE_MOCKS
    ? MOCK_TERRITORY_FEATURES.find((f) => f.id === currentAttempt.territoryId)?.geometry
    : targetFromMap?.geometry ?? targetTerritoryQuery.data?.geometry ?? null;

  // Dedicated Capture Completed Celebration Screen (§19)
  if (effectiveState === 'captured') {
    const baseTotal = USE_MOCKS
      ? 12_840_000
      : homeQuery.data?.territorySummary.totalAreaM2 ?? 0;
    const newTotalArea = baseTotal + currentAttempt.capturedAreaM2;
    return (
      <div className="mx-auto max-w-xl space-y-6 p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="rounded-2xl border border-territory-captured/60 bg-bg-surface p-6 text-center shadow-floating"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-territory-captured/15 text-territory-captured">
            <CheckCircle2 className="h-7 w-7" />
          </div>

          <p className="mt-4 font-mono text-xs font-bold uppercase tracking-widest text-territory-captured">
            TERRITORY CAPTURED
          </p>
          <h1 className="mt-1 text-2xl font-bold">{currentAttempt.territoryName}</h1>

          <div className="mt-5 flex justify-center">
            <TerritoryMiniMap
              geometry={targetGeometry}
              ownershipClass="captured"
              className="h-32 w-48 border-territory-captured/50"
            />
          </div>

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Badge tone="captured" icon={<Sparkles className="h-3.5 w-3.5" />}>
              +{formatArea(currentAttempt.capturedAreaM2 || currentAttempt.targetAreaM2)}
            </Badge>
            <Badge tone="player">+250 XP</Badge>
            <Badge tone="protected">6h Shield Active</Badge>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 text-left">
            <StatCard
              label="Captured Sector"
              value={`+${formatArea(currentAttempt.capturedAreaM2 || currentAttempt.targetAreaM2)}`}
            />
            <StatCard label="New Territory" value={formatArea(newTotalArea)} deltaTone="positive" />
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => navigate('/territories')}>
              My Territories
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => navigate('/map')}>
              Continue
            </Button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 p-4">
      <CaptureProgress
        territoryName={currentAttempt.territoryName}
        state={effectiveState}
        progressPct={liveProgressPct}
        capturedAreaM2={currentAttempt.capturedAreaM2}
        targetAreaM2={currentAttempt.targetAreaM2}
      />

      <div className="rounded-xl border border-border-subtle bg-bg-surface p-5 shadow-card">
        <div className="flex items-center gap-4">
          <TerritoryMiniMap
            geometry={targetGeometry}
            ownershipClass={effectiveState === 'locked' ? 'protected' : 'capturing'}
            className="h-24 w-32 shrink-0"
          />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-text-primary">Contest Sector Rules</p>
            <p className="text-xs leading-relaxed text-text-muted">
              Trace a loop or route corridor inside {currentAttempt.territoryName} to raise capture
              progress to 100% and flip ownership.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          {effectiveState === 'locked' && (
            <div className="flex w-full items-center gap-2 rounded-lg border border-territory-protected/40 bg-blue-950/30 p-3 text-sm text-blue-200">
              <Lock className="h-4 w-4 shrink-0" />
              <span>This sector is currently shielded against capture.</span>
            </div>
          )}

          {effectiveState === 'available' && (
            <Button
              variant="capture"
              size="lg"
              className="w-full"
              disabled={!activeActivityId && !USE_MOCKS}
              loading={beginMutation.isPending}
              leftIcon={<Swords className="h-5 w-5" />}
              onClick={() => beginMutation.mutate(currentAttempt.territoryId)}
            >
              Begin Capture
            </Button>
          )}

          {(effectiveState === 'in_progress' || effectiveState === 'nearly_complete') && (
            <>
              {USE_MOCKS && (
                <Button
                  variant="capture"
                  className="flex-1"
                  onClick={() =>
                    setActiveAttempt({
                      ...currentAttempt,
                      state: liveProgressPct >= 90 ? 'captured' : 'nearly_complete',
                      progressPct: liveProgressPct >= 90 ? 100 : 94,
                      capturedAreaM2:
                        liveProgressPct >= 90
                          ? currentAttempt.targetAreaM2
                          : Math.round(currentAttempt.targetAreaM2 * 0.94),
                    })
                  }
                >
                  Advance Loop
                </Button>
              )}
              <Button
                variant="danger"
                className="flex-1"
                loading={abortMutation.isPending}
                onClick={() => abortMutation.mutate(currentAttempt.id)}
              >
                Abort Capture
              </Button>
            </>
          )}

          {effectiveState === 'failed' && (
            <div className="flex w-full items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated p-3 text-sm text-text-muted">
              <XCircle className="h-4 w-4 shrink-0 text-territory-attack" />
              <span>Capture failed — defender kept full territory ownership.</span>
            </div>
          )}

          {!activeActivityId && !USE_MOCKS && effectiveState === 'available' && (
            <p className="flex items-center gap-1.5 text-xs text-text-muted">
              <ShieldAlert className="h-4 w-4" />
              Start an activity first to link GPS tracking to this capture.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
