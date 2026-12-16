import { NextRequest } from "next/server";
import {
  requireActiveUser,
  apiError,
  apiSuccess,
  isValidTeamTag,
  isValidHexColor,
  isValidRegion,
  generateUniqueTeamCode,
} from "@/lib/api-utils";
import { TeamStatus, MainRole, GameRole } from "@/app/generated/prisma/enums";
import { cacheResult, invalidatePattern } from "@/lib/redis";

import { prisma } from "@/lib/prisma";
import { ensureTeamRosterBalance } from "@/lib/team-roster";
import { TEAM_LEADERSHIP_INCLUDE, teamLeadershipWhere } from "@/lib/team-permissions";

export const dynamic = "force-dynamic";
export const revalidate = 0;


const ROLE_TO_GAME_ROLE: Record<MainRole, GameRole> = {
  EXP: GameRole.EXP,
  JUNGLE: GameRole.JUNGLE,
  MID: GameRole.MID,
  GOLD: GameRole.GOLD,
  ROAM: GameRole.ROAM,
};

// GET - List all teams
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const region = searchParams.get("region");
    const search = (searchParams.get('search') || '').trim().slice(0, 100);
    const limit = parseInt(searchParams.get("limit") || "50");
    const skip = parseInt(searchParams.get("skip") || "0");

    // Cache key based on query parameters
    const cacheKey = `teams:${status || "all"}:${region || "all"}:${limit}:${skip}:${encodeURIComponent(search)}`;

    const result = await cacheResult(
      cacheKey,
      async () => {
        const where: any = {
          deletedAt: null,
        };
        if (status && Object.values(TeamStatus).includes(status as TeamStatus)) {
          where.status = status as TeamStatus;
        }

        if (region) {
          where.region = region;
        }
        if (search) where.OR = [{ name: { contains: search, mode: 'insensitive' } }, { tag: { contains: search, mode: 'insensitive' } }];

        const [teams, total] = await Promise.all([
      prisma.team.findMany({
        where,
        include: {
          ...TEAM_LEADERSHIP_INCLUDE,
          players: {
            where: { deletedAt: null },
            select: {
              id: true,
              ign: true,
              role: true,
              secondaryRole: true,
              signatureHero: true,
              photo: true,
              isSubstitute: true,
              realName: true,
              user: {
                select: {
                  id: true,
                  ign: true,
                  photo: true,
                },
              },
            },
          },
          standings: {
            select: {
              rank: true,
              points: true,
              wins: true,
              losses: true,
              tier: true,
              season: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                },
              },
            },
            orderBy: { season: { startDate: "desc" } },
            take: 1,
          },
          _count: {
            select: {
              players: true,
            },
          },
        },
        orderBy: { registeredAt: "desc" },
        take: limit,
        skip,
      }),
      prisma.team.count({ where }),
    ]);

        // Transform teams to include computed stats
        const teamsWithStats = teams.map(team => {
          const standing = team.standings[0];
          return {
            ...team,
            rank: standing?.rank ?? 0,
            points: standing?.points ?? 0,
            wins: standing?.wins ?? 0,
            losses: standing?.losses ?? 0,
            tier: standing?.tier ?? 'C',
            standings: undefined, // Remove raw standings from response
          };
        });

        return {
          teams: teamsWithStats,
          pagination: {
            total,
            limit,
            skip,
          },
        };
      },
      { ttl: 10 }
    );

    return apiSuccess(result, 200, {
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    });

  } catch (error: unknown) {
    console.error("Get teams error:", error);
    return apiError(error instanceof Error ? error.message : "Failed to fetch teams", 500);
  }
}

