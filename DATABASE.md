# Database architecture — RJNX GAMING ESPORTS

PostgreSQL + Drizzle ORM. `src/db/schema.ts` is the single source of truth; SQL migrations are
generated from it (`npx drizzle-kit generate`) and bundled into `src/db/migrations.ts` so the
runner works on serverless platforms without filesystem access.

## Migration pipeline

```
src/db/schema.ts ──drizzle-kit generate──▶ drizzle/0000_*.sql, drizzle/0001_*.sql
                                          │ (converted by scripts in CI/dev)
                                          ▼
                                   src/db/migrations.ts
                                          │
              ┌───────────────────────────┴──────────────────────────┐
              ▼                                                       ▼
   npx tsx scripts/migrate.ts                            src/instrumentation.ts (boot)
   (explicit CLI run)                                    runMigrations() + ensureSeed()
```

Applied migrations are tracked in `_rjnx_migrations`, so boots are idempotent and safe to repeat.
A database created earlier with `drizzle-kit push` is tolerated (duplicate-object errors are
ignored per statement).

```bash
npx drizzle-kit generate          # after every schema.ts change
npx tsx scripts/migrate.ts        # apply
npx drizzle-kit push              # alternative for local scratch databases
npx drizzle-kit studio            # browse data
```

## Tables (33)

**Identity & access** — `users`, `sessions`, `roles`, `permissions`, `role_permissions`, `user_roles`
**Competitors** — `profiles`, `teams`, `team_members`, `team_invitations`, `games`
**Tournaments** — `tournaments`, `tournament_registrations`
**Matches** — `matches`, `match_participants`, `match_events` (timeline)
**Results** — `match_results`, `result_revisions`, `result_evidence`, `disputes`, `reports`
**Gamification** — `achievements`, `player_achievements`, `notifications`, `notification_devices`
**Content** — `announcements`, `news`, `banners`, `faqs`, `pages`, `app_settings`
**Support** — `support_tickets`, `ticket_messages`, `ticket_attachments`
**Finance (records only)** — `financial_transactions`, `prize_distributions`
**Operations** — `audit_logs`, `rate_limits`, `email_outbox`

## Relationships & integrity

* Every FK is declared with an explicit `onDelete` policy (`cascade` for owned children such as
  `match_participants`, `result_revisions`, `ticket_messages`; `set null` for audit-preserving
  references such as `created_by`, `reviewed_by`).
* Unique constraints protect business identity: `users.email`, `profiles.username`,
  `profiles.player_id`, `teams.name`, `tournaments.slug`/`tournament_code`, `matches.match_code`,
  `registrations(tournament_id, user_id)`, `match_participants(match_id, slot)`,
  `team_members(team_id, user_id)`, `player_achievements(user_id, achievement_id)`,
  `prize_distributions(tournament_id, place)`, `notification_devices.push_token`,
  `support_tickets.ticket_code`, `financial_transactions.reference`.
* Indexes cover every hot path: status columns, `scheduled_at`, `created_at`, foreign keys,
  `(user_id, read_at)` for unread notification counts, `(entity, entity_id)` for audit lookups.
* Transactions wrap multi-row business operations: registration + waitlist promotion, result
  submission + participant scores + evidence, verification, publication + tournament completion,
  invitation acceptance + roster + profile, bracket generation, score corrections.
* Data validation happens twice — Zod at the API boundary and column constraints in PostgreSQL.

## Private data handling

* `matches.room_id` / `room_password` are written by `match.room_release` and read only through
  `GET /api/matches/:id/room` after an authorization check; they are excluded from list payloads and
  redacted from audit logs.
* `result_evidence.data_base64` and `ticket_attachments.data_base64` are streamed exclusively
  through `/api/evidence/:id` and `/api/attachments/:id` with per-request authorization,
  `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. Mirror them to Supabase
  Storage or S3 by setting `EVIDENCE_STORAGE_BACKEND` (`result_evidence.storage_backend/storage_key`
  columns are already in place).
* Passwords use scrypt (N=16384, r=8, p=1) with a per-password salt; session and reset tokens are
  stored only as SHA-256 digests.

## Derived data (never fabricated)

`profiles.matches_played/wins/losses/kills/points/rating/streaks/tournaments_*`, `profiles.global_rank`,
`teams.*` aggregates and `player_achievements` are recomputed from **published** `match_results`
by `src/lib/stats.ts` on every publication and on demand via `POST /api/admin/recalculate`.
Tournament standings come from `src/lib/standings.ts` using each tournament's `scoring_config`.

## Backup & recovery

```bash
# logical backup (Supabase: Database → Backups / PITR; self-hosted: pg_dump)
pg_dump "$DATABASE_URL" --format=custom --file=rjnx-$(date +%F).dump
psql "$DATABASE_URL" -c "SELECT pg_start_backup('rjnx-manual', true)"   # filesystem backups

# restore into a scratch database, then re-run migrations
pg_restore --dbname=postgresql://user:pass@host:5432/app_db --clean --if-exists rjnx-2026-01-01.dump
npx tsx scripts/migrate.ts
npx tsx scripts/seed.ts        # idempotent: only syncs roles/permissions/settings
```

Recommended policy: daily automated backups with 7-day retention plus PITR where the provider
supports it (Supabase Pro). Verify a restore quarterly into a staging database and re-run the
`tests/api.test.ts` suite against it.

## Supabase notes

Use the **pooled** connection string for `DATABASE_URL` in serverless (`-pooler` host, port 6552)
and the direct connection for migrations. The `SUPABASE_SERVICE_ROLE_KEY` stays server side only —
it is never sent to the browser or the Android bundle. Auth is handled by this application, so
Supabase Auth is not required.
