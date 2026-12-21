import { NextRequest } from "next/server";
import { requireActiveUser, apiError, apiSuccess } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import {
  MATCH_STATS_ROLES,
  MatchStatsError,
  savePerformances,
  validatePerformances,
} from "@/lib/match-performance";

type Context = { params: Promise<{ id: string }> };
const fail = (error: unknown) => {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2034"
  ) {
    return apiError(
      "This match or roster changed while saving. Reload and review your entries before trying again.",
      409,
    );
  }
  const message =
    error instanceof Error ? error.message : "Unable to save match stats.";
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
};
async function referee() {
  const user = await requireActiveUser();
  if (!user.role || !MATCH_STATS_ROLES.includes(user.role))
    throw new MatchStatsError(
      "Only referees and tournament staff can edit match stats.",
      403,
    );
  return user;
}
export async function GET(_request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    return apiSuccess(
      await prisma.matchPerformance.findMany({
        where: { matchId: id },
        include: {
          player: {
            select: {
              id: true,
              ign: true,
              role: true,
              teamId: true,
              team: { select: { id: true, name: true, tag: true } },
            },
          },
        },
        orderBy: [
          { gameNumber: "asc" },
          { side: "asc" },
          { player: { ign: "asc" } },
        ],
      }),
    );
  } catch (error) {
    return fail(error);
  }
}
export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await referee();
    const { id } = await context.params;
    const body = await request.json();
    const result = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM matches WHERE id = ${id} FOR UPDATE`;
        const match = await tx.match.findUnique({ where: { id } });
        if (!match) throw new MatchStatsError("Match not found.", 404);
        if (!match.teamAId) throw new MatchStatsError("Match teams are not determined yet.", 400);
        const matchWithTeamA = { ...match, teamAId: match.teamAId };
        if (
          body.expectedUpdatedAt &&
          body.expectedUpdatedAt !== match.updatedAt.toISOString()
        )
          throw new MatchStatsError(
            "This match changed in another session. Reload it before saving.",
            409,
          );
        const rows = validatePerformances(
          body.performances,
          matchWithTeamA,
          body.winnerId,
        );
        const previous = await tx.matchPerformance.findMany({
          where: {
            matchId: id,
            gameNumber: { in: [...new Set(rows.map((row) => row.gameNumber))] },
          },
          select: { playerId: true },
        });
        const saved = await savePerformances(tx, matchWithTeamA, rows);
        await tx.adminAuditLog.create({
          data: {
            actorId: user.id,
            action: "SAVE_MATCH_PERFORMANCE",
            targetType: "Match",
            targetId: id,
            details: JSON.stringify({
              games: [...new Set(rows.map((row) => row.gameNumber))],
              entries: rows.length,
              affectedPlayerIds: [
                ...new Set([...previous, ...rows].map((row) => row.playerId)),
              ],
            }),
          },
        });
        return saved;
      },
      { isolationLevel: "Serializable", timeout: 30000 },
    );
    return apiSuccess({
      message:
        "Game stats saved. Finalize the match to refresh player leaderboards.",
      ...result,
    });
  } catch (error) {
    return fail(error);
  }
}
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const user = await referee();
    const { id } = await context.params;
    const body = await request.json();
    const gameNumber = Number(body.gameNumber);
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${id} FOR UPDATE`;
      const match = await tx.match.findUnique({ where: { id } });
      if (!match) throw new MatchStatsError("Match not found.", 404);
      if (
        !Number.isInteger(gameNumber) ||
        gameNumber < 1 ||
        gameNumber > match.bestOf
      )
        throw new MatchStatsError("Choose a valid game number.");
      const previous = await tx.matchPerformance.findMany({
        where: { matchId: id, gameNumber },
        select: { playerId: true },
      });
      const deleted = await tx.matchPerformance.deleteMany({
        where: { matchId: id, gameNumber },
      });
      await tx.match.update({ where: { id }, data: { statsFinalized: false } });
      await tx.adminAuditLog.create({
        data: {
          actorId: user.id,
          action: "SAVE_MATCH_PERFORMANCE",
          targetType: "Match",
          targetId: id,
          details: JSON.stringify({
            games: [gameNumber],
            entries: 0,
            affectedPlayerIds: previous.map((row) => row.playerId),
          }),
        },
      });
      return deleted;
    });
    return apiSuccess({
      message: `Deleted ${result.count} player entries for game ${gameNumber}.`,
    });
  } catch (error) {
    return fail(error);
  }
}
