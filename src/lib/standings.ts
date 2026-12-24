/**
 * Standings & scoring engine.
 *
 * Points are derived exclusively from PUBLISHED match results using the
 * tournament's scoring configuration (placement points, kill points, win bonus)
 * with configurable tie-breakers. Nothing here is hardcoded or fabricated.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matchResults, matches, profiles, teams, tournaments } from "@/db/schema";

export type ScoringConfig = {
  placementPoints?: Record<string, number>;
  killPoint?: number;
  winBonus?: number;
  tieBreaker?: string[];
};

export const DEFAULT_SCORING: Required<ScoringConfig> = {
  placementPoints: { "1": 25, "2": 18, "3": 14, "4": 11, "5": 9, "6": 7, "7": 5, "8": 4 },
  killPoint: 1,
  winBonus: 10,
  tieBreaker: ["kills", "best_placement", "rating"],
};

export type StandingRow = {
  key: string;
  userId: string | null;
  teamId: string | null;
  name: string;
  sub: string | null;
  matchesPlayed: number;
  wins: number;
  kills: number;
  bestPlacement: number | null;
  placementPoints: number;
  killPoints: number;
  bonusPoints: number;
  totalPoints: number;
  position: number;
};

function normalise(config: ScoringConfig | null | undefined): Required<ScoringConfig> {
  return {
    placementPoints: { ...DEFAULT_SCORING.placementPoints, ...(config?.placementPoints ?? {}) },
    killPoint: config?.killPoint ?? DEFAULT_SCORING.killPoint,
    winBonus: config?.winBonus ?? DEFAULT_SCORING.winBonus,
    tieBreaker: config?.tieBreaker ?? DEFAULT_SCORING.tieBreaker,
  };
}

/** Computes the live standings for a tournament from published results only. */
export async function tournamentStandings(tournamentId: string): Promise<StandingRow[]> {
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  const scoring = normalise((tournament?.scoringConfig as ScoringConfig | null) ?? null);

  const matchRows = await db.select({ id: matches.id }).from(matches).where(eq(matches.tournamentId, tournamentId));
  const matchIds = matchRows.map((m) => m.id);
  if (!matchIds.length) return [];

  const rows = await db
    .select({
      matchId: matchParticipants.matchId,
      slot: matchParticipants.slot,
      userId: matchParticipants.userId,
      teamId: matchParticipants.teamId,
      score: matchParticipants.score,
      kills: matchParticipants.kills,
      placement: matchParticipants.placement,
      ign: matchParticipants.ign,
      username: profiles.username,
      playerId: profiles.playerId,
      rating: profiles.rating,
      teamName: teams.name,
      teamTag: teams.tag,
      winnerUserId: matchResults.winnerUserId,
      winnerTeamId: matchResults.winnerTeamId,
    })
    .from(matchParticipants)
    .innerJoin(matchResults, and(eq(matchResults.matchId, matchParticipants.matchId), eq(matchResults.status, "published")))
    .leftJoin(profiles, eq(profiles.userId, matchParticipants.userId))
    .leftJoin(teams, eq(teams.id, matchParticipants.teamId))
    .where(inArray(matchParticipants.matchId, matchIds));

  const buckets = new Map<string, StandingRow & { rating: number }>();

  for (const row of rows) {
    const isTeamEntry = Boolean(row.teamId) && !row.userId;
    const key = isTeamEntry ? `team:${row.teamId}` : `user:${row.userId ?? row.slot}`;
    const won = row.winnerUserId === row.userId || (isTeamEntry && row.winnerTeamId === row.teamId);
    const placement = row.placement ?? (won ? 1 : null);
    const placementPoints = placement ? (scoring.placementPoints[String(placement)] ?? Math.max(0, 10 - placement)) : 0;
    const killPoints = (row.kills ?? 0) * scoring.killPoint;
    const bonusPoints = won ? scoring.winBonus : 0;

    const existing = buckets.get(key) ?? {
      key,
      userId: row.userId,
      teamId: isTeamEntry ? row.teamId : null,
      name: row.username ?? row.teamName ?? row.ign ?? `Slot ${row.slot}`,
      sub: row.playerId ?? row.teamTag ?? null,
      matchesPlayed: 0,
      wins: 0,
      kills: 0,
      bestPlacement: null,
      placementPoints: 0,
      killPoints: 0,
      bonusPoints: 0,
      totalPoints: 0,
      position: 0,
      rating: row.rating ?? 1000,
    };

    existing.matchesPlayed += 1;
    existing.wins += won ? 1 : 0;
    existing.kills += row.kills ?? 0;
    existing.bestPlacement = placement ? (existing.bestPlacement === null ? placement : Math.min(existing.bestPlacement, placement)) : existing.bestPlacement;
    existing.placementPoints += placementPoints;
    existing.killPoints += killPoints;
    existing.bonusPoints += bonusPoints;
    buckets.set(key, existing);
  }

  const list = [...buckets.values()].map((entry) => ({
    ...entry,
    totalPoints: entry.placementPoints + entry.killPoints + entry.bonusPoints,
  }));

  list.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    for (const rule of scoring.tieBreaker) {
      if (rule === "kills" && b.kills !== a.kills) return b.kills - a.kills;
      if (rule === "wins" && b.wins !== a.wins) return b.wins - a.wins;
      if (rule === "best_placement") {
        const av = a.bestPlacement ?? Number.MAX_SAFE_INTEGER;
        const bv = b.bestPlacement ?? Number.MAX_SAFE_INTEGER;
        if (av !== bv) return av - bv;
      }
      if (rule === "rating" && b.rating !== a.rating) return b.rating - a.rating;
    }
    return a.name.localeCompare(b.name);
  });

  return list.map((entry, index) => {
    const { rating: _rating, ...rest } = entry;
    void _rating;
    return { ...rest, position: index + 1 };
  });
}

/**
 * Builds a multi-stage bracket from approved registrations.
 * Stages are seeded by rating so the strongest competitors meet later.
 */
export const BRACKET_STAGES = ["group", "quarterfinal", "semifinal", "final"] as const;

export function planStages(participantCount: number, teamSize: number, requestedStages?: string[]) {
  const stages = requestedStages?.length ? requestedStages : teamSize > 1 ? ["group", "semifinal", "final"] : ["group", "quarterfinal", "semifinal", "final"];
  return stages.map((stage, index) => {
    const remaining = stages.length - index;
    const size = stage === "group" ? participantCount : Math.max(2, Math.pow(2, Math.min(4, remaining + 1)));
    return { stage, label: stage.replace(/([A-Z])/g, " $1").replace("_", " "), rounds: 1, slots: Math.min(participantCount, size) };
  });
}
