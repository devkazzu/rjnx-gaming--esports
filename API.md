# RJNX GAMING ESPORTS — API reference

Base URL: `NEXT_PUBLIC_API_URL` (e.g. `https://api.rjnxgamingesports.com/api`).
A live, always-current version of this document is served at **`GET /api/docs`**.

## Conventions

* **Envelope** — success `{ "ok": true, "data": … }`, failure `{ "ok": false, "error": { code, message, details? } }`.
* **Auth** — web: HttpOnly `rjnx_session` cookie; native/mobile: `Authorization: Bearer <token>` returned by `POST /api/auth/login` with `platform: "android"`.
* **CSRF** — cookie based mutations require `x-rjnx-csrf` equal to the `rjnx_csrf` cookie (double submit) plus an `Origin`/`Host` match. Bearer clients are exempt (no ambient cookie).
* **Authorization** — resolved per request from `user_roles → role_permissions`. Access column below names the required permission.
* **Rate limits** — PostgreSQL backed sliding windows (`auth:login` 10/15min, `auth:register` 8/hour, writes 20–40/hour, global 240/min per IP).
* **Maintenance mode** — when `app_settings.maintenance_mode.enabled` is true, non-staff API traffic receives `503 maintenance_mode` (auth, health and public settings stay reachable).

## Authentication — `/api/auth/*`

| Method | Endpoint | Access | Notes |
| --- | --- | --- | --- |
| POST | `/register` | public | Creates user + profile + `player` role, queues verification email, opens a session |
| POST | `/login` | public | scrypt verify, lockout after 8 failures, `accessToken` for non-web platforms |
| POST | `/logout` | session | Revokes the session row and clears cookies |
| POST | `/refresh` | session | Sliding extension of the session |
| GET | `/me` | session | Principal with roles, permissions and profile |
| GET | `/csrf` | public | Double submit token for browser clients |
| POST | `/forgot-password` | public | Always 200 (no account enumeration), 60-minute token |
| POST | `/reset-password` | public | Rotates password and revokes every session |
| POST | `/verify-email` | public | Consumes the 24-hour verification token |
| POST | `/resend-verification` | public | Re-queues the verification email |
| POST | `/change-password` | session | Requires the current password |

## Players — `/api/players/*`

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/me` | session |
| PATCH | `/me` | session (own profile; team membership is managed via `/api/teams`) |
| GET | `/:playerIdOrUsername` | public (private profiles hidden) |
| POST | `/:id/report` | session |

## Tournaments — `/api/tournaments`

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/` | public (`status`, `game`, `mode`, `q`, `featured`, paging) |
| POST | `/` | `tournament.create` |
| GET | `/:idOrSlug` | public — details, counters, schedule, standings, my registration |
| GET | `/:id/participants` | public — approved roster (staff see all states) |
| GET | `/:id/standings` | public — computed from published results with the scoring config |
| PATCH | `/:id` | `tournament.update` |
| DELETE | `/:id` | `tournament.delete` (blocked once registrations exist) |
| POST | `/:id/register` | session + verified email |
| POST | `/:id/cancel` | session (blocked after matches start; promotes waitlist) |
| POST | `/:id/status` | `tournament.publish` |
| POST | `/:id/registrations` | `registration.manage` (approve / reject / waitlist) |
| POST | `/:id/generate-matches` | `match.create` (single stage) |
| POST | `/:id/generate-bracket` | `bracket.manage` (multi-stage, rating seeded) |
| POST | `/:id/publish-standings` | `winner.publish` (crowns winner + broadcast) |
| POST | `/:id/announce` | `content.manage` |

## Matches — `/api/matches`

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/` | public (`mine`, `status`, `tournamentId`, `stage`, paging) — never includes room credentials |
| POST | `/` | `match.create` |
| GET | `/:id` | public — participants, published result, `roomVisible`, timeline flags |
| GET | `/:id/room` | **approved participant or staff, only after release** — audited on every read |
| GET | `/:id/timeline` | public — lifecycle events |
| GET | `/:id/evidence` | participant or `result.review` |
| PATCH | `/:id` | `match.update` |
| POST | `/:id/participants` | `match.update` |
| POST | `/:id/room` | `match.room_release` — notifies participants (credentials never logged) |
| POST | `/:id/status` | `match.update` |
| POST | `/:id/checkin` | participant |
| POST | `/:id/result` | participant or staff — scoreline + screenshot evidence |
| POST | `/:id/dispute` | participant or `dispute.manage` |

## Results — `/api/results`

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/` | session — verification queue for staff, own submissions for players |
| POST | `/` | `result.review` / `result.publish` |
| GET | `/:id` | participant or reviewer — result, revisions, evidence |
| POST | `/:id/review` | `result.review` (verify / reject) |
| POST | `/:id/publish` | `result.publish` — recomputes stats, ranks, achievements |
| POST | `/api/admin/score-correction/:id` | `result.publish` — audited correction + full recalculation |

