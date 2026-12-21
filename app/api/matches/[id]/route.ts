import { NextRequest } from "next/server";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  requireActiveUser,
  apiError,
  apiSuccess,
} from "@/lib/api-utils";
import { MatchStatus, AdminRoleType } from "@/app/generated/prisma/enums";

import { recalculateTeamSeasonStandings } from "@/lib/standings-utils";
import { prisma } from "@/lib/prisma";

// GET - Get match details
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    const match = await prisma.match.findUnique({
      where: { id },
      include: {
        tournament: {
          select: {
            id: true,
            name: true,
            format: true,
          },
        },
        teamA: {
          select: {
            id: true,
            name: true,
            tag: true,
            logo: true,
          },
        },
        teamB: {
          select: {
            id: true,
            name: true,
            tag: true,
            logo: true,
          },
        },
        winner: {
          select: {
            id: true,
            name: true,
            tag: true,
          },
        },
        gameResults: {
          select: {
            id: true,
            gameNumber: true,
            winnerTeamId: true,
          },
        },
        screenshots: {
          orderBy: [{ gameNumber: "asc" }, { uploadedAt: "asc" }],
        },
        performances: {
          include: {
            player: {
              select: {
                id: true,
                ign: true,
                role: true,
              },
            },
          },
          orderBy: [{ gameNumber: "asc" }, { player: { role: "asc" } }],
        },
        drafts: {
          orderBy: [{ gameNumber: "asc" }, { order: "asc" }],
        },
        dispute: true,
        challengeRequest: {
          select: {
            id: true,
            status: true,
            challengerTeam: { select: { id: true, name: true } },
            challengedTeam: { select: { id: true, name: true } },
            scheduledAt: true,
          },
        },
      },
    });

    if (!match) {
      return apiError("Match not found", 404);
    }

    return apiSuccess(match);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to fetch match";
    console.error("Get match error:", error);
    return apiError(message, 500);
  }
}

