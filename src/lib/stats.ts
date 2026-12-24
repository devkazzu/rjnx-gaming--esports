/**
 * Statistics, ranking and achievement engine.
 * Every number shown on a leaderboard is recomputed from PUBLISHED match
 * results — no static or fabricated data anywhere in the platform.
 */
import { and, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  achievements,
  matchParticipants,
  matchResults,
  matches,
  playerAchievements,
  profiles,
  teams,
  tournaments,
} from "@/db/schema";
import { rankTierFor } from "./rbac";
import { notify } from "./notify";

export const RATING_BASE = 1000;
export const RATING_WIN = 25;
export const RATING_LOSS = 20;

export type PlayerAggregates = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  kills: number;
  points: number;
  tournamentsPlayed: number;
  tournamentsWon: number;
  bestStreak: number;
  currentStreak: number;
};

/** Aggregates a player's record from published results only. */
export async function aggregatePlayer(userId: string): Promise<PlayerAggregates> {
  const rows = await db
    .select({
      matchId: matches.id,
      tournamentId: matches.tournamentId,
      completedAt: matches.completedAt,
      slot: matchParticipants.slot,
      score: matchParticipants.score,
      kills: matchParticipants.kills,
      placement: matchParticipants.placement,
      winnerUserId: matchResults.winnerUserId,
      winnerTeamId: matchResults.winnerTeamId,
      teamId: matchParticipants.teamId,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .innerJoin(matchResults, and(eq(matchResults.matchId, matches.id), eq(matchResults.status, "published")))
    .where(and(eq(matchParticipants.userId, userId), inArray(matchParticipants.status, ["confirmed", "pending"])))
    .orderBy(matches.completedAt);

  let wins = 0;
  let losses = 0;
  let kills = 0;
  let points = 0;
  let currentStreak = 0;
  let bestStreak = 0;
  const tournamentIds = new Set<string>();
  const wonTournaments = new Set<string>();

  for (const row of rows) {
    const won = row.winnerUserId === userId || (row.teamId !== null && row.winnerTeamId === row.teamId);
    kills += row.kills ?? 0;
    points += row.score ?? 0;
    if (row.tournamentId) {
      tournamentIds.add(row.tournamentId);
      if (won) wonTournaments.add(row.tournamentId);
    }
    if (won) {
      wins += 1;
      currentStreak += 1;
      bestStreak = Math.max(bestStreak, currentStreak);
    } else {
      losses += 1;
      currentStreak = 0;
    }
  }

  return {
    matchesPlayed: rows.length,
    wins,
    losses,
    kills,
    points,
    tournamentsPlayed: tournamentIds.size,
    tournamentsWon: wonTournaments.size,
    bestStreak,
    currentStreak,
  };
}

export function ratingFor(wins: number, losses: number): number {
  return Math.max(100, RATING_BASE + wins * RATING_WIN - losses * RATING_LOSS);
}

/** Recomputes and persists a single player's derived stats. */
export async function recalcPlayer(userId: string) {
  const agg = await aggregatePlayer(userId);
  const rating = ratingFor(agg.wins, agg.losses);
  const [updated] = await db
    .update(profiles)
    .set({
      matchesPlayed: agg.matchesPlayed,
      wins: agg.wins,
      losses: agg.losses,
      kills: agg.kills,
      points: agg.points,
      rating,
      currentStreak: agg.currentStreak,
      bestStreak: agg.bestStreak,
      tournamentsPlayed: agg.tournamentsPlayed,
      tournamentsWon: agg.tournamentsWon,
      rankTier: rankTierFor(rating),
      updatedAt: new Date(),
    })
    .where(eq(profiles.userId, userId))
    .returning({ userId: profiles.userId, rating: profiles.rating });
  return { ...agg, rating, updated: Boolean(updated) };
}

export async function recalcTeam(teamId: string) {
  const rows = await db
    .select({
      matchId: matches.id,
      score: matchParticipants.score,
      winnerTeamId: matchResults.winnerTeamId,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .innerJoin(matchResults, and(eq(matchResults.matchId, matches.id), eq(matchResults.status, "published")))
    .where(eq(matchParticipants.teamId, teamId));

  const wins = rows.filter((r) => r.winnerTeamId === teamId).length;
  const losses = rows.length - wins;
  const points = rows.reduce((sum, r) => sum + (r.score ?? 0), 0);
  await db
    .update(teams)
    .set({
      matchesPlayed: rows.length,
      wins,
      losses,
      points,
      rating: ratingFor(wins, losses),
      updatedAt: new Date(),
    })
    .where(eq(teams.id, teamId));
  return { matchesPlayed: rows.length, wins, losses, points };
}

/** Rebuilds global_rank (dense ranking by rating then points then wins). */
export async function recomputeGlobalRanks() {
  await db.execute(sql`
    WITH ranked AS (
      SELECT user_id, ROW_NUMBER() OVER (ORDER BY rating DESC, points DESC, wins DESC) AS rnk
      FROM profiles
    )
    UPDATE profiles p SET global_rank = r.rnk FROM ranked r WHERE p.user_id = r.user_id
  `);
}

export async function recalcAll() {
  const rows = await db.select({ userId: profiles.userId }).from(profiles);
  for (const row of rows) await recalcPlayer(row.userId);
  const teamRows = await db.select({ id: teams.id }).from(teams);
  for (const row of teamRows) await recalcTeam(row.id);
  await recomputeGlobalRanks();
  return { players: rows.length, teams: teamRows.length };
}

/* ------------------------------ achievements ----------------------------- */

export const ACHIEVEMENT_SEEDS = [
  {
    key: "first_victory",
    name: "First Victory",
    description: "Win your first published competitive match.",
    icon: "sword",
    tier: "bronze",
    points: 10,
    criteria: { type: "wins", threshold: 1 },
  },
  {
    key: "matches_10",
    name: "Ten Down",
    description: "Complete 10 published matches.",
    icon: "target",
    tier: "bronze",
    points: 15,
    criteria: { type: "matches_played", threshold: 10 },
  },
  {
    key: "matches_50",
    name: "Veteran Competitor",
    description: "Complete 50 published matches.",
    icon: "shield",
    tier: "gold",
    points: 60,
    criteria: { type: "matches_played", threshold: 50 },
  },
  {
    key: "tournament_champion",
    name: "Tournament Champion",
    description: "Win an official RJNX tournament.",
    icon: "trophy",
    tier: "platinum",
    points: 150,
    criteria: { type: "tournaments_won", threshold: 1 },
  },
  {
    key: "team_champion",
    name: "Team Champion",
    description: "Lift a trophy with your squad in a team match.",
    icon: "users",
    tier: "gold",
    points: 80,
    criteria: { type: "team_wins", threshold: 1 },
  },
  {
    key: "top_10",
    name: "Top 10 Player",
    description: "Break into the global top 10 leaderboard.",
    icon: "crown",
    tier: "platinum",
    points: 120,
    criteria: { type: "global_rank_max", threshold: 10 },
  },
  {
    key: "win_streak_3",
    name: "Savage Streak",
    description: "Win 3 published matches in a row.",
    icon: "flame",
    tier: "silver",
    points: 35,
    criteria: { type: "best_streak", threshold: 3 },
  },
  {
    key: "conqueror",
    name: "Conqueror",
    description: "Reach a 1900+ competition rating.",
    icon: "bolt",
    tier: "platinum",
    points: 200,
    criteria: { type: "rating", threshold: 1900 },
  },
  {
    key: "frag_master",
    name: "Frag Master",
    description: "Record 100 total kills across published matches.",
    icon: "crosshair",
    tier: "silver",
    points: 40,
    criteria: { type: "kills", threshold: 100 },
  },
];

/**
 * Evaluates achievement conditions from the player's real aggregates and awards
 * only those genuinely satisfied. Newly unlocked achievements notify the player.
 */
export async function evaluateAchievements(userId: string) {
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!profile) return [];

  const teamWins = profile.teamId
    ? await db
        .select({ value: count() })
        .from(matchParticipants)
        .innerJoin(matchResults, and(eq(matchResults.matchId, matchParticipants.matchId), eq(matchResults.status, "published")))
        .where(and(eq(matchParticipants.teamId, profile.teamId), eq(matchResults.winnerTeamId, profile.teamId)))
    : [{ value: 0 }];

  const metrics: Record<string, number> = {
    wins: profile.wins,
    losses: profile.losses,
    matches_played: profile.matchesPlayed,
    tournaments_won: profile.tournamentsWon,
    tournaments_played: profile.tournamentsPlayed,
    best_streak: profile.bestStreak,
    current_streak: profile.currentStreak,
    rating: profile.rating,
    kills: profile.kills,
    points: profile.points,
    team_wins: teamWins[0]?.value ?? 0,
    global_rank_max: profile.globalRank ?? Number.MAX_SAFE_INTEGER,
  };

  const defs = await db.select().from(achievements).where(eq(achievements.isActive, true));
  const owned = await db.select({ achievementId: playerAchievements.achievementId }).from(playerAchievements).where(eq(playerAchievements.userId, userId));
  const ownedSet = new Set(owned.map((o) => o.achievementId));

  const unlocked: Array<{ name: string; description: string; points: number }> = [];
  let totalPoints = profile.achievementPoints;

  for (const def of defs) {
    if (ownedSet.has(def.id)) continue;
    const type = (def.criteria as { type: string }).type;
    const threshold = (def.criteria as { threshold?: number }).threshold ?? 1;
    const value = metrics[type] ?? 0;
    const satisfied =
      type === "global_rank_max" ? value <= threshold : value >= threshold;
    if (!satisfied) continue;

    await db.insert(playerAchievements).values({
      userId,
      achievementId: def.id,
      progress: value,
      awardedAt: new Date(),
    }).onConflictDoNothing();
    totalPoints += def.points;
    unlocked.push({ name: def.name, description: def.description, points: def.points });
  }

  if (unlocked.length > 0) {
    await db.update(profiles).set({ achievementPoints: totalPoints, updatedAt: new Date() }).where(eq(profiles.userId, userId));
    for (const achievement of unlocked) {
      await notify({
        userId,
        type: "achievement_unlocked",
        title: `Achievement unlocked: ${achievement.name}`,
        body: `${achievement.description} (+${achievement.points} pts)`,
        link: "/dashboard/achievements",
      });
    }
  }
  return unlocked;
}

/* ------------------------------- leaderboard ----------------------------- */

export type LeaderboardScope = "global" | "weekly" | "monthly";

export async function playerLeaderboard(options: {
  scope?: LeaderboardScope;
  gameId?: string | null;
  limit?: number;
}) {
  const scope = options.scope ?? "global";
  const limit = Math.min(options.limit ?? 25, 100);

  const since =
    scope === "weekly" ? new Date(Date.now() - 7 * 864e5) : scope === "monthly" ? new Date(Date.now() - 30 * 864e5) : null;

  if (!since && !options.gameId) {
    const rows = await db
      .select({
        userId: profiles.userId,
        playerId: profiles.playerId,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        country: profiles.country,
        region: profiles.region,
        rankTier: profiles.rankTier,
        rating: profiles.rating,
        wins: profiles.wins,
        losses: profiles.losses,
        matchesPlayed: profiles.matchesPlayed,
        points: profiles.points,
        kills: profiles.kills,
        globalRank: profiles.globalRank,
        teamId: profiles.teamId,
        teamName: teams.name,
      })
      .from(profiles)
      .leftJoin(teams, eq(teams.id, profiles.teamId))
      .orderBy(desc(profiles.rating), desc(profiles.points), desc(profiles.wins))
      .limit(limit);
    return rows.map((r, i) => ({ ...r, winRate: rate(r.wins, r.matchesPlayed), position: r.globalRank ?? i + 1 }));
  }

  // Scoped boards are computed live from published results in the window.
  const gameFilter = options.gameId ? sql`AND (${matches.gameId} = ${options.gameId} OR ${tournaments.gameId} = ${options.gameId})` : sql``;
  const rows = await db.execute(
    sql`
      SELECT p.user_id AS "userId", p.player_id AS "playerId", p.username, p.display_name AS "displayName",
             p.avatar_url AS "avatarUrl", p.country, p.region, p.rating, p.rank_tier AS "rankTier",
             t2.name AS "teamName",
             COUNT(mp.id)::int AS "matchesPlayed",
             SUM(CASE WHEN (r.winner_user_id = p.user_id OR (mp.team_id IS NOT NULL AND r.winner_team_id = mp.team_id)) THEN 1 ELSE 0 END)::int AS wins,
             SUM(CASE WHEN NOT (r.winner_user_id = p.user_id OR (mp.team_id IS NOT NULL AND r.winner_team_id = mp.team_id)) THEN 1 ELSE 0 END)::int AS losses,
             SUM(mp.kills)::int AS kills,
             SUM(mp.score)::int AS points
      FROM match_participants mp
      JOIN matches m ON m.id = mp.match_id
      JOIN match_results r ON r.match_id = m.id AND r.status = 'published'
      JOIN profiles p ON p.user_id = mp.user_id
      LEFT JOIN tournaments t ON t.id = m.tournament_id
      LEFT JOIN teams t2 ON t2.id = p.team_id
      WHERE r.published_at >= ${since ?? new Date(0)} ${gameFilter}
      GROUP BY p.user_id, p.player_id, p.username, p.display_name, p.avatar_url, p.country, p.region, p.rating, p.rank_tier, t.name
      ORDER BY wins DESC, points DESC, kills DESC
      LIMIT ${limit}
    `,
  );
  const out = (rows.rows ?? []) as Array<Record<string, unknown>>;
  return out.map((r, i) => {
    const wins = Number(r.wins ?? 0);
    const played = Number(r.matchesPlayed ?? 0);
    return {
      userId: r.userId as string,
      playerId: r.playerId as string,
      username: r.username as string,
      displayName: (r.displayName as string | null) ?? null,
      avatarUrl: (r.avatarUrl as string | null) ?? null,
      country: (r.country as string | null) ?? null,
      region: (r.region as string | null) ?? null,
      rankTier: (r.rankTier as string | null) ?? "Unranked",
      rating: Number(r.rating ?? 1000),
      wins,
      losses: Number(r.losses ?? 0),
      matchesPlayed: played,
      points: Number(r.points ?? 0),
      kills: Number(r.kills ?? 0),
      globalRank: null,
      teamId: null,
      teamName: (r.teamName as string | null) ?? null,
      winRate: rate(wins, played),
      position: i + 1,
    };
  });
}

export async function teamLeaderboard(options: { gameId?: string | null; limit?: number } = {}) {
  const limit = Math.min(options.limit ?? 20, 100);
  const rows = await db
    .select({
      id: teams.id,
      name: teams.name,
      tag: teams.tag,
      logoUrl: teams.logoUrl,
      country: teams.country,
      region: teams.region,
      rating: teams.rating,
      wins: teams.wins,
      losses: teams.losses,
      matchesPlayed: teams.matchesPlayed,
      points: teams.points,
    })
    .from(teams)
    .where(and(eq(teams.status, "active"), options.gameId ? eq(teams.gameId, options.gameId) : isNotNull(teams.id)))
    .orderBy(desc(teams.rating), desc(teams.wins), desc(teams.points))
    .limit(limit);
  return rows.map((r, i) => ({ ...r, winRate: rate(r.wins, r.matchesPlayed), position: i + 1 }));
}

export function rate(wins: number, played: number): number {
  if (!played) return 0;
  return Math.round((wins / played) * 1000) / 10;
}
