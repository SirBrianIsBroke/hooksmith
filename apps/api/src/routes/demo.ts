import { env } from '@hooksmith/config';
import { signPayload, verifySignature } from '@hooksmith/contracts/security';
import { randomUUID } from 'node:crypto';
import type { FastifyPluginCallback } from 'fastify';

export const demoRoutes: FastifyPluginCallback = (app, _options, done) => {
  app.post(
    '/v1/demo/events',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (_request, reply) => {
      const eventId = `evt_${randomUUID()}`;
      const body = JSON.stringify({
        accountId: `acct_${randomUUID().slice(0, 8)}`,
        amount: Math.floor(Math.random() * 45_000) + 5_000,
        currency: 'usd',
        occurredAt: new Date().toISOString(),
      });
      const response = await app.inject({
        body,
        headers: {
          'content-type': 'application/json',
          'x-hooksmith-event': 'payment.captured',
          'x-hooksmith-id': eventId,
          'x-hooksmith-signature': signPayload(body, env.DEMO_ENDPOINT_SECRET),
        },
        method: 'POST',
        url: '/v1/ingest/forge-demo',
      });

      return reply.code(response.statusCode).send(response.json());
    },
  );

  app.post('/demo/receiver', (request, reply) => {
    const body = request.body;
    const signature = request.headers['x-hooksmith-signature'];

    if (!Buffer.isBuffer(body) || typeof signature !== 'string') {
      return reply.code(400).send({ error: 'Signed JSON payload required.' });
    }

    if (!verifySignature(body, signature, env.DEMO_ENDPOINT_SECRET)) {
      return reply.code(401).send({ error: 'Outbound signature did not verify.' });
    }

    return reply.code(202).send({ accepted: true, receiver: 'hooksmith-demo' });
  });

  done();
};
