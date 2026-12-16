import {
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  NeonAuthLoginRequestSchema,
  OAuthLoginRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
} from '@perimeter/shared';
import type { FastifyInstance } from 'fastify';
import type { AuthService } from './auth.service.js';

export function registerAuthRoutes(app: FastifyInstance, authService: AuthService): void {
  const authRateLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  app.post(
    '/v1/auth/register',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Register a new account' },
    },
    async (request, reply) => {
      const body = RegisterRequestSchema.parse(request.body);
      const tokens = await authService.register(body, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      });
      return reply.status(201).send({ data: tokens });
    },
  );

  app.post(
    '/v1/auth/login',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Login with email or username and password' },
    },
    async (request) => {
      const body = LoginRequestSchema.parse(request.body);
      const tokens = await authService.login(body, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      });
      return { data: tokens };
    },
  );

  app.post(
    '/v1/auth/refresh',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Rotate refresh token and obtain fresh access token' },
    },
    async (request) => {
      const body = RefreshRequestSchema.parse(request.body);
      const tokens = await authService.refresh(body, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      });
      return { data: tokens };
    },
  );

  app.post(
    '/v1/auth/logout',
    {
      schema: { tags: ['Auth'], summary: 'Revoke refresh session' },
    },
    async (request, reply) => {
      const body = RefreshRequestSchema.partial().parse(request.body ?? {});
      if (body.refreshToken) {
        await authService.logout(body.refreshToken, request.authUser?.id);
      }
      return reply.status(204).send();
    },
  );

  app.post(
    '/v1/auth/oauth/google',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Sign in with Google ID token' },
    },
    async (request) => {
      const body = OAuthLoginRequestSchema.parse(request.body);
      const tokens = await authService.oauthLogin('google', body, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      });
      return { data: tokens };
    },
  );

  app.post(
    '/v1/auth/oauth/apple',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Sign in with Apple ID token' },
    },
    async (request) => {
      const body = OAuthLoginRequestSchema.parse(request.body);
      const tokens = await authService.oauthLogin('apple', body, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      });
      return { data: tokens };
    },
  );

  app.post(
    '/v1/auth/oauth/neon',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Exchange Neon Auth JWT (Google OAuth) for Perimeter session' },
    },
    async (request) => {
      const body = NeonAuthLoginRequestSchema.parse(request.body);
      const tokens = await authService.oauthNeonLogin(body, {
        userAgent: request.headers['user-agent'],
        ip: request.ip,
      });
      return { data: tokens };
    },
  );

  app.post(
    '/v1/auth/forgot-password',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Request password reset link/code' },
    },
    async (request) => {
      const body = ForgotPasswordRequestSchema.parse(request.body);
      await authService.forgotPassword(body.email);
      return { data: { sent: true } };
    },
  );

  app.post(
    '/v1/auth/reset-password',
    {
      ...authRateLimit,
      schema: { tags: ['Auth'], summary: 'Reset password and revoke all active sessions' },
    },
    async (request) => {
      const body = ResetPasswordRequestSchema.parse(request.body);
      await authService.resetPassword(body.token, body.newPassword);
      return { data: { reset: true } };
    },
  );
}
