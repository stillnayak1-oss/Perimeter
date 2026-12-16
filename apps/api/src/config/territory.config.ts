export const territoryConfig = {
  // Loop & geometry thresholds
  LOOP_CLOSE_TOLERANCE_M: 50,
  MIN_TERRITORY_AREA_M2: 500,
  MIN_ROUTE_DISTANCE_M: 50,
  ROUTE_CORRIDOR_RADIUS_M: 25,
  SIMPLIFY_TOLERANCE_DEG: 0.00003,
  MAX_VERTICES_PER_TERRITORY: 5000,

  // Capture mechanics
  CAPTURE_TARGET_AREA_M2: 25_000,
  CAPTURE_MIN_OVERLAP_M2: 500,
  CAPTURE_NEARLY_COMPLETE_PCT: 90,
  CAPTURE_COMPLETE_PCT: 100,
  CAPTURE_PROTECTION_HOURS: 6,
  CAPTURE_ATTEMPT_TIMEOUT_MINUTES: 120,
  FRIENDLY_FIRE_ENABLED: false,

  // Privacy & coarsening
  START_END_TRIM_M: 200,
  NEARBY_PLAYER_COORD_PRECISION_DECIMALS: 3, // ~110m grid coarsening

  // Anti-cheat thresholds
  MAX_SUSTAINED_SPEED_MPS: {
    walk: 3.0,
    run: 6.0,
    ride: 20.0,
  },
  MAX_INSTANT_JUMP_M: 350,
  MAX_ACCEPTABLE_GPS_ACCURACY_M: 65,
  MIN_TRUST_SCORE_TO_MODIFY_TERRITORY: 0.6,

  // Map zoom tolerances (degrees for ST_SimplifyPreserveTopology)
  ZOOM_SIMPLIFY_TOLERANCE: [
    { maxZoom: 6, tolerance: 0.01 },
    { maxZoom: 10, tolerance: 0.002 },
    { maxZoom: 13, tolerance: 0.0004 },
    { maxZoom: 16, tolerance: 0.00008 },
    { maxZoom: 22, tolerance: 0.00001 },
  ],
  MAP_LABELS_MIN_ZOOM: 13,
  MAP_MAX_FEATURES_PER_VIEWPORT: 250,
  MAP_TILE_CACHE_TTL_SEC: 20,

  // XP & Leveling
  XP_PER_LEVEL_BASE: 500,
  XP_FINISH_ACTIVITY_BASE: 50,
  XP_FINISH_ACTIVITY_PER_KM: 20,
  XP_TERRITORY_EXPAND_PER_KM2: 400,
  XP_CAPTURE_SUCCESS: 250,
  XP_CAPTURE_DEFEND: 150,
} as const;

export function getSimplifyToleranceForZoom(zoom: number): number {
  for (const bucket of territoryConfig.ZOOM_SIMPLIFY_TOLERANCE) {
    if (zoom <= bucket.maxZoom) {
      return bucket.tolerance;
    }
  }
  return 0.00001;
}
