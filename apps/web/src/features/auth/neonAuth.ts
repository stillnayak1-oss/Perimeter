import { createAuthClient, type ReactBetterAuthClient } from '@neon/auth';
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters';

type NeonJwtClient = ReactBetterAuthClient & {
  token: (options?: {
    fetchOptions?: {
      headers?: Record<string, string>;
    };
  }) => Promise<{
    data?: { token?: string; session?: { token?: string } } | null;
    error?: { message?: string } | null;
  }>;
};

const clients = new Map<string, NeonJwtClient>();

function isJwt(value: unknown): value is string {
  return typeof value === 'string' && value.split('.').length === 3;
}

export function getNeonAuthClient(baseUrl: string): NeonJwtClient {
  const normalized = baseUrl.replace(/\/$/, '');
  if (!clients.has(normalized)) {
    const client = createAuthClient(normalized, {
      adapter: BetterAuthReactAdapter(),
    }) as NeonJwtClient;
    clients.set(normalized, client);
  }
  return clients.get(normalized)!;
}

export async function startNeonGoogleSignIn(baseUrl: string): Promise<void> {
  const client = getNeonAuthClient(baseUrl);
  const callbackURL = `${window.location.origin}/auth/callback`;
  const result = await client.signIn.social({
    provider: 'google',
    callbackURL,
  });

  if (result && 'error' in result && result.error) {
    throw new Error(result.error.message || 'Unable to start Google sign-in.');
  }
}

export async function completeNeonGoogleSignIn(baseUrl: string): Promise<string> {
  const client = getNeonAuthClient(baseUrl);
  // Exchange neon_auth_session_verifier (if present in callback URL) before minting JWT
  const sessionRes = await client.getSession();
  const sessionToken = (sessionRes as { data?: { session?: { token?: string } } | null })?.data
    ?.session?.token;
  if (isJwt(sessionToken)) {
    return sessionToken;
  }

  // Bypass @neon/auth's getSession cache hook (which intercepts /token once session is cached)
  const tokenRes = await client.token({
    fetchOptions: {
      headers: { 'X-Force-Fetch': '1' },
    },
  });
  const jwt = tokenRes?.data?.token ?? tokenRes?.data?.session?.token;
  if (!isJwt(jwt)) {
    const errMsg =
      tokenRes?.error?.message || 'No Neon Auth session found after Google redirect.';
    throw new Error(errMsg);
  }
  return jwt;
}
