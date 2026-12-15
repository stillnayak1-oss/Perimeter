import { ErrorCodes } from '@perimeter/shared';
import { describe, expect, it, vi } from 'vitest';
import { CaptureService, resolveCaptureState } from './capture.service.js';

describe('CaptureService & state machine', () => {
  it('transitions progress percentages across locked/available/in_progress/nearly_complete/captured', () => {
    expect(resolveCaptureState(0, false, 0)).toBe('available');
    expect(resolveCaptureState(45, false, 11_250)).toBe('in_progress');
    expect(resolveCaptureState(91, false, 22_750)).toBe('nearly_complete');
    expect(resolveCaptureState(100, false, 25_000)).toBe('captured');
    expect(resolveCaptureState(65, true, 16_250)).toBe('captured');
  });

  it('rejects beginning capture on a protected territory with TERRITORY_PROTECTED', async () => {
    const mockPrisma: any = {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1', status: 'recording' }) },
      territory: {
        findUnique: vi.fn().mockResolvedValue({
          id: 't1',
          ownerId: 'u2',
          status: 'protected',
          protectedUntil: new Date(Date.now() + 3600_000),
          areaM2: 100_000,
        }),
      },
      userBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      friendship: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    const service = new CaptureService(mockPrisma, {} as any);
    await expect(service.beginCapture('u1', 'a1', 't1')).rejects.toMatchObject({
      code: ErrorCodes.TERRITORY_PROTECTED,
    });
  });

  it('rejects beginning capture against a friend when friendly fire is disabled', async () => {
    const mockPrisma: any = {
      activity: { findFirst: vi.fn().mockResolvedValue({ id: 'a1', status: 'recording' }) },
      territory: {
        findUnique: vi.fn().mockResolvedValue({
          id: 't1',
          ownerId: 'u2',
          status: 'active',
          protectedUntil: null,
          areaM2: 100_000,
        }),
      },
      userBlock: { findFirst: vi.fn().mockResolvedValue(null) },
      friendship: { findFirst: vi.fn().mockResolvedValue({ id: 'f1', status: 'accepted' }) },
    };

    const service = new CaptureService(mockPrisma, {} as any);
    await expect(service.beginCapture('u1', 'a1', 't1')).rejects.toMatchObject({
      code: ErrorCodes.FRIENDLY_FIRE_DISABLED,
    });
  });
});
