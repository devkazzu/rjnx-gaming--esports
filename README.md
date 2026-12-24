# RJNX GAMING ESPORTS

**PLAY. COMPETE. CONQUER.** — **BE SAVAGE. NOT AVERAGE.**

A production esports ecosystem: premium public website, authenticated player dashboard, full
tournament engine, team management, verified match results, competitive leaderboard, an advanced
Admin Command Center, a support desk, financial record keeping, and a native Android application —
all backed by one PostgreSQL database through Drizzle ORM.

| Layer | Technology |
| --- | --- |
| Web / API | Next.js 16 (App Router, RSC), React 19, TypeScript strict |
| Styling | Tailwind CSS v4 design tokens, custom glass/gradient design system |
| Database | PostgreSQL + Drizzle ORM, idempotent inline SQL migration runner |
| Auth | scrypt password hashing, hashed session tokens, sliding 7-day sessions, RBAC |
| Validation | Zod schemas on every endpoint |
| Mobile | Expo / React Native (TypeScript), Expo Router, SecureStore, expo-notifications |
| Delivery | Vercel (web/API), Supabase or any managed Postgres, EAS Build (APK/AAB) |

## Design system

Midnight black `#0A0714` → deep purple surfaces `#120B20 / #1A0F2E / #2A1648`, neon violet
`#9B55FF`, magenta accent `#FF79C6`, success `#47D7AC`, danger `#FF4D6D`, muted `#A99BB8`.
Typography: **Saira Condensed** (display) + **Barlow** (body). Tokens live in
`src/app/globals.css` (`@theme`) and are mirrored for native in `mobile/src/theme.ts`.

## Repository layout

```
src/
├── app/                     # Next.js App Router
│   ├── (public pages)       # /, /tournaments, /matches, /leaderboard, /teams,
│   │                        # /players/:id, /news, /info/:slug, /android
│   ├── dashboard/           # player dashboard (overview + 8 modules)
│   ├── admin/               # Admin Command Center (overview + 22 modules)
│   ├── login|register|forgot-password|reset-password|verify-email
│   ├── api/                 # 21 route modules (see API.md and GET /api/docs)
│   ├── sitemap.ts robots.ts # generated from live database rows
│   └── layout.tsx           # SEO metadata, Open Graph, JSON-LD, fonts
├── components/              # design system + feature islands (ui, charts, admin, dashboard…)
├── lib/                     # rbac, session, crypto, audit, ratelimit, validation,
│                            # results workflow, standings/scoring, stats, notify, mailer,
│                            # maintenance, handler, config, format
├── db/                      # schema.ts, migrations.ts (generated), migrate.ts, seed.ts
└── instrumentation.ts       # boot: run migrations + sync roles/settings/demo operations
mobile/                      # Expo Android app (see mobile/README.md)
scripts/                     # migrate.ts, seed.ts CLI entry points
tests/                       # unit.test.ts (23 cases), api.test.ts (24 e2e cases)
drizzle/                     # generated SQL migrations (source of truth for DDL)
```

## Quick start

```bash
cp .env.example .env            # set DATABASE_URL and rotate every seed credential
npm install
npx tsx scripts/migrate.ts      # apply SQL migrations (idempotent)
npx tsx scripts/seed.ts         # baseline roles/permissions/settings + demo operations
npm run dev                     # http://localhost:3000
```

The server also self-heals at boot: `src/instrumentation.ts` applies pending migrations and syncs
roles, permissions and platform settings, so a fresh Vercel deployment or an empty database becomes
usable without a manual step.

### Default accounts (rotate before production)

| Role | Email | Password |
| --- | --- | --- |
| Super Admin | `admin@rjnxgamingesports.com` | `RJNX!Command2026` |
| Admin (ops) | `ops@rjnxgamingesports.com` | `RJNX!Command2026` |
| Moderator | `mod@rjnxgamingesports.com` | `RJNX!Manager2026` |
| Tournament Manager | `manager@rjnxgamingesports.com` | `RJNX!Manager2026` |
| Player | `player@rjnxgamingesports.com` | `RJNX!Player2026` |

Values come from `SEED_*` environment variables — never hardcoded in application logic. Finance
Manager, Content Manager and Support Staff accounts are created from **Admin → Roles &
permissions → New staff account**.

## Roles & permissions

Server-side RBAC only. Roles and granular permissions are stored in PostgreSQL
(`roles`, `permissions`, `role_permissions`, `user_roles`) and re-resolved on **every** request —
client claims are never trusted.

`super_admin` · `admin` · `moderator` · `tournament_manager` · `finance_manager` ·
`content_manager` · `support_staff` · `player`

36 granular permissions across tournaments, matches, results, players, teams, finance, support,
content, settings, sessions and audit. Admins cannot modify their own roles (self-escalation is
blocked server side); granting `super_admin` additionally requires `permission.manage`.

## Core competitive flow

1. Staff create a tournament (modes, team size, maps, region, prize split, scoring config, stage plan).
2. Players register — validated against the registration window, capacity, email verification,
   team roster rules; overflow goes to an automatic waitlist.
3. Staff generate a multi-stage bracket (rating-seeded) or assign competitors manually.
4. Staff release private room credentials → delivered only to approved participants and audited.
5. A participant or manager submits the scoreline with screenshot evidence (private storage).
6. Referees verify or reject → publication recomputes player/team stats, ratings, global ranks and
   achievements, notifies everyone and appends to the immutable revision history.
7. Standings are computed from the tournament scoring configuration and published with a winner.

Nothing on a leaderboard is static: every number is derived from published results.

## Documentation

| Document | Contents |
| --- | --- |
| [API.md](API.md) | Every endpoint, access rule, payload and response |
| [DATABASE.md](DATABASE.md) | Schema, relationships, indexes, migrations, backups |
| [SECURITY.md](SECURITY.md) | Threat model and implemented controls |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Vercel + Supabase, env vars, release checklist |
| [ANDROID_BUILD.md](ANDROID_BUILD.md) | APK/AAB build, signing, Play Console, push |
| [TESTING.md](TESTING.md) | Test suites, coverage and QA checklist |
| [mobile/README.md](mobile/README.md) | Android app architecture and screens |

Live, always-current API documentation is served by the application at **`GET /api/docs`**.

## Scripts

```bash
npm run typecheck                    # tsc --noEmit (strict)
npm run lint                         # eslint (next core-web-vitals)
npm run build                        # production build
npx tsx scripts/migrate.ts           # apply migrations
npx tsx scripts/seed.ts              # sync baseline data
SEED_FORCE=1 npx tsx scripts/seed.ts # wipe + reseed a scratch database
npx tsx --test tests/unit.test.ts    # unit suite
TEST_BASE_URL=http://127.0.0.1:3111 npx tsx --test tests/api.test.ts   # e2e suite
```

## Payments policy

The financial module records entry fees, refunds, prize distribution and reconciliation **only**.
Live money collection, wagering and gambling features are intentionally disabled
(`app_settings.payments.enabled = false`) and require a separately designed, legally compliant and
explicitly approved implementation.
