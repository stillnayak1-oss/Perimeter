import { describe, expect, it } from 'vitest';
import {
  ApiError,
  ErrorCodes,
  GpsPointInputSchema,
  PerimeterApiClient,
  RegisterRequestSchema,
  StartActivityRequestSchema,
} from './index.js';

describe('@perimeter/shared', () => {
  it('validates registration payload', () => {
    const parsed = RegisterRequestSchema.safeParse({
      email: 'atul@example.com',
      username: 'atul_runner',
      displayName: 'Atul',
      password: 'strongpassword123',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects invalid clientActivityId', () => {
    const parsed = StartActivityRequestSchema.safeParse({
      clientActivityId: 'not-a-uuid',
      type: 'run',
    });
    expect(parsed.success).toBe(false);
  });

  it('maps RFC 7807 error code to friendly message', () => {
    const err = new ApiError({
      type: 'https://perimeter.game/errors/GPS_SIGNAL_LOST',
      title: 'GPS Signal Lost',
      status: 422,
      detail: 'Accuracy > 200m',
      code: ErrorCodes.GPS_SIGNAL_LOST,
    });
    expect(err.friendlyMessage).toContain('GPS signal');
  });

  it('invokes fetch without binding this to PerimeterApiClient', async () => {
    let receivedThis: unknown = 'unset';
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async function (this: unknown) {
      receivedThis = this;
      return new Response(JSON.stringify({ data: { ok: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    } as typeof fetch;

    try {
      const client = new PerimeterApiClient({
        baseUrl: 'https://api.example.com',
        getAccessToken: () => null,
      });
      await client.getConfig();
      expect(receivedThis).not.toBe(client);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('tolerates nullish altitudeM/speedMps in GpsPointInputSchema from mobile browsers', () => {
    const parsed = GpsPointInputSchema.safeParse({
      seq: 0,
      recordedAt: '2026-12-16T08:00:00.000Z',
      lat: 27.988,
      lng: 76.382,
      accuracyM: 12,
      speedMps: null,
      altitudeM: null,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.speedMps).toBeUndefined();
      expect(parsed.data.altitudeM).toBeUndefined();
    }
  });
});
