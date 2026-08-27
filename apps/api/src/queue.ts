import { env } from '@hooksmith/config';
import { deliveryQueueName, type DeliveryJob } from '@hooksmith/contracts';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

export const deliveryQueue = new Queue<DeliveryJob>(deliveryQueueName, {
  connection: redis,
  defaultJobOptions: {
    attempts: 5,
    backoff: {
      delay: 1_000,
      type: 'exponential',
    },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

export const enqueueDelivery = async (deliveryId: string, reason: 'initial' | 'replay') => {
  await deliveryQueue.add(
    'deliver',
    { deliveryId },
    { jobId: `${deliveryId}-${reason}-${Date.now()}` },
  );
};
