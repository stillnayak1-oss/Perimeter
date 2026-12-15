import * as Sentry from '@sentry/node';
import type { AppEnv } from '../config/env.js';

let initialized = false;

export function initTelemetry(env: AppEnv): void {
  if (initialized) return;
  initialized = true;

  if (env.SENTRY_DSN) {
    Sentry.init({
      dsn: env.SENTRY_DSN,
      environment: env.NODE_ENV,
      tracesSampleRate: env.NODE_ENV === 'production' ? 0.1 : 1.0,
      beforeSend(event) {
        if (event.request) {
          delete event.request.headers;
          delete event.request.data;
        }
        return event;
      },
    });
  }
}

export function captureException(err: unknown): void {
  if (Sentry.isInitialized()) {
    Sentry.captureException(err);
  }
}
