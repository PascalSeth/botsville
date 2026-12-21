import type { prisma } from "./prisma";
import { calculateMatchPoints, type ScoringMatch } from "./match-points";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type ResultAudit = { targetId: string; details: string | null };

/** Challenges only contribute when an admin explicitly awarded ranking points. */
export function challengePointAwards(logsNewestFirst: ResultAudit[]) {
  const awards = new Map<
    string,
    {
      winnerId: string;
      scoreA: number;
      scoreB: number;
      status: string;
      forfeitedById: null;
    }
  >();
  for (const log of logsNewestFirst) {
    if (awards.has(log.targetId) || !log.details) continue;
    try {
      const details = JSON.parse(log.details);
      const winnerId = details.newWinnerId ?? details.winnerId;
      if (
        details.overridePoints !== true ||
        typeof winnerId !== "string" ||
        !Number.isInteger(Number(details.scoreA)) ||
        !Number.isInteger(Number(details.scoreB))
      )
        continue;
      awards.set(log.targetId, {
        winnerId,
        scoreA: Number(details.scoreA),
        scoreB: Number(details.scoreB),
        status: details.forfeit ? "FORFEITED" : "COMPLETED",
        forfeitedById: null,
      });
    } catch {
      /* Older audit entries may contain plain-text notes. */
    }
  }
  return awards;
}
type Group = { name: string; teams: { teamId: string }[] };
type GroupMatch = ScoringMatch & {
  bestOf: number;
  bracketType: string | null;
  stageRef: { stageType: string } | null;
  gameResults: { winnerTeamId: string; durationSeconds: number | null }[];
};
type GroupRow = {
  groupName: string;
  teamId: string;
  wins: number;
  losses: number;
  draws: number;
  groupPoints: number;
  gameWins: number;
  gameLosses: number;
  fastestWinSeconds: number | null;
};

export function buildGroupStandings(
  groups: Group[],
  matches: GroupMatch[],
  format: string,
  now = new Date(),
) {
  const rows = groups.flatMap((group) =>
    group.teams.map(({ teamId }): GroupRow => ({
      groupName: group.name,
      teamId,
      wins: 0,
      losses: 0,
      draws: 0,
      groupPoints: 0,
      gameWins: 0,
      gameLosses: 0,
      fastestWinSeconds: null,
    })),
  );
  const byTeam = new Map(rows.map((row) => [row.teamId, row]));
  for (const match of matches) {
    // Legacy round-robin fixtures may have no bracket or stage reference.
    const groupStage =
      match.bracketType === "GROUP_STAGE" ||
      (!match.bracketType &&
        (match.stageRef
          ? ["GROUP_STAGE", "ROUND_ROBIN", "SWISS"].includes(
              match.stageRef.stageType,
            )
          : ["GROUP_STAGE", "ROUND_ROBIN", "SWISS"].includes(format)));
    if (!groupStage || !match.teamAId) continue;
    const a = byTeam.get(match.teamAId);
    const b = match.teamBId ? byTeam.get(match.teamBId) : undefined;
    if (!a || (match.teamBId && (!b || a.groupName !== b.groupName))) continue;
    const stats = calculateMatchPoints(match, now);
    if (!(stats.winsA || stats.winsB || stats.draws)) continue;
    const bye = !match.teamBId;
    const scoreA =
      bye && match.status === "RESTING"
        ? Math.ceil(match.bestOf / 2)
        : match.scoreA;
    const add = (row: GroupRow, isA: boolean) => {
      row.wins += isA ? stats.winsA : stats.winsB;
      row.losses += isA ? stats.lossesA : stats.lossesB;
      row.draws += stats.draws;
      row.groupPoints += isA ? stats.pointsA : stats.pointsB;
      row.gameWins += isA ? scoreA : match.scoreB;
      row.gameLosses += isA ? match.scoreB : scoreA;
      for (const game of match.gameResults) {
        if (
          game.winnerTeamId === row.teamId &&
          game.durationSeconds !== null &&
          game.durationSeconds > 0
        ) {
          row.fastestWinSeconds = Math.min(
            row.fastestWinSeconds ?? Infinity,
            game.durationSeconds,
          );
        }
      }
    };
    add(a, true);
    if (b) add(b, false);
  }
  return rows;
}

