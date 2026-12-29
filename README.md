# Hooksmith

[![CI](https://github.com/SirBrianIsBroke/hooksmith/actions/workflows/ci.yml/badge.svg)](https://github.com/SirBrianIsBroke/hooksmith/actions/workflows/ci.yml)

Webhook infrastructure for systems that do not get to assume the network behaved.

I built Hooksmith because webhook delivery looks simple right up until an endpoint times out, a provider sends the same event twice, or a worker dies halfway through a request. The useful part is not sending an HTTP request. The useful part is knowing what happened, recovering safely, and giving an operator a way to act on it.

Hooksmith receives signed events, rejects tampered payloads, prevents duplicate work, queues outbound deliveries, records every attempt, and lets an operator replay failures from a responsive dashboard.

This is a new public reference implementation informed by my production API and integration work. It contains no client code, copied systems, or confidential data.

## What it does

- Verifies HMAC SHA-256 signatures against the exact request bytes
- Prevents duplicate processing with durable PostgreSQL constraints
- Persists events before handing work to Redis and BullMQ
- Signs outbound webhook deliveries
- Retries transient failures with exponential backoff
- Recovers jobs stranded by a queue outage or worker crash
- Records response codes, duration, errors, and response previews for every attempt
- Exposes an operations dashboard with live status, attempt traces, and manual replay
- Runs a complete ingest, idempotency, delivery, and replay smoke test in CI

## How an event moves

```mermaid
flowchart LR
  P[Provider] -->|signed event| A[Fastify API]
  A -->|verify + persist| D[(PostgreSQL)]
  A -->|delivery ID| Q[(Redis)]
  Q --> W[BullMQ worker]
  W -->|signed webhook| T[Target service]
  W -->|attempt evidence| D
  O[React operations UI] -->|inspect + replay| A
```

1. A provider sends an event with a stable event ID and HMAC signature.
2. Hooksmith validates the signature against the raw payload.
3. PostgreSQL stores the event and rejects a repeated provider ID for the same endpoint.
4. BullMQ receives only the delivery ID. Canonical payloads stay in PostgreSQL.
5. A worker reloads the current state, validates the target, signs the outbound request, and delivers it.
6. Every attempt becomes part of the operational record.
7. Failed deliveries remain visible and replayable.

## The failure model

Hooksmith provides **at-least-once delivery**. It does not claim that exactly-once delivery is possible across an unreliable network.

A target may process a request and disconnect before Hooksmith receives the response. Retrying is correct, but it can produce a duplicate downstream request. Every delivery therefore includes the original stable event ID so consumers can enforce their own idempotency.

PostgreSQL is the source of truth. Redis coordinates work, but losing the queue does not mean losing the event. A recovery scan re-enqueues deliveries left in `queued` or stale `processing` states.

## Stack

| Layer         | Technology              | Responsibility                                       |
| ------------- | ----------------------- | ---------------------------------------------------- |
| Operations UI | React, TypeScript, Vite | Live delivery state, attempt traces, replay controls |
| API           | Fastify, Zod            | Ingestion, validation, read models, replay           |
| Worker        | BullMQ, Redis           | Asynchronous delivery, retries, recovery             |
| Database      | PostgreSQL, Drizzle ORM | Event ledger, idempotency, delivery evidence         |
| Verification  | Vitest, GitHub Actions  | Unit, build, security, and end-to-end checks         |

The repository uses npm workspaces and Node.js 22.

## Run it locally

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

Open the dashboard at [http://localhost:5173](http://localhost:5173). The API runs at [http://localhost:3001](http://localhost:3001).

The API and Compose database ports bind to loopback. Set `WEB_ORIGIN` to the exact dashboard origin when changing the local UI port.

In production, set `OPERATOR_TOKEN` to a random value of at least 32 characters. Put the dashboard behind an authenticated proxy that replaces the incoming Authorization header with `Bearer <OPERATOR_TOKEN>` on operator requests. Keep the token on the server. Production disables both demo routes. Signed ingestion keeps its own authentication. The ledger shows the destination origin, omitting the path and query.

Use **Forge demo event** to send a server-side signed event through the same public ingestion route used by an external provider. The seeded receiver verifies Hooksmith's outbound signature before accepting delivery.

### Send a signed event directly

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

Send the same request again. The first request returns `202`; the duplicate returns `200` with `duplicate: true` and does not create another delivery.

## API surface

| Method | Route                                 | Purpose                                            |
| ------ | ------------------------------------- | -------------------------------------------------- |
| `POST` | `/v1/ingest/:endpointSlug`            | Verify, deduplicate, persist, and enqueue an event |
| `GET`  | `/v1/events`                          | Read the operator event ledger                     |
| `GET`  | `/v1/deliveries/:deliveryId/attempts` | Inspect the delivery attempt trace                 |
| `POST` | `/v1/deliveries/:deliveryId/replay`   | Queue a settled delivery for another attempt       |
| `POST` | `/v1/demo/events`                     | Generate a signed event for the local demo         |
| `GET`  | `/health/live`                        | Process liveness                                   |
| `GET`  | `/health/ready`                       | PostgreSQL and Redis readiness                     |

## Security decisions

- Inbound and outbound HMAC signatures use constant-time comparison.
- Endpoint secrets are encrypted at rest with AES-256-GCM.
- Ingestion has request-size limits, schema validation, and rate limiting.
- Structured logs redact signature and authorization headers.
- Production delivery blocks loopback, link-local, private-network, and local hostnames.
- Redirects are rejected so a safe public URL cannot silently redirect into a private network.
- Queue messages contain record IDs rather than customer payloads or secrets.

`ALLOW_PRIVATE_TARGETS=true` exists only for the local seeded receiver. It should remain disabled anywhere that accepts real endpoint configuration.

See [docs/security.md](docs/security.md) for the trust boundaries and [docs/architecture.md](docs/architecture.md) for the system decisions.

## Verification

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm audit
```

With the local stack running:

```bash
npm run test:smoke
```

The smoke test proves the full path: readiness, signed ingestion, duplicate suppression, asynchronous delivery, and manual replay. GitHub Actions runs the same path against clean PostgreSQL and Redis services.

## Repository map

```text
apps/
  api/       ingestion, queries, replay, health, and demo routes
  web/       responsive operations dashboard
  worker/    delivery execution, retries, SSRF guard, and recovery
packages/
  config/    validated runtime configuration
  contracts/ shared schemas, types, signing, and encryption
  database/  schema, migrations, seed data, and database client
scripts/     end-to-end smoke verification
docs/        product, architecture, and security decisions
```

## Intentional boundaries

Version 0.1 is a focused system, not a pretend enterprise platform.

It does not include multi-tenancy, billing, provider-specific adapters, or a hosted identity system. Operator routes are designed for a private operations surface and would sit behind an identity-aware proxy in a deployed environment. Those concerns matter, but they are separate from the delivery-correctness problem this project is built to demonstrate.

## What this project demonstrates

Hooksmith covers more than an API endpoint. It demonstrates the full lifecycle of an integration system: security boundaries, data modeling, asynchronous work, failure recovery, operational tooling, responsive frontend development, automated verification, and honest documentation of distributed-system tradeoffs.

Built by Brian Buitrago in Queens, New York.

## License

[MIT](LICENSE)
