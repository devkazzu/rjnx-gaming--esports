# Deployment — RJNX GAMING ESPORTS

Three environments are supported: **development** (local), **staging** and **production**. Each has
its own database, env vars and Android build profile.

## 1 · Environment variables

Copy `.env.example` and fill in per environment. Server-only values must never be prefixed with
`NEXT_PUBLIC_`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string (Supabase **pooler** for serverless) |
| `NEXT_PUBLIC_APP_URL` | yes | Canonical web origin — used in emails, sitemap, robots, JSON-LD |
| `NEXT_PUBLIC_API_URL` | yes | API base for the browser and the Android app |
| `SESSION_SECRET` | yes | 64+ random chars (`openssl rand -hex 32`) |
| `SESSION_TTL_DAYS` | no | Sliding session lifetime (default 7) |
| `LOGIN_RATE_LIMIT` / `API_RATE_LIMIT` / `RATE_LIMIT_DRIVER` | no | Throttling |
| `MAX_EVIDENCE_BYTES` | no | Upload ceiling (default 2 MB) |
| `EMAIL_PROVIDER` | no | `outbox` (default) or `resend` |
| `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL` | for real mail | Transactional email |
| `SMTP_HOST/PORT/USER/PASSWORD` | optional | SMTP transport (documented in `src/lib/mailer.ts`) |
| `EXPO_PUSH_ENABLED`, `EXPO_PUSH_ACCESS_TOKEN`, `EXPO_ANDROID_SENDER_ID` | for push | Android notifications |
| `EVIDENCE_STORAGE_BACKEND`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `S3_BUCKET` | optional | Object storage mirroring |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | for a fresh DB | Initial super admin (created only when `users` is empty) |
| `SEED_MANAGER_*`, `SEED_PLAYER_*` | preview demo only | Demo accounts |
| `SEED_DEMO_MODE` | no | Demo data + `/login` sandbox panel. Forced off in Production |

### Seed safety rules

* Production builds (`NODE_ENV=production`) have **no fallback passwords**. A seed password that
  is missing, shorter than 12 characters or equal to a public dev default is rejected and that
  seeding step is skipped with a warning (the value itself is never logged).
* Demo seeding is **always disabled on Vercel Production** (`VERCEL_ENV=production`), whatever
  `SEED_DEMO_MODE` says. Vercel Preview may opt in with `SEED_DEMO_MODE=true` against a separate DB.
* With demo mode off, an empty database receives only roles, permissions, settings and the single
  super admin from `SEED_ADMIN_*`. Seeding never runs against a populated database, so setting or
  changing `SEED_*` vars **does not change existing accounts**. Rotate existing passwords in-app.
* `scripts/seed.ts` refuses `SEED_FORCE=1` in production.

### Configuring SEED_* in Vercel

1. Generate a strong value locally: `openssl rand -base64 24`. Store it in your password manager.
2. Vercel → Project → Settings → Environment Variables → **Add New**.
3. Add `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (mark it **Sensitive**), scope **Production**.
   Repeat with different values for **Preview** if Preview uses its own database.
4. Optionally add `SEED_DEMO_MODE=false` for Production (it is enforced in code anyway).
5. Redeploy so the new values are picked up.

## 2 · Database (Supabase)

1. Create a project, then **Database → Connection pooling** and copy the pooled URI into
   `DATABASE_URL` (`...-pooler.supabase.com:6552`). Keep the direct URI for migrations.
2. Enable daily backups + PITR (Pro) — see `DATABASE.md` for the restore drill.
3. Apply migrations:
   ```bash
   DATABASE_URL="<direct-uri>" npx tsx scripts/migrate.ts
   DATABASE_URL="<direct-uri>" npx tsx scripts/seed.ts   # idempotent baseline sync
   ```
   The app also self-migrates at boot (`src/instrumentation.ts`), which covers Vercel cold starts.
4. Supabase Auth is **not** used — this application owns authentication. Row level security can be
   enabled per table if you expose the database directly; all application access goes through the
   server with `service_role`/direct credentials that never reach clients.

## 3 · Vercel (website + API)

1. Import the repository, framework **Next.js**, root directory `.` (the `mobile/` folder is a
   separate workspace and is ignored by the web build).
2. Add every variable from step 1 for Production **and** Preview (use a separate database for Preview).
3. Deploy. Vercel runs `next build`; the server applies migrations on first boot.
4. Verify:
   ```bash
   curl -s https://<your-domain>/api/health | jq        # ok:true, database.connected:true, migrated:true
   curl -sI https://<your-domain>/sitemap.xml | head -1  # 200
   curl -sI https://<your-domain>/robots.txt | head -1   # 200
   ```
5. Smoke test login, a tournament registration, an admin verification pass and a push registration
   from a device.

Node runtime is required for the API (Postgres + crypto); no Edge runtime routes are used.

## 4 · Android

See `ANDROID_BUILD.md`. The essential production steps:

```bash
cd mobile
# point the app at production
npx eas secret:create --scope production --name EXPO_PUBLIC_API_URL --value https://<your-domain>/api
npx eas build -p android --profile production     # AAB for the Play Store
npx eas build -p android --profile preview        # APK for internal testing
```

Configure FCM (SHA-1/SHA-256 of the upload key, `EXPO_ANDROID_SENDER_ID`) so push tokens resolve,
then upload the AAB to Play Console → Internal testing → Production.

## 5 · Release checklist

* [ ] `npm run lint`, `npm run typecheck`, `npm run build` all green
* [ ] `npx tsx --test tests/unit.test.ts` (23 cases) green
* [ ] `TEST_BASE_URL=… npx tsx --test tests/api.test.ts` (24 e2e cases) green against staging
* [ ] `cd mobile && npm install && npm run typecheck` green
* [ ] Migrations applied to staging **and** production; `_rjnx_migrations` matches `drizzle/`
* [ ] Seed credentials rotated; `SEED_DEMO_MODE=false` in production
* [ ] `SESSION_SECRET` unique per environment
* [ ] `/api/health` returns `ok: true` in production
* [ ] Email provider configured or the outbox workflow explicitly accepted
* [ ] Push: Expo project id + FCM sender id configured, a test notification received on device
* [ ] Backups verified with a restore drill in the last quarter
* [ ] Maintenance mode disabled after deploy (`/admin/settings`)
* [ ] Analytics, audit log and security events populate with real traffic

## 6 · Rollback

Deployments are stateless; roll back in Vercel to the previous immutable deployment. Database
migrations are additive — if a rollback requires reverting a column, restore from backup and re-run
`scripts/migrate.ts` + `scripts/seed.ts`, then re-run the test suites before reopening traffic.
