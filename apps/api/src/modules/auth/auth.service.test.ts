import { ErrorCodes } from '@perimeter/shared';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv, resetEnvCache } from '../../config/env.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  resetEnvCache();
  const env = loadEnv({ NODE_ENV: 'test' });

  it('registers user, verifies Argon2id password on login, and detects refresh token reuse', async () => {
    const sessions = new Map<string, any>();
    let savedUser: any = null;

    const mockPrisma: any = {
      user: {
        findFirst: vi.fn(async ({ where }: any) => {
          if (where?.OR && savedUser) {
            return savedUser;
          }
          if (where?.id && savedUser && where.id === savedUser.id) {
            return savedUser;
          }
          return null;
        }),
        create: vi.fn(async ({ data }: any) => {
          savedUser = {
            id: '00000000-0000-4000-8000-000000000001',
            email: data.email,
            username: data.username,
            displayName: data.displayName,
            avatarUrl: null,
            passwordHash: data.passwordHash,
            level: 1,
            xp: 0,
            streakDays: 0,
            deletedAt: null,
          };
          return savedUser;
        }),
        update: vi.fn(async () => savedUser),
      },
      session: {
        create: vi.fn(async ({ data }: any) => {
          const row = { ...data, revokedAt: null };
          sessions.set(data.id, row);
          return row;
        }),
        findUnique: vi.fn(async ({ where }: any) => sessions.get(where.id) ?? null),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = sessions.get(where.id);
          if (existing) Object.assign(existing, data);
          return existing;
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          for (const s of sessions.values()) {
            if (s.userId === where.userId && s.revokedAt === null) {
              Object.assign(s, data);
            }
          }
          return { count: sessions.size };
        }),
      },
    };

    const mockAudit = { record: vi.fn(async () => {}) } as any;
    const mockMailer = { send: vi.fn(async () => {}) };
    const auth = new AuthService(env, mockPrisma, mockAudit, mockMailer);

    const reg = await auth.register(
      {
        email: 'atul@perimeter.game',
        username: 'atul_runner',
        displayName: 'Atul',
        password: 'StrongPassword123!',
      },
      {},
    );
    expect(reg.accessToken).toBeTruthy();
    expect(reg.refreshToken).toBeTruthy();
    expect(savedUser.passwordHash).toContain('$argon2id$');

    const claims = await auth.verifyAccessToken(reg.accessToken);
    expect(claims.sub).toBe(savedUser.id);
    expect(claims.username).toBe('atul_runner');

    const loginRes = await auth.login(
      { identifier: 'atul_runner', password: 'StrongPassword123!' },
      {},
    );
    expect(loginRes.user.username).toBe('atul_runner');

    // Rotate refresh token once
    const rotated = await auth.refresh({ refreshToken: reg.refreshToken }, {});
    expect(rotated.refreshToken).not.toBe(reg.refreshToken);

    // Replaying the old refresh token MUST trigger reuse detection & revoke all sessions
    await expect(auth.refresh({ refreshToken: reg.refreshToken }, {})).rejects.toMatchObject({
      code: ErrorCodes.TOKEN_REUSED,
    });
    for (const s of sessions.values()) {
      expect(s.revokedAt).not.toBeNull();
    }
  });

  it('revokes all sessions on password reset', async () => {
    const resetToken = 'raw-reset-token';
    const tokenHash = createHash('sha256').update(resetToken).digest('hex');
    const updateManySessions = vi.fn(async () => ({ count: 2 }));

    const mockPrisma: any = {
      passwordReset: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.tokenHash === tokenHash
            ? {
                id: 'pr-1',
                userId: 'user-1',
                tokenHash,
                usedAt: null,
                expiresAt: new Date(Date.now() + 60_000),
              }
            : null,
        ),
        update: vi.fn(async () => ({})),
      },
      user: { update: vi.fn(async () => ({})) },
      session: { updateMany: updateManySessions },
      $transaction: vi.fn(async (ops: any[]) => Promise.all(ops)),
    };

    const auth = new AuthService(
      env,
      mockPrisma,
      { record: vi.fn(async () => {}) } as any,
      { send: vi.fn(async () => {}) },
    );

    await auth.resetPassword(resetToken, 'NewStrongPassword123!');
    expect(updateManySessions).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', revokedAt: null },
      }),
    );
  });
});
