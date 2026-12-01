import { NextRequest } from "next/server";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  requireAdmin,
  apiError,
  apiSuccess,
  isValidHexColor,
} from "@/lib/api-utils";
import { TournamentStatus, TournamentFormat, AdminRoleType } from "@/app/generated/prisma/enums";

import { prisma } from "@/lib/prisma";
import { invalidatePattern } from '@/lib/redis';
import { updateTournamentScoring } from '@/lib/tournament-standings';

// GET - Get tournament details by ID or slug
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    // Try to find by ID first, then by name (slug)
    let tournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        season: {
          select: {
            id: true,
            name: true,
            status: true,
          },
        },
        pointsFormulas: {
          orderBy: { placement: "asc" },
        },
        stages: { orderBy: { order: 'asc' } },
        registrations: {
          where: {
            status: { in: ['APPROVED', 'PENDING'] },
          },
          include: {
            team: {
              select: {
                id: true,
                name: true,
                tag: true,
                logo: true,
              },
            },
          },
          orderBy: { seed: "asc" },
        },
        groups: {
          include: {
            teams: {
              include: {
                team: {
                  select: {
                    id: true,
                    name: true,
                    tag: true,
                    logo: true,
                  },
                },
              },
            },
          },
        },
        _count: {
          select: {
            registrations: true,
            matches: true,
            waitlist: true,
          },
        },
      },
    });

    // If not found by ID, try by name (for slug-based URLs)
    if (!tournament) {
      tournament = await prisma.tournament.findFirst({
        where: { name: id },
        include: {
          season: {
            select: {
              id: true,
              name: true,
              status: true,
            },
          },
          pointsFormulas: {
            orderBy: { placement: "asc" },
          },
          stages: { orderBy: { order: 'asc' } },
          registrations: {
            where: {
              status: "APPROVED",
            },
            include: {
              team: {
                select: {
                  id: true,
                  name: true,
                  tag: true,
                  logo: true,
                },
              },
            },
            orderBy: { seed: "asc" },
          },
          groups: {
            include: {
              teams: {
                include: {
                  team: {
                    select: {
                      id: true,
                      name: true,
                      tag: true,
                      logo: true,
                    },
                  },
                },
              },
            },
          },
          _count: {
            select: {
              registrations: true,
              matches: true,
              waitlist: true,
            },
          },
        },
      });
    }

    if (!tournament || tournament.deletedAt) {
      return apiError("Tournament not found", 404);
    }

    const filled = await prisma.tournamentRegistration.count({
      where: {
        tournamentId: tournament.id,
        status: { in: ['APPROVED', 'PENDING'] }
      }
    });

    return apiSuccess({
      ...tournament,
      filled
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to fetch tournament";
    console.error("Get tournament error:", error);
    return apiError(message, 500);
  }
}

