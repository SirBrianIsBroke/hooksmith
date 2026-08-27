# Product brief

## Problem

Third-party event delivery fails in ordinary ways: requests arrive twice, signatures are wrong, providers change payloads, destinations time out, and a recovery attempt creates more damage than the original failure.

Teams often discover those problems through customer reports because their webhook plumbing has no durable event ledger, no retry visibility, and no controlled replay path.

## Product

Hooksmith gives an operator one place to answer four questions:

1. Did the event arrive?
2. Was it authentic and unique?
3. Where did delivery fail?
4. Can it be replayed safely?

## First user

A product engineer integrating ticketing, CRM, billing, or membership systems who needs reliable delivery without adopting a large commercial event platform.

## Release boundary

Version 0.1 supports one organization, one seeded endpoint, JSON payloads, HMAC-SHA256 signatures, one destination per endpoint, exponential retry, and manual replay.

It does not claim multi-region delivery, exactly-once processing, or unbounded throughput. The system guarantees durable receipt and at-least-once delivery while giving consumers the information required to remain idempotent.

## Success criteria

- A valid event appears in the dashboard within two seconds.
- A duplicate provider event does not create another delivery.
- An invalid signature is rejected without storing the payload.
- A failed destination creates an auditable attempt and retries automatically.
- An operator can replay a failed delivery without editing database state.
- The complete flow runs locally from documented commands.