## Teams — `/api/teams`, `/api/invitations`

| Method | Endpoint | Access |
| --- | --- | --- |
| GET / POST | `/teams` | public / session (one team per player) |
| GET | `/teams/:id` | public — roster, stats, history, fixtures |
| PATCH | `/teams/:id` | captain or `team.manage_any` |
| POST | `/teams/:id/invite` | captain |
| POST | `/teams/:id/members` | captain (`remove` / `promote` / `demote`) |
| POST | `/teams/:id/leave` · `/disband` | member / captain |
| GET | `/teams/:id/invitations` | captain |
| GET / POST | `/invitations` | session (accept / reject) |

## Leaderboard — `/api/leaderboard`

`?type=players|teams`, `?scope=global|weekly|monthly`, `?game=<slug>`, `?tournament=<id>`, `?limit`.
All values are computed from verified + published results; scoped boards aggregate the window live.

## Notifications — `/api/notifications`

`GET /` (feed + unread), `POST /` (`read|unread|read_all|delete`),
`GET|POST|DELETE /devices` (Expo push registration per platform).

## Support desk — `/api/support`

`GET /` (my tickets or staff queue), `POST /` (open ticket + attachments),
`GET /:id` (thread), `POST /:id/messages` (reply, staff internal notes),
`POST /:id/status`, `POST /:id/assign`, `POST /:id/rate`.
Attachments stream privately from `GET /api/attachments/:id`.

## Reports — `/api/reports`

`GET /` (`report.manage`), `POST /` (session).

## Public content — `/api/public/*`

`home` (aggregated landing payload), `games`, `news`, `news/:slug`, `announcements`, `banners`,
`faqs`, `pages/:slug`, `settings`, `stats`.

## Evidence — `/api/evidence/:id`

Binary stream, restricted to the uploader, match participants and reviewers. `Cache-Control: private, no-store`.

## Admin — `/api/admin/*`

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/stats` | `analytics.view` (`?range=7|14|30|90`) — counters, charts, retention, support/finance breakdown, activity, queue |
| GET | `/players` · `/players/:id` | `player.view_all` — search, dossier, history, reports |
| PATCH | `/players/:id` | `player.update_any` (+ `player.suspend` for suspend/ban, `staff.manage` for roles) |
| PATCH | `/verify/:userId` | `player.verify` |
| GET / PATCH | `/teams` · `/teams/:id` | `player.view_all` / `team.manage_any` |
| GET | `/tournaments` · `/registrations` · `/matches` · `/results` · `/disputes` · `/reports` | per-module permission |
| POST | `/disputes/:id` | `dispute.manage` (overturn rejects the result and reopens the match) |
| POST | `/reports/:id` | `report.manage` (optional target suspension) |
| GET | `/standings?tournamentId=` | `winner.publish` |
| GET | `/support` · POST `/support/:id` | `support.manage` / `support.respond` |
| GET | `/finance` · POST `/finance/record|reconcile|prize` | `finance.view` / `finance.manage` |
| GET | `/sessions` · DELETE `/sessions/:id` | `session.manage` |
| GET | `/security` | `audit.view` — login trend, lockouts, warnings/criticals |
| GET | `/audit` | `audit.view` |
| GET | `/outbox` | `outbox.view` |
| GET/POST/PATCH/DELETE | `/content/:entity[/:id]` | `content.manage` (`news`, `announcements`, `banners`, `faqs`, `pages`, `settings`, `games`) |
| POST | `/broadcast` | `content.manage` — announcement + targeted in-app/push |
| POST | `/recalculate` | `result.publish` — rebuild every aggregate |
| PATCH | `/settings/maintenance` | `maintenance.manage` |
| GET/POST/PATCH/DELETE | `/staff[/:userId]` | `staff.manage` (+ `permission.manage` for super admin grants) |
| GET | `/export/:entity[?format=pdf]` | `audit.view` — CSV or print-ready PDF report (`players`, `tournaments`, `results`, `audit`, `finance`, `support`) |

## Platform

`GET /api/health` — database connectivity, migration state, record counts, email provider, push
config and latency. `GET /api/docs` — this documentation rendered as HTML.
