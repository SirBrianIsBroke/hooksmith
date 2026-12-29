import { env } from '@hooksmith/config';
import { sql } from '@hooksmith/database';
import { buildApp } from './app.js';
import { deliveryQueue, redis } from './queue.js';

const app = await buildApp();

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'Shutting down API');
  await app.close();
  await deliveryQueue.close();
  await redis.quit();
  await sql.end();
};

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: '127.0.0.1', port: env.API_PORT });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
