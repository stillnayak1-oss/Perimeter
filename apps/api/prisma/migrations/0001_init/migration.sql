-- Extensions required by Perimeter
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;

-- Enums
CREATE TYPE "ActivityType" AS ENUM ('run', 'walk', 'ride');
CREATE TYPE "ActivityStatus" AS ENUM ('recording', 'paused', 'finished', 'discarded', 'flagged');
CREATE TYPE "VisibilityLevel" AS ENUM ('public', 'friends', 'private');
CREATE TYPE "LiveLocationMode" AS ENUM ('off', 'friends', 'during_activity');
CREATE TYPE "TerritoryStatus" AS ENUM ('active', 'protected', 'under_attack', 'decaying');
CREATE TYPE "TerritoryEventType" AS ENUM ('created', 'expanded', 'shrunk', 'captured', 'defended', 'renamed', 'protected');
CREATE TYPE "CaptureState" AS ENUM ('locked', 'available', 'in_progress', 'nearly_complete', 'captured', 'failed', 'expired');
CREATE TYPE "LeaderboardScope" AS ENUM ('nearby', 'city', 'country', 'global');
CREATE TYPE "LeaderboardPeriod" AS ENUM ('daily', 'weekly', 'monthly', 'season', 'all_time');
CREATE TYPE "LeaderboardCategory" AS ENUM ('territory', 'distance', 'captures', 'activities');
CREATE TYPE "FriendshipStatus" AS ENUM ('pending', 'accepted', 'declined', 'blocked');
CREATE TYPE "UnitsSystem" AS ENUM ('metric', 'imperial');
CREATE TYPE "MapStylePreference" AS ENUM ('tactical_dark', 'obsidian', 'satellite_hybrid');
CREATE TYPE "ThemePreference" AS ENUM ('dark', 'system');
CREATE TYPE "DevicePlatform" AS ENUM ('web', 'ios', 'android');

-- Core tables
CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "email" CITEXT NOT NULL,
  "username" CITEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "avatar_url" TEXT,
  "password_hash" TEXT,
  "level" INTEGER NOT NULL DEFAULT 1,
  "xp" INTEGER NOT NULL DEFAULT 0,
  "streak_days" INTEGER NOT NULL DEFAULT 0,
  "last_active_at" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'active',
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

CREATE TABLE "oauth_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "provider" TEXT NOT NULL,
  "provider_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oauth_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "oauth_accounts_provider_provider_user_id_key" ON "oauth_accounts"("provider", "provider_user_id");

CREATE TABLE "sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "refresh_token_hash" TEXT NOT NULL,
  "device_id" TEXT,
  "user_agent" TEXT,
  "ip_hash" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

CREATE TABLE "password_resets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "password_resets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "password_resets_token_hash_key" ON "password_resets"("token_hash");

