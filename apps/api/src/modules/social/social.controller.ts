import {
  CreateReportSchema,
  FriendRequestSchema,
  LeaderboardQuerySchema,
  NotificationPrefsSchema,
  RegisterDeviceTokenSchema,
  type NotificationDto,
  type NotificationType,
} from '@perimeter/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ErrorCodes } from '@perimeter/shared';
import { AppError } from '../../lib/errors.js';
import type { PushProvider } from '../../lib/push.js';
import { toPublicUser } from '../auth/auth.service.js';
import type { AchievementsService } from '../achievements/achievements.service.js';
import type { LeaderboardService } from '../leaderboard/leaderboard.service.js';
import type { AuditService } from '../privacy/audit.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';

export class NotificationsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly pushProvider: PushProvider,
    private readonly realtime?: RealtimeService,
  ) {}

  async list(userId: string): Promise<NotificationDto[]> {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type as NotificationType,
      title: r.title,
      body: r.body,
      data: (r.data ?? {}) as Record<string, unknown>,
      readAt: r.readAt ? r.readAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async markRead(userId: string, notificationId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async registerDevice(userId: string, platform: 'web' | 'ios' | 'android', token: string) {
    const saved = await this.prisma.deviceToken.upsert({
      where: { token },
      update: { userId, platform, lastSeenAt: new Date() },
      create: { userId, platform, token },
    });
    return { id: saved.id };
  }

  async dispatchNotification(params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  }): Promise<void> {
    const settings = await this.prisma.userSettings.findUnique({ where: { userId: params.userId } });
    const prefs = NotificationPrefsSchema.parse(settings?.notificationPrefs ?? {});

    await this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        data: (params.data ?? {}) as object,
      },
    });

    this.realtime?.emitToUser(params.userId, 'notification:new', {
      type: params.type,
      title: params.title,
      ...(params.data ?? {}),
    });

    if (!prefs[params.type]) return;
    if (prefs.quietHoursEnabled) {
      const nowHhMm = new Date().toISOString().slice(11, 16);
      if (prefs.quietHoursStart > prefs.quietHoursEnd) {
        if (nowHhMm >= prefs.quietHoursStart || nowHhMm <= prefs.quietHoursEnd) return;
      } else if (nowHhMm >= prefs.quietHoursStart && nowHhMm <= prefs.quietHoursEnd) {
        return;
      }
    }

    const tokens = await this.prisma.deviceToken.findMany({ where: { userId: params.userId } });
    await this.pushProvider.sendToTokens(tokens, {
      title: params.title,
      body: params.body,
    });
  }
}

