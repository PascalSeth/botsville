import { prisma } from "@/lib/prisma";
import { rebuildTournamentGroupStandings } from "./tournament-standings";
import { MatchStatus } from "@/app/generated/prisma/enums";

import { calculateMatchPoints } from "./match-points";
export { calculateMatchPoints } from "./match-points";

/**
 * Recalculates and updates standings for a specific team in a specific season.
 * This is IDEMPOTENT — it always derives current standings from match history.
 */
export async function recalculateTeamSeasonStandings(teamId: string, seasonId: string) {
  // 1. Fetch all completed/forfeited/resting matches for this team in this season
  const matches = await prisma.match.findMany({
    where: {
      tournament: { seasonId },
      OR: [
        { teamAId: teamId },
        { teamBId: teamId }
      ],
      status: { in: [MatchStatus.COMPLETED, MatchStatus.FORFEITED, MatchStatus.RESTING] },
    },
    include: {
      tournament: { select: { pointSystem: true } },
    },
  });

  let totalPoints = 0;
  let totalWins = 0;
  let totalLosses = 0;
  let totalDraws = 0;
  let totalForfeits = 0;

  // 2. Map and aggregate stats
  const monthlyStats: Record<string, { points: number; wins: number; losses: number; year: number; month: number }> = {};

  for (const m of matches) {
    const isTeamA = m.teamAId === teamId;
    const stats = calculateMatchPoints(m);
    
    const p = isTeamA ? stats.pointsA : stats.pointsB;
    const w = isTeamA ? stats.winsA : stats.winsB;
    const l = isTeamA ? stats.lossesA : stats.lossesB;
    const d = stats.draws;
    
    totalPoints += p;
    totalWins += w;
    totalLosses += l;
    totalDraws += d;

    if (m.status === MatchStatus.FORFEITED && m.forfeitedById === teamId) {
      totalForfeits++;
    }

    // Monthly breakdown
    const date = m.scheduledTime ? new Date(m.scheduledTime) : new Date();
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const key = `${year}-${month}`;

    if (!monthlyStats[key]) {
      monthlyStats[key] = { points: 0, wins: 0, losses: 0, year, month };
    }
    monthlyStats[key].points += p;
    monthlyStats[key].wins += w;
    monthlyStats[key].losses += l;
  }

  // 3. Persist Season Standing
  await prisma.teamStanding.upsert({
    where: { teamId_seasonId: { teamId, seasonId } },
    update: {
      points: totalPoints,
      wins: totalWins,
      losses: totalLosses,
      forfeits: totalForfeits,
    },
    create: {
      teamId,
      seasonId,
      points: totalPoints,
      wins: totalWins,
      losses: totalLosses,
      forfeits: totalForfeits,
      rank: 0, // Rank is usually updated by a global sweep or the UI
    }
  });

  // 4. Persist Monthly Standings
  for (const stats of Object.values(monthlyStats)) {
    await prisma.monthlyStanding.upsert({
      where: { 
        seasonId_teamId_year_month: { 
          seasonId, 
          teamId, 
          year: stats.year, 
          month: stats.month 
        } 
      },
      update: {
        points: stats.points,
        wins: stats.wins,
        losses: stats.losses,
      },
      create: {
        seasonId,
        teamId,
        year: stats.year,
        month: stats.month,
        points: stats.points,
        wins: stats.wins,
        losses: stats.losses,
        rank: 0,
      }
    });
  }

  // Use the same group replay as settings saves and result submissions.
  for (const tournamentId of new Set(matches.map(match => match.tournamentId))) {
    await prisma.$transaction(tx => rebuildTournamentGroupStandings(tx, tournamentId), { timeout: 30000 });
  }

  return { totalPoints, totalWins };
}
