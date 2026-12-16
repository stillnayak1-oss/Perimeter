import { importPKCS8, SignJWT } from 'jose';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env.js';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushProvider {
  sendToTokens(tokens: Array<{ platform: string; token: string }>, payload: PushPayload): Promise<void>;
}

export class CompositePushProvider implements PushProvider {
  private cachedFcmAccessToken: { token: string; expiresAtMs: number } | null = null;

  constructor(
    private readonly env: AppEnv,
    private readonly logger?: Pick<Logger, 'info' | 'warn'>,
  ) {}

  private async getFcmAccessToken(): Promise<string | null> {
    if (!this.env.FCM_PROJECT_ID || !this.env.FCM_CLIENT_EMAIL || !this.env.FCM_PRIVATE_KEY) {
      return null;
    }

    if (this.cachedFcmAccessToken && this.cachedFcmAccessToken.expiresAtMs > Date.now() + 60_000) {
      return this.cachedFcmAccessToken.token;
    }

    const privateKeyPem = this.env.FCM_PRIVATE_KEY.replace(/\\n/g, '\n');
    const key = await importPKCS8(privateKeyPem, 'RS256');
    const assertion = await new SignJWT({
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(this.env.FCM_CLIENT_EMAIL)
      .setSubject(this.env.FCM_CLIENT_EMAIL)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });

    if (!res.ok) {
      this.logger?.warn({ status: res.status }, 'Failed to obtain FCM OAuth access token');
      return null;
    }

    const json = (await res.json()) as { access_token: string; expires_in?: number };
    this.cachedFcmAccessToken = {
      token: json.access_token,
      expiresAtMs: Date.now() + (json.expires_in ?? 3600) * 1000,
    };
    return json.access_token;
  }

  private async sendFcmBatch(
    tokens: Array<{ platform: string; token: string }>,
    payload: PushPayload,
  ): Promise<void> {
    if (!this.env.FCM_PROJECT_ID) return;

    const accessToken = await this.getFcmAccessToken();
    if (!accessToken) {
      this.logger?.info(
        { count: tokens.length, provider: 'fcm', title: payload.title },
        'FCM push skipped (service account credentials incomplete)',
      );
      return;
    }

    const endpoint = `https://fcm.googleapis.com/v1/projects/${this.env.FCM_PROJECT_ID}/messages:send`;
    await Promise.allSettled(
      tokens.map(async ({ token }) => {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: payload.title, body: payload.body },
              ...(payload.data ? { data: payload.data } : {}),
            },
          }),
        });
        if (!res.ok) {
          this.logger?.warn({ status: res.status, provider: 'fcm' }, 'FCM push delivery rejected');
        }
      }),
    );
  }

  private async sendApnsBatch(
    tokens: Array<{ platform: string; token: string }>,
    payload: PushPayload,
  ): Promise<void> {
    if (!this.env.APNS_KEY_ID || !this.env.APNS_TEAM_ID) return;

    // Note: APNS_PRIVATE_KEY may be supplied in process.env when configured for production iOS
    const apnsKeyPem = process.env.APNS_PRIVATE_KEY?.replace(/\\n/g, '\n');
    if (!apnsKeyPem) {
      this.logger?.info(
        { count: tokens.length, provider: 'apns', title: payload.title },
        'APNs push skipped (APNS_PRIVATE_KEY not configured)',
      );
      return;
    }

    const key = await importPKCS8(apnsKeyPem, 'ES256');
    const jwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: this.env.APNS_KEY_ID })
      .setIssuer(this.env.APNS_TEAM_ID)
      .setIssuedAt()
      .sign(key);

    const apnsHost =
      this.env.NODE_ENV === 'production'
        ? 'https://api.push.apple.com'
        : 'https://api.sandbox.push.apple.com';

    await Promise.allSettled(
      tokens.map(async ({ token }) => {
        const res = await fetch(`${apnsHost}/3/device/${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: {
            authorization: `bearer ${jwt}`,
            'apns-topic': this.env.APNS_BUNDLE_ID,
            'apns-push-type': 'alert',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            aps: {
              alert: { title: payload.title, body: payload.body },
              sound: 'default',
            },
            ...(payload.data ?? {}),
          }),
        });
        if (!res.ok) {
          this.logger?.warn({ status: res.status, provider: 'apns' }, 'APNs push delivery rejected');
        }
      }),
    );
  }

  async sendToTokens(
    tokens: Array<{ platform: string; token: string }>,
    payload: PushPayload,
  ): Promise<void> {
    if (tokens.length === 0) return;

    const fcmTokens = tokens.filter((t) => t.platform !== 'ios');
    const apnsTokens = tokens.filter((t) => t.platform === 'ios');

    await Promise.all([
      fcmTokens.length > 0 ? this.sendFcmBatch(fcmTokens, payload) : Promise.resolve(),
      apnsTokens.length > 0 ? this.sendApnsBatch(apnsTokens, payload) : Promise.resolve(),
    ]);
  }
}
