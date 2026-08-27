import { env } from '@hooksmith/config';
import { deliveryJobSchema } from '@hooksmith/contracts';
import { decryptSecret, signPayload } from '@hooksmith/contracts/security';
import { db, deliveries, deliveryAttempts, endpoints, events } from '@hooksmith/database';
import { eq } from 'drizzle-orm';
import type { Job } from 'bullmq';
import { assertSafeTargetUrl } from './targets.js';

class DeliveryFailure extends Error {
  constructor(
    message: string,
    readonly statusCode: number | null = null,
    readonly responseBody: string | null = null,
  ) {
    super(message);
  }
}

const responsePreview = async (response: Response, limit = 2_048) => {
  if (!response.body) return '';

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let result = '';

  while (result.length < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    result += decoder.decode(value, { stream: true });
  }

  await reader.cancel();
  return result.slice(0, limit);
};

export const deliver = async (job: Job) => {
  const { deliveryId } = deliveryJobSchema.parse(job.data);
  const [record] = await db
    .select({
      delivery: deliveries,
      endpoint: endpoints,
      event: events,
    })
    .from(deliveries)
    .innerJoin(events, eq(events.id, deliveries.eventId))
    .innerJoin(endpoints, eq(endpoints.id, events.endpointId))
    .where(eq(deliveries.id, deliveryId))
    .limit(1);

  if (!record) throw new Error(`Delivery ${deliveryId} does not exist.`);
  if (record.delivery.status === 'delivered') return;

  const attemptNumber = record.delivery.attemptCount + 1;
  const maxAttempts = job.opts.attempts ?? 1;
  const startedAt = performance.now();

  await db
    .update(deliveries)
    .set({ status: 'processing', updatedAt: new Date() })
    .where(eq(deliveries.id, deliveryId));

  let statusCode: number | null = null;
  let preview: string | null = null;

  try {
    const url = await assertSafeTargetUrl(record.delivery.targetUrl, env.ALLOW_PRIVATE_TARGETS);
    const body = JSON.stringify({
      event: {
        id: record.event.id,
        occurredAt: record.event.receivedAt.toISOString(),
        provider: record.event.provider,
        type: record.event.eventType,
      },
      payload: record.event.payload,
    });
    const secret = decryptSecret(record.endpoint.secretCiphertext, env.APP_ENCRYPTION_KEY);
    const response = await fetch(url, {
      body,
      headers: {
        'content-type': 'application/json',
        'x-hooksmith-event': record.event.eventType,
        'x-hooksmith-id': record.event.externalId,
        'x-hooksmith-signature': signPayload(body, secret),
      },
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });

    statusCode = response.status;
    preview = await responsePreview(response);
    if (!response.ok) {
      throw new DeliveryFailure(`Target returned HTTP ${response.status}.`, statusCode, preview);
    }

    const finishedAt = new Date();
    await db.transaction(async (transaction) => {
      await transaction.insert(deliveryAttempts).values({
        attemptNumber,
        deliveryId,
        durationMs: Math.round(performance.now() - startedAt),
        responseBody: preview,
        statusCode,
      });
      await transaction
        .update(deliveries)
        .set({
          attemptCount: attemptNumber,
          deliveredAt: finishedAt,
          lastError: null,
          status: 'delivered',
          updatedAt: finishedAt,
        })
        .where(eq(deliveries.id, deliveryId));
      await transaction
        .update(events)
        .set({ status: 'delivered' })
        .where(eq(events.id, record.event.id));
    });
  } catch (error) {
    const failure =
      error instanceof DeliveryFailure
        ? error
        : new DeliveryFailure(error instanceof Error ? error.message : 'Unknown delivery failure.');
    const finalAttempt = job.attemptsMade + 1 >= maxAttempts;

    await db.transaction(async (transaction) => {
      await transaction.insert(deliveryAttempts).values({
        attemptNumber,
        deliveryId,
        durationMs: Math.round(performance.now() - startedAt),
        error: failure.message,
        responseBody: failure.responseBody ?? preview,
        statusCode: failure.statusCode ?? statusCode,
      });
      await transaction
        .update(deliveries)
        .set({
          attemptCount: attemptNumber,
          lastError: failure.message,
          status: finalAttempt ? 'failed' : 'queued',
          updatedAt: new Date(),
        })
        .where(eq(deliveries.id, deliveryId));
      if (finalAttempt) {
        await transaction
          .update(events)
          .set({ status: 'failed' })
          .where(eq(events.id, record.event.id));
      }
    });

    throw failure;
  }
};
