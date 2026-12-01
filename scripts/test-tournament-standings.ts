import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { calculateMatchPoints, type ScoringMatch } from "../lib/match-points";
import {
  buildGroupStandings,
  challengePointAwards,
  rebuildTournamentGroupStandings,
  updateTournamentScoring,
} from "../lib/tournament-standings";

type GroupMatch = Parameters<typeof buildGroupStandings>[1][number];
const now = new Date("2026-12-01T12:00:00Z");
const base: GroupMatch = {
  status: "COMPLETED",
  teamAId: "a",
  teamBId: "b",
  winnerId: "a",
  forfeitedById: null,
  scoreA: 2,
  scoreB: 1,
  tournament: { pointSystem: "STANDARD" },
  bestOf: 3,
  scheduledTime: new Date("2026-11-20T12:00:00Z"),
  bracketType: "GROUP_STAGE",
  stageRef: null,
  gameResults: [],
};
const groups = [
  { name: "Group A", teams: ["a", "b", "c"].map((teamId) => ({ teamId })) },
];
const score = (patch: Partial<ScoringMatch>) =>
  calculateMatchPoints({ ...base, ...patch }, now);
for (const system of ["STANDARD", "MLBB_WEIGHTED"]) {
  test(`${system}: wins, close losses, draws and forfeits use one scoring rule`, () => {
    const tournament = { pointSystem: system };
    assert.equal(score({ tournament }).pointsA, system === "STANDARD" ? 3 : 2);
    assert.equal(score({ tournament }).pointsB, system === "STANDARD" ? 0 : 1);
    assert.equal(score({ tournament, scoreB: 0 }).pointsA, 3);
    assert.equal(
      score({ tournament, winnerId: "b", scoreA: 1, scoreB: 2 }).pointsB,
      system === "STANDARD" ? 3 : 2,
    );
    assert.deepEqual(score({ tournament, isDraw: true }), {
      pointsA: 1,
      pointsB: 1,
      winsA: 0,
      winsB: 0,
      lossesA: 0,
      lossesB: 0,
      draws: 1,
    });
    assert.equal(
      score({ tournament, status: "FORFEITED", forfeitedById: "a" }).pointsA,
      -1,
    );
    assert.equal(
      score({ tournament, status: "FORFEITED", forfeitedById: "a" }).pointsB,
      3,
    );
    assert.equal(score({ tournament, status: "FORFEITED" }).pointsB, -1);
  });
}
test("longer series use sweep / close scoring", () => {
  assert.equal(
    score({
      tournament: { pointSystem: "MLBB_WEIGHTED" },
      scoreA: 4,
      scoreB: 0,
    }).pointsA,
    3,
  );
  assert.equal(
    score({
      tournament: { pointSystem: "MLBB_WEIGHTED" },
      scoreA: 4,
      scoreB: 2,
    }).pointsA,
    2,
  );
});
test("season replay preserves explicitly awarded challenge points and excludes ordinary friendlies", () => {
  const awards = challengePointAwards([
    {
      targetId: "awarded",
      details: JSON.stringify({
        overridePoints: false,
        newWinnerId: "b",
        scoreA: 0,
        scoreB: 2,
      }),
    },
    {
      targetId: "awarded",
      details: JSON.stringify({
        overridePoints: true,
        winnerId: "a",
        scoreA: 2,
        scoreB: 1,
      }),
    },
    {
      targetId: "friendly",
      details: JSON.stringify({
        overridePoints: false,
        winnerId: "a",
        scoreA: 2,
        scoreB: 0,
      }),
    },
    { targetId: "legacy", details: "An old note" },
  ]);
  assert.equal(awards.size, 1);
  assert.equal(awards.get("awarded")?.winnerId, "a");
  assert.equal(awards.get("awarded")?.scoreA, 2);
});
test("scheduled, cancelled, disputed and future byes award nothing", () => {
  for (const status of [
    "UPCOMING",
    "LIVE",
    "CANCELLED",
    "DISPUTED",
    "VERIFIED",
  ])
    assert.equal(score({ status }).pointsA, 0);
  assert.equal(score({ status: "UPCOMING", teamBId: null }).pointsA, 0);
  assert.equal(
    score({
      status: "RESTING",
      teamBId: null,
      scheduledTime: new Date("2026-12-02"),
    }).pointsA,
    0,
  );
  assert.equal(score({ status: "RESTING", teamBId: null }).pointsA, 3);
  assert.equal(score({ status: "COMPLETED", teamBId: null }).pointsA, 3);
});
test("rebuild switches scoring both ways without doubling results or losing tie breakers", () => {
  const match = {
    ...base,
    gameResults: [
      { winnerTeamId: "a", durationSeconds: 800 },
      { winnerTeamId: "a", durationSeconds: 650 },
      { winnerTeamId: "b", durationSeconds: 900 },
    ],
  };
  const standard = buildGroupStandings(groups, [match], "GROUP_STAGE", now);
  const weighted = buildGroupStandings(
    groups,
    [{ ...match, tournament: { pointSystem: "MLBB_WEIGHTED" } }],
    "GROUP_STAGE",
    now,
  );
  assert.deepEqual(
    standard.map((row) => row.groupPoints),
    [3, 0, 0],
  );
  assert.deepEqual(
    weighted.map((row) => row.groupPoints),
    [2, 1, 0],
  );
  assert.deepEqual(
    buildGroupStandings(groups, [match], "GROUP_STAGE", now),
    standard,
  );
  assert.equal(weighted[0].fastestWinSeconds, 650);
  assert.equal(weighted[0].gameWins, 2);
  assert.equal(weighted[1].gameLosses, 2);
});
test("rebuild includes draws, forfeits and due byes without rewriting match history", () => {
  const matches: GroupMatch[] = [
    { ...base, isDraw: true, scoreA: 1, scoreB: 1 },
    { ...base, status: "FORFEITED", forfeitedById: "b" },
    { ...base, status: "RESTING", teamBId: null, scoreA: 0, scoreB: 0 },
    {
      ...base,
      status: "RESTING",
      teamBId: null,
      scheduledTime: new Date("2027-01-01"),
    },
  ];
  const original = structuredClone(matches);
  const rows = buildGroupStandings(groups, matches, "GROUP_STAGE", now);
  assert.equal(rows[0].groupPoints, 7);
  assert.equal(rows[1].groupPoints, 0);
  assert.equal(rows[0].draws, 1);
  assert.equal(rows[0].wins, 2);
  assert.deepEqual(matches, original);
});
test("playoffs and cross-group games cannot leak into group standings", () => {
  const allGroups = [...groups, { name: "Group B", teams: [{ teamId: "d" }] }];
  const matches: GroupMatch[] = [
    { ...base, bracketType: "WINNER_BRACKET" },
    {
      ...base,
      bracketType: null,
      stageRef: { stageType: "SINGLE_ELIMINATION" },
    },
    { ...base, teamBId: "d" },
  ];
  assert.ok(
    buildGroupStandings(allGroups, matches, "GROUP_STAGE", now).every(
      (row) => row.groupPoints === 0,
    ),
  );
});
test("legacy round-robin fixtures count, empty groups retain zero-stat teams", () => {
  assert.equal(
    buildGroupStandings(
      groups,
      [{ ...base, bracketType: null }],
      "ROUND_ROBIN",
      now,
    )[0].groupPoints,
    3,
  );
  assert.deepEqual(
    buildGroupStandings(groups, [], "GROUP_STAGE", now).map(
      (row) => row.groupPoints,
    ),
    [0, 0, 0],
  );
});

