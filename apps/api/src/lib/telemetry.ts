import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { NodeSDK } from '@opentelemetry/sdk-node';
import * as Sentry from '@sentry/node';
import type { AppEnv } from '../config/env.js';

let initialized = false;
let otelSdk: NodeSDK | null = null;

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

  if (env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    process.env.OTEL_SERVICE_NAME = env.OTEL_SERVICE_NAME;
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = env.OTEL_EXPORTER_OTLP_ENDPOINT;
    otelSdk = new NodeSDK({
      serviceName: env.OTEL_SERVICE_NAME,
      instrumentations: [
        getNodeAutoInstrumentations({
          '@opentelemetry/instrumentation-fs': { enabled: false },
        }),
      ],
    });
    otelSdk.start();
  }
}

export async function shutdownTelemetry(): Promise<void> {
  if (otelSdk) {
    await otelSdk.shutdown().catch(() => {});
    otelSdk = null;
  }
}

export function captureException(err: unknown): void {
  if (Sentry.isInitialized()) {
    Sentry.captureException(err);
  }
}