// POST - Create new team
export async function POST(request: NextRequest) {
  try {
    const user = await requireActiveUser();
    const body = await request.json();
    const {
      name,
      tag,
      region,
      color,
      logo,
      banner,
      isRecruiting,
      captainPhoto,
      captainRole,
      viceCaptainId,
      coachId,
      assistantCoachId,
    } = body;
    const trimmedName = typeof name === "string" ? name.trim() : "";
    const trimmedTag = typeof tag === "string" ? tag.trim().toUpperCase() : "";

    // Validation
    if (!trimmedName || !trimmedTag || !region) {
      return apiError("Name, tag, and region are required");
    }

    if (trimmedName.length < 3 || trimmedName.length > 50) {
      return apiError("Team name must be 3-50 characters");
    }

    if (!isValidTeamTag(trimmedTag)) {
      return apiError("Team tag must be 3-5 uppercase alphanumeric characters");
    }

    if (!isValidRegion(region)) {
      return apiError("Invalid region");
    }

    if (color && !isValidHexColor(color)) {
      return apiError("Invalid color format (must be hex, e.g., #FF0000)");
    }

    if (isRecruiting !== undefined && typeof isRecruiting !== "boolean") {
      return apiError("isRecruiting must be a boolean");
    }

    // Check if user already belongs to a team via captaincy or staff role
    const existingTeam = await prisma.team.findFirst({
      where: {
        ...teamLeadershipWhere(user.id),
        deletedAt: null,
      },
    });

    if (existingTeam) {
      return apiError("You already belong to a team");
    }

    // Check if user is already a player on another team
    const existingPlayer = await prisma.player.findFirst({
      where: {
        userId: user.id,
        deletedAt: null,
      },
      include: {
        team: {
          select: {
            id: true,
            name: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    });

    if (existingPlayer) {
      if (existingPlayer.team?.deletedAt) {
        // Old team was disbanded — auto-delete orphaned player record so captain is free
        await prisma.player.delete({ where: { id: existingPlayer.id } });
      } else {
        return apiError(`You are already a player on ${existingPlayer.team?.name || 'another team'}`);
      }
    }

    // Check if team name or tag already exists among active teams
    const nameExists = await prisma.team.findFirst({
      where: {
        name: { equals: trimmedName, mode: "insensitive" },
        deletedAt: null,
      },
    });

    if (nameExists) {
      return apiError("Team name already taken");
    }

    const tagExists = await prisma.team.findFirst({
      where: {
        tag: { equals: trimmedTag, mode: "insensitive" },
        deletedAt: null,
      },
    });

    if (tagExists) {
      return apiError("Team tag already taken");
    }

    // Auto-free any stale soft-deleted teams still holding this name or tag
    // so PostgreSQL table-level unique constraints don't fail
    const staleTeams = await prisma.team.findMany({
      where: {
        deletedAt: { not: null },
        OR: [
          { name: { equals: trimmedName, mode: "insensitive" } },
          { tag: { equals: trimmedTag, mode: "insensitive" } },
        ],
      },
    });

    for (const stale of staleTeams) {
      const disbandedSuffix = Date.now().toString(36);
      const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
      await prisma.team.update({
        where: { id: stale.id },
        data: {
          name: `${stale.name.replace(/\[disbanded-.*?\]/, "").trim()} [disbanded-${disbandedSuffix}]`,
          tag: `D${randomSuffix}`,
          teamCode: null,
          status: TeamStatus.INACTIVE,
        },
      });
    }

    const teamCode = await generateUniqueTeamCode();

    // Fetch captain's mainRole to create their player record
    const captainRecord = await prisma.user.findUnique({
      where: { id: user.id },
      select: { mainRole: true, ign: true, photo: true },
    });

    let captainGameRole: GameRole = GameRole.MID;
    if (captainRole && Object.values(GameRole).includes(captainRole as GameRole)) {
      captainGameRole = captainRole as GameRole;
    } else if (captainRecord?.mainRole && ROLE_TO_GAME_ROLE[captainRecord.mainRole]) {
      captainGameRole = ROLE_TO_GAME_ROLE[captainRecord.mainRole];
    }

    const finalCaptainPhoto = (typeof captainPhoto === "string" && captainPhoto.trim()) ? captainPhoto.trim() : (captainRecord?.photo || null);

    // Validate optional leadership & coaching staff assignments
    const resolvedViceCaptainId = typeof viceCaptainId === "string" && viceCaptainId.trim() ? viceCaptainId.trim() : null;
    const resolvedCoachId = typeof coachId === "string" && coachId.trim() ? coachId.trim() : null;
    const resolvedAssistantCoachId = typeof assistantCoachId === "string" && assistantCoachId.trim() ? assistantCoachId.trim() : null;

    const submittedRosterUserIds = new Set<string>([user.id]);
    if (Array.isArray(body.players)) {
      for (const p of body.players) {
        if (p?.userId && typeof p.userId === "string") {
          submittedRosterUserIds.add(p.userId);
        }
      }
    }

    if (resolvedViceCaptainId) {
      if (resolvedViceCaptainId === user.id) {
        return apiError("The team captain cannot also be assigned as vice captain.");
      }
      if (!submittedRosterUserIds.has(resolvedViceCaptainId)) {
        return apiError("Vice captain must be one of the registered players on your roster.");
      }
    }

    if (resolvedCoachId && resolvedAssistantCoachId && resolvedCoachId === resolvedAssistantCoachId) {
      return apiError("Head coach and assistant coach must be two different accounts.");
    }

    for (const [label, staffUserId] of [
      ["Coach", resolvedCoachId],
      ["Assistant coach", resolvedAssistantCoachId],
    ] as const) {
      if (!staffUserId) continue;
      const staffUser = await prisma.user.findUnique({
        where: { id: staffUserId, deletedAt: null },
        select: { id: true, ign: true },
      });
      if (!staffUser) {
        return apiError(`${label} account not found.`);
      }
      // Block if already on another active team (unless they are on this new roster)
      if (!submittedRosterUserIds.has(staffUserId)) {
        const [otherLeadership, otherPlayer] = await Promise.all([
          prisma.team.findFirst({
            where: { ...teamLeadershipWhere(staffUserId), deletedAt: null },
            select: { name: true },
          }),
          prisma.player.findFirst({
            where: { userId: staffUserId, deletedAt: null, team: { deletedAt: null } },
            include: { team: { select: { name: true } } },
          }),
        ]);
        if (otherLeadership) {
          return apiError(`${staffUser.ign} is already part of ${otherLeadership.name}.`);
        }
        if (otherPlayer) {
          return apiError(`${staffUser.ign} is already an active player on ${otherPlayer.team.name}.`);
        }
      }
    }

    // Create team + captain player record atomically
    const team = await prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          name: trimmedName,
          tag: trimmedTag,
          teamCode,
          region,
          color: color || null,
          logo: logo || null,
          banner: banner || null,
          captainId: user.id,
          viceCaptainId: resolvedViceCaptainId,
          coachId: resolvedCoachId,
          assistantCoachId: resolvedAssistantCoachId,
          status: TeamStatus.ACTIVE,
          isRecruiting: isRecruiting === undefined ? true : Boolean(isRecruiting),
        },
        include: {
          ...TEAM_LEADERSHIP_INCLUDE,
        },
      });

      // Update captain user photo if newly provided
      if (finalCaptainPhoto && finalCaptainPhoto !== captainRecord?.photo) {
        await tx.user.update({
          where: { id: user.id },
          data: { photo: finalCaptainPhoto },
        });
      }

      // Auto-create or restore a player record for the captain
      const existingPlayerRecord = await tx.player.findFirst({
        where: { userId: user.id },
      });

      if (existingPlayerRecord) {
        await tx.player.update({
          where: { id: existingPlayerRecord.id },
          data: {
            teamId: created.id,
            ign: captainRecord?.ign || user.name || "Captain",
            role: captainGameRole,
            photo: finalCaptainPhoto,
            isSubstitute: false,
            deletedAt: null, // restore it!
          },
        });
      } else {
        await tx.player.create({
          data: {
            teamId: created.id,
            userId: user.id,
            ign: captainRecord?.ign || user.name || "Captain",
            role: captainGameRole,
            photo: finalCaptainPhoto,
            isSubstitute: false,
          },
        });
      }

      // If full roster was supplied, atomically create or restore all players in the same transaction
      if (Array.isArray(body.players) && body.players.length > 0) {
        for (const p of body.players) {
          if (!p.userId || !p.ign) continue;
          if (p.userId === user.id) continue; // Captain already processed above

          const pUser = await tx.user.findUnique({
            where: { id: p.userId, deletedAt: null },
            select: { id: true, ign: true },
          });
          if (!pUser) {
            throw new Error(`Player account "${p.ign}" not found.`);
          }

          let pRole: GameRole = GameRole.EXP;
          if (p.role && Object.values(GameRole).includes(p.role as GameRole)) {
            pRole = p.role as GameRole;
          }

          const existingPRecord = await tx.player.findFirst({
            where: {
              OR: [
                { userId: p.userId },
                { ign: { equals: p.ign, mode: "insensitive" } },
              ],
            },
            include: { team: { select: { id: true, name: true, deletedAt: true } } },
          });

          if (existingPRecord) {
            if (existingPRecord.team?.deletedAt) {
              // Old team was disbanded — restore player onto new team
              await tx.player.update({
                where: { id: existingPRecord.id },
                data: {
                  teamId: created.id,
                  userId: p.userId,
                  ign: p.ign,
                  role: pRole,
                  photo: (typeof p.photo === "string" && p.photo.trim()) ? p.photo.trim() : null,
                  isSubstitute: Boolean(p.isSubstitute),
                  deletedAt: null,
                },
              });
            } else if (!existingPRecord.deletedAt && existingPRecord.teamId !== created.id) {
              throw new Error(`Player "${pUser.ign}" is already an active member of ${existingPRecord.team?.name || 'another team'}.`);
            } else {
              await tx.player.update({
                where: { id: existingPRecord.id },
                data: {
                  teamId: created.id,
                  userId: p.userId,
                  ign: p.ign,
                  role: pRole,
                  photo: (typeof p.photo === "string" && p.photo.trim()) ? p.photo.trim() : null,
                  isSubstitute: Boolean(p.isSubstitute),
                  deletedAt: null,
                },
              });
            }
          } else {
            await tx.player.create({
              data: {
                teamId: created.id,
                userId: p.userId,
                ign: p.ign,
                role: pRole,
                photo: (typeof p.photo === "string" && p.photo.trim()) ? p.photo.trim() : null,
                isSubstitute: Boolean(p.isSubstitute),
              },
            });
          }
        }
      }

      return created;
    });

    await ensureTeamRosterBalance(team.id);

    // Invalidate cached team and leaderboard listings
    await invalidatePattern("teams:*");
    await invalidatePattern("leaderboard:*");

    return apiSuccess(
      {
        message: "Team created successfully",
        team,
      },
      201
    );

  } catch (error: unknown) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return apiError("Unauthorized", 401);
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      const target = (error as any).meta?.target;
      if (Array.isArray(target) && target.includes("tag")) {
        return apiError("Team tag is already taken. Please choose another tag.", 409);
      }
      if (Array.isArray(target) && target.includes("name")) {
        return apiError("Team name is already taken. Please choose another name.", 409);
      }
      return apiError("A team with this name or tag already exists.", 409);
    }
    console.error("Create team error:", error);
    return apiError(error instanceof Error ? error.message : "Failed to create team", 500);
  }
}



