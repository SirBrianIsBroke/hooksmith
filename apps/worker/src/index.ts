import { env } from '@hooksmith/config';
import { deliveryQueueName, type DeliveryJob } from '@hooksmith/contracts';
import { db, deliveries, sql } from '@hooksmith/database';
import { and, inArray, lt } from 'drizzle-orm';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { deliver } from './deliver.js';

const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const recoveryConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue<DeliveryJob>(deliveryQueueName, { connection: recoveryConnection });
const worker = new Worker<DeliveryJob>(deliveryQueueName, deliver, {
  concurrency: 8,
  connection,
});

worker.on('completed', (job) => console.info(`Delivered job ${job.id ?? job.name}.`));
worker.on('failed', (job, error) => {
  console.error(`Delivery job ${job?.id ?? 'unknown'} failed: ${error.message}`);
});

const recoverQueuedDeliveries = async () => {
  const staleBefore = new Date(Date.now() - 60_000);
  const pending = await db
    .select({ id: deliveries.id, updatedAt: deliveries.updatedAt })
    .from(deliveries)
    .where(
      and(
        inArray(deliveries.status, ['queued', 'processing']),
        lt(deliveries.updatedAt, staleBefore),
      ),
    )
    .limit(100);

  await Promise.all(
    pending.map((delivery) =>
      queue.add(
        'deliver',
        { deliveryId: delivery.id },
        {
          attempts: 5,
          backoff: { delay: 1_000, type: 'exponential' },
          jobId: `${delivery.id}-recovery-${delivery.updatedAt.getTime()}`,
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      ),
    ),
  );
};

await recoverQueuedDeliveries();
const recoveryTimer = setInterval(() => {
  void recoverQueuedDeliveries().catch((error: unknown) => {
    console.error('Delivery recovery scan failed.', error);
  });
}, 30_000);
recoveryTimer.unref();

const shutdown = async (signal: string) => {
  console.info(`Received ${signal}; shutting down worker.`);
  clearInterval(recoveryTimer);
  await worker.close();
  await queue.close();
  await connection.quit();
  await recoveryConnection.quit();
  await sql.end();
};

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

console.info('Hooksmith delivery worker is ready.');
