import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { apiClient, USE_MOCKS } from './api/client';
import { queryKeys } from './api/queryKeys';
import { Skeleton, StatusIndicator } from './design-system';
import { PublicOnly, RequireAuth } from './features/auth/RouteGuards';
import { AppShell } from './layouts/AppShell';
import { MOCK_NOTIFICATIONS, MOCK_SETTINGS } from './mocks/mockWorld';
import { useConnectivityStore } from './offline/connectivityStore';
import { flushOfflineQueue } from './offline/syncEngine';

// Route-level code splitting (keeps initial JS bundle well under 200 KB gzipped)
const SplashPage = lazy(() =>
  import('./features/auth/SplashPage').then((m) => ({ default: m.SplashPage })),
);
const OnboardingPage = lazy(() =>
  import('./features/auth/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const LoginPage = lazy(() =>
  import('./features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const HomePage = lazy(() =>
  import('./features/home/HomePage').then((m) => ({ default: m.HomePage })),
);
const MapPage = lazy(() => import('./features/map/MapPage').then((m) => ({ default: m.MapPage })));
const StartActivityPage = lazy(() =>
  import('./features/activity/StartActivityPage').then((m) => ({ default: m.StartActivityPage })),
);
const ActiveActivityPage = lazy(() =>
  import('./features/activity/ActiveActivityPage').then((m) => ({ default: m.ActiveActivityPage })),
);
const ActivityResultPage = lazy(() =>
  import('./features/activity/ActivityResultPage').then((m) => ({ default: m.ActivityResultPage })),
);
const CapturePage = lazy(() =>
  import('./features/capture/CapturePage').then((m) => ({ default: m.CapturePage })),
);
const MyTerritoriesPage = lazy(() =>
  import('./features/territories/MyTerritoriesPage').then((m) => ({ default: m.MyTerritoriesPage })),
);
const TerritoryHistoryPage = lazy(() =>
  import('./features/territories/TerritoryHistoryPage').then((m) => ({
    default: m.TerritoryHistoryPage,
  })),
);
const LeaderboardPage = lazy(() =>
  import('./features/leaderboard/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
);
const ProfilePage = lazy(() =>
  import('./features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const NotificationsPage = lazy(() =>
  import('./features/notifications/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const AchievementsPage = lazy(() =>
  import('./features/achievements/AchievementsPage').then((m) => ({ default: m.AchievementsPage })),
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const PrivacyPage = lazy(() =>
  import('./features/settings/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
    },
  },
});

function AuthenticatedLayout() {
  const { syncState, pendingCount, setOnline } = useConnectivityStore();

  const notificationsQuery = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: async () => (USE_MOCKS ? MOCK_NOTIFICATIONS : apiClient.getNotifications()),
  });

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void flushOfflineQueue();
    };
    const onOffline = () => setOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    void flushOfflineQueue();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setOnline]);

  const unreadCount = (notificationsQuery.data ?? []).filter((n) => !n.readAt).length;
  const reducedMotion = settingsQuery.data?.reducedMotion ?? false;

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <div className={reducedMotion ? 'reduced-motion' : undefined}>
        <AppShell
          unreadNotifications={unreadCount}
          header={
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-sm font-bold tracking-wider text-territory-player">
                PERIMETER
              </span>
              <div className="flex items-center gap-2">
                {pendingCount > 0 && (
                  <span className="text-xs text-text-muted">{pendingCount} queued</span>
                )}
                <StatusIndicator status={syncState} />
              </div>
            </div>
          }
        >
          <Suspense fallback={<div className="p-4"><Skeleton className="h-48 w-full" /></div>}>
            <Outlet />
          </Suspense>
        </AppShell>
      </div>
    </MotionConfig>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-bg-canvas"><Skeleton className="h-16 w-48" /></div>}>
          <Routes>
            <Route path="/" element={<SplashPage />} />
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route
              path="/login"
              element={
                <PublicOnly>
                  <LoginPage />
                </PublicOnly>
              }
            />
            <Route
              path="/register"
              element={
                <PublicOnly>
                  <RegisterPage />
                </PublicOnly>
              }
            />

            <Route
              element={
                <RequireAuth>
                  <AuthenticatedLayout />
                </RequireAuth>
              }
            >
              <Route path="/home" element={<HomePage />} />
              <Route path="/map" element={<MapPage />} />
              <Route path="/activity/start" element={<StartActivityPage />} />
              <Route path="/activity/active" element={<ActiveActivityPage />} />
              <Route path="/activity/result/:id" element={<ActivityResultPage />} />
              <Route path="/capture" element={<CapturePage />} />
              <Route path="/territories" element={<MyTerritoriesPage />} />
              <Route path="/territories/:id/history" element={<TerritoryHistoryPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/profile/:username" element={<ProfilePage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/achievements" element={<AchievementsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
