---
name: ocpp-protocol
description: Use when a change touches OCPP behaviour on the wire in ocpp-ws-io. Covers RPC frames and message IDs, CALLERROR codes per version, subprotocol negotiation, identity rules, security profiles and Basic Auth, reconnect backoff, ping and pong, duplicate connections, compression and payload limits. Explains how to check the OCA specification and other implementations before changing anything, and where each rule lives in the code and tests.
---

# OCPP-J in ocpp-ws-io

## Before changing behaviour on the wire

1. Find the rule in the OCA specification for every version the change touches:
   - OCPP-J 1.6 and its errata;
   - OCPP 2.0.1 Part 4 (OCPP-J);
   - OCPP 2.1 Part 4.
   Quote the section in the reply or report.
2. Check how at least two other implementations behave, such as ocpp-rpc and an open-source CSMS or charger stack. Say where they differ.
3. Where the spec says nothing, choose the option that keeps chargers safe and connected. Document it on the docs page and in the CHANGELOG, and flag the choice to the maintainer.
4. A change a peer can notice is a "Changed" entry in the CHANGELOG.

## Frames

| Type | Shape | Versions |
| --- | --- | --- |
| CALL | `[2, messageId, action, payload]` | all |
| CALLRESULT | `[3, messageId, payload]` | all |
| CALLERROR | `[4, messageId, errorCode, errorDescription, errorDetails]` | all |
| CALLRESULTERROR | `[5, messageId, errorCode, errorDescription, errorDetails]` | 2.1 |
| SEND | `[6, messageId, action, payload]`, never answered | 2.1 |

The numbers are in `src/types/protocol.ts`.

- **Message IDs.** A message ID is a string that is unique among the sender's outstanding calls. A frame whose ID cannot be read is answered under `"-1"`.
- **One CALL at a time.** `callConcurrency` defaults to 1, so a sender has one CALL outstanding, as OCPP-J expects.
- **Exactly one answer.** Every CALL gets exactly one answer. A second CALL with an ID that is still in progress gets a CALLERROR, and its handler never runs.
- **Hung handlers.** With `handlerTimeoutMs` set, a handler that runs too long is answered `InternalError`.

## Error codes follow the negotiated version

| Situation | 1.6 | 2.0.1 and 2.1 |
| --- | --- | --- |
| Payload breaks the schema | `FormationViolation` (the 1.6 errata keep this name) | `FormatViolation` |
| Frame or message ID cannot be read | `GenericError` under `"-1"` | `RpcFrameworkError` under `"-1"` |

Tests: `format-violation-code`, `protocol-error-codes`, `rpc-error-replies`, `thrown-error-description`.

## Connection rules

- **Subprotocol.**
  - The client offers `ocpp1.6`, `ocpp2.0.1` and `ocpp2.1` as configured.
  - The server picks the first of its own `protocols` that the client offered.
  - With no shared version, the upgrade completes and the server closes with 1002 (OCPP-J §3.2).
  - Test: `subprotocol-negotiation`.
- **Identity.**
  - The identity is the route's `:identity` path segment, percent-decoded.
  - In strict mode, 2.0.1 and 2.1 allow at most 48 characters of identifierString, without `:`.
  - `maxIdentityLength` overrides that and applies always.
  - Tests: `identity-*`.
- **Security profiles.**
  - Profile 0 has no authentication.
  - Profile 1 is Basic Auth over `ws://`.
  - Profile 2 is TLS (`wss://`) with Basic Auth.
  - Profile 3 is TLS with a client certificate.
  - The Basic Auth username is the identity, and the password is sent as its bytes.
  - The client refuses a profile its endpoint or credentials do not meet (`assertSecurityProfile` in `client/ws-options.ts`).
  - On the server, TLS checks the certificate chain (`server/tls.ts`). The auth callback must check the password or the certificate's link to the identity.
- **Compression.** Use RFC 7692 permessage-deflate. OCPP 2.0.1 and 2.1 require a CSMS to support it.
- **Reconnect.**
  - Back off with random jitter, growing up to `backoffMax`, "until it has successfully reconnected" (2.0.1 §5.3, 2.1 §5.4).
  - The library counts `maxReconnects` per outage. A connection that stays up for `STABLE_CONNECTION_MS` (10 s) ends the outage.
  - Tests: `reconnect-backoff`, `audit-3-1-1` (B4).
- **Keepalive.**
  - Each side pings every `pingIntervalMs`.
  - A missing pong terminates the socket (`pongTimeoutMs`), and the client reconnects.
- **Duplicate connections.** OCPP does not cover these. The default, `replace`, closes the old connection with 4000 "Evicted by new connection". `reject` answers the new one with HTTP 409. Either way the connection that arrived last wins, and an overtaken handshake gets 409.
- **Payload limit.** A frame over `maxPayloadBytes` (1 MiB by default) closes the connection with 1009, with no CALLERROR.

## Where the rules live

| Rule | Code |
| --- | --- |
| Frame parsing, routing CALLs, the duplicate ID guard | `src/client/inbound.ts` |
| Calls, timeouts, buffering, the offline queue | `src/client/outbound.ts` |
| Backoff and permanent close | `src/client/reconnect.ts`, `src/core/options.ts` |
| Error codes and their names per version | `src/core/errors.ts`, `src/core/util.ts` |
| Handshake, auth, identity, duplicate connections | `src/server/server.ts` `_handleUpgrade`, `src/server/upgrade/*` |
| Schemas and strict mode | `src/core/validation/` |