CREATE TABLE "user_settings" (
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "units" "UnitsSystem" NOT NULL DEFAULT 'metric',
  "map_style" "MapStylePreference" NOT NULL DEFAULT 'tactical_dark',
  "theme" "ThemePreference" NOT NULL DEFAULT 'dark',
  "reduced_motion" BOOLEAN NOT NULL DEFAULT false,
  "notification_prefs" JSONB NOT NULL DEFAULT '{}',
  "profile_visibility" "VisibilityLevel" NOT NULL DEFAULT 'public',
  "territory_visibility" "VisibilityLevel" NOT NULL DEFAULT 'public',
  "activity_visibility" "VisibilityLevel" NOT NULL DEFAULT 'public',
  "live_location_mode" "LiveLocationMode" NOT NULL DEFAULT 'during_activity',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_settings_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "friendships" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "requester_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "addressee_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "status" "FriendshipStatus" NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "friendships_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "friendships_requester_id_addressee_id_key" ON "friendships"("requester_id", "addressee_id");

CREATE TABLE "user_blocks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "blocker_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "blocked_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "muted" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_blocks_blocker_id_blocked_id_key" ON "user_blocks"("blocker_id", "blocked_id");

CREATE TABLE "activities" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type" "ActivityType" NOT NULL DEFAULT 'run',
  "status" "ActivityStatus" NOT NULL DEFAULT 'recording',
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMP(3),
  "distance_m" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "duration_s" INTEGER NOT NULL DEFAULT 0,
  "avg_pace_s_per_km" DOUBLE PRECISION,
  "avg_speed_mps" DOUBLE PRECISION,
  "route" geometry(LineString, 4326),
  "client_activity_id" UUID NOT NULL,
  "visibility" "VisibilityLevel" NOT NULL DEFAULT 'public',
  "is_synced" BOOLEAN NOT NULL DEFAULT true,
  "trust_score" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "activities_user_id_client_activity_id_key" ON "activities"("user_id", "client_activity_id");
CREATE INDEX "activities_user_id_started_at_idx" ON "activities"("user_id", "started_at" DESC);

CREATE TABLE "territories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "geom" geometry(MultiPolygon, 4326) NOT NULL,
  "area_m2" DECIMAL(16, 2) NOT NULL DEFAULT 0,
  "status" "TerritoryStatus" NOT NULL DEFAULT 'active',
  "protected_until" TIMESTAMP(3),
  "last_expanded_at" TIMESTAMP(3),
  "centroid" geometry(Point, 4326),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "territories_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "territories_owner_id_idx" ON "territories"("owner_id");

CREATE TABLE "territory_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "territory_id" UUID NOT NULL REFERENCES "territories"("id") ON DELETE CASCADE,
  "actor_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type" "TerritoryEventType" NOT NULL,
  "area_delta_m2" DECIMAL(16, 2) NOT NULL DEFAULT 0,
  "geom_before" geometry(MultiPolygon, 4326),
  "geom_after" geometry(MultiPolygon, 4326),
  "activity_id" UUID REFERENCES "activities"("id") ON DELETE SET NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "territory_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "territory_events_territory_id_created_at_idx" ON "territory_events"("territory_id", "created_at" DESC);

CREATE TABLE "capture_attempts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attacker_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "defender_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "territory_id" UUID NOT NULL REFERENCES "territories"("id") ON DELETE CASCADE,
  "activity_id" UUID NOT NULL REFERENCES "activities"("id") ON DELETE CASCADE,
  "state" "CaptureState" NOT NULL DEFAULT 'available',
  "progress_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "captured_area_m2" DECIMAL(16, 2) NOT NULL DEFAULT 0,
  "target_area_m2" DECIMAL(16, 2) NOT NULL DEFAULT 25000,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "capture_attempts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "capture_attempts_territory_id_state_idx" ON "capture_attempts"("territory_id", "state");
CREATE INDEX "capture_attempts_activity_id_idx" ON "capture_attempts"("activity_id");

CREATE TABLE "leaderboard_snapshots" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "scope" "LeaderboardScope" NOT NULL,
  "period" "LeaderboardPeriod" NOT NULL,
  "category" "LeaderboardCategory" NOT NULL,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "rank" INTEGER NOT NULL,
  "value" DOUBLE PRECISION NOT NULL,
  "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "leaderboard_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "leaderboard_snapshots_scope_period_category_rank_idx" ON "leaderboard_snapshots"("scope", "period", "category", "rank");

CREATE TABLE "achievements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "rule" JSONB NOT NULL,
  "icon" TEXT NOT NULL,
  "xp_reward" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "achievements_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "achievements_key_key" ON "achievements"("key");

CREATE TABLE "user_achievements" (
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "achievement_id" UUID NOT NULL REFERENCES "achievements"("id") ON DELETE CASCADE,
  "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "unlocked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_achievements_pkey" PRIMARY KEY ("user_id", "achievement_id")
);

CREATE TABLE "notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "data" JSONB NOT NULL DEFAULT '{}',
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at" DESC);

CREATE TABLE "device_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "platform" "DevicePlatform" NOT NULL,
  "token" TEXT NOT NULL,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "device_tokens_token_key" ON "device_tokens"("token");

CREATE TABLE "seasons" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "starts_at" TIMESTAMP(3) NOT NULL,
  "ends_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "seasons_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reporter_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "target_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_log" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "actor_id" UUID,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entity_id" TEXT,
  "meta" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_log_actor_id_created_at_idx" ON "audit_log"("actor_id", "created_at" DESC);
