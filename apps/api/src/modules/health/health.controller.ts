import type { FastifyInstance } from 'fastify';
import type { HealthService } from './health.service.js';

export function registerHealthRoutes(app: FastifyInstance, healthService: HealthService): void {
  app.get(
    '/health',
    {
      schema: {
        tags: ['System'],
        summary: 'Liveness probe',
      },
    },
    async () => {
      return healthService.getHealth();
    },
  );

  app.get(
    '/ready',
    {
      schema: {
        tags: ['System'],
        summary: 'Readiness probe (Postgres + PostGIS + Redis)',
      },
    },
    async (_request, reply) => {
      const readiness = await healthService.getReadiness();
      return reply.status(readiness.status === 'ready' ? 200 : 503).send(readiness);
    },
  );

  app.get(
    '/v1/config',
    {
      schema: {
        tags: ['System'],
        summary: 'Public client configuration, feature flags, and territory constants',
      },
    },
    async () => {
      return { data: healthService.getClientConfig() };
    },
  );
}
