-- Reversible down migration for 0002_postgis_indexes_and_partitions
ALTER TABLE "activities" DROP CONSTRAINT IF EXISTS "activities_trust_score_chk";
ALTER TABLE "territories" DROP CONSTRAINT IF EXISTS "territories_area_nonneg_chk";
ALTER TABLE "territories" DROP CONSTRAINT IF EXISTS "territories_geom_valid_chk";

DROP INDEX IF EXISTS "users_username_trgm_idx";
DROP INDEX IF EXISTS "territories_hot_status_idx";
DROP INDEX IF EXISTS "activity_points_activity_seq_idx";
DROP INDEX IF EXISTS "activity_points_location_gix";
DROP INDEX IF EXISTS "activities_route_gix";
DROP INDEX IF EXISTS "territories_centroid_gix";
DROP INDEX IF EXISTS "territories_geom_gix";

DROP TABLE IF EXISTS "activity_points_default";
DROP TABLE IF EXISTS "activity_points_2027_01";
DROP TABLE IF EXISTS "activity_points_2026_12";
DROP TABLE IF EXISTS "activity_points_2026_11";
DROP TABLE IF EXISTS "activity_points";
