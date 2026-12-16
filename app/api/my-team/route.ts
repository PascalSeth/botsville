import { requireActiveUser, apiError, apiSuccess, generateUniqueTeamCode } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import {
  TEAM_LEADERSHIP_INCLUDE,
  canManageTeamOperations,
  isTeamAssistantCoach,
  isTeamCaptain,
  isTeamCoach,
  isTeamViceCaptain,
  teamLeadershipWhere,
} from "@/lib/team-permissions";

const MY_TEAM_INCLUDE = {
  ...TEAM_LEADERSHIP_INCLUDE,
  players: {
    where: { deletedAt: null },
    select: {
      id: true,
      ign: true,
      role: true,
      photo: true,
      isSubstitute: true,
      user: {
        select: {
          id: true,
          ign: true,
          photo: true,
        },
      },
    },
    orderBy: [
      { isSubstitute: "asc" as const },
      { role: "asc" as const },
    ],
  },
};

function enrichMyTeamResponse<T extends {
  id: string;
  teamCode: string | null;
  captainId: string | null;
  viceCaptainId: string | null;
  coachId: string | null;
  assistantCoachId: string | null;
}>(team: T, teamCode: string, userId: string) {
  return {
    ...team,
    teamCode,
    isCaptain: isTeamCaptain(team, userId),
    isViceCaptain: isTeamViceCaptain(team, userId),
    isCoach: isTeamCoach(team, userId),
    isAssistantCoach: isTeamAssistantCoach(team, userId),
    canManage: canManageTeamOperations(team, userId),
  };
}

// GET - Get current user's team with full details (captain, vice captain, coach, asst. coach, or player)
export async function GET() {
  try {
    const user = await requireActiveUser();

    // 1. Check if user holds a leadership or coaching role on an active team
    const leadershipTeam = await prisma.team.findFirst({
      where: {
        ...teamLeadershipWhere(user.id),
        deletedAt: null,
      },
      include: MY_TEAM_INCLUDE,
    });

    if (leadershipTeam) {
      let teamCode = leadershipTeam.teamCode;
      if (!teamCode) {
        teamCode = await generateUniqueTeamCode();
        await prisma.team.update({
          where: { id: leadershipTeam.id },
          data: { teamCode },
        });
      }
      return apiSuccess(enrichMyTeamResponse(leadershipTeam, teamCode, user.id));
    }

    // 2. Check if user is a player on a team
    const playerRecord = await prisma.player.findFirst({
      where: {
        userId: user.id,
        deletedAt: null,
      },
      include: {
        team: {
          include: MY_TEAM_INCLUDE,
        },
      },
    });

    if (playerRecord?.team) {
      // Auto-cleanup: if the team has been disbanded (soft-deleted), free the player silently
      if (playerRecord.team.deletedAt) {
        await prisma.player.delete({ where: { id: playerRecord.id } });
        return apiSuccess(null);
      }
      let teamCode = playerRecord.team.teamCode;
      if (!teamCode) {
        teamCode = await generateUniqueTeamCode();
        await prisma.team.update({
          where: { id: playerRecord.team.id },
          data: { teamCode },
        });
      }
      return apiSuccess(enrichMyTeamResponse(playerRecord.team, teamCode, user.id));
    }

    // No team found
    return apiSuccess(null);
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return apiError("Unauthorized", 401);
    }
    console.error("Get my team error:", error);
    return apiError(
      error instanceof Error ? error.message : "Failed to fetch team",
      500
    );
  }
}
