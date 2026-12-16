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