/** Replays results without modifying fixtures, finalization flags or registrations. */
export async function rebuildTournamentGroupStandings(
  tx: Tx,
  tournamentId: string,
) {
  const tournament = await tx.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    select: { format: true },
  });
  const groups: Group[] = await tx.tournamentGroup.findMany({
    where: { tournamentId },
    include: { teams: { select: { teamId: true } } },
  });
  if (!groups.length) {
    const [existing, registrations] = await Promise.all([
      tx.groupStageStanding.findMany({
        where: { tournamentId },
        select: { groupName: true, teamId: true },
      }),
      tx.tournamentRegistration.findMany({
        where: { tournamentId, status: "APPROVED" },
        select: { teamId: true },
      }),
    ]);
    const names = new Map<string, string[]>(
      [...new Set(existing.map((row) => row.groupName))].map((name) => [
        name,
        existing
          .filter((row) => row.groupName === name)
          .map((row) => row.teamId),
      ]),
    );
    if (
      !names.size &&
      ["GROUP_STAGE", "ROUND_ROBIN", "SWISS"].includes(tournament.format)
    )
      names.set(
        "Group A",
        registrations.map((row) => row.teamId),
      );
    groups.push(
      ...[...names].map(([name, teamIds]) => ({
        name,
        teams: teamIds.map((teamId) => ({ teamId })),
      })),
    );
  }
  const matches = await tx.match.findMany({
    where: {
      tournamentId,
      status: { in: ["COMPLETED", "FORFEITED", "RESTING"] },
    },
    include: {
      tournament: { select: { pointSystem: true } },
      stageRef: { select: { stageType: true } },
      gameResults: { select: { winnerTeamId: true, durationSeconds: true } },
    },
  });
  const rows = buildGroupStandings(groups, matches, tournament.format);
  await tx.groupStageStanding.deleteMany({ where: { tournamentId } });
  if (rows.length)
    await tx.groupStageStanding.createMany({
      data: rows.map((row) => ({ tournamentId, ...row })),
    });
  return { processed: matches.length, teams: rows.length };
}

