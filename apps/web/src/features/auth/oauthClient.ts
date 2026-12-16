declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          prompt: (cb?: (notification: { isNotDisplayed: () => boolean; isSkippedMoment: () => boolean }) => void) => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
    AppleID?: {
      auth?: {
        init: (opts: {
          clientId: string;
          scope: string;
          redirectURI: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<{ authorization?: { id_token?: string } }>;
      };
    };
  }
}

function loadScriptOnce(src: string, id: string): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Browser environment required for OAuth.'));
  }
  const existing = document.getElementById(id) as HTMLScriptElement | null;
  if (existing) {
    return existing.dataset.loaded === 'true'
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
          existing.addEventListener('load', () => resolve(), { once: true });
          existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
            once: true,
          });
        });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

const GOOGLE_OAUTH_STATE_KEY = 'perimeter_google_oauth_state_v1';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function sha256Base64Url(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return toBase64Url(new Uint8Array(digest));
}

export async function startGoogleOAuthRedirect(clientId: string): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('Browser environment required for Google sign-in.');
  }

  const state = randomBase64Url(24);
  const codeVerifier = randomBase64Url(48);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const redirectUri = `${window.location.origin}/auth/callback`;

  window.sessionStorage.setItem(
    GOOGLE_OAUTH_STATE_KEY,
    JSON.stringify({ state, codeVerifier, redirectUri }),
  );

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  window.location.assign(authUrl.toString());
}

export function consumeGoogleOAuthCallbackParams(search: string): {
  code: string;
  redirectUri: string;
  codeVerifier?: string;
} | null {
  const params = new URLSearchParams(search);
  const oauthError = params.get('error');
  if (oauthError) {
    const desc = params.get('error_description');
    throw new Error(desc || `Google sign-in was cancelled or denied (${oauthError}).`);
  }

  const code = params.get('code');
  if (!code) {
    return null;
  }

  const incomingState = params.get('state');
  const rawStored = window.sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
  window.sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);

  if (!rawStored) {
    throw new Error('Google sign-in session expired. Please try again.');
  }

  let parsed: { state?: string; codeVerifier?: string; redirectUri?: string };
  try {
    parsed = JSON.parse(rawStored) as {
      state?: string;
      codeVerifier?: string;
      redirectUri?: string;
    };
  } catch {
    throw new Error('Invalid Google sign-in session state. Please try again.');
  }

  if (!parsed.state || parsed.state !== incomingState) {
    throw new Error('Google sign-in state mismatch. Please retry.');
  }

  return {
    code,
    redirectUri: parsed.redirectUri || `${window.location.origin}/auth/callback`,
    codeVerifier: parsed.codeVerifier,
  };
}

export async function requestGoogleIdToken(clientId: string): Promise<string> {
  await loadScriptOnce('https://accounts.google.com/gsi/client', 'google-gsi-sdk');
  const gsi = window.google?.accounts?.id;
  if (!gsi) {
    throw new Error('Google Sign-In SDK unavailable.');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    gsi.initialize({
      client_id: clientId,
      callback: (resp) => {
        if (settled) return;
        settled = true;
        if (resp.credential) {
          resolve(resp.credential);
        } else {
          reject(new Error('Google did not return an ID token.'));
        }
      },
    });
    gsi.prompt((notification) => {
      if (!settled && (notification.isNotDisplayed() || notification.isSkippedMoment())) {
        settled = true;
        reject(
          new Error(
            'Google One Tap prompt was dismissed or blocked by browser settings. Please allow third-party sign-in or use email/password.',
          ),
        );
      }
    });
  });
}

export async function requestAppleIdToken(clientId: string): Promise<string> {
  await loadScriptOnce(
    'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
    'apple-signin-sdk',
  );
  const apple = window.AppleID?.auth;
  if (!apple) {
    throw new Error('Apple Sign-In SDK unavailable.');
  }

  apple.init({
    clientId,
    scope: 'name email',
    redirectURI: window.location.origin,
    usePopup: true,
  });

  const resp = await apple.signIn();
  const idToken = resp?.authorization?.id_token;
  if (!idToken) {
    throw new Error('Apple did not return an ID token.');
  }
  return idToken;
}
