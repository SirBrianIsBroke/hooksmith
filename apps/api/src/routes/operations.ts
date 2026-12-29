import {
  replayParamsSchema,
  type DashboardAttempt,
  type DashboardEvent,
} from '@hooksmith/contracts';
import { db, deliveries, deliveryAttempts, events } from '@hooksmith/database';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginCallback } from 'fastify';
import { enqueueDelivery } from '../queue.js';

export const operationRoutes: FastifyPluginCallback = (app, _options, done) => {
  app.get('/v1/events', async () => {
    const rows = await db
      .select({
        attemptCount: deliveries.attemptCount,
        deliveryId: deliveries.id,
        deliveryStatus: deliveries.status,
        eventId: events.id,
        eventStatus: events.status,
        eventType: events.eventType,
        externalId: events.externalId,
        lastError: deliveries.lastError,
        provider: events.provider,
        receivedAt: events.receivedAt,
        targetUrl: deliveries.targetUrl,
        updatedAt: deliveries.updatedAt,
      })
      .from(events)
      .leftJoin(deliveries, eq(deliveries.eventId, events.id))
      .orderBy(desc(events.receivedAt))
      .limit(100);

    const dashboardEvents: DashboardEvent[] = rows.map((row) => ({
      id: row.eventId,
      externalId: row.externalId,
      eventType: row.eventType,
      provider: row.provider,
      receivedAt: row.receivedAt.toISOString(),
      status: row.eventStatus,
      delivery:
        row.deliveryId && row.deliveryStatus && row.targetUrl && row.updatedAt
          ? {
              id: row.deliveryId,
              attemptCount: row.attemptCount ?? 0,
              lastError: row.lastError,
              status: row.deliveryStatus,
              targetUrl: new URL(row.targetUrl).origin,
              updatedAt: row.updatedAt.toISOString(),
            }
          : null,
    }));

    const summary = dashboardEvents.reduce(
      (counts, event) => {
        counts.events += 1;
        if (event.delivery?.status === 'delivered') counts.delivered += 1;
        if (event.delivery?.status === 'failed') counts.failed += 1;
        if (event.delivery?.status === 'queued' || event.delivery?.status === 'processing') {
          counts.queued += 1;
        }
        return counts;
      },
      { delivered: 0, events: 0, failed: 0, queued: 0 },
    );

    return { events: dashboardEvents, summary };
  });

  app.post<{ Params: { deliveryId: string } }>(
    '/v1/deliveries/:deliveryId/replay',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { deliveryId } = replayParamsSchema.parse(request.params);
      const [delivery] = await db
        .select({ eventId: deliveries.eventId, id: deliveries.id, status: deliveries.status })
        .from(deliveries)
        .where(eq(deliveries.id, deliveryId))
        .limit(1);

      if (!delivery) return reply.code(404).send({ error: 'Delivery not found.' });
      const claimed = await db.transaction(async (transaction) => {
        const [updated] = await transaction
          .update(deliveries)
          .set({ lastError: null, status: 'queued', updatedAt: new Date() })
          .where(
            and(
              eq(deliveries.id, delivery.id),
              inArray(deliveries.status, ['delivered', 'failed']),
            ),
          )
          .returning({ id: deliveries.id });
        if (!updated) return false;
        await transaction
          .update(events)
          .set({ status: 'queued' })
          .where(eq(events.id, delivery.eventId));
        return true;
      });

      if (!claimed) return reply.code(409).send({ error: 'Delivery is already in progress.' });

      await enqueueDelivery(delivery.id, 'replay');
      return reply.code(202).send({ accepted: true, deliveryId: delivery.id });
    },
  );

  app.get<{ Params: { deliveryId: string } }>(
    '/v1/deliveries/:deliveryId/attempts',
    async (request, reply) => {
      const { deliveryId } = replayParamsSchema.parse(request.params);
      const attempts = await db
        .select()
        .from(deliveryAttempts)
        .where(eq(deliveryAttempts.deliveryId, deliveryId))
        .orderBy(desc(deliveryAttempts.createdAt))
        .limit(50);

      const result: DashboardAttempt[] = attempts.map((attempt) => ({
        attemptNumber: attempt.attemptNumber,
        createdAt: attempt.createdAt.toISOString(),
        durationMs: attempt.durationMs,
        error: attempt.error,
        id: attempt.id,
        responseBody: attempt.responseBody,
        statusCode: attempt.statusCode,
      }));

      return reply.send({ attempts: result });
    },
  );

  done();
};
