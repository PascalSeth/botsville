export type PointSystem = "STANDARD" | "MLBB_WEIGHTED";

export type ScoringMatch = {
  status: string;
  teamAId: string | null;
  teamBId: string | null;
  winnerId: string | null;
  forfeitedById: string | null;
  scoreA: number;
  scoreB: number;
  isDraw?: boolean;
  scheduledTime?: Date;
  tournament: { pointSystem: string };
};

export function scoreTeamPoints(
  teamScore: number,
  opponentScore: number,
  won: boolean,
  forfeit = false,
  pointSystem: string | null = "STANDARD",
  isDraw = false,
) {
  if (forfeit) return won ? 3 : -1;
  if (isDraw) return 1;
  if (pointSystem === "MLBB_WEIGHTED")
    return won ? (opponentScore === 0 ? 3 : 2) : teamScore > 0 ? 1 : 0;
  return won ? 3 : 0;
}

/** Shared by result submission, finalization and standings rebuilds. */
export function calculateMatchPoints(match: ScoringMatch, now = new Date()) {
  const result = {
    pointsA: 0,
    pointsB: 0,
    winsA: 0,
    winsB: 0,
    lossesA: 0,
    lossesB: 0,
    draws: 0,
  };
  const completed = ["COMPLETED", "FORFEITED"].includes(match.status);
  const dueBye =
    match.status === "RESTING" &&
    !match.teamBId &&
    !!match.scheduledTime &&
    match.scheduledTime <= now;
  if (!completed && !dueBye) return result;
  if (!match.teamAId) return result;
  if (!match.teamBId) return { ...result, pointsA: 3, winsA: 1 };
  const forfeit = match.status === "FORFEITED";
  const winner =
    forfeit && match.forfeitedById === match.teamAId
      ? match.teamBId
      : forfeit && match.forfeitedById === match.teamBId
        ? match.teamAId
        : match.winnerId;
  const draw =
    !forfeit && (match.isDraw || (!winner && match.scoreA === match.scoreB));
  if (draw) return { ...result, pointsA: 1, pointsB: 1, draws: 1 };
  if (winner !== match.teamAId && winner !== match.teamBId) return result;
  const wonA = winner === match.teamAId;
  return {
    pointsA: scoreTeamPoints(
      match.scoreA,
      match.scoreB,
      wonA,
      forfeit,
      match.tournament.pointSystem,
    ),
    pointsB: scoreTeamPoints(
      match.scoreB,
      match.scoreA,
      !wonA,
      forfeit,
      match.tournament.pointSystem,
    ),
    winsA: Number(wonA),
    winsB: Number(!wonA),
    lossesA: Number(!wonA),
    lossesB: Number(wonA),
    draws: 0,
  };
}
