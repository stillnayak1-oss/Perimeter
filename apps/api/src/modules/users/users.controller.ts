import {
  AvatarUploadRequestSchema,
  UpdateProfileSchema,
  UpdateUserSettingsSchema,
} from '@perimeter/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { UsersService } from './users.service.js';

export function registerUsersRoutes(
  app: FastifyInstance,
  usersService: UsersService,
  authHooks: {
    requireAuth: (req: FastifyRequest, reply: never) => Promise<void>;
    optionalAuth: (req: FastifyRequest) => Promise<void>;
  },
): void {
  app.get(
    '/v1/me',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Users'], summary: 'Get authenticated player profile' },
    },
    async (request) => {
      const user = await usersService.getMe(request.authUser!.id);
      return { data: user };
    },
  );

  app.patch(
    '/v1/me',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Users'], summary: 'Update profile display name or username' },
    },
    async (request) => {
      const body = UpdateProfileSchema.parse(request.body);
      const updated = await usersService.updateMe(request.authUser!.id, body);
      return { data: updated };
    },
  );

  app.put(
    '/v1/me/avatar',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Users'], summary: 'Request signed expiring avatar upload URL' },
    },
    async (request) => {
      const body = AvatarUploadRequestSchema.parse(request.body);
      const signed = await usersService.requestAvatarUpload(request.authUser!.id, body);
      return { data: signed };
    },
  );

  app.get(
    '/v1/me/settings',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Settings'], summary: 'Get user units, map, notification & privacy settings' },
    },
    async (request) => {
      const settings = await usersService.getSettings(request.authUser!.id);
      return { data: settings };
    },
  );

  app.patch(
    '/v1/me/settings',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Settings'], summary: 'Update user settings and privacy controls' },
    },
    async (request) => {
      const body = UpdateUserSettingsSchema.parse(request.body);
      const settings = await usersService.updateSettings(request.authUser!.id, body);
      return { data: settings };
    },
  );

  app.delete(
    '/v1/me',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Users'], summary: 'Export user data and anonymize/delete account' },
    },
    async (request) => {
      const result = await usersService.exportAndDeleteAccount(request.authUser!.id);
      return { data: result };
    },
  );

  app.get(
    '/v1/users/search',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Users'], summary: 'Search players by username or display name' },
    },
    async (request) => {
      const { q } = z.object({ q: z.string().default('') }).parse(request.query);
      const results = await usersService.searchUsers(request.authUser?.id ?? null, q);
      return { data: results };
    },
  );

  app.get(
    '/v1/users/:username',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Users'], summary: 'View privacy-filtered player profile' },
    },
    async (request) => {
      const { username } = z.object({ username: z.string().min(1) }).parse(request.params);
      const profile = await usersService.getPublicProfile(request.authUser?.id ?? null, username);
      return { data: profile };
    },
  );
}
