import { NextRequest } from "next/server";
import {
  requireActiveUser,
  apiError,
  apiSuccess,
  isValidTeamTag,
  isValidHexColor,
  isValidRegion,
} from "@/lib/api-utils";

import { prisma } from "@/lib/prisma";
import { teamTransaction } from '@/lib/team-transaction';
import { isTeamApplication } from '@/lib/team-invites';
import { TeamActionError } from '@/lib/team-lineup';
import {
  TEAM_LEADERSHIP_INCLUDE,
  canManageTeamLeadership,
  canManageTeamOperations,
  isTeamAssistantCoach,
  isTeamCoach,
  teamLeadershipWhere,
} from '@/lib/team-permissions';
import { invalidatePattern } from '@/lib/redis';

export const dynamic = "force-dynamic";
export const revalidate = 0;


// GET - Get team by ID, Tag, Invite Link Code, or Invite ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const teamInclude = {
      ...TEAM_LEADERSHIP_INCLUDE,
      players: {
        where: { deletedAt: null },
        include: {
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
          { createdAt: "asc" as const },
        ],
      },
      standings: {
        orderBy: { season: { startDate: "desc" as const } },
        take: 1,
        select: {
          rank: true,
          wins: true,
          losses: true,
          forfeits: true,
          points: true,
          streak: true,
          tier: true,
          season: {
            select: {
              id: true,
              name: true,
              status: true,
            },
          },
        },
      },
      nameHistory: {
        orderBy: { changedAt: "desc" as const },
        take: 5,
        select: {
          oldName: true,
          oldTag: true,
          changedAt: true,
        },
      },
      registrations: {
        select: {
          id: true,
          tournament: {
            select: {
              id: true,
              name: true,
              status: true,
            },
          },
        },
        take: 5,
        orderBy: { registeredAt: "desc" as const },
      },
      _count: {
        select: {
          players: true,
          registrations: true,
          matchesAsA: true,
          matchesAsB: true,
        },
      },
    };

    // 1. Try finding team directly by UUID/ID
    let team = await prisma.team.findUnique({
      where: { id },
      include: teamInclude,
    });

    // 2. If not found, try finding team by Tag
    if (!team) {
      team = await prisma.team.findFirst({
        where: { tag: { equals: id, mode: "insensitive" }, deletedAt: null },
        include: teamInclude,
      });
    }

    // 3. If not found, try finding by Invite Link Code (TeamInviteLink)
    if (!team) {
      const inviteLink = await prisma.teamInviteLink.findUnique({
        where: { code: id.toUpperCase() },
        select: { teamId: true },
      });
      if (inviteLink?.teamId) {
        team = await prisma.team.findUnique({
          where: { id: inviteLink.teamId },
          include: teamInclude,
        });
      }
    }

    // 4. If not found, try finding by direct TeamInvite ID
    if (!team) {
      const directInvite = await prisma.teamInvite.findUnique({
        where: { id },
        select: { teamId: true },
      });
      if (directInvite?.teamId) {
        team = await prisma.team.findUnique({
          where: { id: directInvite.teamId },
          include: teamInclude,
        });
      }
    }

    if (!team || team.deletedAt) {
      return apiError("Team not found", 404);
    }

    return apiSuccess(team);
  } catch (error: unknown) {
    if (error instanceof TeamActionError) return apiError(error.message, error.status);
    console.error("Get team error:", error);
    const message = error instanceof Error ? error.message : "Failed to fetch team";
    return apiError(message, 500);
  }
}

