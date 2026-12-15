-- Partitioned activity_points table (monthly range partitions on recorded_at)
CREATE TABLE "activity_points" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "activity_id" UUID NOT NULL REFERENCES "activities"("id") ON DELETE CASCADE,
  "seq" INTEGER NOT NULL,
  "recorded_at" TIMESTAMP(3) NOT NULL,
  "location" geometry(Point, 4326) NOT NULL,
  "accuracy_m" DOUBLE PRECISION NOT NULL DEFAULT 10,
  "speed_mps" DOUBLE PRECISION,
  "altitude_m" DOUBLE PRECISION,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "activity_points_pkey" PRIMARY KEY ("id", "recorded_at"),
  CONSTRAINT "activity_points_activity_seq_unique" UNIQUE ("activity_id", "seq", "recorded_at")
) PARTITION BY RANGE ("recorded_at");

-- Pre-create partitions for 2026-2027 plus default catch-all partition
CREATE TABLE "activity_points_2026_11" PARTITION OF "activity_points"
  FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE "activity_points_2026_12" PARTITION OF "activity_points"
  FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE TABLE "activity_points_2027_01" PARTITION OF "activity_points"
  FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
CREATE TABLE "activity_points_default" PARTITION OF "activity_points" DEFAULT;

-- Required GIST spatial indexes
CREATE INDEX "territories_geom_gix" ON "territories" USING GIST ("geom");
CREATE INDEX "territories_centroid_gix" ON "territories" USING GIST ("centroid");
CREATE INDEX "activities_route_gix" ON "activities" USING GIST ("route");
CREATE INDEX "activity_points_location_gix" ON "activity_points" USING GIST ("location");
CREATE INDEX "activity_points_activity_seq_idx" ON "activity_points" ("activity_id", "seq");

-- Required partial & trigram indexes
CREATE INDEX "territories_hot_status_idx" ON "territories" ("status")
  WHERE "status" IN ('under_attack', 'protected');

CREATE INDEX "users_username_trgm_idx" ON "users" USING GIN ("username" gin_trgm_ops);

-- Spatial & numeric integrity constraints
ALTER TABLE "territories"
  ADD CONSTRAINT "territories_geom_valid_chk" CHECK (ST_IsValid("geom")),
  ADD CONSTRAINT "territories_area_nonneg_chk" CHECK ("area_m2" >= 0);

ALTER TABLE "activities"
  ADD CONSTRAINT "activities_trust_score_chk" CHECK ("trust_score" >= 0 AND "trust_score" <= 1);
