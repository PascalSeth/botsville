import { NextRequest } from "next/server";
import { apiError, apiSuccess, requireActiveUser } from "@/lib/api-utils";
import { MATCH_STATS_ROLES } from "@/lib/match-performance";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireActiveUser();
    if (!user.role || !MATCH_STATS_ROLES.includes(user.role))
      return apiError("Match staff access required.", 403);
    const { id } = await context.params;
    const match = await prisma.match.findUnique({
      where: { id },
      select: { teamAId: true, teamBId: true },
    });
    if (!match) return apiError("Match not found.", 404);
    const players = await prisma.player.findMany({
      where: {
        deletedAt: null,
        teamId: {
          in: [match.teamAId, match.teamBId].filter((id): id is string => !!id),
        },
      },
      select: {
        id: true,
        ign: true,
        role: true,
        teamId: true,
        isSubstitute: true,
        team: { select: { name: true, tag: true } },
      },
      orderBy: [{ isSubstitute: "asc" }, { role: "asc" }, { ign: "asc" }],
    });
    return apiSuccess({ players }, 200, {
      "Cache-Control": "private, no-store",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to load rosters.";
    return apiError(
      message,
      message === "Unauthorized"
        ? 401
        : message.startsWith("Forbidden")
          ? 403
          : 500,
    );
  }
}