// PUT - Update team
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireActiveUser();
    const { id } = await params;
    const body = await request.json();
    const {
      name,
      tag,
      region,
      color,
      logo,
      banner,
      isRecruiting,
      captainId,
      viceCaptainId,
      coachId,
      assistantCoachId,
      leaveStaff,
    } = body;

    // Allow Coach or Assistant Coach to voluntarily step down from their staff role
    if (leaveStaff === true) {
      const updated = await teamTransaction(async tx => {
        const current = await tx.team.findUnique({ where: { id } });
        if (!current || current.deletedAt) throw new TeamActionError('Team not found', 404);
        const data: Record<string, unknown> = {};
        if (isTeamCoach(current, user.id)) data.coachId = null;
        if (isTeamAssistantCoach(current, user.id)) data.assistantCoachId = null;
        if (!Object.keys(data).length) {
          throw new TeamActionError('You do not hold a coaching staff role on this team.', 400);
        }
        return tx.team.update({
          where: { id },
          data,
          include: TEAM_LEADERSHIP_INCLUDE,
        });
      });
      await invalidatePattern('teams:*');
      return apiSuccess({ message: 'You have stepped down from coaching staff.', team: updated });
    }

    if (captainId !== undefined) {
      if (Object.keys(body).some(key => key !== 'captainId')) return apiError('Transfer captaincy separately from team settings.');
      const updated = await teamTransaction(async tx => {
        const current = await tx.team.findUnique({ where: { id }, include: { players: { where: { deletedAt: null } } } });
        if (!current || current.deletedAt) throw new TeamActionError('Team not found', 404);
        if (!canManageTeamLeadership(current, user.id, user.role)) throw new TeamActionError('Only the current captain can transfer captaincy', 403);
        const successor = current.players.find(p => p.userId === captainId || p.id === captainId);
        if (!successor?.userId) throw new TeamActionError('Choose an active teammate with a registered account.');
        if (successor.userId === current.captainId) throw new TeamActionError('This player is already the captain.');
        const otherTeam = await tx.team.findFirst({ where: { captainId: successor.userId, deletedAt: null, id: { not: id } } });
        if (otherTeam) throw new TeamActionError('This player already captains another team.');
        const pending = await tx.teamInvite.findMany({ where: { teamId: id, status: 'PENDING' }, include: { fromUser: { select: { ign: true } } } });
        const applications = pending.filter(invite => isTeamApplication({ ...invite, team: current }));
        await tx.teamInvite.updateMany({ where: { id: { in: applications.map(invite => invite.id) } }, data: { toUserId: successor.userId } });
        const nextViceCaptainId = current.viceCaptainId === successor.userId ? null : current.viceCaptainId;
        return tx.team.update({
          where: { id },
          data: { captainId: successor.userId, viceCaptainId: nextViceCaptainId },
          include: TEAM_LEADERSHIP_INCLUDE,
        });
      });
      await invalidatePattern('teams:*');
      return apiSuccess({ message: 'Captaincy transferred successfully', team: updated });
    }

    // Get team and verify permissions
    const team = await prisma.team.findUnique({
      where: { id },
      include: {
        players: {
          where: { deletedAt: null },
          select: { id: true, userId: true, ign: true },
        },
      },
    });

    if (!team || team.deletedAt) {
      return apiError("Team not found", 404);
    }

    const bodyKeys = Object.keys(body).filter(k => body[k] !== undefined);
    const onlyTogglingRecruiting = bodyKeys.length === 1 && bodyKeys[0] === 'isRecruiting';
    if (onlyTogglingRecruiting) {
      if (!canManageTeamOperations(team, user.id, user.role)) {
        return apiError("Only the captain, vice captain, or coach can update recruitment status", 403);
      }
    } else if (!canManageTeamLeadership(team, user.id, user.role)) {
      return apiError("Only the team captain can update team settings or leadership roles", 403);
    }

    const updateData: Record<string, unknown> = {};
    const nameHistory: { oldName?: string; oldTag?: string } = {};

    if (name !== undefined) {
      const trimmedName = typeof name === "string" ? name.trim() : "";
      if (trimmedName && trimmedName !== team.name) {
        if (trimmedName.length < 3 || trimmedName.length > 50) {
          return apiError("Team name must be 3-50 characters");
        }
        // Check if name is unique among active teams
        const nameExists = await prisma.team.findFirst({
          where: {
            name: { equals: trimmedName, mode: "insensitive" },
            id: { not: team.id },
            deletedAt: null,
          },
        });
        if (nameExists) {
          return apiError("Team name already taken");
        }
        const staleNameTeams = await prisma.team.findMany({
          where: {
            deletedAt: { not: null },
            name: { equals: trimmedName, mode: "insensitive" },
          },
        });
        for (const stale of staleNameTeams) {
          const disbandedSuffix = Date.now().toString(36);
          const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
          await prisma.team.update({
            where: { id: stale.id },
            data: {
              name: `${stale.name.replace(/\[disbanded-.*?\]/, "").trim()} [disbanded-${disbandedSuffix}]`,
              tag: `D${randomSuffix}`,
              teamCode: null,
            },
          });
        }
        nameHistory.oldName = team.name;
        updateData.name = trimmedName;
      }
    }

    if (tag !== undefined) {
      const tagUpper = typeof tag === "string" ? tag.trim().toUpperCase() : "";
      if (tagUpper && tagUpper !== team.tag) {
        if (!isValidTeamTag(tagUpper)) {
          return apiError("Team tag must be 3-5 uppercase alphanumeric characters");
        }
        // Check if tag is unique among active teams
        const tagExists = await prisma.team.findFirst({
          where: {
            tag: { equals: tagUpper, mode: "insensitive" },
            id: { not: team.id },
            deletedAt: null,
          },
        });
        if (tagExists) {
          return apiError("Team tag already taken");
        }
        const staleTagTeams = await prisma.team.findMany({
          where: {
            deletedAt: { not: null },
            tag: { equals: tagUpper, mode: "insensitive" },
          },
        });
        for (const stale of staleTagTeams) {
          const disbandedSuffix = Date.now().toString(36);
          const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
          await prisma.team.update({
            where: { id: stale.id },
            data: {
              name: `${stale.name.replace(/\[disbanded-.*?\]/, "").trim()} [disbanded-${disbandedSuffix}]`,
              tag: `D${randomSuffix}`,
              teamCode: null,
            },
          });
        }
        nameHistory.oldTag = team.tag;
        updateData.tag = tagUpper;
      }
    }

    if (region !== undefined) {
      if (!isValidRegion(region)) {
        return apiError("Invalid region");
      }
      updateData.region = region;
    }

    if (color !== undefined) {
      if (color && !isValidHexColor(color)) {
        return apiError("Invalid color format");
      }
      updateData.color = color || null;
    }

    if (logo !== undefined) updateData.logo = logo || null;
    if (banner !== undefined) updateData.banner = banner || null;
    if (isRecruiting !== undefined) {
      if (typeof isRecruiting !== "boolean") {
        return apiError("isRecruiting must be a boolean");
      }
      updateData.isRecruiting = isRecruiting;
    }

    // Optional leadership & coaching staff updates
    const newlyAssignedNotifications: Array<{ userId: string; title: string; message: string }> = [];

    if (viceCaptainId !== undefined) {
      const normalizedVc = typeof viceCaptainId === "string" && viceCaptainId.trim() ? viceCaptainId.trim() : null;
      if (!normalizedVc) {
        updateData.viceCaptainId = null;
      } else {
        const member = team.players.find(p => p.userId === normalizedVc || p.id === normalizedVc);
        if (!member?.userId) {
          return apiError("Vice captain must be an active teammate with a registered Botsville account.");
        }
        if (member.userId === team.captainId) {
          return apiError("The team captain cannot also be assigned as vice captain.");
        }
        updateData.viceCaptainId = member.userId;
        if (member.userId !== team.viceCaptainId) {
          newlyAssignedNotifications.push({
            userId: member.userId,
            title: `Appointed Vice Captain of ${team.name}`,
            message: `You have been appointed Vice Captain of ${team.name} [${team.tag}]. You can now manage lineup, recruitment, and match challenges.`,
          });
        }
      }
    }

    const nextCoachId =
      coachId !== undefined
        ? (typeof coachId === "string" && coachId.trim() ? coachId.trim() : null)
        : team.coachId;
    const nextAssistantCoachId =
      assistantCoachId !== undefined
        ? (typeof assistantCoachId === "string" && assistantCoachId.trim() ? assistantCoachId.trim() : null)
        : team.assistantCoachId;

    if (nextCoachId && nextAssistantCoachId && nextCoachId === nextAssistantCoachId) {
      return apiError("Head coach and assistant coach must be two different accounts.");
    }

    for (const [field, label, rawValue, prevValue] of [
      ["coachId", "Head Coach", coachId, team.coachId],
      ["assistantCoachId", "Assistant Coach", assistantCoachId, team.assistantCoachId],
    ] as const) {
      if (rawValue === undefined) continue;
      const normalized = typeof rawValue === "string" && rawValue.trim() ? rawValue.trim() : null;
      if (!normalized) {
        updateData[field] = null;
        continue;
      }
      const staffUser = await prisma.user.findUnique({
        where: { id: normalized, deletedAt: null },
        select: { id: true, ign: true },
      });
      if (!staffUser) {
        return apiError(`${label} account not found.`);
      }
      const isAlreadyOnThisTeam =
        team.captainId === staffUser.id ||
        team.players.some(p => p.userId === staffUser.id);
      if (!isAlreadyOnThisTeam) {
        const [otherLeadership, otherPlayer] = await Promise.all([
          prisma.team.findFirst({
            where: { ...teamLeadershipWhere(staffUser.id), deletedAt: null, id: { not: team.id } },
            select: { name: true },
          }),
          prisma.player.findFirst({
            where: { userId: staffUser.id, deletedAt: null, team: { deletedAt: null, id: { not: team.id } } },
            include: { team: { select: { name: true } } },
          }),
        ]);
        if (otherLeadership) {
          return apiError(`${staffUser.ign} is already assigned to ${otherLeadership.name}.`);
        }
        if (otherPlayer) {
          return apiError(`${staffUser.ign} is already an active player on ${otherPlayer.team.name}.`);
        }
      }
      updateData[field] = staffUser.id;
      if (staffUser.id !== prevValue && staffUser.id !== user.id) {
        newlyAssignedNotifications.push({
          userId: staffUser.id,
          title: `Appointed ${label} of ${team.name}`,
          message:
            field === "coachId"
              ? `You have been appointed Head Coach of ${team.name} [${team.tag}]. Visit My Team to manage lineup, recruitment, and challenges.`
              : `You have been appointed Assistant Coach of ${team.name} [${team.tag}]. Visit My Team to view your squad hub.`,
        });
      }
    }

    if (Object.keys(updateData).length === 0) {
      return apiError("No fields to update");
    }

    // Save name/tag history if changed
    if (nameHistory.oldName || nameHistory.oldTag) {
      await prisma.teamNameHistory.create({
        data: {
          teamId: id,
          oldName: nameHistory.oldName || team.name,
          oldTag: nameHistory.oldTag || team.tag,
        },
      });
    }

    const updated = await prisma.team.update({
      where: { id },
      data: updateData,
      include: {
        ...TEAM_LEADERSHIP_INCLUDE,
      },
    });

    if (newlyAssignedNotifications.length > 0) {
      await Promise.all(
        newlyAssignedNotifications.map(n =>
          prisma.notification
            .create({
              data: {
                userId: n.userId,
                type: "CAPTAIN_TRANSFERRED",
                title: n.title,
                message: n.message,
                linkUrl: "/my-team",
              },
            })
            .catch(err => console.error("Leadership notification error:", err))
        )
      );
    }

    await invalidatePattern("teams:*");
    return apiSuccess({
      message: "Team updated successfully",
      team: updated,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return apiError("Unauthorized", 401);
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      const target = (error as { meta?: { target?: unknown } }).meta?.target;
      if (Array.isArray(target) && target.includes("tag")) {
        return apiError("Team tag is already taken. Please choose another tag.", 409);
      }
      if (Array.isArray(target) && target.includes("name")) {
        return apiError("Team name is already taken. Please choose another name.", 409);
      }
      return apiError("A team with this name or tag already exists.", 409);
    }
    console.error("Update team error:", error);
    const message = error instanceof Error ? error.message : "Failed to update team";
    return apiError(message, 500);
  }
}



