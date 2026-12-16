import {
  ErrorCodes,
  type TerritoryEventDto,
  type TerritoryFeatureProperties,
} from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import type { PrivacyPolicyService } from '../privacy/privacy.service.js';
import type { UsersService } from '../users/users.service.js';

export class TerritoriesService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly privacy: PrivacyPolicyService,
    private readonly usersService: UsersService,
  ) {}

  async listMine(userId: string, status?: string): Promise<TerritoryFeatureProperties[]> {
    const validStatus =
      status && ['active', 'protected', 'under_attack', 'decaying'].includes(status)
        ? status
        : null;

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
        lng: number;
        lat: number;
        geom_geojson: string | null;
      }>
    >(
      `SELECT t.id::text, t.owner_id::text, u.username::text AS owner_username,
              u.display_name AS owner_display_name, t.name,
              t.area_m2::float8 AS area_m2, t.status::text,
              t.protected_until, t.last_expanded_at,
              COALESCE(ST_X(t.centroid), 0) AS lng,
              COALESCE(ST_Y(t.centroid), 0) AS lat,
              ST_AsGeoJSON(t.geom) AS geom_geojson
       FROM territories t
       JOIN users u ON u.id = t.owner_id
       WHERE t.owner_id = $1::uuid
         AND ($2::text IS NULL OR t.status::text = $2)
       ORDER BY t.area_m2 DESC`,
      userId,
      validStatus,
    );

    return rows.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      ownerUsername: r.owner_username,
      ownerDisplayName: r.owner_display_name,
      name: r.name,
      areaM2: Number(r.area_m2),
      status: r.status,
      ownershipClass:
        r.status === 'under_attack'
          ? 'under_attack'
          : r.status === 'protected'
            ? 'protected'
            : 'own',
      protectedUntil: r.protected_until ? r.protected_until.toISOString() : null,
      lastExpandedAt: r.last_expanded_at ? r.last_expanded_at.toISOString() : null,
      labelVisible: true,
      centroid: [Number(r.lng), Number(r.lat)],
      geometry: r.geom_geojson ? JSON.parse(r.geom_geojson) : null,
    }));
  }

  async getById(viewerId: string | null, territoryId: string): Promise<TerritoryFeatureProperties> {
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
        lng: number;
        lat: number;
        geom_geojson: string | null;
        territory_visibility: 'public' | 'friends' | 'private';
        profile_visibility: 'public' | 'friends' | 'private';
        activity_visibility: 'public' | 'friends' | 'private';
        live_location_mode: 'off' | 'friends' | 'during_activity';
      }>
    >(
      `SELECT t.id::text, t.owner_id::text, u.username::text AS owner_username,
              u.display_name AS owner_display_name, t.name,
              t.area_m2::float8 AS area_m2, t.status::text,
              t.protected_until, t.last_expanded_at,
              COALESCE(ST_X(t.centroid), 0) AS lng,
              COALESCE(ST_Y(t.centroid), 0) AS lat,
              ST_AsGeoJSON(t.geom) AS geom_geojson,
              COALESCE(s.territory_visibility::text, 'public') AS territory_visibility,
              COALESCE(s.profile_visibility::text, 'public') AS profile_visibility,
              COALESCE(s.activity_visibility::text, 'public') AS activity_visibility,
              COALESCE(s.live_location_mode::text, 'during_activity') AS live_location_mode
       FROM territories t
       JOIN users u ON u.id = t.owner_id
       LEFT JOIN user_settings s ON s.user_id = u.id
       WHERE t.id = $1::uuid AND u.deleted_at IS NULL`,
      territoryId,
    );

    const row = rows[0];
    if (!row) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Territory Not Found',
        detail: 'Territory could not be found.',
      });
    }

    const rel = await this.usersService.getPrivacyRelationship(viewerId, row.owner_id);
    const allowed = this.privacy.canViewTerritory(
      {
        viewerId,
        targetId: row.owner_id,
        friendshipStatus: rel.friendshipStatus,
        isBlockedEitherWay: rel.isBlockedEitherWay,
      },
      {
        profileVisibility: row.profile_visibility,
        territoryVisibility: row.territory_visibility,
        activityVisibility: row.activity_visibility,
        liveLocationMode: row.live_location_mode,
      },
    );

    if (!allowed) {
      throw new AppError({
        status: 403,
        code: ErrorCodes.FORBIDDEN,
        title: 'Territory Private',
        detail: 'You do not have permission to view this territory.',
      });
    }

    const isOwner = viewerId === row.owner_id;
    return {
      id: row.id,
      ownerId: row.owner_id,
      ownerUsername: row.owner_username,
      ownerDisplayName: row.owner_display_name,
      name: row.name,
      areaM2: Number(row.area_m2),
      status: row.status,
      ownershipClass:
        row.status === 'under_attack'
          ? 'under_attack'
          : row.status === 'protected'
            ? 'protected'
            : isOwner
              ? 'own'
              : 'opponent',
      protectedUntil: row.protected_until ? row.protected_until.toISOString() : null,
      lastExpandedAt: row.last_expanded_at ? row.last_expanded_at.toISOString() : null,
      labelVisible: true,
      centroid: [Number(row.lng), Number(row.lat)],
      geometry: row.geom_geojson ? JSON.parse(row.geom_geojson) : null,
    };
  }

  async rename(userId: string, territoryId: string, name: string): Promise<TerritoryFeatureProperties> {
    const existing = await this.prisma.territory.findUnique({ where: { id: territoryId } });
    if (!existing) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Territory Not Found',
        detail: 'Territory could not be found.',
      });
    }
    if (existing.ownerId !== userId) {
      throw new AppError({
        status: 403,
        code: ErrorCodes.FORBIDDEN,
        title: 'Not Territory Owner',
        detail: 'Only the territory owner can rename it.',
      });
    }

    await this.prisma.$transaction([
      this.prisma.territory.update({
        where: { id: territoryId },
        data: { name },
      }),
      this.prisma.territoryEvent.create({
        data: {
          territoryId,
          actorId: userId,
          type: 'renamed',
          areaDeltaM2: 0,
        },
      }),
    ]);

    return this.getById(userId, territoryId);
  }

  async getHistory(viewerId: string | null, territoryId: string): Promise<TerritoryEventDto[]> {
    await this.getById(viewerId, territoryId);
    const events = await this.prisma.territoryEvent.findMany({
      where: { territoryId },
      include: { actor: { select: { username: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return events.map((e) => ({
      id: e.id,
      territoryId: e.territoryId,
      actorId: e.actorId,
      actorUsername: e.actor.username,
      type: e.type,
      areaDeltaM2: Number(e.areaDeltaM2),
      activityId: e.activityId,
      createdAt: e.createdAt.toISOString(),
    }));
  }

  async getStats(viewerId: string | null, territoryId: string) {
    const territory = await this.getById(viewerId, territoryId);
    const [eventsCount, capturesDefended, row] = await Promise.all([
      this.prisma.territoryEvent.count({ where: { territoryId } }),
      this.prisma.territoryEvent.count({ where: { territoryId, type: 'defended' } }),
      this.prisma.territory.findUnique({ where: { id: territoryId }, select: { createdAt: true } }),
    ]);

    const ageDays = row
      ? Math.max(1, Math.ceil((Date.now() - row.createdAt.getTime()) / 86_400_000))
      : 1;

    return {
      areaM2: territory.areaM2,
      eventsCount,
      capturesDefended,
      ageDays,
    };
  }
}
