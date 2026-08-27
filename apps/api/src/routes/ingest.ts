import { env } from '@hooksmith/config';
import { ingestHeadersSchema, webhookPayloadSchema } from '@hooksmith/contracts';
import { decryptSecret, hashPayload, verifySignature } from '@hooksmith/contracts/security';
import { db, deliveries, endpoints, events } from '@hooksmith/database';
import { and, eq } from 'drizzle-orm';
import type { FastifyPluginCallback } from 'fastify';
import { enqueueDelivery } from '../queue.js';

export const ingestRoutes: FastifyPluginCallback = (app, _options, done) => {
  app.post<{ Params: { endpointSlug: string } }>(
    '/v1/ingest/:endpointSlug',
    {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const body = request.body;
      if (!Buffer.isBuffer(body)) {
        return reply.code(415).send({ error: 'Expected an application/json payload.' });
      }

      const headers = ingestHeadersSchema.parse(request.headers);
      const [endpoint] = await db
        .select()
        .from(endpoints)
        .where(and(eq(endpoints.slug, request.params.endpointSlug), eq(endpoints.status, 'active')))
        .limit(1);

      if (!endpoint) return reply.code(404).send({ error: 'Endpoint not found.' });

      const secret = decryptSecret(endpoint.secretCiphertext, env.APP_ENCRYPTION_KEY);
      if (!verifySignature(body, headers['x-hooksmith-signature'], secret)) {
        return reply.code(401).send({ error: 'Signature verification failed.' });
      }

      let payload: unknown;
      try {
        payload = JSON.parse(body.toString('utf8'));
      } catch {
        return reply.code(400).send({ error: 'Payload is not valid JSON.' });
      }

      const parsedPayload = webhookPayloadSchema.parse(payload);
      const payloadHash = hashPayload(body);
      const externalId = headers['x-hooksmith-id'] ?? payloadHash;

      const result = await db.transaction(async (transaction) => {
        const [createdEvent] = await transaction
          .insert(events)
          .values({
            endpointId: endpoint.id,
            eventType: headers['x-hooksmith-event'],
            externalId,
            payload: parsedPayload,
            payloadHash,
            provider: endpoint.provider,
          })
          .onConflictDoNothing()
          .returning();

        if (!createdEvent) {
          const [existingEvent] = await transaction
            .select({ id: events.id })
            .from(events)
            .where(and(eq(events.endpointId, endpoint.id), eq(events.externalId, externalId)))
            .limit(1);
          return { duplicate: true, eventId: existingEvent?.id ?? null, deliveryId: null };
        }

        const [delivery] = await transaction
          .insert(deliveries)
          .values({
            eventId: createdEvent.id,
            targetUrl: endpoint.targetUrl,
          })
          .returning();

        if (!delivery) throw new Error('Delivery record was not created.');

        await transaction
          .update(events)
          .set({ status: 'queued' })
          .where(eq(events.id, createdEvent.id));

        return { duplicate: false, eventId: createdEvent.id, deliveryId: delivery.id };
      });

      if (result.deliveryId) await enqueueDelivery(result.deliveryId, 'initial');

      return reply.code(result.duplicate ? 200 : 202).send({
        accepted: true,
        duplicate: result.duplicate,
        eventId: result.eventId,
      });
    },
  );

  done();
};
