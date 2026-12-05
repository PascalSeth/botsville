import type { prisma } from "./prisma";

export const MATCH_STATS_ROLES = [
  "SUPER_ADMIN",
  "TOURNAMENT_ADMIN",
  "REFEREE",
  "COMMENTATOR",
];
export type MatchSide = "BLUE" | "RED";
export type StatsPlayer = {
  id: string;
  ign: string;
  teamId: string;
  role: string;
  isSubstitute: boolean;
  team?: { name: string; tag: string };
};
export type StatsEntry = {
  playerId: string;
  gameNumber: number;
  hero?: string;
  kills: number;
  deaths: number;
  assists: number;
  maniacs: number;
  savages: number;
  isMvp: boolean;
  side: MatchSide;
  won: boolean;
};
export class MatchStatsError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const normalizePlayerName = (value: string) =>
  value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export function normalizeSide(value: unknown): MatchSide {
  if (value === "A" || value === "BLUE") return "BLUE";
  if (value === "B" || value === "RED") return "RED";
  throw new MatchStatsError("Choose a team for every player.");
}
function integer(value: unknown, label: string, min: number, max: number) {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "string" && !value.trim())
  )
    throw new MatchStatsError(`${label} is required.`);
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new MatchStatsError(
      `${label} must be a whole number between ${min} and ${max}.`,
    );
  return n;
}
function text(value: unknown, label: string, max: number) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > max ||
    /[\x00-\x1f\x7f]/.test(value)
  )
    throw new MatchStatsError(
      `Enter a valid ${label} (up to ${max} characters).`,
    );
  return value.trim();
}

