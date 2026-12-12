# Security Policy

## Supported versions

| Version | Supported |
| ------- | ------------------ |
| 3.1.x   | :white_check_mark: |
| < 3.1   | :x:                |

Security fixes ship as patch releases of the latest minor version.

## Reporting a vulnerability

Please do **not** open a public issue for a vulnerability. Report it privately, by either:

- [GitHub private vulnerability reporting](https://github.com/rohittiwari-dev/ocpp-ws-io/security/advisories/new), or
- email to **rohit@rohittiwari.me**.

Include:

1. The affected package and version (`ocpp-ws-io`, `ocpp-ws-board`) and the OCPP version in use.
2. What an attacker can do, and what they need: network access to the server, a charger identity, credentials.
3. Steps or a script to reproduce it.

We acknowledge reports within 48 hours and give an estimated timeline for a fix. Once it is fixed, we publish a security advisory and credit you, unless you prefer to stay anonymous.

## In scope

- Authentication and security profiles: Basic Auth, TLS and client certificates.
- Handshake and frame handling: anything that crashes the process, hangs it, or grows memory without bound.
- Information leaks: credentials or internal details sent to peers or written to logs.
- The published package and its dependencies.

Thank you for helping keep `ocpp-ws-io` secure!
