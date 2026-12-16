import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { registerSocialAndSafetyRoutes, type NotificationsService } from './social.controller.js';

describe('Social friends bidirectional flow', () => {
  it('shows accepted friendship to BOTH requester and addressee and notifies requester on accept', async () => {
    const userA = {
      id: '00000000-0000-4000-8000-000000000011',
      username: 'izlaan_user',
      displayName: 'Izlaan',
      avatarUrl: null,
      level: 2,
      xp: 300,
      streakDays: 1,
      deletedAt: null,
    };
    const userB = {
      id: '00000000-0000-4000-8000-000000000022',
      username: 'atul_user',
      displayName: 'Atul',
      avatarUrl: null,
      level: 4,
      xp: 1680,
      streakDays: 5,
      deletedAt: null,
    };

    const usersById = new Map([
      [userA.id, userA],
      [userB.id, userB],
    ]);

    const friendships: Array<{
      id: string;
      requesterId: string;
      addresseeId: string;
      status: 'pending' | 'accepted';
      createdAt: Date;
    }> = [];

    let currentAuthUser = { id: userA.id, username: userA.username };
    const emitToUser = vi.fn();
    const dispatchNotification = vi.fn(async () => {});

    const mockPrisma: any = {
      friendship: {
        findFirst: vi.fn(async ({ where }: any) => {
          if (where.id) {
            return (
              friendships.find(
                (f) => f.id === where.id && (!where.addresseeId || f.addresseeId === where.addresseeId),
              ) ?? null
            );
          }
          if (where.OR) {
            return (
              friendships.find((f) =>
                where.OR.some((c: any) => {
                  if (c.id) {
                    return (
                      f.id === c.id &&
                      (!c.requesterId || f.requesterId === c.requesterId) &&
                      (!c.addresseeId || f.addresseeId === c.addresseeId)
                    );
                  }
                  return f.requesterId === c.requesterId && f.addresseeId === c.addresseeId;
                }),
              ) ?? null
            );
          }
          return null;
        }),
        create: vi.fn(async ({ data }: any) => {
          const row = {
            id: '00000000-0000-4000-8000-0000000000ff',
            requesterId: data.requesterId,
            addresseeId: data.addresseeId,
            status: data.status,
            createdAt: new Date(),
          };
          friendships.push(row);
          return row;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const row = friendships.find((f) => f.id === where.id)!;
          row.status = data.status;
          return row;
        }),
        deleteMany: vi.fn(async ({ where }: any) => {
          const idx = friendships.findIndex((f) => f.id === where.id);
          if (idx >= 0) {
            friendships.splice(idx, 1);
            return { count: 1 };
          }
          return { count: 0 };
        }),
        findMany: vi.fn(async ({ where }: any) => {
          return friendships
            .filter((f) =>
              where.OR.some(
                (c: any) =>
                  (c.requesterId && f.requesterId === c.requesterId) ||
                  (c.addresseeId && f.addresseeId === c.addresseeId),
              ),
            )
            .map((f) => ({
              ...f,
              requester: usersById.get(f.requesterId)!,
              addressee: usersById.get(f.addresseeId)!,
            }));
        }),
      },
    };

    const app = Fastify();
    registerSocialAndSafetyRoutes(
      app,
      {
        prisma: mockPrisma,
        leaderboardService: {} as never,
        achievementsService: {} as never,
        notificationsService: { dispatchNotification } as unknown as NotificationsService,
        auditService: {} as never,
        realtime: { emitToUser } as never,
      },
      {
        requireAuth: async (req) => {
          req.authUser = { ...currentAuthUser, jti: 'jti-1' };
        },
        optionalAuth: async () => {},
      },
    );

    // 1. User A sends request to User B
    currentAuthUser = { id: userA.id, username: userA.username };
    const sendRes = await app.inject({
      method: 'POST',
      url: '/v1/friends',
      payload: { targetUserId: userB.id },
    });
    expect(sendRes.statusCode).toBe(201);
    const friendshipId = sendRes.json().data.id;
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userB.id,
        type: 'friend_request',
        title: 'New Friend Request',
        data: expect.objectContaining({
          friendshipId,
          kind: 'incoming_request',
          requesterId: userA.id,
          requesterUsername: userA.username,
        }),
      }),
    );

    // 2. User B accepts User A's request
    currentAuthUser = { id: userB.id, username: userB.username };
    const acceptRes = await app.inject({
      method: 'POST',
      url: `/v1/friends/${friendshipId}/accept`,
    });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.json().data.status).toBe('accepted');
    expect(emitToUser).toHaveBeenCalledWith(
      userA.id,
      'friends:updated',
      expect.objectContaining({ status: 'accepted' }),
    );
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userA.id,
        type: 'friend_request',
        title: 'Friend Request Accepted',
      }),
    );

    // Accepting again should be idempotent without duplicate notification
    dispatchNotification.mockClear();
    const repeatAcceptRes = await app.inject({
      method: 'POST',
      url: `/v1/friends/${friendshipId}/accept`,
    });
    expect(repeatAcceptRes.statusCode).toBe(200);
    expect(dispatchNotification).not.toHaveBeenCalled();

    // 3. Both User B AND User A see each other in GET /v1/friends
    const listB = await app.inject({ method: 'GET', url: '/v1/friends' });
    expect(listB.json().data.friends.map((u: any) => u.id)).toEqual([userA.id]);
    expect(listB.json().data.incomingRequests).toEqual([]);

    currentAuthUser = { id: userA.id, username: userA.username };
    const listA = await app.inject({ method: 'GET', url: '/v1/friends' });
    expect(listA.json().data.friends.map((u: any) => u.id)).toEqual([userB.id]);
    expect(listA.json().data.outgoingRequests).toEqual([]);

    // 4. Removing friend by target user ID works cleanly for both sides
    emitToUser.mockClear();
    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/v1/friends/${userB.id}`,
    });
    expect(deleteRes.statusCode).toBe(204);
    expect(emitToUser).toHaveBeenCalledWith(
      userB.id,
      'friends:updated',
      expect.objectContaining({ status: 'removed' }),
    );
    const afterRemoveA = await app.inject({ method: 'GET', url: '/v1/friends' });
    expect(afterRemoveA.json().data.friends).toEqual([]);

    await app.close();
  });
});
