export interface TeamRoleIds {
  captainId?: string | null;
  viceCaptainId?: string | null;
  coachId?: string | null;
  assistantCoachId?: string | null;
}

export interface TeamStaffMember {
  id: string;
  ign: string;
  photo: string | null;
}

export type TeamLeadershipRole = 'CAPTAIN' | 'VICE_CAPTAIN' | 'COACH' | 'ASSISTANT_COACH';

export const TEAM_STAFF_USER_SELECT = {
  id: true,
  ign: true,
  photo: true,
} as const;

export const TEAM_LEADERSHIP_INCLUDE = {
  captain: { select: TEAM_STAFF_USER_SELECT },
  viceCaptain: { select: TEAM_STAFF_USER_SELECT },
  coach: { select: TEAM_STAFF_USER_SELECT },
  assistantCoach: { select: TEAM_STAFF_USER_SELECT },
} as const;

export function isTeamCaptain(team: TeamRoleIds | null | undefined, userId?: string | null): boolean {
  return Boolean(team?.captainId && userId && team.captainId === userId);
}

export function isTeamViceCaptain(team: TeamRoleIds | null | undefined, userId?: string | null): boolean {
  return Boolean(team?.viceCaptainId && userId && team.viceCaptainId === userId);
}

export function isTeamCoach(team: TeamRoleIds | null | undefined, userId?: string | null): boolean {
  return Boolean(team?.coachId && userId && team.coachId === userId);
}

export function isTeamAssistantCoach(team: TeamRoleIds | null | undefined, userId?: string | null): boolean {
  return Boolean(team?.assistantCoachId && userId && team.assistantCoachId === userId);
}

export function isTeamStaff(team: TeamRoleIds | null | undefined, userId?: string | null): boolean {
  return isTeamCoach(team, userId) || isTeamAssistantCoach(team, userId);
}

/**
 * Captain, Vice Captain, Coach (or platform admin) can manage roster lineup,
 * recruitment/invites/applications, invite links, and match challenges.
 */
export function canManageTeamOperations(
  team: TeamRoleIds | null | undefined,
  userId?: string | null,
  adminRole?: unknown
): boolean {
  if (adminRole) return true;
  if (!team || !userId) return false;
  return (
    isTeamCaptain(team, userId) ||
    isTeamViceCaptain(team, userId) ||
    isTeamCoach(team, userId)
  );
}

/**
 * Only Captain (or platform admin) can transfer captaincy, assign leadership/staff
 * roles, edit core team identity settings, or disband the team.
 */
export function canManageTeamLeadership(
  team: TeamRoleIds | null | undefined,
  userId?: string | null,
  adminRole?: unknown
): boolean {
  if (adminRole) return true;
  return isTeamCaptain(team, userId);
}

/**
 * Unique user IDs of leadership members who manage team operations
 * (Captain, Vice Captain, Head Coach) — useful for routing notifications.
 */
export function getTeamManagerUserIds(team: TeamRoleIds | null | undefined): string[] {
  if (!team) return [];
  const ids = new Set<string>();
  if (team.captainId) ids.add(team.captainId);
  if (team.viceCaptainId) ids.add(team.viceCaptainId);
  if (team.coachId) ids.add(team.coachId);
  return Array.from(ids);
}

export function getUserTeamRoles(team: TeamRoleIds | null | undefined, userId?: string | null): TeamLeadershipRole[] {
  const roles: TeamLeadershipRole[] = [];
  if (isTeamCaptain(team, userId)) roles.push('CAPTAIN');
  if (isTeamViceCaptain(team, userId)) roles.push('VICE_CAPTAIN');
  if (isTeamCoach(team, userId)) roles.push('COACH');
  if (isTeamAssistantCoach(team, userId)) roles.push('ASSISTANT_COACH');
  return roles;
}

export function getTeamRoleLabel(team: TeamRoleIds | null | undefined, userId?: string | null): string {
  if (isTeamCaptain(team, userId)) return 'Team captain';
  if (isTeamViceCaptain(team, userId)) return 'Vice captain';
  if (isTeamCoach(team, userId)) return 'Head coach';
  if (isTeamAssistantCoach(team, userId)) return 'Assistant coach';
  return 'Squad member';
}

export function teamOperationsWhere(userId: string) {
  return {
    OR: [
      { captainId: userId },
      { viceCaptainId: userId },
      { coachId: userId },
    ],
  };
}

export function teamLeadershipWhere(userId: string) {
  return {
    OR: [
      { captainId: userId },
      { viceCaptainId: userId },
      { coachId: userId },
      { assistantCoachId: userId },
    ],
  };
}
