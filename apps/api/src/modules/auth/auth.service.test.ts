import { ErrorCodes } from '@perimeter/shared';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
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

  it('verifies Neon Auth EdDSA JWT via JWKS, links/creates user, and blocks deleted accounts', async () => {
    const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-eddsa-key';
    jwk.alg = 'EdDSA';
    jwk.use = 'sig';

    const server = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/neondb/auth`;
    const jwksUrl = `${baseUrl}/.well-known/jwks.json`;

    try {
      resetEnvCache();
      const neonEnv = loadEnv({
        NODE_ENV: 'test',
        NEON_AUTH_BASE_URL: baseUrl,
        NEON_AUTH_JWKS_URL: jwksUrl,
      });

      let createdUser: any = null;
      const mockPrisma: any = {
        oAuthAccount: {
          findUnique: vi.fn(async () => null),
          create: vi.fn(async () => ({})),
        },
        user: {
          findUnique: vi.fn(async () => null),
          create: vi.fn(async ({ data }: any) => {
            createdUser = {
              id: '00000000-0000-4000-8000-000000000099',
              email: data.email,
              username: data.username,
              displayName: data.displayName,
              avatarUrl: data.avatarUrl,
              level: 1,
              xp: 0,
              streakDays: 0,
              deletedAt: null,
            };
            return createdUser;
          }),
          update: vi.fn(async () => createdUser),
        },
        session: {
          create: vi.fn(async ({ data }: any) => ({ ...data, revokedAt: null })),
        },
      };

      const auth = new AuthService(
        neonEnv,
        mockPrisma,
        { record: vi.fn(async () => {}) } as any,
        { send: vi.fn(async () => {}) },
      );

      const neonJwt = await new SignJWT({
        email: 'runner@example.com',
        name: 'Google Runner',
        picture: 'https://example.com/avatar.png',
      })
        .setProtectedHeader({ alg: 'EdDSA', kid: 'test-eddsa-key' })
        .setIssuer(baseUrl)
        .setSubject('neon-sub-123')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);

      const res = await auth.oauthNeonLogin({ token: neonJwt }, { ip: '127.0.0.1' });
      expect(res.accessToken).toBeTruthy();
      expect(res.refreshToken).toBeTruthy();
      expect(res.user.displayName).toBe('Google Runner');
      expect(res.user.avatarUrl).toBe('https://example.com/avatar.png');

      // Soft-deleted existing account must be rejected
      mockPrisma.oAuthAccount.findUnique.mockResolvedValueOnce({
        user: { ...createdUser, deletedAt: new Date() },
      });
      await expect(auth.oauthNeonLogin({ token: neonJwt }, {})).rejects.toMatchObject({
        status: 401,
        code: ErrorCodes.UNAUTHORIZED,
      });
    } finally {
      resetEnvCache();
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it('exchanges Google OAuth authorization code and requires GOOGLE_CLIENT_SECRET', async () => {
    resetEnvCache();
    const envMissingSecret = loadEnv({
      NODE_ENV: 'test',
      GOOGLE_CLIENT_ID: 'google-client-id-123',
    });

    const authWithoutSecret = new AuthService(
      envMissingSecret,
      {} as any,
      { record: vi.fn(async () => {}) } as any,
      { send: vi.fn(async () => {}) },
    );

    await expect(
      authWithoutSecret.oauthLogin(
        'google',
        { code: 'auth-code-123', redirectUri: 'https://perimeter-web-teal.vercel.app/auth/callback' },
        {},
      ),
    ).rejects.toMatchObject({
      status: 501,
      code: ErrorCodes.FORBIDDEN,
    });

    resetEnvCache();
    const envWithGoogle = loadEnv({
      NODE_ENV: 'test',
      GOOGLE_CLIENT_ID: 'google-client-id-123',
      GOOGLE_CLIENT_SECRET: 'google-client-secret-456',
    });

    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ id_token: 'mock-google-id-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const authWithGoogle = new AuthService(
      envWithGoogle,
      {} as any,
      { record: vi.fn(async () => {}) } as any,
      { send: vi.fn(async () => {}) },
    );
    // Rejects at JWKS verification after code exchange succeeds
    await expect(
      authWithGoogle.oauthLogin(
        'google',
        {
          code: 'auth-code-123',
          redirectUri: 'https://perimeter-web-teal.vercel.app/auth/callback',
          codeVerifier: 'verifier-xyz',
        },
        {},
      ),
    ).rejects.toMatchObject({
      status: 401,
      code: ErrorCodes.INVALID_CREDENTIALS,
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/token',
      expect.objectContaining({
        method: 'POST',
      }),
    );

    globalThis.fetch = originalFetch;
    resetEnvCache();
  });
});
