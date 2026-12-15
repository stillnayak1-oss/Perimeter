import { useQuery } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button, StatusIndicator } from '@/design-system';
import { MOCK_CONFIG } from '@/mocks/mockWorld';
import { useAuthStore } from './authStore';

export function SplashPage() {
  const navigate = useNavigate();
  const { accessToken, hasCompletedOnboarding } = useAuthStore();

  const configQuery = useQuery({
    queryKey: queryKeys.config,
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_CONFIG;
      return apiClient.getConfig();
    },
    retry: 1,
  });

  useEffect(() => {
    if (!configQuery.isSuccess && !configQuery.isError) return;
    const timer = setTimeout(() => {
      if (accessToken) {
        navigate('/home', { replace: true });
      } else if (!hasCompletedOnboarding) {
        navigate('/onboarding', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [accessToken, configQuery.isError, configQuery.isSuccess, hasCompletedOnboarding, navigate]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-canvas px-6 text-center text-text-primary">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-territory-player/40 bg-territory-player/15 shadow-glowPlayer">
        <Compass className="h-10 w-10 text-territory-player" aria-hidden="true" />
      </div>
      <h1 className="mt-6 text-2xl font-bold tracking-tight">PERIMETER</h1>
      <p className="mt-2 max-w-xs text-sm text-text-muted">
        Move. Close the loop. Capture territory. Own your city grid.
      </p>

      <div className="mt-8">
        {configQuery.isLoading ? (
          <StatusIndicator status="syncing" label="Connecting to Perimeter grid..." />
        ) : configQuery.isError ? (
          <div className="space-y-3">
            <StatusIndicator status="offline" label="Server unreachable — continuing locally" />
            <div>
              <Button variant="secondary" onClick={() => navigate('/onboarding')}>
                Continue
              </Button>
            </div>
          </div>
        ) : (
          <StatusIndicator status="realtime_live" label="Grid Ready" />
        )}
      </div>
    </div>
  );
}
