import { createHmac, randomUUID } from 'node:crypto';

const apiUrl = process.env.API_URL ?? 'http://localhost:3001';
const endpointSecret = process.env.DEMO_ENDPOINT_SECRET ?? 'hooksmith_demo_secret';

const sleep = (duration) => new Promise((resolve) => setTimeout(resolve, duration));

const waitFor = async (check, message, timeout = 30_000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const result = await check();
      if (result) return result;
    } catch {
      // The service can refuse connections while its dependencies become ready.
    }
    await sleep(300);
  }
  throw new Error(message);
};

const request = async (path, options) => {
  const response = await fetch(`${apiUrl}${path}`, options);
  const body = await response.json();
  return { body, status: response.status };
};

await waitFor(
  async () => (await fetch(`${apiUrl}/health/ready`)).ok,
  'Hooksmith API did not become ready.',
);

const foreign = await request('/v1/events', { headers: { origin: 'https://other.example' } });
if (foreign.status !== 403) throw new Error('Unexpected dashboard origin was accepted.');
const ledger = await request('/v1/events', {
  headers: { origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173' },
});
if (ledger.status !== 200) throw new Error('Dashboard origin was rejected.');

const externalId = `smoke_${randomUUID()}`;
const payload = JSON.stringify({ accountId: 'acct_smoke', amount: 14_200, currency: 'usd' });
const signature = `sha256=${createHmac('sha256', endpointSecret).update(payload).digest('hex')}`;
const headers = {
  'content-type': 'application/json',
  'x-hooksmith-event': 'payment.captured',
  'x-hooksmith-id': externalId,
  'x-hooksmith-signature': signature,
};

const initial = await request('/v1/ingest/forge-demo', { body: payload, headers, method: 'POST' });
if (initial.status !== 202 || initial.body.duplicate !== false) {
  throw new Error(`Initial ingest failed: ${JSON.stringify(initial)}`);
}

const duplicate = await request('/v1/ingest/forge-demo', {
  body: payload,
  headers,
  method: 'POST',
});
if (duplicate.status !== 200 || duplicate.body.duplicate !== true) {
  throw new Error(`Idempotency check failed: ${JSON.stringify(duplicate)}`);
}

const delivered = await waitFor(async () => {
  const response = await request('/v1/events');
  return response.body.events.find(
    (event) => event.externalId === externalId && event.delivery?.status === 'delivered',
  );
}, 'The initial delivery did not complete.');

const replay = await request(`/v1/deliveries/${delivered.delivery.id}/replay`, { method: 'POST' });
if (replay.status !== 202) throw new Error(`Replay failed: ${JSON.stringify(replay)}`);

await waitFor(async () => {
  const response = await request('/v1/events');
  return response.body.events.find(
    (event) =>
      event.externalId === externalId &&
      event.delivery?.status === 'delivered' &&
      event.delivery.attemptCount > delivered.delivery.attemptCount,
  );
}, 'The replay delivery did not complete.');

process.stdout.write('Smoke test passed: signed ingest, idempotency, delivery, and replay.\n');
