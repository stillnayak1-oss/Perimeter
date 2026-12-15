import type {
  NearbyPlayerDto,
  PublicUserSummary,
  TerritoryFeature,
  TerritoryFeatureCollection,
  TerritoryFeatureProperties,
} from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import {
  getSimplifyToleranceForZoom,
  territoryConfig,
} from '../../config/territory.config.js';
import type { PrivacyPolicyService } from '../privacy/privacy.service.js';
import { toPublicUser } from '../auth/auth.service.js';
import { clampLatitude, normalizeLongitude } from '../territories/territoryEngine.service.js';

export class MapService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly privacy: PrivacyPolicyService,
    private readonly redis?: Redis,
  ) {}

  async getTerritoriesInViewport(
    viewerId: string | null,
    bboxStr: string,
    zoom: number,
  ): Promise<TerritoryFeatureCollection> {
    const parts = bboxStr.split(',').map(Number);
    const minLng = normalizeLongitude(parts[0] ?? -180);
    const minLat = clampLatitude(parts[1] ?? -85);
    const maxLng = normalizeLongitude(parts[2] ?? 180);
    const maxLat = clampLatitude(parts[3] ?? 85);

    const tolerance = getSimplifyToleranceForZoom(zoom);
    const labelsVisible = zoom >= territoryConfig.MAP_LABELS_MIN_ZOOM;

    const cacheKey = `map:territories:${viewerId ?? 'anon'}:${Math.round(zoom)}:${minLng.toFixed(3)},${minLat.toFixed(3)},${maxLng.toFixed(3)},${maxLat.toFixed(3)}`;
    if (this.redis) {
      try {
        const cached = await this.redis.get(cacheKey);
        if (cached) return JSON.parse(cached) as TerritoryFeatureCollection;
      } catch {
        // Fallback to DB
      }
    }

    const limit = territoryConfig.MAP_MAX_FEATURES_PER_VIEWPORT;
    const safeMinLng = Math.min(minLng, maxLng);
    const safeMaxLng = Math.max(minLng, maxLng);
    const safeMinLat = Math.min(minLat, maxLat);
    const safeMaxLat = Math.max(minLat, maxLat);

    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: string;
        owner_id: string;
        owner_username: string;
        owner_display_name: string;
        name: string;
        area_m2: number;
        status: TerritoryFeatureProperties['status'];
        protected_until: Date | null;
        last_expanded_at: Date | null;
        geom_geojson: string;
        lng: number;
        lat: number;
        territory_visibility: 'public' | 'friends' | 'private';
        friendship_status: 'pending' | 'accepted' | 'declined' | 'blocked' | null;
        is_blocked: boolean;
      }>
    >(
      `SELECT t.id::text,
              t.owner_id::text,
              u.username::text AS owner_username,
              u.display_name AS owner_display_name,
              t.name,
              t.area_m2::float8 AS area_m2,
              t.status::text,
              t.protected_until,
              t.last_expanded_at,
              ST_AsGeoJSON(ST_SimplifyPreserveTopology(t.geom, $5::float8)) AS geom_geojson,
              COALESCE(ST_X(t.centroid), 0) AS lng,
              COALESCE(ST_Y(t.centroid), 0) AS lat,
              COALESCE(s.territory_visibility::text, 'public') AS territory_visibility,
              f.status::text AS friendship_status,
              EXISTS (
                SELECT 1 FROM user_blocks b
                WHERE $6::uuid IS NOT NULL AND (
                  (b.blocker_id = $6::uuid AND b.blocked_id = t.owner_id)
                  OR (b.blocker_id = t.owner_id AND b.blocked_id = $6::uuid)
                )
              ) AS is_blocked
       FROM territories t
       JOIN users u ON u.id = t.owner_id
       LEFT JOIN user_settings s ON s.user_id = u.id
       LEFT JOIN friendships f ON $6::uuid IS NOT NULL AND (
         (f.requester_id = $6::uuid AND f.addressee_id = t.owner_id)
         OR (f.requester_id = t.owner_id AND f.addressee_id = $6::uuid)
       )
       WHERE u.deleted_at IS NULL
         AND t.geom && ST_MakeEnvelope($1::float8, $2::float8, $3::float8, $4::float8, 4326)
       ORDER BY t.area_m2 DESC
       LIMIT $7`,
      safeMinLng,
      safeMinLat,
      safeMaxLng,
      safeMaxLat,
      tolerance,
      viewerId,
      limit + 1,
    );

    const truncated = rows.length > limit;
    const sliced = rows.slice(0, limit);

    const features: TerritoryFeature[] = [];
    for (const row of sliced) {
      const allowed = this.privacy.canViewTerritory(
        {
          viewerId,
          targetId: row.owner_id,
          friendshipStatus: row.friendship_status,
          isBlockedEitherWay: row.is_blocked,
        },
        {
          profileVisibility: 'public',
          territoryVisibility: row.territory_visibility,
          activityVisibility: 'public',
          liveLocationMode: 'during_activity',
        },
      );
      if (!allowed) continue;

      const isOwner = viewerId === row.owner_id;
      const ownershipClass: TerritoryFeatureProperties['ownershipClass'] =
        row.status === 'under_attack'
          ? 'under_attack'
          : row.status === 'protected'
            ? 'protected'
            : isOwner
              ? 'own'
              : 'opponent';

      features.push({
        type: 'Feature',
        id: row.id,
        geometry: JSON.parse(row.geom_geojson),
        properties: {
          id: row.id,
          ownerId: row.owner_id,
          ownerUsername: row.owner_username,
          ownerDisplayName: row.owner_display_name,
          name: labelsVisible ? row.name : '',
          areaM2: Number(row.area_m2),
          status: row.status,
          ownershipClass,
          protectedUntil: row.protected_until ? row.protected_until.toISOString() : null,
          lastExpandedAt: row.last_expanded_at ? row.last_expanded_at.toISOString() : null,
          labelVisible: labelsVisible,
          centroid: [Number(row.lng), Number(row.lat)],
        },
      });
    }

    const result: TerritoryFeatureCollection = {
      type: 'FeatureCollection',
      features,
      meta: {
        zoom,
        simplifiedTolerance: tolerance,
        truncated,
      },
    };

    if (this.redis) {
      try {
        await this.redis.setex(
          cacheKey,
          territoryConfig.MAP_TILE_CACHE_TTL_SEC,
          JSON.stringify(result),
        );
      } catch {
        // Non-fatal
      }
    }

    return result;
  }

  async getNearbyPlayers(
    viewerId: string | null,
    lat: number,
    lng: number,
    radiusM: number,
  ): Promise<NearbyPlayerDto[]> {
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
        level: number;
        lat: number;
        lng: number;
        territory_area_m2: number;
        live_location_mode: 'off' | 'friends' | 'during_activity';
        friendship_status: 'pending' | 'accepted' | 'declined' | 'blocked' | null;
        is_blocked: boolean;
      }>
    >(
      `SELECT DISTINCT ON (u.id)
              u.id::text,
              u.username::text,
              u.display_name,
              u.avatar_url,
              u.level,
              ST_Y(ap.location) AS lat,
              ST_X(ap.location) AS lng,
              COALESCE((SELECT SUM(area_m2)::float8 FROM territories WHERE owner_id = u.id), 0) AS territory_area_m2,
              COALESCE(s.live_location_mode::text, 'during_activity') AS live_location_mode,
              f.status::text AS friendship_status,
              EXISTS (
                SELECT 1 FROM user_blocks b
                WHERE $4::uuid IS NOT NULL AND (
                  (b.blocker_id = $4::uuid AND b.blocked_id = u.id)
                  OR (b.blocker_id = u.id AND b.blocked_id = $4::uuid)
                )
              ) AS is_blocked
       FROM activities a
       JOIN users u ON u.id = a.user_id
       JOIN activity_points ap ON ap.activity_id = a.id
       LEFT JOIN user_settings s ON s.user_id = u.id
       LEFT JOIN friendships f ON $4::uuid IS NOT NULL AND (
         (f.requester_id = $4::uuid AND f.addressee_id = u.id)
         OR (f.requester_id = u.id AND f.addressee_id = $4::uuid)
       )
       WHERE u.deleted_at IS NULL
         AND a.status = 'recording'
         AND ($4::uuid IS NULL OR u.id <> $4::uuid)
         AND ST_DWithin(
           ap.location::geography,
           ST_SetSRID(ST_MakePoint($1::float8, $2::float8), 4326)::geography,
           $3::float8
         )
       ORDER BY u.id, ap.recorded_at DESC
       LIMIT 50`,
      lng,
      lat,
      radiusM,
      viewerId,
    );

    const visible: NearbyPlayerDto[] = [];
    for (const row of rows) {
      const allowed = this.privacy.canViewLiveLocation(
        {
          viewerId,
          targetId: row.id,
          friendshipStatus: row.friendship_status,
          isBlockedEitherWay: row.is_blocked,
        },
        row.live_location_mode,
        true,
      );
      if (!allowed) continue;

      const coarsened = this.privacy.coarsenCoordinates(Number(row.lat), Number(row.lng));
      visible.push({
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: row.avatar_url,
        level: row.level,
        lat: coarsened.lat,
        lng: coarsened.lng,
        territoryAreaM2: Number(row.territory_area_m2),
        isActive: true,
      });
    }

    return visible;
  }

  async searchMap(viewerId: string | null, query: string): Promise<{
    territories: TerritoryFeatureProperties[];
    players: PublicUserSummary[];
  }> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return { territories: [], players: [] };
    }

    const blockedRows = viewerId
      ? await this.prisma.userBlock.findMany({
          where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
        })
      : [];
    const blockedIds = blockedRows.map((b) => (b.blockerId === viewerId ? b.blockedId : b.blockerId));

    const [territoriesRows, playersRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<
        Array<{
          id: string;
          owner_id: string;
          owner_username: string;
          owner_display_name: string;
          name: string;
          area_m2: number;
          status: TerritoryFeatureProperties['status'];
          protected_until: Date | null;
          last_expanded_at: Date | null;
          lng: number;
          lat: number;
        }>
      >(
        `SELECT t.id::text, t.owner_id::text, u.username::text AS owner_username,
                u.display_name AS owner_display_name, t.name,
                t.area_m2::float8 AS area_m2, t.status::text,
                t.protected_until, t.last_expanded_at,
                COALESCE(ST_X(t.centroid), 0) AS lng,
                COALESCE(ST_Y(t.centroid), 0) AS lat
         FROM territories t
         JOIN users u ON u.id = t.owner_id
         LEFT JOIN user_settings s ON s.user_id = u.id
         WHERE u.deleted_at IS NULL
           AND (
             COALESCE(s.territory_visibility::text, 'public') = 'public'
             OR ($2::uuid IS NOT NULL AND t.owner_id = $2::uuid)
           )
           AND NOT EXISTS (
             SELECT 1 FROM user_blocks b
             WHERE $2::uuid IS NOT NULL AND (
               (b.blocker_id = $2::uuid AND b.blocked_id = t.owner_id)
               OR (b.blocker_id = t.owner_id AND b.blocked_id = $2::uuid)
             )
           )
           AND t.name ILIKE $1
         ORDER BY t.area_m2 DESC
         LIMIT 15`,
        `%${trimmed}%`,
        viewerId,
      ),
      this.prisma.user.findMany({
        where: {
          deletedAt: null,
          ...(blockedIds.length > 0 ? { id: { notIn: blockedIds } } : {}),
          OR: [
            { username: { contains: trimmed, mode: 'insensitive' } },
            { displayName: { contains: trimmed, mode: 'insensitive' } },
          ],
        },
        take: 15,
      }),
    ]);

    return {
      territories: territoriesRows.map((r) => ({
        id: r.id,
        ownerId: r.owner_id,
        ownerUsername: r.owner_username,
        ownerDisplayName: r.owner_display_name,
        name: r.name,
        areaM2: Number(r.area_m2),
        status: r.status,
        ownershipClass:
          viewerId === r.owner_id
            ? 'own'
            : r.status === 'under_attack'
              ? 'under_attack'
              : r.status === 'protected'
                ? 'protected'
                : 'opponent',
        protectedUntil: r.protected_until ? r.protected_until.toISOString() : null,
        lastExpandedAt: r.last_expanded_at ? r.last_expanded_at.toISOString() : null,
        labelVisible: true,
        centroid: [Number(r.lng), Number(r.lat)],
      })),
      players: playersRows.map(toPublicUser),
    };
  }
}
