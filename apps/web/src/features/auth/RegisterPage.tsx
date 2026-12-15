import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError, RegisterRequestSchema, type RegisterRequest } from '@perimeter/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { Button } from '@/design-system';
import { MOCK_ATUL_USER } from '@/mocks/mockWorld';
import { useAuthStore } from './authStore';

export function RegisterPage() {
  const navigate = useNavigate();
  const { setSession, completeOnboarding } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterRequest>({
    resolver: zodResolver(RegisterRequestSchema),
    defaultValues: { email: '', username: '', displayName: '', password: '' },
  });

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
        setServerError(err.friendlyMessage);
      } else {
        setServerError('Registration failed. Please retry.');
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-canvas px-4 py-10 text-text-primary">
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-bg-surface p-6 shadow-floating sm:p-8">
        <p className="font-mono text-xs font-bold tracking-widest text-territory-player">
          PERIMETER
        </p>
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

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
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
            Create Account
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-text-muted">
          Already registered?{' '}
          <Link to="/login" className="font-medium text-territory-player hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
