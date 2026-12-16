import { ApiError, type AuthTokensResponse } from '@perimeter/shared';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '@/api/client';
import { Button, StatusIndicator } from '@/design-system';
import { useAuthStore } from './authStore';
import { completeNeonGoogleSignIn } from './neonAuth';
import { consumeGoogleOAuthCallbackParams } from './oauthClient';

let inFlightExchange: Promise<AuthTokensResponse> | null = null;

async function exchangeOAuthSession(search: string): Promise<AuthTokensResponse> {
  const googleParams = consumeGoogleOAuthCallbackParams(search);
  if (googleParams) {
    return apiClient.oauthGoogle({
      code: googleParams.code,
      redirectUri: googleParams.redirectUri,
      codeVerifier: googleParams.codeVerifier,
    });
  }

  const config = await apiClient.getConfig();
  const neonAuthUrl = import.meta.env.VITE_NEON_AUTH_URL || config.oauth?.neonAuthUrl;
  if (!neonAuthUrl) {
    throw new Error('Google authentication is not configured on this server.');
  }

  const neonToken = await completeNeonGoogleSignIn(neonAuthUrl);
  return apiClient.oauthNeon({ token: neonToken });
}

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const { setSession, completeOnboarding } = useAuthStore();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function finishOAuth() {
      try {
        if (!inFlightExchange) {
          const currentSearch = window.location.search;
          inFlightExchange = exchangeOAuthSession(currentSearch).finally(() => {
            inFlightExchange = null;
          });
        }
        const session = await inFlightExchange;

        if (cancelled) return;
        completeOnboarding();
        setSession({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          user: session.user,
        });
        navigate('/home', { replace: true });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setError(err.detail || err.friendlyMessage);
        } else if (err instanceof Error) {
          setError(err.message);
        } else {
          setError('Unable to complete Google sign-in.');
        }
      }
    }

    void finishOAuth();
    return () => {
      cancelled = true;
    };
  }, [completeOnboarding, navigate, setSession]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-canvas px-4 text-text-primary">
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-bg-surface p-6 text-center shadow-floating">
        <p className="font-mono text-xs font-bold tracking-widest text-territory-player">
          PERIMETER
        </p>
        <h1 className="mt-2 text-xl font-bold">Google Authentication</h1>

        {error ? (
          <div className="mt-4 space-y-4">
            <div
              role="alert"
              className="rounded-md border border-territory-attack/50 bg-red-950/30 p-3 text-sm text-red-200"
            >
              {error}
            </div>
            <Button variant="primary" className="w-full" onClick={() => navigate('/login', { replace: true })}>
              Back to Sign In
            </Button>
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-center gap-3">
            <StatusIndicator status="syncing" label="Verifying Google session..." pulse />
            <p className="text-xs text-text-muted">Signing you in and loading your territory grid.</p>
          </div>
        )}
      </div>
    </div>
  );
}
