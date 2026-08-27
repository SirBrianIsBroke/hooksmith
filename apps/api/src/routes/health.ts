import { sql } from '@hooksmith/database';
import type { FastifyPluginCallback } from 'fastify';
import { redis } from '../queue.js';

export const healthRoutes: FastifyPluginCallback = (app, _options, done) => {
  app.get('/health/live', () => ({ status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await Promise.all([sql`select 1`, redis.ping()]);
      return { dependencies: { postgres: 'ready', redis: 'ready' }, status: 'ready' };
    } catch (error) {
      app.log.error(error, 'Readiness check failed');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  done();
};
