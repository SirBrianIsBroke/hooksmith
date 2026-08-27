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
  await app.register(demoRoutes);
  await app.register(ingestRoutes);
  await app.register(operationRoutes);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: 'Request validation failed.',
        issues: error.issues.map((issue) => ({ message: issue.message, path: issue.path })),
      });
    }

    request.log.error(error);
    return reply.code(500).send({ error: 'Unexpected server error.' });
  });

  return app;
};
