import { ErrorCodes, type AuthTokensResponse, type PublicUserSummary } from '@perimeter/shared';
import type { PrismaClient, User } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type { Mailer } from '../../lib/mailer.js';
import type { AuditService } from '../privacy/audit.service.js';

export interface AccessTokenClaims {
  sub: string;
  username: string;
  jti: string;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function toPublicUser(user: User): PublicUserSummary {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    level: user.level,
    xp: user.xp,
    streakDays: user.streakDays,
  };
}

export class AuthService {
  private readonly accessKey: Uint8Array;
  private readonly refreshKey: Uint8Array;
  private readonly jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

  private getJwks(jwksUri: string) {
    let jwks = this.jwksCache.get(jwksUri);
    if (!jwks) {
      jwks = createRemoteJWKSet(new URL(jwksUri));
      this.jwksCache.set(jwksUri, jwks);
    }
    return jwks;
  }

  constructor(
    private readonly env: AppEnv,
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly mailer: Mailer,
  ) {
    this.accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    this.refreshKey = new TextEncoder().encode(env.JWT_REFRESH_SECRET);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        algorithms: ['HS256'],
      });
      if (!payload.sub || typeof payload.username !== 'string') {
        throw new Error('Missing claims');
      }
      return {
        sub: payload.sub,
        username: payload.username,
        jti: String(payload.jti ?? ''),
      };
    } catch {
      throw new AppError({
        status: 401,
        code: ErrorCodes.TOKEN_EXPIRED,
        title: 'Unauthorized',
        detail: 'Access token is invalid or expired.',
      });
    }
  }

  private async issueSessionTokens(
    user: User,
    meta: { deviceId?: string; userAgent?: string; ip?: string },
  ): Promise<AuthTokensResponse> {
    const sessionId = randomUUID();
    const rawRefresh = `${sessionId}.${randomBytes(32).toString('hex')}`;
    const refreshTokenHash = sha256Hex(rawRefresh);
    const expiresAt = new Date(Date.now() + this.env.JWT_REFRESH_TTL_DAYS * 86_400_000);

    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash,
        deviceId: meta.deviceId ?? null,
        userAgent: meta.userAgent ?? null,
        ipHash: meta.ip ? sha256Hex(meta.ip) : null,
        expiresAt,
      },
    });

    const accessToken = await new SignJWT({ username: user.username })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(this.env.JWT_ACCESS_TTL)
      .sign(this.accessKey);

    const refreshToken = await new SignJWT({ sid: sessionId, secret: rawRefresh })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${this.env.JWT_REFRESH_TTL_DAYS}d`)
      .sign(this.refreshKey);

    return {
      accessToken,
      refreshToken,
      expiresInSeconds: 900,
      user: toPublicUser(user),
    };
  }

  async register(
    input: { email: string; username: string; displayName: string; password: string },
    meta: { deviceId?: string; userAgent?: string; ip?: string },
  ): Promise<AuthTokensResponse> {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { username: input.username }],
      },
    });
    if (existing) {
      throw new AppError({
        status: 409,
        code: ErrorCodes.CONFLICT,
        title: 'Account already exists',
        detail: 'An account with this email or username already exists.',
      });
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        username: input.username,
        displayName: input.displayName,
        passwordHash,
        lastActiveAt: new Date(),
        settings: {
          create: {},
        },
      },
    });

    await this.audit.record({
      actorId: user.id,
      action: 'auth.register',
      entity: 'user',
      entityId: user.id,
    });

    return this.issueSessionTokens(user, meta);
  }

  async login(
    input: { identifier: string; password: string; deviceId?: string },
    meta: { userAgent?: string; ip?: string },
  ): Promise<AuthTokensResponse> {
    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ email: input.identifier }, { username: input.identifier }],
      },
    });

    if (!user || !user.passwordHash) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'Invalid Credentials',
        detail: 'Invalid credentials provided.',
      });
    }

    const ok = await argon2.verify(user.passwordHash, input.password);
    if (!ok) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'Invalid Credentials',
        detail: 'Invalid credentials provided.',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    });

    await this.audit.record({
      actorId: user.id,
      action: 'auth.login',
      entity: 'user',
      entityId: user.id,
    });

    return this.issueSessionTokens(user, {
      deviceId: input.deviceId,
      userAgent: meta.userAgent,
      ip: meta.ip,
    });
  }

  async refresh(
    input: { refreshToken: string; deviceId?: string },
    meta: { userAgent?: string; ip?: string },
  ): Promise<AuthTokensResponse> {
    let sessionId: string;
    let secret: string;
    let userId: string;

    try {
      const { payload } = await jwtVerify(input.refreshToken, this.refreshKey, {
        algorithms: ['HS256'],
      });
      sessionId = String(payload.sid ?? '');
      secret = String(payload.secret ?? '');
      userId = String(payload.sub ?? '');
      if (!sessionId || !secret || !userId) throw new Error('Invalid refresh claims');
    } catch {
      throw new AppError({
        status: 401,
        code: ErrorCodes.UNAUTHORIZED,
        title: 'Invalid Refresh Token',
        detail: 'Refresh token is invalid or expired.',
      });
    }

    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session || session.userId !== userId) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.UNAUTHORIZED,
        title: 'Session Not Found',
        detail: 'Session does not exist.',
      });
    }

    // Reuse detection: if session was already revoked or hash doesn't match, revoke ALL sessions!
    const incomingHash = sha256Hex(secret);
    if (session.revokedAt !== null || session.refreshTokenHash !== incomingHash) {
      await this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({
        actorId: userId,
        action: 'auth.refresh_reuse_detected',
        entity: 'session',
        entityId: sessionId,
      });
      throw new AppError({
        status: 401,
        code: ErrorCodes.TOKEN_REUSED,
        title: 'Refresh Token Reuse Detected',
        detail: 'All sessions have been revoked for security. Please sign in again.',
      });
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.TOKEN_EXPIRED,
        title: 'Session Expired',
        detail: 'Refresh token has expired.',
      });
    }

    // Rotate: revoke old session and issue a fresh one
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });

    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.UNAUTHORIZED,
        title: 'Account Unavailable',
        detail: 'User account no longer active.',
      });
    }

    return this.issueSessionTokens(user, {
      deviceId: input.deviceId,
      userAgent: meta.userAgent,
      ip: meta.ip,
    });
  }

  async logout(refreshToken: string, actorUserId?: string): Promise<void> {
    try {
      const { payload } = await jwtVerify(refreshToken, this.refreshKey, {
        algorithms: ['HS256'],
      });
      const sessionId = String(payload.sid ?? '');
      if (sessionId) {
        await this.prisma.session.updateMany({
          where: {
            id: sessionId,
            ...(actorUserId ? { userId: actorUserId } : {}),
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
      }
    } catch {
      // Idempotent logout: ignore invalid/expired token
    }
  }

  private async exchangeGoogleAuthCode(
    clientId: string,
    code: string,
    redirectUri: string,
    codeVerifier?: string,
  ): Promise<string> {
    if (!this.env.GOOGLE_CLIENT_SECRET) {
      throw new AppError({
        status: 501,
        code: ErrorCodes.FORBIDDEN,
        title: 'OAuth Provider Not Configured',
        detail: 'google authorization code exchange is not configured on this server.',
      });
    }

    const params = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: this.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
    if (codeVerifier) {
      params.set('code_verifier', codeVerifier);
    }

    let tokenResponse: Response;
    try {
      tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
    } catch {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'OAuth Verification Failed',
        detail: 'Could not reach Google OAuth token endpoint.',
      });
    }

    if (!tokenResponse.ok) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'OAuth Verification Failed',
        detail: 'Google authorization code exchange failed.',
      });
    }

    const tokenJson = (await tokenResponse.json()) as { id_token?: unknown };
    if (typeof tokenJson.id_token !== 'string' || !tokenJson.id_token) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'OAuth Verification Failed',
        detail: 'Google token response did not include an ID token.',
      });
    }
    return tokenJson.id_token;
  }

  async oauthLogin(
    provider: 'google' | 'apple',
    input: {
      idToken?: string;
      code?: string;
      redirectUri?: string;
      codeVerifier?: string;
      username?: string;
      displayName?: string;
      deviceId?: string;
    },
    meta: { userAgent?: string; ip?: string },
  ): Promise<AuthTokensResponse> {
    const clientId = provider === 'google' ? this.env.GOOGLE_CLIENT_ID : this.env.APPLE_CLIENT_ID;
    if (!clientId) {
      throw new AppError({
        status: 501,
        code: ErrorCodes.FORBIDDEN,
        title: 'OAuth Provider Not Configured',
        detail: `${provider} sign-in is not configured on this server.`,
      });
    }

    let idToken = input.idToken;
    if (!idToken) {
      if (provider === 'google' && input.code && input.redirectUri) {
        idToken = await this.exchangeGoogleAuthCode(
          clientId,
          input.code,
          input.redirectUri,
          input.codeVerifier,
        );
      } else {
        throw new AppError({
          status: 400,
          code: ErrorCodes.VALIDATION_ERROR,
          title: 'Invalid OAuth Request',
          detail: 'Missing OAuth ID token or authorization code.',
        });
      }
    }

    const jwksUri =
      provider === 'google'
        ? 'https://www.googleapis.com/oauth2/v3/certs'
        : 'https://appleid.apple.com/auth/keys';
    const issuer =
      provider === 'google'
        ? ['https://accounts.google.com', 'accounts.google.com']
        : 'https://appleid.apple.com';

    let sub: string;
    let email: string;
    let name: string;
    let avatarUrl: string | null = null;

    try {
      const JWKS = this.getJwks(jwksUri);
      const { payload } = await jwtVerify(idToken, JWKS, {
        issuer,
        audience: clientId,
      });
      if (!payload.sub || typeof payload.email !== 'string') {
        throw new Error('Missing OAuth email or subject');
      }
      sub = payload.sub;
      email = payload.email;
      name =
        input.displayName ??
        (typeof payload.name === 'string' ? payload.name : email.split('@')[0] ?? 'Runner');
      if (typeof payload.picture === 'string') {
        avatarUrl = payload.picture;
      }
    } catch {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'OAuth Verification Failed',
        detail: 'Could not verify OAuth identity token.',
      });
    }

    return this.upsertOAuthSession({
      provider,
      providerUserId: sub,
      email,
      name,
      usernameHint: input.username,
      avatarUrl,
      deviceId: input.deviceId,
      meta,
    });
  }

  async oauthNeonLogin(
    input: { token: string; deviceId?: string },
    meta: { userAgent?: string; ip?: string },
  ): Promise<AuthTokensResponse> {
    if (!this.env.NEON_AUTH_JWKS_URL || !this.env.NEON_AUTH_BASE_URL) {
      throw new AppError({
        status: 501,
        code: ErrorCodes.FORBIDDEN,
        title: 'Neon Auth Not Configured',
        detail: 'Neon Auth is not configured on this server.',
      });
    }

    let sub: string;
    let email: string;
    let name: string;
    let avatarUrl: string | null = null;

    try {
      const JWKS = this.getJwks(this.env.NEON_AUTH_JWKS_URL);
      const normalizedBaseUrl = this.env.NEON_AUTH_BASE_URL.replace(/\/$/, '');
      const baseOrigin = new URL(normalizedBaseUrl).origin;
      const { payload } = await jwtVerify(input.token, JWKS, {
        issuer: [baseOrigin, normalizedBaseUrl, `${normalizedBaseUrl}/`],
      });
      if (!payload.sub || typeof payload.email !== 'string') {
        throw new Error('Missing Neon Auth email or subject');
      }
      sub = payload.sub;
      email = payload.email;
      name =
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim()
          : (email.split('@')[0] ?? 'Runner');
      if (typeof payload.image === 'string') avatarUrl = payload.image;
      else if (typeof payload.picture === 'string') avatarUrl = payload.picture;
    } catch {
      throw new AppError({
        status: 401,
        code: ErrorCodes.INVALID_CREDENTIALS,
        title: 'Google Verification Failed',
        detail: 'Could not verify Neon Auth Google session token.',
      });
    }

    return this.upsertOAuthSession({
      provider: 'neon_google',
      providerUserId: sub,
      email,
      name,
      avatarUrl,
      deviceId: input.deviceId,
      meta,
    });
  }

  private async upsertOAuthSession(params: {
    provider: string;
    providerUserId: string;
    email: string;
    name: string;
    usernameHint?: string;
    avatarUrl: string | null;
    deviceId?: string;
    meta: { userAgent?: string; ip?: string };
  }): Promise<AuthTokensResponse> {
    const existingOauth = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerUserId: {
          provider: params.provider,
          providerUserId: params.providerUserId,
        },
      },
      include: { user: true },
    });

    let user: User;
    if (existingOauth) {
      if (existingOauth.user.deletedAt !== null) {
        throw new AppError({
          status: 401,
          code: ErrorCodes.UNAUTHORIZED,
          title: 'Account Unavailable',
          detail: 'User account is no longer active.',
        });
      }
      user = await this.prisma.user.update({
        where: { id: existingOauth.user.id },
        data: {
          lastActiveAt: new Date(),
          ...(!existingOauth.user.avatarUrl && params.avatarUrl
            ? { avatarUrl: params.avatarUrl }
            : {}),
        },
      });
    } else {
      const existingByEmail = await this.prisma.user.findUnique({ where: { email: params.email } });
      if (existingByEmail) {
        if (existingByEmail.deletedAt !== null) {
          throw new AppError({
            status: 401,
            code: ErrorCodes.UNAUTHORIZED,
            title: 'Account Unavailable',
            detail: 'User account is no longer active.',
          });
        }
        await this.prisma.oAuthAccount.create({
          data: {
            userId: existingByEmail.id,
            provider: params.provider,
            providerUserId: params.providerUserId,
          },
        });
        user = await this.prisma.user.update({
          where: { id: existingByEmail.id },
          data: {
            lastActiveAt: new Date(),
            ...(!existingByEmail.avatarUrl && params.avatarUrl
              ? { avatarUrl: params.avatarUrl }
              : {}),
          },
        });
      } else {
        const baseUsername = (params.usernameHint ?? params.email.split('@')[0] ?? 'runner')
          .replace(/[^a-zA-Z0-9_]/g, '_')
          .slice(0, 24);
        const uniqueUsername = `${baseUsername || 'runner'}_${randomBytes(2).toString('hex')}`;
        user = await this.prisma.user.create({
          data: {
            email: params.email,
            username: uniqueUsername,
            displayName: params.name,
            avatarUrl: params.avatarUrl,
            lastActiveAt: new Date(),
            settings: { create: {} },
            oauthAccounts: {
              create: { provider: params.provider, providerUserId: params.providerUserId },
            },
          },
        });
      }
    }

    await this.audit.record({
      actorId: user.id,
      action: `auth.oauth.${params.provider}`,
      entity: 'user',
      entityId: user.id,
    });

    return this.issueSessionTokens(user, {
      deviceId: params.deviceId,
      userAgent: params.meta.userAgent,
      ip: params.meta.ip,
    });
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });
    if (!user) return; // Never leak whether an email exists

    const rawToken = randomBytes(32).toString('hex');
    await this.prisma.passwordReset.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(rawToken),
        expiresAt: new Date(Date.now() + 30 * 60_000),
      },
    });

    await this.mailer.send({
      to: user.email,
      subject: 'Reset your Perimeter password',
      text: `Use this reset code within 30 minutes: ${rawToken}`,
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const tokenHash = sha256Hex(token);
    const reset = await this.prisma.passwordReset.findUnique({
      where: { tokenHash },
    });
    if (!reset || reset.usedAt !== null || reset.expiresAt.getTime() <= Date.now()) {
      throw new AppError({
        status: 400,
        code: ErrorCodes.VALIDATION_ERROR,
        title: 'Invalid Reset Token',
        detail: 'Password reset token is invalid or expired.',
      });
    }

    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });

    // Revoke ALL active sessions upon password reset (Section 13)
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: reset.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordReset.update({
        where: { id: reset.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.session.updateMany({
        where: { userId: reset.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.record({
      actorId: reset.userId,
      action: 'auth.password_reset',
      entity: 'user',
      entityId: reset.userId,
    });
  }
}
