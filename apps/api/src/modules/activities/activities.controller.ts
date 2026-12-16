import {
  BatchPointsRequestSchema,
  CursorPaginationQuerySchema,
  FinishActivityRequestSchema,
  StartActivityRequestSchema,
  BulkSyncActivitiesRequestSchema,
} from '@perimeter/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ActivitiesService } from './activities.service.js';

export function registerActivitiesRoutes(
  app: FastifyInstance,
  activitiesService: ActivitiesService,
  authHooks: {
    requireAuth: (req: FastifyRequest, reply: never) => Promise<void>;
    optionalAuth: (req: FastifyRequest) => Promise<void>;
  },
): void {
  const locationRateLimit = { config: { rateLimit: { max: 180, timeWindow: '1 minute' } } };

  app.post(
    '/v1/activities',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'Start an activity (idempotent by clientActivityId)' },
    },
    async (request, reply) => {
      const body = StartActivityRequestSchema.parse(request.body);
      const activity = await activitiesService.startActivity(request.authUser!.id, body);
      return reply.status(201).send({ data: activity });
    },
  );

  app.post(
    '/v1/activities/:id/points',
    {
      ...locationRateLimit,
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'Upload batched GPS points (idempotent by seq)' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = BatchPointsRequestSchema.parse(request.body);
      const result = await activitiesService.appendPoints(request.authUser!.id, id, body.points);
      return { data: result };
    },
  );

  app.post(
    '/v1/activities/:id/pause',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'Pause an active activity' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const data = await activitiesService.pauseActivity(request.authUser!.id, id);
      return { data };
    },
  );

  app.post(
    '/v1/activities/:id/resume',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'Resume a paused activity' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const data = await activitiesService.resumeActivity(request.authUser!.id, id);
      return { data };
    },
  );

  app.post(
    '/v1/activities/:id/finish',
    {
      preHandler: authHooks.requireAuth as never,
      schema: {
        tags: ['Activities'],
        summary: 'Finish activity, evaluate anti-cheat, and compute server territory delta',
      },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = FinishActivityRequestSchema.parse(request.body ?? {});
      const data = await activitiesService.finishActivity(
        request.authUser!.id,
        id,
        body.points,
        body.endedAt,
        body.durationS,
      );
      return { data };
    },
  );

  app.post(
    '/v1/activities/:id/discard',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'Discard an unfinished activity' },
    },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      await activitiesService.discardActivity(request.authUser!.id, id);
      return reply.status(204).send();
    },
  );

  app.post(
    '/v1/activities/sync',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'Bulk upload offline queued activities in order' },
    },
    async (request) => {
      const body = BulkSyncActivitiesRequestSchema.parse(request.body);
      const results = await activitiesService.syncOfflineActivities(request.authUser!.id, body);
      return { data: results };
    },
  );

  app.get(
    '/v1/activities',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Activities'], summary: 'List authenticated user activities' },
    },
    async (request) => {
      const query = CursorPaginationQuerySchema.parse(request.query);
      const list = await activitiesService.listMine(request.authUser!.id, query.cursor, query.limit);
      return {
        data: list,
        meta: {
          nextCursor: list.length === query.limit ? list[list.length - 1]?.id ?? null : null,
          hasMore: list.length === query.limit,
        },
      };
    },
  );

  app.get(
    '/v1/activities/:id',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Activities'], summary: 'Get privacy-filtered activity details' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const data = await activitiesService.getActivity(request.authUser?.id ?? null, id);
      return { data };
    },
  );
}