// PUT - Update match (score, status, etc.)
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireActiveUser();
    const { id } = await context.params;
    const body = await request.json();
    const { status, scoreA, scoreB, elapsed, winnerId, forfeitedById, scheduledTime, flyerUrl, flyerType } = body;

    const match = await prisma.match.findUnique({
      where: { id },
      include: {
        teamA: {
          select: { captainId: true },
        },
        teamB: {
          select: { captainId: true },
        },
      },
    });

    if (!match) {
      return apiError("Match not found", 404);
    }

    // Check permissions
    const isReferee = user.role === AdminRoleType.REFEREE || user.role === AdminRoleType.COMMENTATOR || user.role === AdminRoleType.TOURNAMENT_ADMIN || user.role === AdminRoleType.SUPER_ADMIN;
    const isCaptain = match.teamA?.captainId === user.id || match.teamB?.captainId === user.id;

    if (!isReferee && !isCaptain) {
      return apiError("Only referees and team captains can update matches", 403);
    }

    const updateData: Prisma.MatchUpdateInput = {};

    if (status !== undefined) {
      if (!Object.values(MatchStatus).includes(status)) {
        return apiError("Invalid status");
      }
      updateData.status = status;
    }

    if (scoreA !== undefined) updateData.scoreA = parseInt(scoreA);
    if (scoreB !== undefined) updateData.scoreB = parseInt(scoreB);
    if (elapsed !== undefined) updateData.elapsed = elapsed;
    
    // Explicit Forfeit tracking
    if (forfeitedById !== undefined) {
      updateData.forfeitedById = forfeitedById;
    }

    let finalWinnerId = winnerId;
    // Auto-infer winner if forfeit is set
    if (status === MatchStatus.FORFEITED && !winnerId) {
      const fId = forfeitedById || match.forfeitedById;
      if (fId === match.teamAId) finalWinnerId = match.teamBId;
      else if (fId === match.teamBId) finalWinnerId = match.teamAId;
    }

    if (finalWinnerId !== undefined) {
      if (finalWinnerId !== match.teamAId && (match.teamBId && finalWinnerId !== match.teamBId)) {
        return apiError("Winner must be one of the competing teams");
      }
      if (finalWinnerId) {
        updateData.winner = { connect: { id: finalWinnerId } };
      } else {
        updateData.winner = { disconnect: true };
      }
    }

    if (scheduledTime !== undefined) {
      updateData.scheduledTime = new Date(scheduledTime);
    }

    if (flyerUrl !== undefined) {
      updateData.flyerUrl = flyerUrl;
    }

    if (flyerType !== undefined) {
      updateData.flyerType = flyerType;
    }

    if (Object.keys(updateData).length === 0) {
      return apiError("No fields to update");
    }

    const updated = await prisma.match.update({
      where: { id },
      data: updateData,
    });

    // If match completed or forfeited, update standings and notify both captains
    const completedStatuses: MatchStatus[] = [MatchStatus.COMPLETED, MatchStatus.FORFEITED];
    if (status && completedStatuses.includes(status as MatchStatus)) {
      // Fetch seasonId to recalculate standings
      const matchWithTournament = await prisma.match.findUnique({
        where: { id },
        select: { 
          tournament: { select: { seasonId: true } },
          teamAId: true,
          teamBId: true,
        },
      });

      if (matchWithTournament?.tournament?.seasonId) {
        const seasonId = matchWithTournament.tournament.seasonId;
        // Recalculate standings for both teams (Idempotent)
        if (matchWithTournament.teamAId) {
          await recalculateTeamSeasonStandings(matchWithTournament.teamAId, seasonId);
        }
        if (matchWithTournament.teamBId) {
          await recalculateTeamSeasonStandings(matchWithTournament.teamBId, seasonId);
        }
      }

      const [teamA, teamB] = await Promise.all([
        match.teamAId
          ? prisma.team.findUnique({
              where: { id: match.teamAId },
              select: { captainId: true },
            })
          : Promise.resolve(null),
        match.teamBId 
          ? prisma.team.findUnique({
              where: { id: match.teamBId },
              select: { captainId: true },
            })
          : Promise.resolve(null),
      ]);

      if (teamA?.captainId) {
        await prisma.notification.create({
          data: {
            userId: teamA.captainId,
            type: "MATCH_RESULT_SUBMITTED",
            title: "Match Result Submitted",
            message: `Match result has been submitted. You have 2 hours to dispute if needed.`,
            linkUrl: `/matches/${id}`,
          },
        });
      }

      if (teamB?.captainId) {
        await prisma.notification.create({
          data: {
            userId: teamB.captainId,
            type: "MATCH_RESULT_SUBMITTED",
            title: "Match Result Submitted",
            message: `Match result has been submitted. You have 2 hours to dispute if needed.`,
            linkUrl: `/matches/${id}`,
          },
        });
      }
    }

    return apiSuccess({
      message: "Match updated successfully",
      match: updated,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update match";
    if (message === "Unauthorized") return apiError("Unauthorized", 401);
    console.error("Update match error:", error);
    return apiError(message, 500);
  }
}


// DELETE - remove a match and related artifacts (performances, screenshots, drafts, dispute)
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireActiveUser();
    const { id } = await context.params;

    const match = await prisma.match.findUnique({ where: { id } });
    if (!match) return apiError("Match not found", 404);

    const isReferee = user.role === AdminRoleType.REFEREE || user.role === AdminRoleType.COMMENTATOR || user.role === AdminRoleType.TOURNAMENT_ADMIN || user.role === AdminRoleType.SUPER_ADMIN;
    if (!isReferee) return apiError('Only referees and admins can delete matches', 403);

    // Remove related child records first, clear any scheduledMatchId on challenges, then delete the match
    await prisma.$transaction([
      prisma.matchDraft.deleteMany({ where: { matchId: id } }),
      prisma.matchPerformance.deleteMany({ where: { matchId: id } }),
      prisma.matchScreenshot.deleteMany({ where: { matchId: id } }),
      prisma.matchDispute.deleteMany({ where: { matchId: id } }),
      prisma.matchChallenge.updateMany({ where: { scheduledMatchId: id }, data: { scheduledMatchId: null, status: 'SCHEDULED' } }),
      prisma.match.delete({ where: { id } }),
    ]);

    return apiSuccess({ message: 'Match deleted successfully' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete match';
    if (message === 'Unauthorized') return apiError('Unauthorized', 401);
    console.error('Delete match error:', error);
    return apiError(message, 500);
  }
}