export function registerSocialAndSafetyRoutes(
  app: FastifyInstance,
  deps: {
    prisma: PrismaClient;
    leaderboardService: LeaderboardService;
    achievementsService: AchievementsService;
    notificationsService: NotificationsService;
    auditService: AuditService;
    realtime?: RealtimeService;
  },
  authHooks: {
    requireAuth: (req: FastifyRequest, reply: never) => Promise<void>;
    optionalAuth: (req: FastifyRequest) => Promise<void>;
  },
): void {
  // Leaderboard
  app.get(
    '/v1/leaderboard',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Leaderboard'], summary: 'Get ranked player leaderboard with viewer rank' },
    },
    async (request) => {
      const q = LeaderboardQuerySchema.parse(request.query);
      const data = await deps.leaderboardService.getLeaderboard({
        viewerId: request.authUser?.id ?? null,
        scope: q.scope,
        period: q.period,
        category: q.category,
        lat: q.lat,
        lng: q.lng,
        limit: q.limit,
      });
      return { data };
    },
  );

  // Achievements
  app.get(
    '/v1/achievements',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Achievements'], summary: 'List achievements and player progress' },
    },
    async (request) => {
      const data = await deps.achievementsService.listForUser(request.authUser!.id);
      return { data };
    },
  );

  // Notifications & Push Device Registration
  app.get(
    '/v1/notifications',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Notifications'], summary: 'List user notifications' },
    },
    async (request) => {
      const data = await deps.notificationsService.list(request.authUser!.id);
      return { data };
    },
  );

  app.post(
    '/v1/notifications/:id/read',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Notifications'], summary: 'Mark notification as read' },
    },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      await deps.notificationsService.markRead(request.authUser!.id, id);
      return reply.status(204).send();
    },
  );

  app.post(
    '/v1/notifications/read-all',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Notifications'], summary: 'Mark all notifications as read' },
    },
    async (request, reply) => {
      await deps.notificationsService.markAllRead(request.authUser!.id);
      return reply.status(204).send();
    },
  );

  app.post(
    '/v1/devices',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Notifications'], summary: 'Register FCM/APNs push token' },
    },
    async (request, reply) => {
      const body = RegisterDeviceTokenSchema.parse(request.body);
      const res = await deps.notificationsService.registerDevice(
        request.authUser!.id,
        body.platform,
        body.token,
      );
      return reply.status(201).send({ data: res });
    },
  );

  // Friends
  app.get(
    '/v1/friends',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Social'], summary: 'List accepted friends and pending friend requests' },
    },
    async (request) => {
      const userId = request.authUser!.id;
      const rows = await deps.prisma.friendship.findMany({
        where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
        include: { requester: true, addressee: true },
      });

      const friends = rows
        .filter(
          (r) =>
            r.status === 'accepted' &&
            r.requester.deletedAt === null &&
            r.addressee.deletedAt === null,
        )
        .map((r) => toPublicUser(r.requesterId === userId ? r.addressee : r.requester));

      const incomingRequests = rows
        .filter(
          (r) =>
            r.status === 'pending' &&
            r.addresseeId === userId &&
            r.requester.deletedAt === null,
        )
        .map((r) => ({
          id: r.id,
          user: toPublicUser(r.requester),
          createdAt: r.createdAt.toISOString(),
        }));

      const outgoingRequests = rows
        .filter(
          (r) =>
            r.status === 'pending' &&
            r.requesterId === userId &&
            r.addressee.deletedAt === null,
        )
        .map((r) => ({
          id: r.id,
          user: toPublicUser(r.addressee),
          createdAt: r.createdAt.toISOString(),
        }));

      return { data: { friends, incomingRequests, outgoingRequests } };
    },
  );

  app.post(
    '/v1/friends',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Social'], summary: 'Send a friend request' },
    },
    async (request, reply) => {
      const { targetUserId } = FriendRequestSchema.parse(request.body);
      const userId = request.authUser!.id;
      if (targetUserId === userId) {
        throw new AppError({
          status: 400,
          code: ErrorCodes.VALIDATION_ERROR,
          title: 'Invalid Friend Request',
          detail: 'You cannot add yourself as a friend.',
        });
      }

      const existing = await deps.prisma.friendship.findFirst({
        where: {
          OR: [
            { requesterId: userId, addresseeId: targetUserId },
            { requesterId: targetUserId, addresseeId: userId },
          ],
        },
      });
      if (existing) {
        // If the other user already sent a pending request to us, auto-accept it
        if (existing.status === 'pending' && existing.addresseeId === userId) {
          const accepted = await deps.prisma.friendship.update({
            where: { id: existing.id },
            data: { status: 'accepted' },
          });
          deps.realtime?.emitToUser(targetUserId, 'friends:updated', {
            friendshipId: accepted.id,
            status: 'accepted',
          });
          deps.realtime?.emitToUser(userId, 'friends:updated', {
            friendshipId: accepted.id,
            status: 'accepted',
          });
          await deps.notificationsService.dispatchNotification({
            userId: targetUserId,
            type: 'friend_request',
            title: 'Friend Request Accepted',
            body: `@${request.authUser!.username} accepted your friend request.`,
            data: {
              friendshipId: accepted.id,
              kind: 'accepted',
              userId,
              username: request.authUser!.username,
            },
          });
          return { data: { id: accepted.id, status: accepted.status } };
        }
        return { data: { id: existing.id, status: existing.status } };
      }

      const created = await deps.prisma.friendship.create({
        data: { requesterId: userId, addresseeId: targetUserId, status: 'pending' },
      });

      deps.realtime?.emitToUser(targetUserId, 'friends:updated', {
        friendshipId: created.id,
        status: 'pending',
      });
      await deps.notificationsService.dispatchNotification({
        userId: targetUserId,
        type: 'friend_request',
        title: 'New Friend Request',
        body: `@${request.authUser!.username} sent you a friend request.`,
        data: {
          friendshipId: created.id,
          kind: 'incoming_request',
          requesterId: userId,
          requesterUsername: request.authUser!.username,
        },
      });

      return reply.status(201).send({ data: { id: created.id, status: created.status } });
    },
  );

  app.post(
    '/v1/friends/:id/accept',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Social'], summary: 'Accept a friend request' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.id;
      const row = await deps.prisma.friendship.findFirst({
        where: { id, addresseeId: userId },
      });
      if (!row) {
        throw new AppError({
          status: 404,
          code: ErrorCodes.NOT_FOUND,
          title: 'Friend Request Not Found',
          detail: 'Friend request not found.',
        });
      }
      if (row.status === 'accepted') {
        return { data: { id: row.id, status: row.status } };
      }
      const updated = await deps.prisma.friendship.update({
        where: { id },
        data: { status: 'accepted' },
      });

      deps.realtime?.emitToUser(row.requesterId, 'friends:updated', {
        friendshipId: updated.id,
        status: 'accepted',
      });
      deps.realtime?.emitToUser(userId, 'friends:updated', {
        friendshipId: updated.id,
        status: 'accepted',
      });
      await deps.notificationsService.dispatchNotification({
        userId: row.requesterId,
        type: 'friend_request',
        title: 'Friend Request Accepted',
        body: `@${request.authUser!.username} accepted your friend request.`,
        data: {
          friendshipId: updated.id,
          kind: 'accepted',
          userId,
          username: request.authUser!.username,
        },
      });

      return { data: { id: updated.id, status: updated.status } };
    },
  );

  app.delete(
    '/v1/friends/:id',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Social'], summary: 'Remove friend or decline request' },
    },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const userId = request.authUser!.id;
      const existing = await deps.prisma.friendship.findFirst({
        where: {
          OR: [
            { id, requesterId: userId },
            { id, addresseeId: userId },
            { requesterId: userId, addresseeId: id },
            { requesterId: id, addresseeId: userId },
          ],
        },
      });
      if (existing) {
        await deps.prisma.friendship.deleteMany({
          where: { id: existing.id },
        });
        const otherId = existing.requesterId === userId ? existing.addresseeId : existing.requesterId;
        deps.realtime?.emitToUser(otherId, 'friends:updated', {
          friendshipId: existing.id,
          status: 'removed',
        });
        deps.realtime?.emitToUser(userId, 'friends:updated', {
          friendshipId: existing.id,
          status: 'removed',
        });
      }
      return reply.status(204).send();
    },
  );

  // Safety: Reports & Blocks
  app.post(
    '/v1/reports',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Safety'], summary: 'Report a player for cheating or abuse' },
    },
    async (request, reply) => {
      const body = CreateReportSchema.parse(request.body);
      const report = await deps.prisma.report.create({
        data: {
          reporterId: request.authUser!.id,
          targetUserId: body.targetUserId,
          reason: body.reason,
        },
      });
      await deps.auditService.record({
        actorId: request.authUser!.id,
        action: 'safety.report_created',
        entity: 'report',
        entityId: report.id,
      });
      return reply.status(201).send({ data: { id: report.id, status: report.status } });
    },
  );

  app.post(
    '/v1/users/:id/block',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Safety'], summary: 'Block a user (hides profiles, territories, and blocks attacks)' },
    },
    async (request, reply) => {
      const { id: targetId } = z.object({ id: z.string().uuid() }).parse(request.params);
      const blockerId = request.authUser!.id;
      if (targetId === blockerId) {
        throw new AppError({
          status: 400,
          code: ErrorCodes.VALIDATION_ERROR,
          title: 'Invalid Action',
          detail: 'Cannot block yourself.',
        });
      }

      await deps.prisma.userBlock.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId: targetId } },
        update: {},
        create: { blockerId, blockedId: targetId },
      });
      await deps.auditService.record({
        actorId: blockerId,
        action: 'safety.user_blocked',
        entity: 'user',
        entityId: targetId,
      });
      return reply.status(204).send();
    },
  );
}
