import { createAuthClient, type ReactBetterAuthClient } from '@neon/auth';
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters';

type NeonJwtClient = ReactBetterAuthClient & {
  token: () => Promise<{ data?: { token?: string } | null; error?: { message?: string } | null }>;
};

const clients = new Map<string, NeonJwtClient>();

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
  await client.getSession();
  const tokenRes = await client.token();
  const jwt = tokenRes?.data?.token;
  if (!jwt) {
    const errMsg =
      tokenRes?.error?.message || 'No Neon Auth session found after Google redirect.';
    throw new Error(errMsg);
  }
  return jwt;
}
