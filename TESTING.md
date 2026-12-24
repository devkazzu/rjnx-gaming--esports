# Testing & quality assurance — RJNX GAMING ESPORTS

## Suites

### 1 · Unit — `tests/unit.test.ts` (23 cases)

```bash
npx tsx --test tests/unit.test.ts
```

Covers: scrypt hashing/verification and salt uniqueness, malformed hash rejection, password policy
and strength scoring, constant-time comparison, token entropy and determinism, entity code
formatting, **audit redaction** (passwords, tokens, push tokens, room credentials never persisted),
rating maths and floors, win-rate safety, rank tier mapping, RBAC (super admin, granular staff
permissions, player limits, anonymous denial), Zod validation for registration/login/room
release/result submission/evidence MIME/tournament windows, and presentation helpers.

### 2 · End-to-end API — `tests/api.test.ts` (24 cases)

```bash
npm run build
PORT=3111 npx next start -p 3111 &
TEST_BASE_URL=http://127.0.0.1:3111 npx tsx --test tests/api.test.ts
```

Real HTTP against the production build and a real PostgreSQL database:

| Area | Assertions |
| --- | --- |
| Health & bootstrap | `/api/health` reports `ok`, `database.connected`, `migrated` |
| Auth | registration returns an `RJNX-######` player id; weak password → 400; duplicate email → 409; wrong password → 401; forgot-password never enumerates |
| Email verification | verification link is read from the **admin email outbox**, consumed, and unverified accounts are refused tournament registration (403) |
| RBAC | player tokens get 403 on `/admin/stats`, `/admin/audit`, `/admin/players`, `POST /tournaments`; staff read analytics and audit; anonymous is refused on notifications/support |
| Tournament lifecycle | creation validates registration windows (409), stores scoring config; registration fills capacity; duplicate registration → 409 |
| Bracket generation | refuses below `minParticipants` (409); generates group + final stages, seeds participants, keeps the room sealed |
| Private rooms | 409 before release, 403 for anonymous and for non-participants, 200 with credentials for participants, list payloads never contain `roomId` |
| Result workflow | participant submission with PNG evidence accepted; disallowed MIME → 400; non-participant → 403; player cannot review (403); publishing before verification → 409; verify → publish; revision history keeps submitted/verified/published; evidence retrievable |
| Leaderboard | winner appears with `wins ≥ 1` and `rating > 1000` — recomputed from the published result |
| Timeline | `room_released` and `published` events recorded |
| Standings | computed with the tournament scoring config; `publish-standings` crowns a winner and completes the tournament |
| Support desk | ticket created (`RJNX-S-####`), staff reply flips status, player sees the reply, rating blocked until resolved, other players get 403 |
| Finance | ledger record + reconciliation, prize payout list, `paymentsEnabled === false`, players blocked |
| Maintenance mode | enabled → players receive 503, staff and `/api/health` still work, then restored |
| Public surfaces | aggregated home payload, team leaderboard, `/api/docs`, `/sitemap.xml`, `/robots.txt` (disallows `/admin`) |

The suite clears `rate_limits` in its `before` hook so it is repeatable; it has been run twice
back-to-back with 24/24 passing.

### 3 · Static analysis & build

```bash
npm run typecheck     # tsc --noEmit, strict
npm run lint          # eslint (eslint-config-next core-web-vitals)
npm run build         # production build
npx next typegen      # Next.js route type generation
cd mobile && npm install && npm run typecheck
```

### 4 · Manual QA checklist

**Public site** — hero, live tournaments, featured events, countdown, upcoming fixtures, featured
teams, leaderboard preview, highlights, community stats, news, FAQ accordion, community links,
footer; keyboard navigation and `prefers-reduced-motion`; 360 px → 1440 px responsive pass.

**Player** — register → verify → dashboard overview → edit profile → tournament register/cancel →
waitlist → team create/invite/accept → match room reveal → check-in → submit result with screenshot
→ dispute → notifications (read/read all/delete) → support ticket → change password → sign out.

**Staff** — admin overview counters match the database; create/publish/open/close/cancel/archive a
tournament; approve/reject/waitlist registrations; generate a bracket; assign competitors; release
room credentials; verify/reject/publish results; correct a score and recalculate; resolve disputes
(upheld/overturned) and reports (with optional suspension); publish standings and winner; content
CRUD (news, banners, FAQs, pages); announcements and targeted broadcast; staff account creation,
role changes and revocation; session revocation; audit log filters and CSV/PDF export; maintenance
mode toggle; email outbox inspection.

**Android** — onboarding, login, register, forgot/reset, all six tabs, tournament detail + register,
match detail + room reveal + result submission with photo evidence + dispute, team roster + invite,
leaderboard scopes, profile edit, notifications, support, settings (health, push, deep link),
hardware back on every level, airplane-mode error states.

## Continuous verification

Run on every PR: `typecheck → lint → build → unit suite → e2e suite (against a preview database) →
mobile typecheck`. The e2e suite is the gate for merging competitive-logic changes because it
exercises the real database workflow rather than mocks.
