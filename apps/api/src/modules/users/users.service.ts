import {
  ErrorCodes,
  NotificationPrefsSchema,
  type PublicUserSummary,
  type TerritoryFeatureProperties,
  type UpdateProfile,
  type UpdateUserSettings,
  type UserSettings,
} from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import type { MediaService } from '../media/media.service.js';
import type { AuditService } from '../privacy/audit.service.js';
import type { PrivacyPolicyService } from '../privacy/privacy.service.js';
import { toPublicUser } from '../auth/auth.service.js';

export class UsersService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly privacy: PrivacyPolicyService,
    private readonly media: MediaService,
    private readonly audit: AuditService,
  ) {}

  async getMe(userId: string): Promise<PublicUserSummary> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'User Not Found',
        detail: 'User account not found.',
      });
    }
    return toPublicUser(user);
  }

  async updateMe(userId: string, input: UpdateProfile): Promise<PublicUserSummary> {
    if (input.username) {
      const taken = await this.prisma.user.findFirst({
        where: { username: input.username, NOT: { id: userId } },
      });
      if (taken) {
        throw new AppError({
          status: 409,
          code: ErrorCodes.CONFLICT,
          title: 'Username Unavailable',
          detail: 'That username is already claimed.',
        });
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.displayName ? { displayName: input.displayName } : {}),
        ...(input.username ? { username: input.username } : {}),
      },
    });
    return toPublicUser(updated);
  }

  async requestAvatarUpload(
    userId: string,
    payload: { contentType: 'image/png' | 'image/jpeg' | 'image/webp'; sizeBytes: number },
  ) {
    try {
      const signed = await this.media.createAvatarUploadUrl({
        userId,
        contentType: payload.contentType,
        sizeBytes: payload.sizeBytes,
      });
      await this.prisma.user.update({
        where: { id: userId },
        data: { avatarUrl: signed.publicUrl },
      });
      return signed;
    } catch {
      throw new AppError({
        status: 503,
        code: ErrorCodes.STORAGE_UNAVAILABLE,
        title: 'Storage Unavailable',
        detail: 'Unable to generate avatar upload URL.',
      });
    }
  }

  async getSettings(userId: string): Promise<UserSettings> {
    const row = await this.prisma.userSettings.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });

    return {
      units: row.units,
      mapStyle: row.mapStyle,
      theme: row.theme,
      reducedMotion: row.reducedMotion,
      notificationPrefs: NotificationPrefsSchema.parse(row.notificationPrefs ?? {}),
      profileVisibility: row.profileVisibility,
      territoryVisibility: row.territoryVisibility,
      activityVisibility: row.activityVisibility,
      liveLocationMode: row.liveLocationMode,
    };
  }

  async updateSettings(userId: string, input: UpdateUserSettings): Promise<UserSettings> {
    const current = await this.getSettings(userId);
    const mergedNotificationPrefs = input.notificationPrefs
      ? { ...current.notificationPrefs, ...input.notificationPrefs }
      : current.notificationPrefs;

    const updated = await this.prisma.userSettings.upsert({
      where: { userId },
      update: {
        ...(input.units !== undefined ? { units: input.units } : {}),
        ...(input.mapStyle !== undefined ? { mapStyle: input.mapStyle } : {}),
        ...(input.theme !== undefined ? { theme: input.theme } : {}),
        ...(input.reducedMotion !== undefined ? { reducedMotion: input.reducedMotion } : {}),
        ...(input.notificationPrefs !== undefined
          ? { notificationPrefs: mergedNotificationPrefs as object }
          : {}),
        ...(input.profileVisibility !== undefined
          ? { profileVisibility: input.profileVisibility }
          : {}),
        ...(input.territoryVisibility !== undefined
          ? { territoryVisibility: input.territoryVisibility }
          : {}),
        ...(input.activityVisibility !== undefined
          ? { activityVisibility: input.activityVisibility }
          : {}),
        ...(input.liveLocationMode !== undefined
          ? { liveLocationMode: input.liveLocationMode }
          : {}),
      },
      create: {
        userId,
        units: input.units ?? current.units,
        mapStyle: input.mapStyle ?? current.mapStyle,
        theme: input.theme ?? current.theme,
        reducedMotion: input.reducedMotion ?? current.reducedMotion,
        notificationPrefs: mergedNotificationPrefs as object,
        profileVisibility: input.profileVisibility ?? current.profileVisibility,
        territoryVisibility: input.territoryVisibility ?? current.territoryVisibility,
        activityVisibility: input.activityVisibility ?? current.activityVisibility,
        liveLocationMode: input.liveLocationMode ?? current.liveLocationMode,
      },
    });

    return {
      units: updated.units,
      mapStyle: updated.mapStyle,
      theme: updated.theme,
      reducedMotion: updated.reducedMotion,
      notificationPrefs: NotificationPrefsSchema.parse(updated.notificationPrefs ?? {}),
      profileVisibility: updated.profileVisibility,
      territoryVisibility: updated.territoryVisibility,
      activityVisibility: updated.activityVisibility,
      liveLocationMode: updated.liveLocationMode,
    };
  }

  async getPrivacyRelationship(viewerId: string | null, targetId: string) {
    if (!viewerId || viewerId === targetId) {
      return { friendshipStatus: null, isBlockedEitherWay: false };
    }

    const [friendship, block] = await Promise.all([
      this.prisma.friendship.findFirst({
        where: {
          OR: [
            { requesterId: viewerId, addresseeId: targetId },
            { requesterId: targetId, addresseeId: viewerId },
          ],
        },
      }),
      this.prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: viewerId, blockedId: targetId },
            { blockerId: targetId, blockedId: viewerId },
          ],
        },
      }),
    ]);

    return {
      friendshipStatus: friendship?.status ?? null,
      isBlockedEitherWay: Boolean(block),
    };
  }

  async getPublicProfile(viewerId: string | null, username: string) {
    const target = await this.prisma.user.findFirst({
      where: { username, deletedAt: null },
      include: { settings: true },
    });
    if (!target) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Player Not Found',
        detail: `No active player found with username @${username}.`,
      });
    }

    const settings = {
      profileVisibility: target.settings?.profileVisibility ?? 'public',
      territoryVisibility: target.settings?.territoryVisibility ?? 'public',
      activityVisibility: target.settings?.activityVisibility ?? 'public',
      liveLocationMode: target.settings?.liveLocationMode ?? 'during_activity',
    };

    const rel = await this.getPrivacyRelationship(viewerId, target.id);
    if (rel.isBlockedEitherWay) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Player Not Found',
        detail: 'Player profile is unavailable.',
      });
    }

    const ctx = {
      viewerId,
      targetId: target.id,
      friendshipStatus: rel.friendshipStatus,
      isBlockedEitherWay: rel.isBlockedEitherWay,
    };

    const canProfile = this.privacy.canViewProfile(ctx, settings);
    const canTerritory = this.privacy.canViewTerritory(ctx, settings);

    if (!canProfile) {
      return {
        user: {
          id: target.id,
          username: target.username,
          displayName: target.displayName,
          avatarUrl: target.avatarUrl,
          level: target.level,
          xp: 0,
          streakDays: 0,
        },
        stats: null,
        territories: [] as TerritoryFeatureProperties[],
        visibilityRestricted: true,
      };
    }

    const [activitiesCount, capturesCount, territoryRows] = await Promise.all([
      this.prisma.activity.count({ where: { userId: target.id, status: 'finished' } }),
      this.prisma.captureAttempt.count({ where: { attackerId: target.id, state: 'captured' } }),
      canTerritory
        ? this.prisma.$queryRawUnsafe<
            Array<{
              id: string;
              name: string;
              area_m2: number;
              status: TerritoryFeatureProperties['status'];
              protected_until: Date | null;
              last_expanded_at: Date | null;
              lng: number;
              lat: number;
            }>
          >(
            `SELECT id::text, name, area_m2::float8 AS area_m2, status::text,
                    protected_until, last_expanded_at,
                    COALESCE(ST_X(centroid), 0) AS lng,
                    COALESCE(ST_Y(centroid), 0) AS lat
             FROM territories
             WHERE owner_id = $1::uuid
             ORDER BY area_m2 DESC`,
            target.id,
          )
        : Promise.resolve([]),
    ]);

    const territories: TerritoryFeatureProperties[] = territoryRows.map((row) => ({
      id: row.id,
      ownerId: target.id,
      ownerUsername: target.username,
      ownerDisplayName: target.displayName,
      name: row.name,
      areaM2: Number(row.area_m2),
      status: row.status,
      ownershipClass: viewerId === target.id ? 'own' : row.status === 'protected' ? 'protected' : 'opponent',
      protectedUntil: row.protected_until ? row.protected_until.toISOString() : null,
      lastExpandedAt: row.last_expanded_at ? row.last_expanded_at.toISOString() : null,
      labelVisible: true,
      centroid: [Number(row.lng), Number(row.lat)],
    }));

    const totalArea = territories.reduce((sum, t) => sum + t.areaM2, 0);

    return {
      user: toPublicUser(target),
      stats: {
        territoryAreaM2: totalArea,
        activitiesCount,
        capturesCount,
      },
      territories,
      visibilityRestricted: false,
    };
  }

  async searchUsers(viewerId: string | null, query: string): Promise<PublicUserSummary[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    const blockedIds = viewerId
      ? (
          await this.prisma.userBlock.findMany({
            where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
          })
        ).map((b) => (b.blockerId === viewerId ? b.blockedId : b.blockerId))
      : [];

    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(blockedIds.length > 0 ? { id: { notIn: blockedIds } } : {}),
        OR: [
          { username: { contains: trimmed, mode: 'insensitive' } },
          { displayName: { contains: trimmed, mode: 'insensitive' } },
        ],
      },
      take: 20,
      orderBy: { xp: 'desc' },
    });

    return users.map(toPublicUser);
  }

  async exportAndDeleteAccount(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        settings: true,
        activities: {
          select: {
            id: true,
            type: true,
            status: true,
            startedAt: true,
            endedAt: true,
            distanceM: true,
            durationS: true,
          },
        },
      },
    });

    // Note: handle relation name cleanly via separate query if needed
    const achievements = await this.prisma.userAchievement.findMany({ where: { userId } });

    if (!user) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'User Not Found',
        detail: 'Account not found.',
      });
    }

    const deletedAt = new Date();
    const anonymizedSuffix = userId.slice(0, 8);

    await this.prisma.$transaction([
      this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: deletedAt },
      }),
      this.prisma.deviceToken.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted_${anonymizedSuffix}@anonymized.local`,
          username: `deleted_${anonymizedSuffix}`,
          displayName: 'Deleted Runner',
          avatarUrl: null,
          passwordHash: null,
          status: 'deleted',
          deletedAt,
        },
      }),
    ]);

    await this.audit.record({
      actorId: userId,
      action: 'user.gdpr_delete',
      entity: 'user',
      entityId: userId,
    });

    return {
      exportData: {
        exportedAt: deletedAt.toISOString(),
        profile: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          level: user.level,
          xp: user.xp,
        },
        settings: user.settings,
        activities: user.activities,
        achievements,
      },
      deletedAt: deletedAt.toISOString(),
    };
  }
}