export function validatePerformances(
  input: unknown,
  match: { bestOf: number; teamAId: string; teamBId: string | null },
  winnerId?: unknown,
): StatsEntry[] {
  if (!Array.isArray(input) || !input.length || input.length > 90)
    throw new MatchStatsError("Provide between 1 and 90 player entries.");
  if (
    winnerId !== undefined &&
    (typeof winnerId !== "string" ||
      !winnerId ||
      (winnerId !== match.teamAId && winnerId !== match.teamBId))
  )
    throw new MatchStatsError("Choose a game winner from the competing teams.");
  const rows = input.map((value): StatsEntry => {
    if (!value || typeof value !== "object")
      throw new MatchStatsError("Invalid player entry.");
    const row = value as Record<string, unknown>;
    const side = normalizeSide(row.side);
    if (side === "RED" && !match.teamBId)
      throw new MatchStatsError("This match has no second team.");
    if (!row.playerId || row.newPlayer)
      throw new MatchStatsError(
        "Choose a starter or substitute from the team roster for every entry.",
      );
    if (winnerId === undefined && typeof row.won !== "boolean")
      throw new MatchStatsError("Choose the game winner.");
    if (row.isMvp !== undefined && typeof row.isMvp !== "boolean")
      throw new MatchStatsError("MVP must be true or false.");
    return {
      playerId: text(row.playerId, "roster player", 100),
      side,
      gameNumber: integer(row.gameNumber, "Game number", 1, match.bestOf),
      ...(row.hero === undefined || row.hero === ""
        ? {}
        : { hero: text(row.hero, "hero", 80) }),
      kills: integer(row.kills, "Kills", 0, 999),
      deaths: integer(row.deaths, "Deaths", 0, 999),
      assists: integer(row.assists, "Assists", 0, 999),
      maniacs: integer(row.maniacs ?? 0, "Maniacs", 0, 99),
      savages: integer(row.savages ?? 0, "Savages", 0, 99),
      isMvp: row.isMvp === true,
      won:
        winnerId === undefined
          ? (row.won as boolean)
          : winnerId === (side === "BLUE" ? match.teamAId : match.teamBId),
    };
  });
  for (const game of new Set(rows.map((row) => row.gameNumber))) {
    const entries = rows.filter((row) => row.gameNumber === game);
    if (new Set(entries.map((row) => row.playerId)).size !== entries.length)
      throw new MatchStatsError(
        `A player appears more than once in game ${game}.`,
      );
    for (const side of ["BLUE", "RED"] as const) {
      const team = entries.filter((row) => row.side === side);
      if (team.length > 5)
        throw new MatchStatsError(
          `Game ${game} has more than five players on one team.`,
        );
      if (team.filter((row) => row.isMvp).length > 1)
        throw new MatchStatsError("Choose at most one MVP per team per game.");
      if (new Set(team.map((row) => row.won)).size > 1)
        throw new MatchStatsError(
          "All players on a team must have the same game result.",
        );
    }
    const blue = entries.find((row) => row.side === "BLUE"),
      red = entries.find((row) => row.side === "RED");
    if (blue && red && blue.won === red.won)
      throw new MatchStatsError("Exactly one team must win each game.");
  }
  return rows;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
/** Match entry uses the captain's roster, without changing starter/substitute assignments. */
export async function savePerformances(
  tx: Tx,
  match: {
    id: string;
    bestOf: number;
    teamAId: string;
    teamBId: string | null;
  },
  rows: StatsEntry[],
) {
  for (const row of rows) {
    const player = await tx.player.findUnique({
      where: { id: row.playerId },
      select: { id: true, teamId: true, deletedAt: true },
    });
    const teamId = row.side === "BLUE" ? match.teamAId : match.teamBId;
    if (!player || player.deletedAt || player.teamId !== teamId)
      throw new MatchStatsError(
        "A selected player is no longer on this team’s roster. Reload and choose one of its starters or substitutes.",
        409,
      );
  }
  const results = [];
  for (const gameNumber of new Set(rows.map((row) => row.gameNumber))) {
    const entries = rows.filter((row) => row.gameNumber === gameNumber);
    await tx.matchPerformance.deleteMany({
      where: {
        matchId: match.id,
        gameNumber,
        playerId: { notIn: entries.map((row) => row.playerId) },
      },
    });
    for (const row of entries) {
      const { playerId, ...data } = row;
      results.push(
        await tx.matchPerformance.upsert({
          where: {
            matchId_gameNumber_playerId: {
              matchId: match.id,
              gameNumber,
              playerId,
            },
          },
          update: data,
          create: {
            ...data,
            hero: data.hero ?? "",
            matchId: match.id,
            playerId,
          },
          include: {
            player: {
              select: { id: true, ign: true, role: true, teamId: true },
            },
          },
        }),
      );
    }
    const first = entries[0];
    const winnerSide = first.won
      ? first.side
      : first.side === "BLUE"
        ? "RED"
        : "BLUE";
    const winnerTeamId = winnerSide === "BLUE" ? match.teamAId : match.teamBId;
    if (winnerTeamId)
      await tx.matchGameResult.upsert({
        where: { matchId_gameNumber: { matchId: match.id, gameNumber } },
        update: { winnerTeamId },
        create: { matchId: match.id, gameNumber, winnerTeamId },
      });
  }
  const updated = await tx.match.update({
    where: { id: match.id },
    data: { statsFinalized: false },
    select: { updatedAt: true },
  });
  return { performances: results, updatedAt: updated.updatedAt };
}

function editDistance(a: string, b: string) {
  const costs = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = costs[0];
    costs[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = costs[j];
      costs[j] = Math.min(
        costs[j] + 1,
        costs[j - 1] + 1,
        diagonal + Number(a[i - 1] !== b[j - 1]),
      );
      diagonal = above;
    }
  }
  return costs[b.length];
}
function withoutTag(name: string, tag?: string) {
  if (!tag) return name;
  const normalized = normalizePlayerName(tag);
  if (normalized && name.length > normalized.length + 2) {
    if (name.startsWith(normalized)) return name.slice(normalized.length);
    if (name.endsWith(normalized)) return name.slice(0, -normalized.length);
  }
  return name;
}
/** Only unique exact matches (optionally without the squad tag) are auto-selected. */
export function suggestPlayers(name: string, players: StatsPlayer[]) {
  const normalized = normalizePlayerName(name);
  if (!normalized) return { selected: null, suggestions: [] };
  const ranked = players
    .map((player) => {
      const candidate = normalizePlayerName(player.ign);
      const left = withoutTag(normalized, player.team?.tag),
        right = withoutTag(candidate, player.team?.tag);
      return {
        player,
        score:
          1 -
          editDistance(left, right) / Math.max(left.length, right.length, 1),
      };
    })
    .sort((a, b) => b.score - a.score);
  const exact = ranked.filter((item) => item.score === 1);
  return {
    selected: exact.length === 1 ? exact[0].player : null,
    suggestions: ranked.filter((item) => item.score >= 0.35).slice(0, 5),
  };
}
