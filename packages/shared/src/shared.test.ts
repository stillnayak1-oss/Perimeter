import { describe, expect, it } from 'vitest';
import { ApiError, ErrorCodes, RegisterRequestSchema, StartActivityRequestSchema } from './index.js';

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
});
