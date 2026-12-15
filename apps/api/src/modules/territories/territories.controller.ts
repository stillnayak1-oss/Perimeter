import { RenameTerritoryRequestSchema } from '@perimeter/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { TerritoriesService } from './territories.service.js';

export function registerTerritoriesRoutes(
  app: FastifyInstance,
  territoriesService: TerritoriesService,
  authHooks: {
    requireAuth: (req: FastifyRequest, reply: never) => Promise<void>;
    optionalAuth: (req: FastifyRequest) => Promise<void>;
  },
): void {
  app.get(
    '/v1/territories/mine',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Territories'], summary: 'List territories owned by current player' },
    },
    async (request) => {
      const { status } = z.object({ status: z.string().optional() }).parse(request.query);
      const list = await territoriesService.listMine(request.authUser!.id, status);
      return { data: list };
    },
  );

  app.get(
    '/v1/territories/:id',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Territories'], summary: 'Get territory metadata' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const territory = await territoriesService.getById(request.authUser?.id ?? null, id);
      return { data: territory };
    },
  );

  app.patch(
    '/v1/territories/:id',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Territories'], summary: 'Rename owned territory' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = RenameTerritoryRequestSchema.parse(request.body);
      const updated = await territoriesService.rename(request.authUser!.id, id, body.name);
      return { data: updated };
    },
  );

  app.get(
    '/v1/territories/:id/history',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Territories'], summary: 'Get territory history event timeline' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const history = await territoriesService.getHistory(request.authUser?.id ?? null, id);
      return { data: history };
    },
  );

  app.get(
    '/v1/territories/:id/stats',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Territories'], summary: 'Get territory statistics' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const stats = await territoriesService.getStats(request.authUser?.id ?? null, id);
      return { data: stats };
    },
  );
}
