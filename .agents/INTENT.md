# Intent

This file explains what ocpp-ws-io is for, who depends on it, and what "good" means here. Read it before you decide whether a change belongs in the library.

## What it is

ocpp-ws-io is a TypeScript toolkit for OCPP-J. OCPP-J is the WebSocket RPC protocol that EV charging stations use to talk to a charging station management system (CSMS). The npm package `ocpp-ws-io` ships:

- `OCPPClient` and `OCPPServer`, an RPC client and server for OCPP 1.6J, 2.0.1 and 2.1. Their payload types are generated from the OCA JSON schemas.
- `BrowserOCPPClient` (`ocpp-ws-io/browser`), the client without Node.js APIs.
- Clustering across server nodes through adapters (`ocpp-ws-io/adapters/redis`).
- Bindings for Express, Fastify, Hono and NestJS, plus plugins and a logger.
- A smart-charging engine (`ocpp-ws-io/smart-charge`), a proxy that translates between OCPP versions (`ocpp-ws-io/proxy`), and the `ocpp` command-line tool.

The monorepo also holds:

- `ocpp-ws-board`, a monitoring UI.
- `apps/docs`, the documentation site.
- `apps/backend`, a sample CSMS built on the library.

## Who depends on it

- **CSMS teams run it in production for fleets of chargers.** A defect here can strand a charging session or lose a transaction or meter value, and that is money.
- **Firmware and simulator authors use the client.** They test chargers against it.
- **Every user reads the types as the API.** Their editors and compilers are users too.

## Goals, in priority order

1. **Spec fidelity.** What goes on the wire follows OCPP-J and the OCA schemas for the negotiated version. Where the spec says nothing, the library takes the safe option and documents it.
2. **No surprises in production:**
   - Every call settles exactly once.
   - Nothing is sent after its caller gave up.
   - Reconnects back off.
   - Shutdown finishes in bounded time.
   - Memory use is bounded.
3. **Type safety users can feel.** Actions, payloads and handlers are typed per OCPP version. The editor suggests the right fields, and no `any` leaks into the public API.
4. **Secure defaults for a networked service.** Credentials are compared in constant time, TLS is verified, and every input has a size limit.
5. **Docs that match the code.** A documented behaviour is a promise to users.

## Non-goals

- **CSMS business logic.** Billing, tariffs and user accounts belong to the app. The library carries the messages.
- **Hiding the protocol.** Users still learn OCPP. The library makes it typed and safe, not invisible.
- **Old Node.js versions.** Versions below the `engines` floor, currently Node.js 22.12, are not supported.

## How decisions get made

- **Behaviour on the wire.** The OCA specification text decides first, then how other implementations behave. See [`.claude/skills/ocpp-protocol`](../.claude/skills/ocpp-protocol/SKILL.md).
- **A change that can break users.** It ships with a "Changed" entry in the CHANGELOG. For a minor or major release it also gets an upgrade guide.
- **Commits and releases.** The maintainer commits, tags and releases. Agents prepare changes and write the commit message text.
