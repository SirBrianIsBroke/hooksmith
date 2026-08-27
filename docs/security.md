# Security model

## Trust boundaries

- Provider requests are untrusted until their signature is verified against the raw body.
- Stored payloads remain untrusted when rendered or delivered.
- Target URLs are untrusted configuration and require SSRF controls.
- Queue messages are coordination data, not authorization.

## Version 0.1 controls

- Constant-time HMAC comparison
- Payload and header size limits
- Schema validation at the API boundary
- Rate limiting on ingestion and replay routes
- Encrypted endpoint secrets at rest
- Redacted structured logging
- Private-network target blocking outside explicit local development
- Stable event IDs for downstream idempotency
- Audit records for every delivery attempt and manual replay

## Verification

Security tests map to the relevant OWASP ASVS areas for validation, authentication, access control, API security, logging, data protection, and configuration. The mapping will live beside the test suite rather than as an unsupported compliance claim.
