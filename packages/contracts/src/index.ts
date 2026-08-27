import { z } from 'zod';

export const deliveryQueueName = 'hooksmith-deliveries';

export const eventStatusSchema = z.enum(['received', 'queued', 'delivered', 'failed']);
export const deliveryStatusSchema = z.enum(['queued', 'processing', 'delivered', 'failed']);

export const webhookPayloadSchema = z.object({}).catchall(z.unknown());

export const ingestHeadersSchema = z.object({
  'x-hooksmith-signature': z.string().min(8),
  'x-hooksmith-id': z.string().min(1).max(200).optional(),
  'x-hooksmith-event': z.string().min(1).max(120).default('event.received'),
});

export const replayParamsSchema = z.object({
  deliveryId: z.string().uuid(),
});

export const deliveryJobSchema = z.object({
  deliveryId: z.string().uuid(),
});

export type DeliveryJob = z.infer<typeof deliveryJobSchema>;
export type DeliveryStatus = z.infer<typeof deliveryStatusSchema>;
export type EventStatus = z.infer<typeof eventStatusSchema>;
export type WebhookPayload = z.infer<typeof webhookPayloadSchema>;

export interface DashboardEvent {
  id: string;
  externalId: string;
  eventType: string;
  provider: string;
  status: EventStatus;
  receivedAt: string;
  delivery: {
    id: string;
    attemptCount: number;
    status: DeliveryStatus;
    targetUrl: string;
    lastError: string | null;
    updatedAt: string;
  } | null;
}

export interface DashboardSummary {
  delivered: number;
  events: number;
  failed: number;
  queued: number;
}

export interface DashboardAttempt {
  id: string;
  attemptNumber: number;
  statusCode: number | null;
  durationMs: number;
  error: string | null;
  responseBody: string | null;
  createdAt: string;
}
