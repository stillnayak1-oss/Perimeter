import { ErrorCodes } from '@perimeter/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../lib/errors.js';
import type { AuthService } from './auth.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: {
      id: string;
      username: string;
    };
  }
}

export function createAuthHooks(authService: AuthService) {
  const requireAuth = async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError({
        status: 401,
        code: ErrorCodes.UNAUTHORIZED,
        title: 'Unauthorized',
        detail: 'Missing Bearer access token.',
      });
    }
    const token = header.slice(7).trim();
    const claims = await authService.verifyAccessToken(token);
    request.authUser = { id: claims.sub, username: claims.username };
  };

  const optionalAuth = async (request: FastifyRequest): Promise<void> => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return;
    try {
      const claims = await authService.verifyAccessToken(header.slice(7).trim());
      request.authUser = { id: claims.sub, username: claims.username };
    } catch {
      // Optional auth ignores invalid tokens
    }
  };

  return { requireAuth, optionalAuth };
}
