import { ApiError } from '@perimeter/shared';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { Button } from '@/design-system';
import { BackButton } from '@/layouts/BackButton';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token.trim()) {
      setError('Reset code / token is required.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (!USE_MOCKS) {
        await apiClient.resetPassword({ token: token.trim(), newPassword });
      }
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.friendlyMessage || err.detail);
      } else {
        setError('Unable to reset password. Please check your reset code and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-canvas px-4 py-10 text-text-primary">
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-bg-surface p-6 shadow-floating sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-xs font-bold tracking-widest text-territory-player">
            PERIMETER
          </p>
          <BackButton fallbackTo="/login" />
        </div>
        <h1 className="mt-2 text-2xl font-bold">Set a new password</h1>
        <p className="mt-1 text-sm text-text-muted">
          Enter the recovery code from your email and choose a new password.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {done ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-md border border-territory-player/40 bg-emerald-950/30 p-3 text-sm text-emerald-200">
              Password updated. All previous sessions have been signed out for security.
            </div>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => navigate('/login', { replace: true })}
            >
              Return to Sign In
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reset-token" className="block text-xs font-medium text-text-secondary">
                Recovery Code
              </label>
              <input
                id="reset-token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset code"
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary placeholder:text-text-muted"
              />
            </div>

            <div>
              <label htmlFor="new-password" className="block text-xs font-medium text-text-secondary">
                New Password (min 8 chars)
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary"
              />
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="block text-xs font-medium text-text-secondary"
              >
                Confirm Password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-text-primary"
              />
            </div>

            <Button type="submit" variant="primary" size="lg" className="w-full" loading={submitting}>
              Reset Password
            </Button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-text-muted">
          <Link to="/login" className="font-medium text-territory-player hover:underline">
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
