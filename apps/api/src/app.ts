import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { env } from '@hooksmith/config';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { demoRoutes } from './routes/demo.js';
import { healthRoutes } from './routes/health.js';
import { ingestRoutes } from './routes/ingest.js';
import { operationRoutes } from './routes/operations.js';

export const buildApp = async () => {
  if (env.NODE_ENV === 'production' && !env.OPERATOR_TOKEN) {
    throw new Error('Set OPERATOR_TOKEN for the production API.');
  }
  const app = Fastify({
    bodyLimit: 1_048_576,
    logger: {
      level: env.NODE_ENV === 'test' ? 'silent' : 'info',
      redact: ['req.headers.authorization', 'req.headers.x-hooksmith-signature'],
    },
  });

  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  );

  await app.register(cors, { origin: env.WEB_ORIGIN });
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  await app.register(healthRoutes);
  await app.register(ingestRoutes);
  await app.register(async (operator) => {
    operator.addHook('onRequest', async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const { origin } = request.headers;
      const site = request.headers['sec-fetch-site'];
      if (
        origin !== undefined
          ? origin !== env.WEB_ORIGIN
          : site === 'cross-site' || site === 'same-site'
      ) {
        return reply.code(403).send({ error: 'Use the configured dashboard origin.' });
      }
      if (
        env.NODE_ENV === 'production' &&
        request.headers.authorization !== `Bearer ${env.OPERATOR_TOKEN}`
      ) {
        return reply.code(401).send({ error: 'Operator authorization required.' });
      }
    });
    await operator.register(operationRoutes);
    if (env.NODE_ENV !== 'production') await operator.register(demoRoutes);
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: 'Request validation failed.',
        issues: error.issues.map((issue) => ({ message: issue.message, path: issue.path })),
      });
    }

    if (
      error instanceof Error &&
      'statusCode' in error &&
      typeof error.statusCode === 'number' &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      return reply.code(error.statusCode).send({ error: 'Request rejected.' });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'Unexpected server error.' });
  });

  return app;
};
