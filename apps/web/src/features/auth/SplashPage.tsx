import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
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
    }, 650);
    return () => clearTimeout(timer);
  }, [accessToken, configQuery.isError, configQuery.isSuccess, hasCompletedOnboarding, navigate]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-canvas px-6 text-center text-text-primary">
      <div className="relative flex h-28 w-28 items-center justify-center rounded-3xl border border-territory-player/30 bg-bg-surface shadow-glowPlayer">
        <svg viewBox="0 0 100 100" className="h-20 w-20" aria-hidden="true">
          {/* Subtle map grid */}
          <path
            d="M20 15 V85 M50 15 V85 M80 15 V85 M15 20 H85 M15 50 H85 M15 80 H85"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="1.5"
          />
          {/* Territory polygon fill fade */}
          <motion.path
            d="M24 32 L54 18 L80 38 L68 76 L26 68 Z"
            fill="rgba(16, 185, 129, 0.24)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.3 }}
          />
          {/* Animated route closing into a territory border */}
          <motion.path
            d="M24 32 L54 18 L80 38 L68 76 L26 68 Z"
            fill="none"
            stroke="#10b981"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.75, ease: 'easeInOut' }}
          />
          <motion.circle
            cx="24"
            cy="32"
            r="4.5"
            fill="#22d3ee"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.25, delay: 0.4 }}
          />
        </svg>
      </div>

      <h1 className="mt-6 text-3xl font-extrabold tracking-widest">PERIMETER</h1>
      <p className="mt-2 max-w-xs text-sm text-text-secondary">
        Every movement changes the map.
      </p>

      <div className="mt-8">
        {configQuery.isLoading ? (
          <StatusIndicator status="syncing" label="Initializing tactical grid..." />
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
          <StatusIndicator status="realtime_live" label="Grid Ready" pulse />
        )}
      </div>
    </div>
  );
}
