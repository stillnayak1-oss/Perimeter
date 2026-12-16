import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError, LoginRequestSchema, type LoginRequest } from '@perimeter/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Button, Modal } from '@/design-system';
import { MOCK_ATUL_USER, MOCK_CONFIG } from '@/mocks/mockWorld';
import { useAuthStore } from './authStore';
import { startNeonGoogleSignIn } from './neonAuth';
import { requestAppleIdToken, startGoogleOAuthRedirect } from './oauthClient';

export function LoginPage() {
  const navigate = useNavigate();
  const { setSession, completeOnboarding } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'apple' | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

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

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setServerError(null);
    if (USE_MOCKS) {
      enterMockMode();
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
            err instanceof Error ? err.message : 'Unable to launch Google sign-in.',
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
            err instanceof Error ? err.message : 'Unable to launch Google sign-in.',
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
        setServerError('OAuth sign-in failed. Please retry.');
      }
    } finally {
      setOauthLoading(null);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    const trimmed = forgotEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setForgotError('Please enter a valid email address.');
      return;
    }

    setForgotSending(true);
    try {
      if (!USE_MOCKS) {
        await apiClient.forgotPassword({ email: trimmed });
      }
      setForgotSent(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setForgotError(err.detail || err.friendlyMessage);
      } else {
        setForgotError('Unable to send reset request. Please check your connection.');
      }
    } finally {
      setForgotSending(false);
    }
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
        setServerError(err.detail || err.friendlyMessage);
      } else {
        setServerError('Unable to reach server. Please check your connection.');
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
                or with email
              </span>
              <div className="flex-grow border-t border-border-subtle" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="identifier" className="block text-xs font-medium text-text-secondary">
              Username or Email
            </label>
            <input
              id="identifier"
              type="text"
              autoComplete="username"
              placeholder="Enter username or email"
              className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary placeholder:text-text-muted"
              {...register('identifier')}
            />
            {errors.identifier && (
              <p className="mt-1 text-xs text-territory-attack">{errors.identifier.message}</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="password" className="block text-xs font-medium text-text-secondary">
                Password
              </label>
              <button
                type="button"
                onClick={() => {
                  setForgotSent(false);
                  setForgotError(null);
                  setForgotOpen(true);
                }}
                className="text-xs font-medium text-territory-captured hover:underline"
              >
                Forgot password?
              </button>
            </div>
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

        <p className="mt-4 text-center text-[11px] text-text-muted">
          By continuing, you agree to Perimeter&apos;s{' '}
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

      <Modal
        open={forgotOpen}
        onOpenChange={setForgotOpen}
        title="Reset password"
        description="Enter your account email and we will send a recovery code."
      >
        {forgotSent ? (
          <div className="space-y-4">
            <p className="text-sm text-territory-player">
              If an account matches that email, recovery instructions have been dispatched.
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  setForgotOpen(false);
                  navigate('/reset-password');
                }}
              >
                Enter Reset Code
              </Button>
              <Button variant="primary" className="flex-1" onClick={() => setForgotOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {forgotError && (
              <p className="text-xs text-territory-attack" role="alert">
                {forgotError}
              </p>
            )}
            <input
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="runner@perimeter.app"
              aria-label="Recovery email"
              className="min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary placeholder:text-text-muted"
            />
            <Button type="submit" variant="primary" className="w-full" loading={forgotSending}>
              Send Reset Code
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
