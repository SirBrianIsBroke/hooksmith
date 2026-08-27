# Architecture

```mermaid
flowchart LR
  P[Provider] -->|signed event| A[Fastify API]
  A -->|verify and persist| D[(PostgreSQL)]
  A -->|enqueue delivery ID| Q[(Redis)]
  Q --> W[Delivery worker]
  W -->|signed webhook| T[Target service]
  W -->|attempt result| D
  O[React operator UI] -->|query and replay| A
```

## Boundaries

### API

The API owns authentication of inbound events, durable writes, read models, and replay authorization. It never performs outbound delivery inside the request lifecycle.

### Worker

The worker receives delivery IDs, reloads canonical state from PostgreSQL, executes the request, and records the result. Queue payloads contain identifiers rather than full customer payloads.

A recovery scan re-enqueues delivery records left in `queued` or stale `processing` states. This closes the gap where the database commit succeeds but Redis is temporarily unavailable, or a worker exits mid-request.

### Database

PostgreSQL is the source of truth. Uniqueness on endpoint and external event ID enforces idempotency across processes. Redis coordinates work but is not the event ledger.

### Web

The dashboard is an operational client of the API. It has no direct database or queue access.

## Delivery semantics

Hooksmith provides at-least-once delivery. A target may receive the same event after an ambiguous network failure, so every outbound request includes a stable external event ID. Consumers should use it as their idempotency key.

## Initial deployment

The local environment uses Docker Compose for PostgreSQL and Redis. Application processes run directly under Node.js for fast iteration. Container images and hosted deployment follow after the vertical slice is stable.
