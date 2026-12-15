import type { CaptureAttemptDto, CaptureState, TerritoryFeatureProperties } from '@perimeter/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Lock, ShieldAlert, Swords, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { Badge, Button, EmptyState, StatCard, type BadgeTone } from '@/design-system';
import { formatArea } from '@/lib/formatters';
import { MOCK_AVAILABLE_CAPTURE } from '@/mocks/mockWorld';
import { useActivityStore } from '@/features/activity/activityStore';
import { useRealtime } from '@/realtime/useRealtime';

const STATE_BADGE: Record<CaptureState, { label: string; tone: BadgeTone }> = {
  locked: { label: 'LOCKED', tone: 'protected' },
  available: { label: 'AVAILABLE', tone: 'capturing' },
  in_progress: { label: 'IN PROGRESS', tone: 'capturing' },
  nearly_complete: { label: 'NEARLY COMPLETE', tone: 'attack' },
  captured: { label: 'CAPTURED', tone: 'captured' },
  failed: { label: 'FAILED', tone: 'neutral' },
  expired: { label: 'EXPIRED', tone: 'neutral' },
};

export function CapturePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const machine = useActivityStore((s) => s.machine);
  const realtime = useRealtime();
  const targetFromMap = (location.state as { targetTerritory?: TerritoryFeatureProperties } | null)
    ?.targetTerritory;

  const [activeAttempt, setActiveAttempt] = useState<CaptureAttemptDto | null>(
    USE_MOCKS
      ? {
          ...MOCK_AVAILABLE_CAPTURE,
          ...(targetFromMap
            ? { territoryId: targetFromMap.id, territoryName: targetFromMap.name }
            : {}),
        }
      : null,
  );

  const availableQuery = useQuery({
    queryKey: ['captures', 'available', machine.activityId],
    enabled: Boolean(machine.activityId) && !USE_MOCKS,
    queryFn: () => apiClient.getAvailableCaptures(machine.activityId!),
  });

  const beginMutation = useMutation({
    mutationFn: async (territoryId: string) => {
      if (USE_MOCKS) {
        return {
          ...(activeAttempt ?? MOCK_AVAILABLE_CAPTURE),
          state: 'in_progress' as const,
          progressPct: 45,
          capturedAreaM2: 11_250,
        };
      }
      return apiClient.beginCapture({
        activityId: machine.activityId!,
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

  const currentAttempt =
    activeAttempt ??
    availableQuery.data?.[0] ??
    (targetFromMap
      ? {
          ...MOCK_AVAILABLE_CAPTURE,
          territoryId: targetFromMap.id,
          territoryName: targetFromMap.name,
          state: targetFromMap.status === 'protected' ? ('locked' as const) : ('available' as const),
        }
      : null);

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

  const badge = STATE_BADGE[effectiveState];

  return (
    <div className="mx-auto max-w-xl space-y-6 p-4">
      <div className="rounded-xl border border-border-strong bg-bg-surface p-6 shadow-floating">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
              SECTOR CAPTURE
            </p>
            <h1 className="mt-1 text-2xl font-bold">{currentAttempt.territoryName}</h1>
          </div>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>

        <div className="mt-6">
          <div className="mb-2 flex justify-between text-xs text-text-muted">
            <span>Capture Progress</span>
            <span className="font-mono font-semibold text-text-primary">
              {liveProgressPct.toFixed(0)}%
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-bg-elevated">
            <div
              className="h-full rounded-full bg-territory-capture transition-all duration-sheet"
              style={{ width: `${Math.min(100, liveProgressPct)}%` }}
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <StatCard label="Captured" value={formatArea(currentAttempt.capturedAreaM2)} />
          <StatCard label="Target" value={formatArea(currentAttempt.targetAreaM2)} />
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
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
                      capturedAreaM2: liveProgressPct >= 90 ? 25000 : 23500,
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

          {effectiveState === 'captured' && (
            <div className="flex w-full flex-col items-center gap-3 rounded-lg border border-territory-captured/50 bg-cyan-950/30 p-4 text-center">
              <CheckCircle2 className="h-7 w-7 text-territory-captured" />
              <p className="text-sm font-semibold text-cyan-100">
                Sector Captured! Anti-revenge shield active for 6 hours.
              </p>
              <Button variant="primary" onClick={() => navigate('/territories')}>
                View My Territories
              </Button>
            </div>
          )}

          {effectiveState === 'failed' && (
            <div className="flex w-full items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated p-3 text-sm text-text-muted">
              <XCircle className="h-4 w-4 shrink-0 text-territory-attack" />
              <span>Capture failed — defender kept full territory ownership.</span>
            </div>
          )}

          {!machine.activityId && !USE_MOCKS && effectiveState === 'available' && (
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
