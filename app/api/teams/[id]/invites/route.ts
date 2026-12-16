import { isTeamApplication, invitedRole } from '@/lib/team-invites';
import { parseTeamRole, TeamActionError } from '@/lib/team-lineup';
import { NextRequest } from "next/server";
import type { Prisma } from "@/app/generated/prisma/client";
import {
  requireActiveUser,
  apiError,
  apiSuccess,
} from "@/lib/api-utils";
import { InviteStatus } from "@/app/generated/prisma/enums";
import { findUserByEmailOrIgn } from "@/lib/auth";

import { prisma } from "@/lib/prisma";
import { canManageTeamOperations } from "@/lib/team-permissions";

// GET - List team invites (sent)
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireActiveUser();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    // Verify team and management permission (captain, vice captain, or coach)
    const team = await prisma.team.findUnique({
      where: { id },
      select: { id: true, captainId: true, viceCaptainId: true, coachId: true, assistantCoachId: true },
    });

    if (!team || !canManageTeamOperations(team, user.id, user.role)) {
      return apiError("Only the captain, vice captain, or coach can view invites", 403);
    }

    const where: Prisma.TeamInviteWhereInput = { teamId: id };

    
    // Always show only PENDING and non-expired invites by default
    if (status && Object.values(InviteStatus).includes(status as InviteStatus)) {
      if (status === InviteStatus.PENDING) {
        // Only show pending invites that haven't expired
        where.status = InviteStatus.PENDING;
        where.expiresAt = { gt: new Date() };
      } else {
        // Show other statuses
        where.status = status as InviteStatus;
      }
    } else {
      // Default: only non-expired pending invites
      where.status = InviteStatus.PENDING;
      where.expiresAt = { gt: new Date() };
    }

    const invites = await prisma.teamInvite.findMany({
      where,
      include: {
        toUser: {
          select: { id: true, ign: true, photo: true, mainRole: true },
        },
        fromUser: {
          select: { id: true, ign: true, photo: true, mainRole: true },
        },
        team: { select: { id: true, name: true, tag: true, captainId: true } },
      },
      orderBy: { sentAt: "desc" },
    });

    // Filter out any that somehow slipped through (belt and suspenders)
    const filtered = invites.filter(inv => {
      if (inv.status !== InviteStatus.PENDING) return false;
      if (inv.expiresAt && inv.expiresAt < new Date()) return false;
      return true;
    });

    return apiSuccess(filtered.map(invite => ({ ...invite, kind: isTeamApplication(invite) ? 'APPLICATION' : 'INVITE', role: invitedRole(invite.message) })));
  } catch (error: unknown) {
    if (error instanceof TeamActionError) return apiError(error.message, error.status);
    const message = error instanceof Error ? error.message : "Failed to fetch invites";
    if (message === "Unauthorized") return apiError("Unauthorized", 401);
    console.error("Get team invites error:", error);
    return apiError(message, 500);
  }
}

