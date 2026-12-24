# Security — RJNX GAMING ESPORTS

## Authentication

* Passwords hashed with **scrypt** (N=16384, r=8, p=1, 64-byte key, unique salt) and compared in
  constant time. Policy: ≥10 characters with upper, lower, digit and symbol — enforced by Zod on the
  server, mirrored in the UI for feedback only.
* Sessions: 256-bit random tokens, stored as SHA-256 digests in `sessions` with platform, user
  agent, IP, expiry and revocation. Sliding 7-day lifetime (`SESSION_TTL_DAYS`).
* Web cookies: `HttpOnly`, `SameSite=Lax`, `Secure` in production. Mobile receives a bearer token
  stored in **Expo SecureStore** (Android Keystore backed).
* Account lockout after 8 failed attempts (`LOCKOUT_MINUTES`), suspended/banned accounts are refused
  at login and on every authenticated request, and suspensions revoke all sessions immediately.
* Email verification gates tournament registration; password reset tokens are single use, 60 minutes,
  and rotate all sessions.

## Authorization

* RBAC resolved **per request** from the database (`user_roles → role_permissions`). 8 roles,
  36 granular permissions. No role information is read from the client.
* Every route re-checks permissions server side (`can()`, `requirePermission`), including
  ownership checks: captains manage their roster, participants see their matches, ticket owners see
  their threads, evidence is limited to uploaders/participants/reviewers.
* Self-escalation is blocked: staff cannot change their own roles, cannot suspend or ban themselves,
  and granting `super_admin` requires `permission.manage`.

## CSRF / XSS / injection

* Double submit CSRF token (`rjnx_csrf` readable cookie + `x-rjnx-csrf` header) plus `Origin`/`Host`
  verification for cookie based mutations; bearer clients are exempt.
* Parameterised queries everywhere through Drizzle; raw SQL is limited to read-only aggregate
  reporting with bound parameters. No string-built WHERE clauses from user input.
* React escapes output by default; `dangerouslySetInnerHTML` is used only for the JSON-LD block,
  which is `JSON.stringify`-encoded. Security headers on every response: `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`,
  `Cross-Origin-Opener-Policy`, `X-XSS-Protection`.

## Rate limiting & abuse

PostgreSQL backed sliding windows (`rate_limits`) shared across instances: login 10/15min,
register 8/hour, forgot/reset 5–6/15min, team invites 20/10min, result submissions 12/10min,
disputes/reports 6/hour, global 240/min per IP. Set `RATE_LIMIT_DRIVER=memory` for ephemeral
environments.

## Uploads & private files

* Evidence and ticket attachments: PNG/JPEG/WEBP only, ≤2 MB (`MAX_EVIDENCE_BYTES`), MIME validated
  server side, size recomputed from the base64 payload, SHA-256 checksum stored.
* Served from authorized endpoints only, `private, no-store`, `nosniff`, `Content-Disposition: inline`.
* Room credentials: released by `match.room_release`, readable only by approved participants after
  release, never returned by list endpoints, never written to audit logs (access itself is logged).

## Audit & monitoring

`audit_logs` records actor, email, action, entity, entity id, severity, IP, user agent and metadata
for registrations, reviews, publications, room releases, suspensions/bans, role and permission
changes, content edits, settings changes, exports, maintenance toggles, session revocations and
score corrections. A redaction layer strips passwords, tokens, secrets, push tokens and room
credentials before persistence. `GET /api/admin/security` surfaces login trends, lockouts and every
warning/critical event.

## Secrets & configuration

All secrets come from `process.env`; nothing is hardcoded. Only `NEXT_PUBLIC_*` values reach the
browser or the Android bundle, and `mobile/.env.example` documents that these must never contain
secrets. `.env` is git-ignored; `.env.example` is the committed template. The Supabase service role
key and `DATABASE_URL` are server-only.

## Data protection

* Personal data is limited to what competitions require (email, identifiers, match records).
* Public profiles can be set private (`profiles.is_public`); private profiles 404 for strangers.
* Public participant lists expose competition data only — never emails or user ids.
* Deletion/export requests: `DELETE /api/admin/...` endpoints plus `pg_dump` exports are audited.

## Known boundaries (documented, not faked)

* Email delivery requires `RESEND_API_KEY` (or an SMTP transport). Without it, messages are stored
  in `email_outbox` with `status = simulated` and are visible to staff — flows remain testable and
  no delivery is ever claimed.
* Android push requires an Expo project id and, for production FCM delivery, the sender id and
  server key. Without registered device tokens notifications are stored with `pushStatus = skipped`.
* Payments are intentionally disabled; the finance module is a ledger only.