/** Rebuild affected teams from season history so earlier stale totals are repaired too. */
export async function updateTournamentScoring(
  tx: Tx,
  tournamentId: string,
  nextSystem: string,
  seasonId: string,
) {
  await tx.tournamentStage.updateMany({
    where: { tournamentId },
    data: { pointSystem: nextSystem as "STANDARD" | "MLBB_WEIGHTED" },
  });
  const rebuilt = await rebuildTournamentGroupStandings(tx, tournamentId);
  const participants = await tx.match.findMany({
    where: { tournamentId },
    select: { teamAId: true, teamBId: true },
  });
  const teamIds = [
    ...new Set(
      participants
        .flatMap((match) => [match.teamAId, match.teamBId])
        .filter((id): id is string => !!id),
    ),
  ];
  if (!teamIds.length) return rebuilt;
  const history = await tx.match.findMany({
    where: {
      tournament: { seasonId, deletedAt: null },
      OR: [{ teamAId: { in: teamIds } }, { teamBId: { in: teamIds } }],
      status: { in: ["COMPLETED", "FORFEITED", "RESTING"] },
    },
    include: {
      tournament: { select: { pointSystem: true } },
      challengeRequest: { select: { id: true } },
    },
  });
  const challengeIds = history
    .filter((match) => match.challengeRequest)
    .map((match) => match.id);
  const awards = challengeIds.length
    ? challengePointAwards(
        await tx.adminAuditLog.findMany({
          where: {
            targetType: "Match",
            targetId: { in: challengeIds },
            action: { in: ["SUBMIT_MATCH_RESULT", "EDIT_MATCH_RESULT"] },
          },
          select: { targetId: true, details: true },
          orderBy: { createdAt: "desc" },
        }),
      )
    : challengePointAwards([]);
  const empty = () => ({ points: 0, wins: 0, losses: 0, forfeits: 0 });
  const totals = new Map(teamIds.map((teamId) => [teamId, empty()]));
  const months = new Map<
    string,
    ReturnType<typeof empty> & { teamId: string; year: number; month: number }
  >();
  for (const match of history) {
    if (match.challengeRequest && !awards.has(match.id)) continue;
    // Keep the last explicitly awarded challenge result, even if later edited as a friendly.
    const scoredMatch = match.challengeRequest
      ? { ...match, ...awards.get(match.id) }
      : match;
    const stats = calculateMatchPoints(scoredMatch);
    if (!(stats.winsA || stats.winsB || stats.draws)) continue;
    for (const [teamId, isA] of [
      [match.teamAId, true],
      [match.teamBId, false],
    ] as const) {
      if (!teamId || !totals.has(teamId)) continue;
      const year = match.scheduledTime.getFullYear(),
        month = match.scheduledTime.getMonth() + 1;
      const key = teamId + ":" + year + ":" + month;
      const monthly = months.get(key) ?? { ...empty(), teamId, year, month };
      const values = {
        points: isA ? stats.pointsA : stats.pointsB,
        wins: isA ? stats.winsA : stats.winsB,
        losses: isA ? stats.lossesA : stats.lossesB,
        forfeits:
          match.status === "FORFEITED" && (isA ? stats.lossesA : stats.lossesB)
            ? 1
            : 0,
      };
      for (const target of [totals.get(teamId)!, monthly]) {
        target.points += values.points;
        target.wins += values.wins;
        target.losses += values.losses;
        target.forfeits += values.forfeits;
      }
      months.set(key, monthly);
    }
  }
  for (const [teamId, stats] of totals) {
    await tx.teamStanding.upsert({
      where: { teamId_seasonId: { teamId, seasonId } },
      update: { points: stats.points },
      create: { teamId, seasonId, ...stats, rank: 0 },
    });
  }
  // Reset obsolete monthly contributions as well as updating months with results.
  await tx.monthlyStanding.updateMany({
    where: { seasonId, teamId: { in: teamIds } },
    data: { points: 0 },
  });
  for (const { teamId, year, month, ...stats } of months.values()) {
    await tx.monthlyStanding.upsert({
      where: { seasonId_teamId_year_month: { seasonId, teamId, year, month } },
      update: { points: stats.points },
      create: { seasonId, teamId, year, month, ...stats, rank: 0 },
    });
  }
  const [standings, h2hs, monthly] = await Promise.all([
    tx.teamStanding.findMany({ where: { seasonId } }),
    tx.headToHead.findMany({ where: { seasonId } }),
    tx.monthlyStanding.findMany({ where: { seasonId } }),
  ]);
  const h2h = new Map(
    h2hs.flatMap(
      (row) =>
        [
          [`${row.teamAId}:${row.teamBId}`, row.teamAWins],
          [`${row.teamBId}:${row.teamAId}`, row.teamBWins],
        ] as [string, number][],
    ),
  );
  standings.sort(
    (a, b) =>
      b.points - a.points ||
      (h2h.get(`${b.teamId}:${a.teamId}`) ?? 0) -
        (h2h.get(`${a.teamId}:${b.teamId}`) ?? 0) ||
      b.wins - a.wins ||
      a.forfeits - b.forfeits ||
      a.teamId.localeCompare(b.teamId),
  );
  for (const [index, row] of standings.entries()) {
    if (row.rank !== index + 1)
      await tx.teamStanding.update({
        where: { id: row.id },
        data: { previousRank: row.rank, rank: index + 1 },
      });
  }
  for (const period of new Set(
    monthly.map((row) => `${row.year}:${row.month}`),
  )) {
    const rows = monthly
      .filter((row) => `${row.year}:${row.month}` === period)
      .sort(
        (a, b) =>
          b.points - a.points ||
          b.wins - a.wins ||
          a.teamId.localeCompare(b.teamId),
      );
    for (const [index, row] of rows.entries()) {
      if (row.rank !== index + 1)
        await tx.monthlyStanding.update({
          where: { id: row.id },
          data: { rank: index + 1 },
        });
    }
  }
  return rebuilt;
}
