# Security Policy

## Local-Only Architecture

TokenView is designed as a **local, read-only** analytics dashboard:

- Upstream coding-agent logs and SQLite databases are opened read-only (using SQLite's `backup()` API for WAL-mode databases when snapshots are needed).
- By default, the HTTP server binds exclusively to `127.0.0.1` (`localhost`).
- Local-only requests are protected by:
  - Strict `Host` header validation to prevent DNS rebinding.
  - `Origin` and `Sec-Fetch-Site` validation on state-mutating `POST` routes (`/api/config`, `/api/prices`).
  - Static asset path-traversal rejection inside `web/`.
- No telemetry, session transcripts, prompts, or metrics are transmitted to any external server.

## Reporting a Vulnerability

If you discover a security vulnerability (for example, a DNS-rebinding bypass, CSRF issue, path traversal, or unsafe log parsing), please **do not** open a public issue with exploit details.

Instead:

1. Use GitHub's **Private Vulnerability Reporting** ("Report a vulnerability" under the repository's **Security** tab), or
2. Open a minimal issue asking for a private contact channel if private reporting is unavailable.

Please include reproduction steps, affected Python/OS versions, and any suggested fix. Reports will be triaged promptly.