// POST - Send team invite by IGN
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireActiveUser();
    const { id } = await context.params;
    const body = await request.json();
    const targetIGN = (body.toIGN || body.ign)?.trim();
    const role = body.role ? String(body.role).toUpperCase() : undefined;
    const { message } = body;
    if (role) parseTeamRole(role);

    if (!targetIGN) {
      return apiError("Target IGN is required");
    }

    // Get team and verify captain
    const team = await prisma.team.findUnique({
      where: { id },
      include: {
        players: {
          where: { deletedAt: null },
        },
      },
    });

    if (!team || team.deletedAt) {
      return apiError("Team not found", 404);
    }

    if (!canManageTeamOperations(team, user.id, user.role)) {
      return apiError("Only the captain, vice captain, or coach can send invites", 403);
    }

    // Check team size (max 20 players — 5 starters + up to 15 substitutes)
    if (team.players.length >= 20) {
      return apiError("Team is full (maximum 20 players)");
    }

    // Find target user by IGN
    const targetUser = await findUserByEmailOrIgn(targetIGN);
    if (!targetUser) {
      return apiError(`Player "${targetIGN}" not found. Players must have a registered Botsville account.`);
    }

    // Check if user is already on a team
    const existingPlayer = await prisma.player.findFirst({
      where: {
        userId: targetUser.id,
        deletedAt: null,
      },
      include: { team: { select: { name: true, tag: true } } },
    });

    if (existingPlayer) {
      return apiError(`Player ${targetUser.ign} is already on a team (${existingPlayer.team.name})`);
    }

    // Check for duplicate pending invite
    const duplicateInvite = await prisma.teamInvite.findFirst({
      where: {
        teamId: id,
        toIGN: { equals: targetUser.ign, mode: "insensitive" },
        status: InviteStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
    });

    if (duplicateInvite) {
      return apiError(`Invite already sent to ${targetUser.ign}`);
    }

    // Check if player has 3+ pending invites
    const pendingCount = await prisma.teamInvite.count({
      where: {
        toUserId: targetUser.id,
        status: InviteStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
    });

    if (pendingCount >= 3) {
      return apiError("Player has too many pending invites. Please wait for them to respond.");
    }

    // Clean up older non-pending invites for this team & player to avoid unique constraint collisions
    await prisma.teamInvite.deleteMany({
      where: {
        teamId: id,
        toIGN: { equals: targetUser.ign, mode: "insensitive" },
        OR: [{ status: { not: InviteStatus.PENDING } }, { expiresAt: { lte: new Date() } }],
      },
    });

    // Create invite
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 48); // 48 hours

    const invite = await prisma.teamInvite.create({
      data: {
        teamId: id,
        fromUserId: user.id,
        toIGN: targetUser.ign,
        toUserId: targetUser.id,
        message: [role ? 'Invited Role: ' + role : null, message].filter(Boolean).join(' ? ') || null,
        expiresAt,
        status: InviteStatus.PENDING,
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
        toUser: {
          select: {
            id: true,
            ign: true,
            photo: true,
          },
        },
      },
    });

    // Create notification for target user
    await prisma.notification.create({
      data: {
        userId: targetUser.id,
        type: "TEAM_INVITE_RECEIVED",
        title: `Team Invite from ${team.name}`,
        message: message || `${team.name} (${team.tag}) has invited you to join their squad as ${role || 'Player'}`,
        linkUrl: `/teams/${id}`,
      },
    });

    return apiSuccess(
      {
        message: "Invite sent successfully",
        invite,
      },
      201
    );
  } catch (error: unknown) {
    if (error instanceof TeamActionError) return apiError(error.message, error.status);
    const message = error instanceof Error ? error.message : "Failed to send invite";
    if (message === "Unauthorized") return apiError("Unauthorized", 401);
    console.error("Send invite error:", error);
    return apiError(message, 500);
  }
}

// DELETE - Cancel pending sent invite by captain
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireActiveUser();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const inviteId = searchParams.get("inviteId");

    if (!inviteId) {
      return apiError("inviteId is required");
    }

    const team = await prisma.team.findUnique({
      where: { id },
      select: { id: true, captainId: true, viceCaptainId: true, coachId: true, assistantCoachId: true },
    });

    if (!team || !canManageTeamOperations(team, user.id, user.role)) {
      return apiError("Only the captain, vice captain, or coach can cancel invites", 403);
    }

    const invite = await prisma.teamInvite.findUnique({
      where: { id: inviteId },
    });

    if (!invite || invite.teamId !== id || invite.status !== 'PENDING') {
      return apiError("Invite not found", 404);
    }

    // Delete any existing non-pending invites for this team & player to avoid @@unique([teamId, toIGN, status]) collision
    await prisma.teamInvite.deleteMany({
      where: {
        teamId: id,
        toIGN: { equals: invite.toIGN, mode: "insensitive" },
        id: { not: inviteId },
        status: { in: [InviteStatus.CANCELLED, InviteStatus.DECLINED, InviteStatus.EXPIRED] },
      },
    });

    try {
      await prisma.teamInvite.update({
        where: { id: inviteId },
        data: {
          status: InviteStatus.CANCELLED,
          respondedAt: new Date(),
        },
      });
    } catch (err: unknown) {
      // Fallback: If unique constraint fails, delete the cancelled invite record directly
      console.warn("Falling back to delete on invite cancellation collision:", err);
      await prisma.teamInvite.delete({
        where: { id: inviteId },
      });
    }

    return apiSuccess({ message: "Invite cancelled successfully" });
  } catch (error: unknown) {
    if (error instanceof TeamActionError) return apiError(error.message, error.status);
    const message = error instanceof Error ? error.message : "Failed to cancel invite";
    if (message === "Unauthorized") return apiError("Unauthorized", 401);
    console.error("Cancel invite error:", error);
    return apiError(message, 500);
  }
}



