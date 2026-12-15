import { BeginCaptureRequestSchema } from '@perimeter/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { CaptureService } from './capture.service.js';

export function registerCaptureRoutes(
  app: FastifyInstance,
  captureService: CaptureService,
  authHooks: { requireAuth: (req: FastifyRequest, reply: never) => Promise<void> },
): void {
  app.get(
    '/v1/captures/available',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Capture'], summary: 'List eligible or locked capture targets near active route' },
    },
    async (request) => {
      const { activityId } = z.object({ activityId: z.string().uuid() }).parse(request.query);
      const list = await captureService.getAvailableForActivity(request.authUser!.id, activityId);
      return { data: list };
    },
  );

  app.post(
    '/v1/captures',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Capture'], summary: 'Begin a capture attempt against an opponent territory' },
    },
    async (request, reply) => {
      const body = BeginCaptureRequestSchema.parse(request.body);
      const attempt = await captureService.beginCapture(
        request.authUser!.id,
        body.activityId,
        body.territoryId,
      );
      return reply.status(201).send({ data: attempt });
    },
  );

  app.get(
    '/v1/captures/:id',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Capture'], summary: 'Get capture attempt progress and state' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const attempt = await captureService.getCapture(request.authUser!.id, id);
      return { data: attempt };
    },
  );

  app.post(
    '/v1/captures/:id/abort',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Capture'], summary: 'Abort an active capture attempt' },
    },
    async (request) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const attempt = await captureService.abortCapture(request.authUser!.id, id);
      return { data: attempt };
    },
  );
}
