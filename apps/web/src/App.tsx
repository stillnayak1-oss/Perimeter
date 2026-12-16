import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Bell } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { apiClient, USE_MOCKS } from './api/client';
import { queryKeys } from './api/queryKeys';
import { Avatar, Skeleton, StatusIndicator } from './design-system';
import { useAuthStore } from './features/auth/authStore';
import { PublicOnly, RequireAuth } from './features/auth/RouteGuards';
import { AppShell } from './layouts/AppShell';
import { BackButton } from './layouts/BackButton';
import { MOCK_ATUL_USER, MOCK_NOTIFICATIONS, MOCK_SETTINGS } from './mocks/mockWorld';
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
const ResetPasswordPage = lazy(() =>
  import('./features/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const AuthCallbackPage = lazy(() =>
  import('./features/auth/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })),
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
const ActivitiesPage = lazy(() =>
  import('./features/activity/ActivitiesPage').then((m) => ({ default: m.ActivitiesPage })),
);
const PlayersPage = lazy(() =>
  import('./features/profile/PlayersPage').then((m) => ({ default: m.PlayersPage })),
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
  const location = useLocation();
  const { syncState, pendingCount, setOnline } = useConnectivityStore();
  const storeUser = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const setUser = useAuthStore((s) => s.setUser);
  const viewer = storeUser ?? (USE_MOCKS ? MOCK_ATUL_USER : null);

  useEffect(() => {
    if (!accessToken) {
      queryClient.clear();
    }
  }, [accessToken]);

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    enabled: !USE_MOCKS,
    queryFn: () => apiClient.getMe(),
  });

  useEffect(() => {
    if (meQuery.data) {
      setUser(meQuery.data);
    }
  }, [meQuery.data, setUser]);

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
              <div className="flex items-center gap-2.5">
                {location.pathname !== '/home' && <BackButton />}
                <Link
                  to="/home"
                  className="font-mono text-sm font-bold tracking-wider text-territory-player"
                >
                  PERIMETER
                </Link>
              </div>
              <div className="flex items-center gap-3">
                {pendingCount > 0 && (
                  <span className="text-xs text-text-muted">{pendingCount} queued</span>
                )}
                <StatusIndicator status={syncState} />
                <Link
                  to="/notifications"
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-territory-attack" />
                  )}
                </Link>
                <Link to="/profile" title="Profile">
                  <span className="sr-only">Profile</span>
                  <Avatar
                    src={viewer?.avatarUrl ?? null}
                    name={viewer?.displayName ?? 'Runner'}
                    size="sm"
                    online
                  />
                </Link>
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
              path="/reset-password"
              element={
                <PublicOnly>
                  <ResetPasswordPage />
                </PublicOnly>
              }
            />
            <Route path="/auth/callback" element={<AuthCallbackPage />} />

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
              <Route path="/activities" element={<ActivitiesPage />} />
              <Route path="/players" element={<PlayersPage />} />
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