// PUT - Update tournament
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(AdminRoleType.TOURNAMENT_ADMIN);
    const { id } = await context.params;
    const body = await request.json();

    const tournament = await prisma.tournament.findUnique({
      where: { id },
    });

    if (!tournament || tournament.deletedAt) {
      return apiError("Tournament not found", 404);
    }

    const updateData: Prisma.TournamentUpdateInput = {};
    
    if (body.name !== undefined) updateData.name = body.name;
    if (body.subtitle !== undefined) updateData.subtitle = body.subtitle;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.location !== undefined) updateData.location = body.location;
    if (body.isOnline !== undefined) updateData.isOnline = body.isOnline;
    if (body.date !== undefined) {
      const date = new Date(body.date);
      if (isNaN(date.getTime())) {
        return apiError("Invalid date format");
      }
      updateData.date = date;
    }
    if (body.registrationDeadline !== undefined) {
      const date = new Date(body.registrationDeadline);
      if (isNaN(date.getTime())) {
        return apiError("Invalid registrationDeadline format");
      }
      updateData.registrationDeadline = date;
    }
    if (body.slots !== undefined) updateData.slots = body.slots;
    if (body.status !== undefined) {
      if (!Object.values(TournamentStatus).includes(body.status)) {
        return apiError("Invalid status");
      }
      updateData.status = body.status;
    }
    if (body.format !== undefined) {
      if (!Object.values(TournamentFormat).includes(body.format)) {
        return apiError("Invalid format");
      }
      updateData.format = body.format;
    }
    if (body.color !== undefined) {
      if (body.color && !isValidHexColor(body.color)) {
        return apiError("Invalid color format");
      }
      updateData.color = body.color;
    }
    if (body.tags !== undefined) updateData.tags = body.tags;
    if (body.heroImage !== undefined) updateData.heroImage = body.heroImage;
    if (body.banner !== undefined) updateData.banner = body.banner;
    if (body.rules !== undefined) updateData.rules = body.rules;
    if (body.prizePool !== undefined) updateData.prizePool = body.prizePool;
    
    // Group settings are inputs; counts come from the approved team draw.
    if (body.drawMode !== undefined) {
      if (!['SEEDED', 'RANDOM'].includes(body.drawMode)) return apiError('Choose a seeded or random draw.');
      updateData.drawMode = body.drawMode;
    }
    if (body.roundRobinLegs !== undefined) {
      if (![1, 2].includes(body.roundRobinLegs)) return apiError('Choose a single or double round robin.');
      updateData.roundRobinLegs = body.roundRobinLegs;
    }
    if (body.numGroups !== undefined && body.numGroups !== null && (!Number.isInteger(body.numGroups) || body.numGroups < 1 || body.numGroups > 32)) return apiError('Choose between 1 and 32 groups.');
    if (body.defaultBestOf !== undefined && ![1, 3, 5, 7, 9].includes(body.defaultBestOf)) return apiError('Choose an odd best-of series from 1 to 9.');
    if (body.matchesPerDay !== undefined && (!Number.isInteger(body.matchesPerDay) || body.matchesPerDay < 1 || body.matchesPerDay > 48)) return apiError('Choose between 1 and 48 series per day.');
    if (body.playDaysPerWeek !== undefined && (!Array.isArray(body.playDaysPerWeek) || body.playDaysPerWeek.some((day: number) => !Number.isInteger(day) || day < 0 || day > 6))) return apiError('Provide valid play days.');
    if (body.pointSystem !== undefined && !['STANDARD', 'MLBB_WEIGHTED'].includes(body.pointSystem)) return apiError('Choose a valid scoring system.');
    const structureChanged = (body.format !== undefined && body.format !== tournament.format) || (body.numGroups !== undefined && body.numGroups !== tournament.numGroups) || (body.roundRobinLegs !== undefined && body.roundRobinLegs !== tournament.roundRobinLegs);
    if (structureChanged && await prisma.match.count({ where: { tournamentId: id } })) return apiError('Fixtures are already published. Group structure cannot change after publication.');
    if (body.numGroups !== undefined) updateData.numGroups = body.numGroups;
    // Actual group size, matches per team and the playoff threshold are set on publication.

    if (body.playDaysPerWeek !== undefined) updateData.playDaysPerWeek = body.playDaysPerWeek;
    if (body.matchesPerDay !== undefined) updateData.matchesPerDay = body.matchesPerDay;
    if (body.pointSystem !== undefined) updateData.pointSystem = body.pointSystem;
    if (body.tiebreakerSequence !== undefined) updateData.tiebreakerSequence = body.tiebreakerSequence;
    if (body.defaultBestOf !== undefined) updateData.defaultBestOf = body.defaultBestOf;


    if (Object.keys(updateData).length === 0) {
      return apiError("No fields to update");
    }

    // Re-read under the transaction: repeated saves must not apply points twice.
    const save = () => prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM tournaments WHERE id = ${id} FOR UPDATE`;
      const current = await tx.tournament.findUniqueOrThrow({ where: { id } });
      if (current.deletedAt) throw new Error('Tournament not found');
      const changesStructure = (body.format !== undefined && body.format !== current.format)
        || (body.numGroups !== undefined && body.numGroups !== current.numGroups)
        || (body.roundRobinLegs !== undefined && body.roundRobinLegs !== current.roundRobinLegs);
      if (changesStructure && await tx.match.count({ where: { tournamentId: id } })) throw new Error('Fixtures are already published. Group structure cannot change after publication.');
      const updated = await tx.tournament.update({ where: { id }, data: updateData });
      const scoringChanged = current.pointSystem !== updated.pointSystem;
      const recalculation = scoringChanged
        ? await updateTournamentScoring(tx, id, updated.pointSystem, updated.seasonId)
        : null;
      await tx.adminAuditLog.create({ data: {
        actorId: admin.id, action: 'UPDATE_TOURNAMENT', targetType: 'Tournament', targetId: id,
        details: JSON.stringify({ ...updateData, standingsRecalculated: scoringChanged }),
      } });
      return { updated, scoringChanged, recalculation };
    }, { isolationLevel: 'Serializable', timeout: 30000 });
    let result;
    for (let attempt = 0; ; attempt++) {
      try { result = await save(); break; }
      catch (error) {
        if (attempt < 2 && error && typeof error === 'object' && 'code' in error && error.code === 'P2034') continue;
        throw error;
      }
    }
    await Promise.all([invalidatePattern('tournaments:*'), ...(result.scoringChanged ? [invalidatePattern('leaderboard:teams:*')] : [])]);

    return apiSuccess({
      message: result.scoringChanged ? "Settings saved and standings recalculated successfully" : "Tournament settings saved",
      tournament: result.updated,
      standingsRecalculated: result.scoringChanged,
      recalculation: result.recalculation,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update tournament";
    if (message === "Unauthorized") return apiError("Unauthorized", 401);
    if (message.includes("Forbidden")) return apiError(message, 403);
    console.error("Update tournament error:", error);
    return apiError(message, 500);
  }
}



