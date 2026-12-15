import { describe, expect, it } from 'vitest';
import { AntiCheatService } from './antiCheat.service.js';

function makeLoopPoints(stepMetersLat: number, intervalSec: number, count = 12) {
  // ~1 deg lat = 111,111 m
  const degPerMeter = 1 / 111_111;
  const start = Date.parse('2026-12-15T06:00:00Z');
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / (count - 1)) * Math.PI * 2;
    const radiusDeg = stepMetersLat * degPerMeter;
    return {
      seq: i,
      recordedAt: new Date(start + i * intervalSec * 1000).toISOString(),
      lat: 12.9716 + Math.sin(angle) * radiusDeg,
      lng: 77.5946 + Math.cos(angle) * radiusDeg,
      accuracyM: 8,
    };
  });
}

describe('AntiCheatService (fixture routes)', () => {
  const antiCheat = new AntiCheatService();

  it('scores a valid 3.2 m/s run cleanly without flagging', () => {
    // radius ~120m -> circumference ~754m, 12 points @ 22s = 242s -> ~3.1 m/s
    const pts = makeLoopPoints(120, 22, 12);
    const res = antiCheat.analyze('run', pts);
    expect(res.isFlagged).toBe(false);
    expect(res.trustScore).toBeGreaterThanOrEqual(0.8);
    expect(res.distanceM).toBeGreaterThan(500);
  });

  it('flags a teleport cheat jump between consecutive points', () => {
    const pts = makeLoopPoints(100, 20, 8);
    pts[4] = { ...pts[4]!, lat: 12.985, lng: 77.61 }; // >1.8km jump in 20s
    const res = antiCheat.analyze('run', pts);
    expect(res.isFlagged).toBe(true);
    expect(res.reasons).toContain('teleport_jump_detected');
  });

  it('flags a run traveling at vehicle speeds (~18 m/s)', () => {
    const start = Date.parse('2026-12-15T06:00:00Z');
    const pts = Array.from({ length: 10 }, (_, i) => ({
      seq: i,
      recordedAt: new Date(start + i * 10_000).toISOString(),
      lat: 12.97 + i * 0.00162, // ~180m every 10s = 18 m/s
      lng: 77.59,
      accuracyM: 6,
    }));
    const res = antiCheat.analyze('run', pts);
    expect(res.isFlagged).toBe(true);
    expect(res.trustScore).toBeLessThan(0.6);
  });

  it('flags mock location flag from device', () => {
    const pts = makeLoopPoints(100, 25, 6);
    pts[2] = { ...pts[2]!, isMockLocation: true };
    const res = antiCheat.analyze('walk', pts);
    expect(res.isFlagged).toBe(true);
    expect(res.reasons).toContain('mock_location_reported');
  });

  it('penalizes non-monotonic timestamps and poor GPS accuracy', () => {
    const pts = makeLoopPoints(80, 20, 6);
    pts[2] = { ...pts[2]!, recordedAt: pts[1]!.recordedAt, accuracyM: 180 };
    pts[3] = { ...pts[3]!, accuracyM: 210 };
    pts[4] = { ...pts[4]!, accuracyM: 220 };
    const res = antiCheat.analyze('run', pts);
    expect(res.isFlagged).toBe(true);
    expect(res.reasons).toContain('non_monotonic_timestamps');
    expect(res.reasons).toContain('poor_gps_accuracy');
  });
});
