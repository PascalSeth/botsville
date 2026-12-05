import { NextRequest } from "next/server";
import { requireActiveUser, apiError, apiSuccess } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { MATCH_STATS_ROLES, MatchStatsError } from "@/lib/match-performance";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireActiveUser();
    if (!user.role || !MATCH_STATS_ROLES.includes(user.role))
      return apiError(
        "Only referees and tournament staff can set game winners.",
        403,
      );
    const { id } = await context.params;
    const { gameNumber, winnerId } = await request.json();
    if (
      !["number", "string"].includes(typeof gameNumber) ||
      !String(gameNumber).trim()
    )
      return apiError("Choose a valid game number.");
    const game = Number(gameNumber);
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${id} FOR UPDATE`;
      const match = await tx.match.findUnique({
        where: { id },
        select: { teamAId: true, teamBId: true, bestOf: true },
      });
      if (!match) throw new MatchStatsError("Match not found.", 404);
      if (!Number.isInteger(game) || game < 1 || game > match.bestOf)
        throw new MatchStatsError("Choose a valid game number.");
      if (
        typeof winnerId !== "string" ||
        !winnerId ||
        (winnerId !== match.teamAId && winnerId !== match.teamBId)
      )
        throw new MatchStatsError("Choose a winner from the competing teams.");
      const side = winnerId === match.teamAId ? "BLUE" : "RED";
      const winner = await tx.matchPerformance.updateMany({
        where: { matchId: id, gameNumber: game, side },
        data: { won: true },
      });
      const loser = await tx.matchPerformance.updateMany({
        where: { matchId: id, gameNumber: game, side: { not: side } },
        data: { won: false },
      });
      await tx.matchGameResult.upsert({
        where: { matchId_gameNumber: { matchId: id, gameNumber: game } },
        create: { matchId: id, gameNumber: game, winnerTeamId: winnerId },
        update: { winnerTeamId: winnerId },
      });
      await tx.match.update({ where: { id }, data: { statsFinalized: false } });
      return { winnerCount: winner.count, loserCount: loser.count };
    });
    return apiSuccess({ message: `Set game ${game} winner`, updated: result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to set game winner.";
    return apiError(
      message,
      error instanceof MatchStatsError
        ? error.status
        : message === "Unauthorized"
          ? 401
          : message.startsWith("Forbidden")
            ? 403
            : 500,
    );
  }
}
