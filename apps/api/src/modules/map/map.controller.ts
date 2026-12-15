import { MapTerritoriesQuerySchema, NearbyPlayersQuerySchema } from '@perimeter/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { MapService } from './map.service.js';

export function registerMapRoutes(
  app: FastifyInstance,
  mapService: MapService,
  authHooks: { optionalAuth: (req: FastifyRequest) => Promise<void> },
): void {
  app.get(
    '/v1/map/territories',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Map'], summary: 'Get simplified GeoJSON territories for viewport bbox + zoom' },
    },
    async (request) => {
      const query = MapTerritoriesQuerySchema.parse(request.query);
      const collection = await mapService.getTerritoriesInViewport(
        request.authUser?.id ?? null,
        query.bbox,
        query.zoom,
      );
      return { data: collection };
    },
  );

  app.get(
    '/v1/map/players/nearby',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Map'], summary: 'Get privacy-filtered, coarsened nearby active players' },
    },
    async (request) => {
      const query = NearbyPlayersQuerySchema.parse(request.query);
      const players = await mapService.getNearbyPlayers(
        request.authUser?.id ?? null,
        query.lat,
        query.lng,
        query.radius,
      );
      return { data: players };
    },
  );

  app.get(
    '/v1/map/search',
    {
      preHandler: authHooks.optionalAuth,
      schema: { tags: ['Map'], summary: 'Search visible territories and players' },
    },
    async (request) => {
      const { q } = z.object({ q: z.string().default('') }).parse(request.query);
      const results = await mapService.searchMap(request.authUser?.id ?? null, q);
      return { data: results };
    },
  );
}
