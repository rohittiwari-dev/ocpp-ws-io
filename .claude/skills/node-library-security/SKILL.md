---
name: node-library-security
description: Use when a change in ocpp-ws-io touches authentication, credentials, TLS, the WebSocket upgrade, parsing or validating input, limits and rate limiting, error text sent to peers, logging, health or metrics endpoints, or dependencies. Gives the threat model of a networked Node.js library, the existing defences and where they live, and a checklist with the negative tests a security change needs.
---

# Security for a networked Node.js library

## Threat model

- **The server faces the internet.** Chargers and attackers alike can open a socket, send any HTTP request, and send any frame.
- **The client connects across untrusted networks.** It holds a password or a private key.
- **The library runs inside users' processes.** A crash, a hang, unbounded memory or a leaked secret is their outage or their breach.

## Defences that exist, and where

| Area | Defence | Code |
| --- | --- | --- |
| Admission | Per-IP connection rate, `maxConnections`, pending-handshake slots, `allowedIPs`, `allowedOrigins` and CORS, `handshakeTimeoutMs`, `headersTimeout`, `requestTimeout` | `src/server/upgrade/admission.ts`, `src/server/cors.ts`, `src/server/cidr.ts` |
| Identity | `maxIdentityLength`, the spec's identity rules in strict mode, `isKnownIdentity` | `src/server/identity.ts`; `isKnownIdentity` in `src/server/server.ts` `_handleUpgrade` |
| Credentials | Basic Auth parsed per security profile with `requireBasicAuth`. The password is handed over as bytes. The auth callback decides | `src/core/ws-util.ts` (parsing), `src/server/server.ts` `_handleUpgrade` (the check), `src/server/upgrade/auth.ts` (the callback) |
| Client config | `assertSecurityProfile` refuses profile 2 or 3 without `wss://`, profile 1 or 2 without a password, and profile 3 without a certificate | `src/client/ws-options.ts` |
| TLS | Profile 3 sets `requestCert`, with `rejectUnauthorized` on by default | `src/server/tls.ts` |
| Frames | `maxPayloadBytes` (64 KB, closes with 1009). Unparseable frames get a CALLERROR, never a throw. `maxBadMessages` within `badMessageWindowMs`. `rateLimit` per connection | `src/client/inbound.ts`, `src/client/client.ts`, `src/server/server-client.ts`, `src/server/wss-options.ts` |
| Payloads | `strictMode` validates both directions against the OCA schemas with Ajv | `src/core/validation/` |
| Memory | Bounded outbound buffer, offline queue (`offlineQueueMaxSize`), backpressure queue, LRU maps, swept buckets and sessions | See `resource-leaks` |
| Visibility | `securityEvent` (such as `AUTH_FAILED`), and the PII redactor plugin | `src/server/server.ts`, `src/plugins/pii-redactor.ts` |
| Supply chain | Five runtime dependencies, a frozen lockfile in CI, CodeQL, third-party notices, npm provenance on publish | `.github/workflows/` |

## Rules

- **Secrets.**
  - Compare a secret in constant time, with `crypto.timingSafeEqual` on equal-length buffers. When the lengths differ, compare the secret with itself and return false (`safeEqual` in `src/server/health-auth.ts`), so timing reveals neither the secret nor its length. Do not hash a password to equalize lengths: CodeQL reports any fast hash of a password as weak password storage (`js/insufficient-password-hash`), HMAC included. `Buffer.equals` and `===` leak timing.
  - Never log, throw or echo a password, an `Authorization` header, a private key or a token. That includes test output and replies.
- **Defaults.**
  - Never weaken a default to make something work: no `rejectUnauthorized: false`, no `requireBasicAuth: false`, no disabled limits.
  - Opting out is the user's choice, and the docs say what it costs.
- **Untrusted input.**
  - Check its type and size where it enters. Anything that buffers, queues or maps needs a bound and a policy for what happens past it.
  - Never merge parsed JSON into an existing object with spreads or `Object.assign` while its keys are unchecked. Keys like `__proto__` and `constructor` then reach the prototype. Validate first, or copy known keys only.
- **Regular expressions on untrusted input.**
  - Keep them linear: no nested quantifiers and no overlapping alternatives under `*`.
  - Test them with a long hostile input.
- **Error text sent to peers.**
  - It is public. A thrown RPC error's message reaches the charger.
  - Keep stack traces, file paths and internal state out of it. `respondWithDetailedErrors` stays off by default.
- **Proxy headers.** Trust forwarded headers (`X-Forwarded-For`) only when `trustProxy` says so.
- **Health and metrics endpoints.** They reveal fleet size and identities. Recommend their auth options (`src/server/health-auth.ts`) whenever they are enabled.
- **Dependencies.**
  - Never add a runtime dependency without the maintainer's approval.
  - Never run install scripts from unknown packages.
  - Never commit keys, certificates or `.env` files. Tests generate the certificates they need when they run.

## Checklist for a security-relevant change

1. Name the attacker and what they control: the socket, the HTTP request, the frame, or a configuration value.
2. Add a negative test that sends the bad input and asserts the refusal: the HTTP status, the close code, the CALLERROR, the thrown error.
3. Assert that no secret appears in logs or errors. Capture the logger, or spy on the console.
4. Check that the limit holds under volume: N connections or frames past the bound.
5. Update `security.mdx` if behaviour or defaults change, and add a "Changed" CHANGELOG entry if users must act.
6. Run `verify-change`.
