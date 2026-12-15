import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError, LoginRequestSchema, type LoginRequest } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button } from '@/design-system';
import { MOCK_ATUL_USER, MOCK_CONFIG } from '@/mocks/mockWorld';
import { useAuthStore } from './authStore';

export function LoginPage() {
  const navigate = useNavigate();
  const { setSession, completeOnboarding } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  const configQuery = useQuery({
    queryKey: queryKeys.config,
    queryFn: async () => (USE_MOCKS ? MOCK_CONFIG : apiClient.getConfig()),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(LoginRequestSchema),
    defaultValues: { identifier: '', password: '' },
  });

  const enterMockMode = () => {
    completeOnboarding();
    setSession({
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
      user: MOCK_ATUL_USER,
    });
    navigate('/home', { replace: true });
  };

  const onSubmit = async (values: LoginRequest) => {
    setServerError(null);
    if (USE_MOCKS) {
      enterMockMode();
      return;
    }
    try {
      const res = await apiClient.login(values);
      completeOnboarding();
      setSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
      navigate('/home', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.friendlyMessage);
      } else {
        setServerError('Unable to reach server. Please check your connection.');
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-canvas px-4 py-10 text-text-primary">
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-bg-surface p-6 shadow-floating sm:p-8">
        <p className="font-mono text-xs font-bold tracking-widest text-territory-player">
          PERIMETER
        </p>
        <h1 className="mt-2 text-2xl font-bold">Sign in to the grid</h1>
        <p className="mt-1 text-sm text-text-muted">
          Track loops, defend your sectors, and expand your territory.
        </p>

        {serverError && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="identifier" className="block text-xs font-medium text-text-secondary">
              Username or Email
            </label>
            <input
              id="identifier"
              type="text"
              autoComplete="username"
              placeholder="atul_runner"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary placeholder:text-text-muted"
              {...register('identifier')}
            />
            {errors.identifier && (
              <p className="mt-1 text-xs text-territory-attack">{errors.identifier.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-text-secondary">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary placeholder:text-text-muted"
              {...register('password')}
            />
            {errors.password && (
              <p className="mt-1 text-xs text-territory-attack">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" loading={isSubmitting}>
            Sign In
          </Button>
        </form>

        {(configQuery.data?.features.googleOAuth || configQuery.data?.features.appleOAuth) && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {configQuery.data.features.googleOAuth && (
              <Button variant="secondary" onClick={USE_MOCKS ? enterMockMode : undefined}>
                Google
              </Button>
            )}
            {configQuery.data.features.appleOAuth && (
              <Button variant="secondary" onClick={USE_MOCKS ? enterMockMode : undefined}>
                Apple
              </Button>
            )}
          </div>
        )}

        {USE_MOCKS && (
          <div className="mt-4 border-t border-border-subtle pt-4">
            <Button variant="ghost" className="w-full" onClick={enterMockMode}>
              Enter Offline Demo (@atul_runner)
            </Button>
          </div>
        )}

        <p className="mt-6 text-center text-sm text-text-muted">
          New runner?{' '}
          <Link to="/register" className="font-medium text-territory-player hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
