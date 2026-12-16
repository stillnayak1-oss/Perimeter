import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError, RegisterRequestSchema, type RegisterRequest } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button } from '@/design-system';
import { BackButton } from '@/layouts/BackButton';
import { MOCK_ATUL_USER, MOCK_CONFIG } from '@/mocks/mockWorld';
import { useAuthStore } from './authStore';
import { startNeonGoogleSignIn } from './neonAuth';
import { requestAppleIdToken, startGoogleOAuthRedirect } from './oauthClient';

export function RegisterPage() {
  const navigate = useNavigate();
  const { setSession, completeOnboarding } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'apple' | null>(null);

  const configQuery = useQuery({
    queryKey: queryKeys.config,
    queryFn: async () => (USE_MOCKS ? MOCK_CONFIG : apiClient.getConfig()),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterRequest>({
    resolver: zodResolver(RegisterRequestSchema),
    defaultValues: { email: '', username: '', displayName: '', password: '' },
  });

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setServerError(null);
    if (USE_MOCKS) {
      completeOnboarding();
      setSession({
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
        user: MOCK_ATUL_USER,
      });
      navigate('/home', { replace: true });
      return;
    }

    if (provider === 'google') {
      const googleClientId =
        configQuery.data?.oauth?.googleClientId || import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (googleClientId) {
        setOauthLoading('google');
        try {
          await startGoogleOAuthRedirect(googleClientId);
          return;
        } catch (err) {
          setServerError(
            err instanceof Error ? err.message : 'Unable to launch Google sign-up.',
          );
          setOauthLoading(null);
          return;
        }
      }

      const neonAuthUrl =
        import.meta.env.VITE_NEON_AUTH_URL || configQuery.data?.oauth?.neonAuthUrl;
      if (neonAuthUrl) {
        setOauthLoading('google');
        try {
          await startNeonGoogleSignIn(neonAuthUrl);
          return;
        } catch (err) {
          setServerError(
            err instanceof Error ? err.message : 'Unable to launch Google sign-up.',
          );
          setOauthLoading(null);
          return;
        }
      }

      setServerError('Google sign-in is not configured.');
      return;
    }

    const clientId = configQuery.data?.oauth?.appleClientId || import.meta.env.VITE_APPLE_CLIENT_ID;
    if (!clientId) {
      setServerError('Apple sign-in is not configured.');
      return;
    }

    setOauthLoading('apple');
    try {
      const idToken = await requestAppleIdToken(clientId);
      const res = await apiClient.oauthApple({ idToken });

      completeOnboarding();
      setSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
      navigate('/home', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail || err.friendlyMessage);
      } else if (err instanceof Error) {
        setServerError(err.message);
      } else {
        setServerError('OAuth registration failed. Please retry.');
      }
    } finally {
      setOauthLoading(null);
    }
  };

  const onSubmit = async (values: RegisterRequest) => {
    setServerError(null);
    if (USE_MOCKS) {
      completeOnboarding();
      setSession({
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
        user: { ...MOCK_ATUL_USER, username: values.username, displayName: values.displayName },
      });
      navigate('/home', { replace: true });
      return;
    }

    try {
      const res = await apiClient.register(values);
      completeOnboarding();
      setSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
      navigate('/home', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldIssue = err.errors?.[0]?.message;
        setServerError(fieldIssue || err.detail || err.friendlyMessage);
      } else {
        setServerError('Registration failed. Please check your connection and retry.');
      }
    }
  };

  const showGoogle =
    Boolean(configQuery.data?.features.googleOAuth) ||
    Boolean(configQuery.data?.features.neonAuth) ||
    Boolean(import.meta.env.VITE_NEON_AUTH_URL) ||
    Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  const showApple =
    Boolean(configQuery.data?.features.appleOAuth) || Boolean(import.meta.env.VITE_APPLE_CLIENT_ID);

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-canvas px-4 py-10 text-text-primary">
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-bg-surface p-6 shadow-floating sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-xs font-bold tracking-widest text-territory-player">
            PERIMETER
          </p>
          <BackButton fallbackTo="/login" />
        </div>
        <h1 className="mt-2 text-2xl font-bold">Claim your callsign</h1>
        <p className="mt-1 text-sm text-text-muted">Create your account to start claiming zones.</p>

        {serverError && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200"
          >
            {serverError}
          </div>
        )}

        {showGoogle && (
          <div className="mt-6 space-y-3">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full"
              loading={oauthLoading === 'google'}
              disabled={oauthLoading !== null}
              onClick={() => void handleOAuth('google')}
            >
              Continue with Google
            </Button>
            {showApple && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="w-full"
                loading={oauthLoading === 'apple'}
                disabled={oauthLoading !== null}
                onClick={() => void handleOAuth('apple')}
              >
                Continue with Apple
              </Button>
            )}
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-border-subtle" />
              <span className="mx-3 text-[11px] uppercase tracking-wider text-text-muted">
                or register with email
              </span>
              <div className="flex-grow border-t border-border-subtle" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-text-secondary">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary"
              {...register('email')}
            />
            {errors.email && <p className="mt-1 text-xs text-territory-attack">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="username" className="block text-xs font-medium text-text-secondary">
              Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              placeholder="letters, numbers, _"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary"
              {...register('username')}
            />
            {errors.username && (
              <p className="mt-1 text-xs text-territory-attack">{errors.username.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="displayName" className="block text-xs font-medium text-text-secondary">
              Display Name
            </label>
            <input
              id="displayName"
              type="text"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary"
              {...register('displayName')}
            />
            {errors.displayName && (
              <p className="mt-1 text-xs text-territory-attack">{errors.displayName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-text-secondary">
              Password (min 8 chars)
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary"
              {...register('password')}
            />
            {errors.password && (
              <p className="mt-1 text-xs text-territory-attack">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" loading={isSubmitting}>
            Continue
          </Button>
        </form>

        {!showGoogle && showApple && (
          <div className="mt-4">
            <Button
              variant="secondary"
              className="w-full"
              loading={oauthLoading === 'apple'}
              disabled={oauthLoading !== null}
              onClick={() => void handleOAuth('apple')}
            >
              Apple
            </Button>
          </div>
        )}

        <p className="mt-6 text-center text-sm text-text-muted">
          Already registered?{' '}
          <Link to="/login" className="font-medium text-territory-player hover:underline">
            Sign in
          </Link>
        </p>

        <p className="mt-4 text-center text-[11px] text-text-muted">
          By creating an account, you agree to Perimeter&apos;s{' '}
          <Link to="/onboarding" className="underline hover:text-text-secondary">
            Terms
          </Link>{' '}
          &amp;{' '}
          <Link to="/onboarding" className="underline hover:text-text-secondary">
            Privacy Notice
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
