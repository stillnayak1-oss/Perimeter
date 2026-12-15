import type { ActivityType, GpsPointInput } from '@perimeter/shared';
import { territoryConfig } from '../../config/territory.config.js';
import { haversineDistanceM } from '../privacy/privacy.service.js';

export interface ActivityAnalysisResult {
  trustScore: number;
  isFlagged: boolean;
  reasons: string[];
  distanceM: number;
  durationS: number;
  avgSpeedMps: number | null;
  avgPaceSecPerKm: number | null;
}

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export class AntiCheatService {
  analyze(type: ActivityType, rawPoints: GpsPointInput[]): ActivityAnalysisResult {
    if (rawPoints.length === 0) {
      return {
        trustScore: 1,
        isFlagged: false,
        reasons: [],
        distanceM: 0,
        durationS: 0,
        avgSpeedMps: null,
        avgPaceSecPerKm: null,
      };
    }

    const points = [...rawPoints].sort((a, b) => a.seq - b.seq);
    const maxAllowedSpeed = territoryConfig.MAX_SUSTAINED_SPEED_MPS[type];

    let trustScore = 1.0;
    const reasons: string[] = [];

    // 1. Mock location flag check
    if (points.some((p) => p.isMockLocation === true)) {
      trustScore -= 0.8;
      reasons.push('mock_location_reported');
    }

    // 2. GPS accuracy hygiene
    const poorAccuracyCount = points.filter(
      (p) => p.accuracyM > territoryConfig.MAX_ACCEPTABLE_GPS_ACCURACY_M,
    ).length;
    if (points.length >= 3 && poorAccuracyCount / points.length > 0.4) {
      trustScore -= 0.35;
      reasons.push('poor_gps_accuracy');
    }

    // 3. Segment distance, speed, timestamp monotonicity, and teleport checks
    let totalDistanceM = 0;
    let nonMonotonicCount = 0;
    let speedViolationSegments = 0;
    let teleportDetected = false;
    const bearings: number[] = [];
    const segSpeeds: number[] = [];

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1]!;
      const curr = points[i]!;

      const tPrev = new Date(prev.recordedAt).getTime();
      const tCurr = new Date(curr.recordedAt).getTime();
      const dtSec = (tCurr - tPrev) / 1000;

      if (dtSec <= 0) {
        nonMonotonicCount++;
        continue;
      }

      const segDist = haversineDistanceM(prev.lat, prev.lng, curr.lat, curr.lng);
      totalDistanceM += segDist;

      const segSpeed = segDist / dtSec;
      segSpeeds.push(segSpeed);
      if (segDist > 5) {
        bearings.push(bearingDeg(prev.lat, prev.lng, curr.lat, curr.lng));
      }

      if (
        (segDist > territoryConfig.MAX_INSTANT_JUMP_M && dtSec <= 15) ||
        segSpeed > maxAllowedSpeed * 2.5
      ) {
        teleportDetected = true;
      } else if (segSpeed > maxAllowedSpeed * 1.15) {
        speedViolationSegments++;
      }
    }

    if (nonMonotonicCount > 0) {
      trustScore -= Math.min(0.45, nonMonotonicCount * 0.15);
      reasons.push('non_monotonic_timestamps');
    }

    if (teleportDetected) {
      trustScore -= 0.65;
      reasons.push('teleport_jump_detected');
    }

    if (points.length > 2 && speedViolationSegments / (points.length - 1) > 0.25) {
      trustScore -= 0.45;
      reasons.push('sustained_speed_exceeded');
    }

    // 4. Motorway straight-line constant-speed heuristic
    if (bearings.length >= 6 && segSpeeds.length >= 6) {
      let bearingChanges = 0;
      for (let i = 1; i < bearings.length; i++) {
        const diff = Math.abs(bearings[i]! - bearings[i - 1]!);
        const wrapped = Math.min(diff, 360 - diff);
        bearingChanges += wrapped;
      }
      const avgBearingDelta = bearingChanges / (bearings.length - 1);
      const meanSpeed = segSpeeds.reduce((a, b) => a + b, 0) / segSpeeds.length;
      const speedVariance =
        segSpeeds.reduce((acc, s) => acc + (s - meanSpeed) ** 2, 0) / segSpeeds.length;

      if (avgBearingDelta < 2.0 && meanSpeed > maxAllowedSpeed * 0.85 && speedVariance < 0.25) {
        trustScore -= 0.35;
        reasons.push('motorway_constant_velocity_pattern');
      }
    }

    const firstMs = new Date(points[0]!.recordedAt).getTime();
    const lastMs = new Date(points[points.length - 1]!.recordedAt).getTime();
    const durationS = Math.max(0, Math.round((lastMs - firstMs) / 1000));
    const avgSpeedMps = durationS > 0 ? totalDistanceM / durationS : null;
    const avgPaceSecPerKm =
      avgSpeedMps && avgSpeedMps > 0.2 ? Math.round(1000 / avgSpeedMps) : null;

    if (avgSpeedMps && avgSpeedMps > maxAllowedSpeed) {
      trustScore -= 0.45;
      if (!reasons.includes('sustained_speed_exceeded')) {
        reasons.push('average_speed_exceeds_mode_max');
      }
    }

    const clamped = Math.max(0, Math.min(1, Number(trustScore.toFixed(2))));
    const isFlagged = clamped < territoryConfig.MIN_TRUST_SCORE_TO_MODIFY_TERRITORY;

    return {
      trustScore: clamped,
      isFlagged,
      reasons,
      distanceM: Math.round(totalDistanceM * 100) / 100,
      durationS,
      avgSpeedMps: avgSpeedMps !== null ? Number(avgSpeedMps.toFixed(2)) : null,
      avgPaceSecPerKm,
    };
  }
}
