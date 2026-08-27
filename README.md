# Hooksmith

Webhook infrastructure for systems that do not get to assume the network behaved.

Hooksmith receives signed events, rejects tampered payloads, prevents duplicate work, queues deliveries, records every attempt, and lets operators replay failures without reaching for a database console.

This is a public reference implementation informed by production API and integration work. It contains no client code or confidential data.

## First release

- HMAC-SHA256 signature verification against the raw request body
- Durable idempotency using provider event IDs and payload hashes
- PostgreSQL event, delivery, and attempt records
- Redis-backed delivery queues with exponential retries
- Signed outbound delivery
- An operator dashboard with delivery history and replay controls
- A seeded demo endpoint and local receiver
- Automated end-to-end verification of ingest, idempotency, delivery, and replay

## Repository

```text
apps/
  api/       ingestion, query, replay, and demo receiver APIs
  web/       operator dashboard
  worker/    queued delivery execution
packages/
  config/    validated runtime configuration
  contracts/ shared schemas and signing utilities
  database/  schema, migrations, queries, and seed data
docs/        product, architecture, and security decisions
infra/       deployment assets
tests/       cross-service and smoke tests
```

## Local development

Requirements:

- Node.js 22+
- Docker with Compose

```bash
cp .env.example .env
npm install
npm run infra:up
npm run db:migrate
npm run db:seed
npm run dev
```

The dashboard runs at `http://localhost:5173`. The API runs at `http://localhost:3001`.

The dashboard's **Forge demo event** control sends a server-side signed event through the same public ingestion route a provider would use. To exercise ingestion directly:

```bash
body='{"accountId":"acct_demo","amount":14200,"currency":"usd"}'
signature="sha256=$(printf '%s' "$body" | openssl dgst -sha256 -hmac 'hooksmith_demo_secret' -hex | sed 's/^.* //')"

curl --request POST http://localhost:3001/v1/ingest/forge-demo \
  --header 'content-type: application/json' \
  --header 'x-hooksmith-event: payment.captured' \
  --header 'x-hooksmith-id: evt_demo_001' \
  --header "x-hooksmith-signature: $signature" \
  --data "$body"
```

Run the end-to-end assertion against a live local stack with `npm run test:smoke`.

## Status

Version 0.1 is an intentionally focused vertical slice. It demonstrates delivery correctness and operability without pretending to be a multi-tenant SaaS platform.

## License

MIT © Brian Buitrago
