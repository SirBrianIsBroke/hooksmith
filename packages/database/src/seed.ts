import { env } from '@hooksmith/config';
import { encryptSecret } from '@hooksmith/contracts/security';
import { db, sql } from './client.js';
import { endpoints } from './schema.js';

const run = async () => {
  await db
    .insert(endpoints)
    .values({
      name: 'Forge demo endpoint',
      slug: 'forge-demo',
      provider: 'hooksmith-demo',
      secretCiphertext: encryptSecret(env.DEMO_ENDPOINT_SECRET, env.APP_ENCRYPTION_KEY),
      targetUrl: env.DEMO_TARGET_URL,
    })
    .onConflictDoUpdate({
      target: endpoints.slug,
      set: {
        provider: 'hooksmith-demo',
        secretCiphertext: encryptSecret(env.DEMO_ENDPOINT_SECRET, env.APP_ENCRYPTION_KEY),
        status: 'active',
        targetUrl: env.DEMO_TARGET_URL,
        updatedAt: new Date(),
      },
    });
};

run()
  .then(async () => {
    await sql.end();
    process.stdout.write('Seeded Hooksmith demo endpoint.\n');
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await sql.end();
    process.exitCode = 1;
  });