function database() {
  let system = "STANDARD";
  let groupRows: ReturnType<typeof buildGroupStandings> = [];
  let matches = [base];
  const otherMatches = [
    ...Array.from({ length: 3 }, () => ({
      ...base,
      teamAId: "a",
      teamBId: "x",
      winnerId: "a",
      scoreB: 0,
    })),
    {
      ...base,
      teamAId: "a",
      teamBId: "x",
      winnerId: null,
      isDraw: true,
      scoreA: 1,
      scoreB: 1,
    },
    ...Array.from({ length: 4 }, () => ({
      ...base,
      teamAId: "b",
      teamBId: "x",
      winnerId: "b",
      scoreB: 0,
    })),
  ];
  const season = [
    { id: "sa", teamId: "a", points: 13, wins: 3, forfeits: 0, rank: 1 },
    { id: "sb", teamId: "b", points: 12, wins: 4, forfeits: 0, rank: 2 },
    { id: "sc", teamId: "c", points: 2, wins: 1, forfeits: 0, rank: 3 },
  ];
  const monthly = season.map((row) => ({
    ...row,
    id: `m${row.teamId}`,
    year: 2026,
    month: 11,
  }));
  const tx = {
    tournament: { findUniqueOrThrow: async () => ({ format: "GROUP_STAGE" }) },
    tournamentStage: {
      updateMany: async ({ data }: { data: { pointSystem: string } }) => {
        system = data.pointSystem;
      },
    },
    tournamentGroup: { findMany: async () => groups },
    match: {
      findMany: async ({ where }: { where: { tournamentId?: string } }) => {
        const current = matches.map((match) => ({
          ...match,
          tournament: { pointSystem: system },
        }));
        return where.tournamentId ? current : [...current, ...otherMatches];
      },
    },
    groupStageStanding: {
      deleteMany: async () => {
        groupRows = [];
      },
      createMany: async ({ data }: { data: typeof groupRows }) => {
        groupRows = data;
      },
    },
    headToHead: { findMany: async () => [] },
    teamStanding: {
      upsert: async ({
        where,
        update,
      }: {
        where: { teamId_seasonId: { teamId: string } };
        update: { points: number };
      }) => {
        season.find(
          (row) => row.teamId === where.teamId_seasonId.teamId,
        )!.points = update.points;
      },
      findMany: async () => structuredClone(season),
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { rank: number };
      }) =>
        Object.assign(
          season.find((row) => row.id === where.id)!,
          data,
        ),
    },
    monthlyStanding: {
      updateMany: async ({
        where,
      }: {
        where: { teamId: { in: string[] } };
      }) => {
        monthly
          .filter((row) => where.teamId.in.includes(row.teamId))
          .forEach((row) => {
            row.points = 0;
          });
      },
      upsert: async ({
        where,
        update,
      }: {
        where: {
          seasonId_teamId_year_month: {
            teamId: string;
            year: number;
            month: number;
          };
        };
        update: { points: number };
      }) => {
        const key = where.seasonId_teamId_year_month;
        monthly.find(
          (row) =>
            row.teamId === key.teamId &&
            row.year === key.year &&
            row.month === key.month,
        )!.points = update.points;
      },
      findMany: async () => structuredClone(monthly),
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { rank: number };
      }) =>
        Object.assign(
          monthly.find((row) => row.id === where.id)!,
          data,
        ),
    },
  };
  return {
    tx: tx as unknown as Parameters<typeof updateTournamentScoring>[0],
    season,
    monthly,
    rows: () => groupRows,
    noMatches: () => {
      matches = [];
    },
  };
}
test("scoring save updates group points, season/monthly totals and ranks while retaining other event points", async () => {
  const db = database();
  db.season[0].points = 1000;
  db.monthly[0].points = 900; // Simulate stale totals from earlier saves.
  await updateTournamentScoring(db.tx, "event", "MLBB_WEIGHTED", "season");
  assert.deepEqual(
    db.rows().map((row) => row.groupPoints),
    [2, 1, 0],
  );
  assert.deepEqual(
    db.season.map((row) => row.points),
    [12, 13, 2],
  );
  assert.deepEqual(
    db.monthly.map((row) => row.points),
    [12, 13, 2],
  );
  assert.deepEqual(
    db.season.map((row) => row.rank),
    [2, 1, 3],
  );
  assert.deepEqual(
    db.monthly.map((row) => row.rank),
    [2, 1, 3],
  );
  assert.deepEqual(
    db.season.map((row) => row.wins),
    [3, 4, 1],
  );
  await updateTournamentScoring(db.tx, "event", "MLBB_WEIGHTED", "season");
  assert.deepEqual(
    db.season.map((row) => row.points),
    [12, 13, 2],
  );
  await updateTournamentScoring(db.tx, "event", "STANDARD", "season");
  assert.deepEqual(
    db.season.map((row) => row.points),
    [13, 12, 2],
  );
  assert.deepEqual(
    db.rows().map((row) => row.groupPoints),
    [3, 0, 0],
  );
});
test("manual rebuild is repeatable and clears stale results even with no completed matches", async () => {
  const db = database();
  await rebuildTournamentGroupStandings(db.tx, "event");
  const first = structuredClone(db.rows());
  await rebuildTournamentGroupStandings(db.tx, "event");
  assert.deepEqual(db.rows(), first);
  db.noMatches();
  await rebuildTournamentGroupStandings(db.tx, "event");
  assert.deepEqual(
    db.rows().map((row) => row.groupPoints),
    [0, 0, 0],
  );
});

test("a rebuild failure propagates before season updates so the save transaction can roll back", async () => {
  const db = database();
  mock.method(db.tx.groupStageStanding, "createMany", async () => { throw new Error("Write failed"); });
  await assert.rejects(updateTournamentScoring(db.tx, "event", "MLBB_WEIGHTED", "season"), /Write failed/);
  assert.deepEqual(db.season.map(row => row.points), [13, 12, 2]);
  assert.deepEqual(db.monthly.map(row => row.points), [13, 12, 2]);
});
