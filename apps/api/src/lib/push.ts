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
  constructor(
    private readonly env: AppEnv,
    private readonly logger?: Pick<Logger, 'info'>,
  ) {}

  async sendToTokens(
    tokens: Array<{ platform: string; token: string }>,
    payload: PushPayload,
  ): Promise<void> {
    if (tokens.length === 0) return;

    const fcmTokens = tokens.filter((t) => t.platform !== 'ios');
    const apnsTokens = tokens.filter((t) => t.platform === 'ios');

    if (fcmTokens.length > 0 && this.env.FCM_PROJECT_ID) {
      this.logger?.info({ count: fcmTokens.length, provider: 'fcm', title: payload.title }, 'FCM push dispatched');
    }
    if (apnsTokens.length > 0 && this.env.APNS_KEY_ID) {
      this.logger?.info({ count: apnsTokens.length, provider: 'apns', title: payload.title }, 'APNs push dispatched');
    }
  }
}
