/**
 * GET /api/docs — machine readable API documentation (OpenAPI 3 style summary).
 * Consumed by the Android app team and any third party integration.
 */
import { NextResponse } from "next/server";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

const endpoints = [
  { group: "Authentication", method: "POST", path: "/api/auth/register", auth: "public", body: "email, password, username, displayName?, country?, region?, inGameName?, gameUid?, favoriteGameSlug?, referralCode?", returns: "user, profile, playerId, csrfToken" },
  { group: "Authentication", method: "POST", path: "/api/auth/login", auth: "public", body: "email, password, platform?(web|android|ios|api)", returns: "user, roles, profile, accessToken (non-web), csrfToken (web)" },
  { group: "Authentication", method: "POST", path: "/api/auth/logout", auth: "session", body: "-", returns: "loggedOut" },
  { group: "Authentication", method: "POST", path: "/api/auth/refresh", auth: "session", body: "-", returns: "refreshed, expiresInDays" },
  { group: "Authentication", method: "GET", path: "/api/auth/me", auth: "session", body: "-", returns: "id, email, roles, permissions, profile" },
  { group: "Authentication", method: "GET", path: "/api/auth/csrf", auth: "public", body: "-", returns: "csrfToken" },
  { group: "Authentication", method: "POST", path: "/api/auth/forgot-password", auth: "public", body: "email", returns: "sent (always true — no enumeration)" },
  { group: "Authentication", method: "POST", path: "/api/auth/reset-password", auth: "public", body: "token, password", returns: "reset" },
  { group: "Authentication", method: "POST", path: "/api/auth/verify-email", auth: "public", body: "token", returns: "verified" },
  { group: "Authentication", method: "POST", path: "/api/auth/resend-verification", auth: "public", body: "email", returns: "sent" },
  { group: "Authentication", method: "POST", path: "/api/auth/change-password", auth: "session", body: "currentPassword, newPassword", returns: "changed" },

  { group: "Players", method: "GET", path: "/api/players/me", auth: "session", body: "-", returns: "profile, stats, achievements, history, tournamentHistory" },
  { group: "Players", method: "PATCH", path: "/api/players/me", auth: "session", body: "displayName?, inGameName?, gameUid?, favoriteGameId?, country?, region?, bio?, avatarUrl?, isPublic?, socialLinks?", returns: "updated profile" },
  { group: "Players", method: "GET", path: "/api/players/:playerIdOrUsername", auth: "public", body: "-", returns: "public profile, stats, achievements, history" },
  { group: "Players", method: "POST", path: "/api/players/:id/report", auth: "session", body: "category, reason, details?, targetType", returns: "reportId" },

  { group: "Tournaments", method: "GET", path: "/api/tournaments", auth: "public", body: "?status,game,mode,q,featured,page,limit", returns: "items[], total, registrationOpen, slotsLeft" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments", auth: "tournament.create", body: "full tournament payload", returns: "created tournament" },
  { group: "Tournaments", method: "GET", path: "/api/tournaments/:idOrSlug", auth: "public", body: "-", returns: "tournament, counters, schedule, myRegistration" },
  { group: "Tournaments", method: "PATCH", path: "/api/tournaments/:id", auth: "tournament.update", body: "partial tournament", returns: "updated tournament" },
  { group: "Tournaments", method: "DELETE", path: "/api/tournaments/:id", auth: "tournament.delete", body: "-", returns: "deleted" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments/:id/register", auth: "session", body: "ign?, gameUid?, teamId?, notes?", returns: "registration, status(approved|pending|waitlisted)" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments/:id/cancel", auth: "session", body: "-", returns: "cancelled (promotes waitlist)" },
  { group: "Tournaments", method: "GET", path: "/api/tournaments/:id/participants", auth: "public", body: "-", returns: "approved roster (staff see all states)" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments/:id/status", auth: "tournament.publish", body: "status, isFeatured?", returns: "updated tournament" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments/:id/registrations", auth: "registration.manage", body: "registrationId, status, notes?", returns: "updated registration" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments/:id/generate-matches", auth: "match.create", body: "count, stage, firstStart?", returns: "created match ids" },
  { group: "Tournaments", method: "POST", path: "/api/tournaments/:id/announce", auth: "content.manage", body: "title, body", returns: "notified count" },

  { group: "Matches", method: "GET", path: "/api/matches", auth: "public", body: "?mine,status,tournamentId,stage,page,limit", returns: "fixtures (no room credentials)" },
  { group: "Matches", method: "POST", path: "/api/matches", auth: "match.create", body: "name, tournamentId?, scheduledAt, stage, mode, mapName?, maxParticipants", returns: "created match" },
  { group: "Matches", method: "GET", path: "/api/matches/:id", auth: "public", body: "-", returns: "match, participants, published result, roomVisible flag" },
  { group: "Matches", method: "GET", path: "/api/matches/:id/room", auth: "approved participant or staff", body: "-", returns: "PRIVATE roomId + roomPassword (only after release)" },
  { group: "Matches", method: "PATCH", path: "/api/matches/:id", auth: "match.update", body: "partial match", returns: "updated match" },
  { group: "Matches", method: "POST", path: "/api/matches/:id/participants", auth: "match.update", body: "participants[{slot,userId?,teamId?,ign?,seed?}]", returns: "assigned count" },
  { group: "Matches", method: "POST", path: "/api/matches/:id/room", auth: "match.room_release", body: "roomId, roomPassword, roomName?", returns: "released + notified count" },
  { group: "Matches", method: "POST", path: "/api/matches/:id/status", auth: "match.update", body: "status", returns: "updated match" },
  { group: "Matches", method: "POST", path: "/api/matches/:id/checkin", auth: "participant", body: "-", returns: "checkedIn" },
  { group: "Matches", method: "POST", path: "/api/matches/:id/result", auth: "participant or staff", body: "scores[{slot,score,kills?,placement?}], summary?, evidence[{fileName,mimeType,dataBase64}]?", returns: "resultId" },
  { group: "Matches", method: "GET", path: "/api/matches/:id/evidence", auth: "participant or reviewer", body: "-", returns: "evidence metadata" },
  { group: "Matches", method: "POST", path: "/api/matches/:id/dispute", auth: "participant or staff", body: "reason, details, resultId?", returns: "dispute" },

  { group: "Results", method: "GET", path: "/api/results", auth: "session", body: "?status,matchId,mine", returns: "verification queue or own submissions" },
  { group: "Results", method: "POST", path: "/api/results", auth: "result.review / result.publish", body: "resultId, decision(verified|rejected|published), notes?", returns: "status" },
  { group: "Results", method: "GET", path: "/api/results/:id", auth: "participant or reviewer", body: "-", returns: "result, revisions, evidence, participants" },
  { group: "Results", method: "POST", path: "/api/results/:id/review", auth: "result.review", body: "decision, notes?", returns: "status" },
  { group: "Results", method: "POST", path: "/api/results/:id/publish", auth: "result.publish", body: "notes?", returns: "published + affectedPlayers (stats/ranks/achievements recomputed)" },

  { group: "Teams", method: "GET", path: "/api/teams", auth: "public", body: "?q,game,mine,status,page,limit", returns: "team directory" },
  { group: "Teams", method: "POST", path: "/api/teams", auth: "session", body: "name, tag?, description?, gameId?, country?, region?, isPublic?", returns: "created team (creator = captain)" },
  { group: "Teams", method: "GET", path: "/api/teams/:id", auth: "public", body: "-", returns: "team, roster, history, upcoming" },
  { group: "Teams", method: "PATCH", path: "/api/teams/:id", auth: "captain or staff", body: "name?, tag?, description?, captainId?, status?(staff)", returns: "updated team" },
  { group: "Teams", method: "POST", path: "/api/teams/:id/invite", auth: "captain", body: "usernameOrEmail, role?, message?", returns: "invitation" },
  { group: "Teams", method: "POST", path: "/api/teams/:id/members", auth: "captain or staff", body: "userId, action(remove|promote|demote)", returns: "result" },
  { group: "Teams", method: "POST", path: "/api/teams/:id/leave", auth: "member", body: "-", returns: "left" },
  { group: "Teams", method: "POST", path: "/api/teams/:id/disband", auth: "captain or staff", body: "-", returns: "disbanded team" },
  { group: "Teams", method: "GET", path: "/api/teams/:id/invitations", auth: "captain", body: "-", returns: "outgoing invitations" },
  { group: "Teams", method: "GET", path: "/api/invitations", auth: "session", body: "-", returns: "received invitations" },
  { group: "Teams", method: "POST", path: "/api/invitations", auth: "session", body: "invitationId, decision(accepted|rejected)", returns: "decision result" },

  { group: "Leaderboard", method: "GET", path: "/api/leaderboard", auth: "public", body: "?type=players|teams&scope=global|weekly|monthly&game=<slug>&limit", returns: "computed rankings from published results" },

  { group: "Notifications", method: "GET", path: "/api/notifications", auth: "session", body: "?unread=true&limit", returns: "feed + unread count" },
  { group: "Notifications", method: "POST", path: "/api/notifications", auth: "session", body: "action(read|unread|read_all|delete), notificationId?", returns: "result" },
  { group: "Notifications", method: "GET", path: "/api/notifications/devices", auth: "session", body: "-", returns: "registered push devices" },
  { group: "Notifications", method: "POST", path: "/api/notifications/devices", auth: "session", body: "platform, pushToken, deviceName?", returns: "deviceId" },
  { group: "Notifications", method: "DELETE", path: "/api/notifications/devices", auth: "session", body: "?token=<expo push token>", returns: "unregistered" },

  { group: "Reports", method: "GET", path: "/api/reports", auth: "report.manage", body: "?status", returns: "moderation queue" },
  { group: "Reports", method: "POST", path: "/api/reports", auth: "session", body: "targetType, targetUserId?, targetId?, category, reason, details?", returns: "report" },

  { group: "Evidence", method: "GET", path: "/api/evidence/:id", auth: "participant, uploader or reviewer", body: "-", returns: "binary image stream (private)" },

  { group: "Public content", method: "GET", path: "/api/public/home", auth: "public", body: "-", returns: "banners, featured, live, fixtures, news, announcements, leaderboard, stats, games, settings" },
  { group: "Public content", method: "GET", path: "/api/public/games|news|news/:slug|announcements|banners|faqs|pages/:slug|settings|stats", auth: "public", body: "-", returns: "content records" },

  { group: "Admin", method: "GET", path: "/api/admin/stats", auth: "analytics.view", body: "-", returns: "counters, charts, activity feed, verification queue" },
  { group: "Admin", method: "GET", path: "/api/admin/players|players/:id|teams|tournaments|registrations|matches|results|disputes|reports|audit|staff|outbox", auth: "per resource", body: "?q,status,page,limit", returns: "paged datasets" },
  { group: "Admin", method: "PATCH", path: "/api/admin/players/:id", auth: "player.update_any (+player.suspend / staff.manage)", body: "status?, suspensionReason?, roleKeys?, profile?", returns: "updated player" },
  { group: "Admin", method: "PATCH", path: "/api/admin/teams/:id", auth: "team.manage_any", body: "status?, name?, description?", returns: "updated team" },
  { group: "Admin", method: "POST", path: "/api/admin/staff", auth: "staff.manage", body: "email, username, password, roleKeys[]", returns: "created staff account" },
  { group: "Admin", method: "PATCH", path: "/api/admin/staff/:userId", auth: "staff.manage", body: "roleKeys[]", returns: "updated roles (sessions revoked)" },
  { group: "Admin", method: "DELETE", path: "/api/admin/staff/:userId", auth: "staff.manage", body: "-", returns: "staff access revoked" },
  { group: "Admin", method: "POST", path: "/api/admin/disputes/:id", auth: "dispute.manage", body: "status, resolution", returns: "resolved dispute (overturn rejects the result)" },
  { group: "Admin", method: "POST", path: "/api/admin/reports/:id", auth: "report.manage", body: "status, resolution, suspendTarget?", returns: "resolved report" },
  { group: "Admin", method: "POST", path: "/api/admin/broadcast", auth: "content.manage", body: "announcement payload", returns: "announcement + notified count" },
  { group: "Admin", method: "POST", path: "/api/admin/recalculate", auth: "result.publish", body: "-", returns: "recomputed players/teams" },
  { group: "Admin", method: "GET|POST|PATCH|DELETE", path: "/api/admin/content/:entity[/:id]", auth: "content.manage / settings.manage", body: "entity = news|announcements|banners|faqs|pages|settings|games", returns: "content record" },
  { group: "Admin", method: "GET", path: "/api/admin/export/:entity", auth: "audit.view", body: "entity = players|tournaments|results|audit", returns: "text/csv download" },

  { group: "Platform", method: "GET", path: "/api/health", auth: "public", body: "-", returns: "database, migration, email and push status" },
];

export async function GET() {
  const grouped = endpoints.reduce<Record<string, typeof endpoints>>((acc, item) => {
    (acc[item.group] ??= []).push(item);
    return acc;
  }, {});

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RJNX GAMING ESPORTS — API documentation</title>
<style>
:root{color-scheme:dark}body{margin:0;background:#04050a;color:#f4f6fb;font-family:Inter,system-ui,sans-serif;padding:40px 20px}
main{max-width:1080px;margin:0 auto}h1{font-family:"Chakra Petch",Inter,sans-serif;letter-spacing:.12em;text-transform:uppercase;margin:0}
.tag{color:#9b55ff;font-size:12px;letter-spacing:.3em;text-transform:uppercase}
p.lead{color:#8b93a7;max-width:760px;line-height:1.6}h2{font-family:"Chakra Petch",Inter,sans-serif;text-transform:uppercase;letter-spacing:.1em;font-size:15px;color:#9b55ff;margin:34px 0 10px;border-bottom:1px solid #212839;padding-bottom:8px}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#8b93a7;font-size:10px;letter-spacing:.14em;text-transform:uppercase;padding:8px;border-bottom:1px solid #212839}
td{padding:9px 8px;border-bottom:1px solid #161b27;vertical-align:top}code{font-family:ui-monospace,Menlo,monospace;color:#22e6ff;font-size:12px}
.m{font-family:"Chakra Petch",Inter,sans-serif;font-weight:700;font-size:11px;letter-spacing:.08em;padding:2px 7px;border-radius:5px;border:1px solid #2d3548;color:#fff;white-space:nowrap}
.m.GET{color:#3ef2a1;border-color:#3ef2a155}.m.POST{color:#9b55ff;border-color:#9b55ff55}.m.PATCH{color:#ffc94a;border-color:#ffc94a55}.m.DELETE{color:#8b93a7}
.auth{color:#8b93a7;font-size:11px}footer{margin-top:40px;color:#8b93a7;font-size:12px;letter-spacing:.2em;text-transform:uppercase}
</style></head><body><main>
<p class="tag">RJNX Gaming Esports</p>
<h1>API documentation</h1>
<p class="lead">Base URL <code>${config.apiUrl}</code>. Every response uses the envelope <code>{"ok":true,"data":…}</code> or <code>{"ok":false,"error":{code,message,details}}</code>.
Authenticate with the <code>rjnx_session</code> HttpOnly cookie (web) or <code>Authorization: Bearer &lt;token&gt;</code> returned by login for native clients.
Cookie based mutations must send <code>x-rjnx-csrf</code> (value of the <code>rjnx_csrf</code> cookie). Roles and permissions are resolved server side from PostgreSQL on every request.</p>
${Object.entries(grouped)
  .map(
    ([group, items]) => `<h2>${group}</h2><table><thead><tr><th style="width:70px">Method</th><th>Endpoint</th><th>Access</th><th>Request</th><th>Response</th></tr></thead><tbody>${items
      .map((i) => `<tr><td><span class="m ${i.method.split("|")[0]}">${i.method}</span></td><td><code>${i.path}</code></td><td class="auth">${i.auth}</td><td class="auth">${i.body}</td><td class="auth">${i.returns}</td></tr>`)
      .join("")}</tbody></table>`,
  )
  .join("")}
<footer>Play. Compete. Conquer. — Be savage. Not average.</footer>
</main></body></html>`;

  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function HEAD() {
  return new NextResponse(null, { headers: { "Content-Type": "application/json" } });
}

export const apiCatalog = endpoints;
