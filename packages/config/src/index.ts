import 'dotenv/config';
import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  OPERATOR_TOKEN: z.string().trim().min(32).optional(),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().url(),
  APP_ENCRYPTION_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, {
    message: 'APP_ENCRYPTION_KEY must decode to 32 bytes.',
  }),
  DEMO_ENDPOINT_SECRET: z.string().min(16),
  DEMO_TARGET_URL: z.string().url(),
  ALLOW_PRIVATE_TARGETS: booleanFromString,
});

export type Environment = z.infer<typeof environmentSchema>;

export const env = environmentSchema.parse(process.env);
