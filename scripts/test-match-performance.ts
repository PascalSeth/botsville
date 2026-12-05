import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeSide,
  savePerformances,
  suggestPlayers,
  validatePerformances,
  type StatsPlayer,
} from "../lib/match-performance";
import {
  mlbbTextCells,
  matchScoreboardRows,
  parseScoreboard,
  readStatCell,
  type OcrWord,
} from "../lib/scoreboard-ocr";

const match = { id: "match", bestOf: 3, teamAId: "a", teamBId: "b" };
const entry = (patch: Record<string, unknown> = {}) => ({
  playerId: "a1",
  gameNumber: 1,
  side: "BLUE",
  hero: "Layla",
  kills: 0,
  deaths: 2,
  assists: 4,
  ...patch,
});
const validate = (rows: unknown[]) => validatePerformances(rows, match, "a");

test("KDA preserves zero, parses numeric inputs, derives both sides from the selected winner", () => {
  const rows = validate([
    entry({ kills: "0", side: "A" }),
    entry({ playerId: "b1", side: "B" }),
  ]);
  assert.equal(rows[0].kills, 0);
  assert.equal(rows[0].side, "BLUE");
  assert.equal(rows[0].won, true);
  assert.equal(rows[1].side, "RED");
  assert.equal(rows[1].won, false);
  assert.equal(normalizeSide("BLUE"), "BLUE");
  assert.equal(normalizeSide("RED"), "RED");
});
test("blank, invalid, negative and fractional KDA never silently becomes zero", () => {
  for (const kills of [
    "",
    " ",
    null,
    undefined,
    true,
    [],
    {},
    "2x",
    -1,
    1.5,
    NaN,
    Infinity,
    1000,
  ])
    assert.throws(() => validate([entry({ kills })]));
});
test("game range, winner, team, hero and roster identity are validated", () => {
  for (const gameNumber of [0, 4, 1.1, "1x"])
    assert.throws(() => validate([entry({ gameNumber })]));
  for (const winner of [null, "", "other", false])
    assert.throws(() => validatePerformances([entry()], match, winner));
  for (const side of ["", "green", null])
    assert.throws(() => validate([entry({ side })]));
  assert.throws(() =>
    validatePerformances(
      [entry({ side: "RED" })],
      { ...match, teamBId: null },
      "a",
    ),
  );
  assert.equal(validate([entry({ hero: "" })])[0].hero, undefined);
  assert.equal(validate([entry({ hero: undefined })])[0].hero, undefined);
  assert.throws(() => validate([entry({ playerId: "" })]));
  assert.throws(
    () => validate([entry({ newPlayer: { ign: "Guest", role: "MID" } })]),
    /roster/,
  );
});
test("duplicate players, oversize teams and multiple MVPs are rejected", () => {
  assert.throws(
    () => validate([entry(), entry({ side: "RED" })]),
    /more than once/,
  );
  assert.throws(
    () =>
      validate(
        Array.from({ length: 6 }, (_, i) => entry({ playerId: "a" + i })),
      ),
    /five players/,
  );
  assert.throws(
    () =>
      validate([
        entry({ isMvp: true }),
        entry({ playerId: "a2", isMvp: true }),
      ]),
    /one MVP/,
  );
  assert.equal(validate([entry(), entry({ gameNumber: 2 })]).length, 2);
});
test("legacy won flags must be consistent within and between teams", () => {
  assert.throws(
    () =>
      validatePerformances(
        [entry({ won: true }), entry({ playerId: "a2", won: false })],
        match,
      ),
    /same game result/,
  );
  assert.throws(
    () =>
      validatePerformances(
        [
          entry({ won: true }),
          entry({ playerId: "b1", side: "RED", won: true }),
        ],
        match,
      ),
    /Exactly one/,
  );
});

function mockTransaction(
  roster: { id: string; teamId: string; deletedAt?: Date | null }[],
) {
  const calls: { kind: string; data: unknown }[] = [];
  const tx = {
    player: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        roster.find((p) => p.id === where.id),
    },
    matchPerformance: {
      deleteMany: async (args: unknown) => {
        calls.push({ kind: "delete", data: args });
        return { count: 0 };
      },
      upsert: async (args: { create: unknown }) => {
        calls.push({ kind: "performance", data: args });
        return args.create;
      },
    },
    matchGameResult: {
      upsert: async (args: unknown) => {
        calls.push({ kind: "winner", data: args });
        return {};
      },
    },
    match: {
      update: async (args: unknown) => {
        calls.push({ kind: "match", data: args });
        return { updatedAt: new Date("2026-12-01") };
      },
    },
  };
  return { tx: tx as unknown as Parameters<typeof savePerformances>[0], calls };
}
test("saving uses the roster, replaces only the affected game and marks aggregates stale", async () => {
  const { tx, calls } = mockTransaction([
    { id: "a1", teamId: "a" },
    { id: "b-sub", teamId: "b" },
  ]);
  const result = await savePerformances(
    tx,
    match,
    validate([entry(), entry({ playerId: "b-sub", side: "RED" })]),
  );
  assert.equal(result.performances.length, 2);
  assert.deepEqual(calls.find((c) => c.kind === "delete")?.data, {
    where: {
      matchId: "match",
      gameNumber: 1,
      playerId: { notIn: ["a1", "b-sub"] },
    },
  });
  assert.deepEqual(calls.find((c) => c.kind === "winner")?.data, {
    where: { matchId_gameNumber: { matchId: "match", gameNumber: 1 } },
    update: { winnerTeamId: "a" },
    create: { matchId: "match", gameNumber: 1, winnerTeamId: "a" },
  });
  assert.deepEqual(calls.find((c) => c.kind === "match")?.data, {
    where: { id: "match" },
    data: { statsFinalized: false },
    select: { updatedAt: true },
  });
});
test("outsiders, wrong-side players, missing and removed players fail before writing any stats", async () => {
  for (const roster of [
    [],
    [{ id: "a1", teamId: "b" }],
    [{ id: "a1", teamId: "outsider" }],
    [{ id: "a1", teamId: "a", deletedAt: new Date() }],
  ]) {
    const { tx, calls } = mockTransaction(roster);
    await assert.rejects(
      savePerformances(tx, match, validate([entry()])),
      /roster/,
    );
    assert.equal(calls.length, 0);
  }
});
test("all roster membership is checked before any performance replacement", async () => {
  const { tx, calls } = mockTransaction([{ id: "a1", teamId: "a" }]);
  await assert.rejects(
    savePerformances(
      tx,
      match,
      validate([entry(), entry({ playerId: "missing", side: "RED" })]),
    ),
  );
  assert.equal(calls.length, 0);
});
const player = (id: string, ign: string, tag = "FATE"): StatsPlayer => ({
  id,
  ign,
  teamId: "a",
  role: "MID",
  isSubstitute: id === "sub",
  team: { name: "Divine Gooners", tag },
});
test("unique exact roster names match with Unicode decoration and prefix/suffix squad tags", () => {
  const roster = [player("one", "Nephie"), player("sub", "Thorkel")];
  assert.equal(suggestPlayers("FATE Ｎｅｐｈｉｅ", roster).selected?.id, "one");
  assert.equal(suggestPlayers("Thorkel FATE", roster).selected?.id, "sub");
  assert.equal(
    suggestPlayers("✝AZAZEL✝ PL", [player("red", "AZAZEL", "PL")]).selected?.id,
    "red",
  );
});
test("fuzzy and ambiguous identities remain unselected for review", () => {
  const roster = [player("one", "Nephie"), player("two", "Nephie!")];
  assert.equal(suggestPlayers("Nephie", roster).selected, null);
  assert.equal(suggestPlayers("Neph1e", roster).selected, null);
  assert.ok(suggestPlayers("Neph1e", roster).suggestions.length);
  assert.equal(suggestPlayers("", roster).selected, null);
});
test("MLBB mirrored layout targets K/D/A on both sides, excluding gold", () => {
  const left = mlbbTextCells(0, false),
    right = mlbbTextCells(0, true);
  const centers = (cells: typeof left) =>
    cells.stats.map((cell) => Math.round((cell.x + cell.width / 2) * 1280));
  assert.deepEqual(centers(left), [409, 435, 460]);
  assert.deepEqual(centers(right), [819, 845, 870]);
  assert.ok(right.name.x > right.stats[2].x);
  assert.ok(mlbbTextCells(4, false).name.y < 0.8);
});
test("unreadable OCR cells stay empty; they are not guessed as zeros", () => {
  assert.equal(readStatCell(" 0\n"), 0);
  assert.equal(readStatCell("15"), 15);
  for (const value of ["", "O", "3 15", "2/3/9", "9.9", "-1"])
    assert.equal(readStatCell(value), "");
});
test("generic OCR rejoins split columns and removes textual hero and MVP labels", () => {
  const word = (text: string, x: number, y = 20): OcrWord => ({
    text,
    confidence: 90,
    bbox: { x0: x, x1: x + 30, y0: y, y1: y + 15 },
  });
  const words = [
    word("7", 290),
    word("Alice", 20),
    word("Layla", 80),
    word("MVP", 130),
    word("2", 210),
    word("3", 250),
    word("Bob", 20, 70),
    word("0/5/9", 100, 70),
  ];
  const rows = parseScoreboard(words, "RED", ["Layla"]);
  assert.deepEqual(
    rows.map((row) => [
      row.name,
      row.hero,
      row.kills,
      row.deaths,
      row.assists,
      row.isMvp,
      row.side,
    ]),
    [
      ["Alice", "Layla", 2, 3, 7, true, "RED"],
      ["Bob", "", 0, 5, 9, false, "RED"],
    ],
  );
});


test('reported FATE vs VLX scan keeps every score, even for unknown names and reversed teams', () => {
  const values = [[2,0,10],[1,1,8],[8,0,7],[1,1,10],[2,3,14],[1,5,1],[0,5,3],[2,5,2],[0,2,4],[2,7,2]];
  const names = ['FATE Lich','FATE Demon','FATE Selene','Unrecognized FATE','FATE Nephiz','Lunagoat VLX','M Mex','Asaralunaty VLX','YPEE NATION VLX','King of Dariness VLX'];
  const rows = values.map(([kills,deaths,assists],i) => ({ name:names[i], hero:'wrong OCR hero', kills,deaths,assists,side:i<5?'RED' as const:'BLUE' as const,isMvp:false,confidence:80,raw:'' }));
  const roster = [{...player('vlx-mid','Lunagoat','VLX'),teamId:'vlx'}, {...player('fate-gold','Gilgamesh'),teamId:'fate'}];
  const result = matchScoreboardRows(rows,roster,'vlx','fate');
  assert.deepEqual(result.map(row=>[row.kills,row.deaths,row.assists]),values);
  assert.equal(result[0].playerId,'');
  assert.equal(result[0].name,'FATE Lich');
  assert.equal(result[0].side,'RED');
  assert.equal(result[5].playerId,'vlx-mid');
  assert.ok(result.every(row=>row.hero===''));
  assert.deepEqual(result.map(row=>row.sourceName),names);
});

test('KDA-only saves do not overwrite an admin-selected hero',async()=>{
  const {tx,calls}=mockTransaction([{id:'a1',teamId:'a'}]);
  await savePerformances(tx,match,validate([entry({hero:undefined})]));
  const data=calls.find(call=>call.kind==='performance')!.data as {update:Record<string,unknown>;create:Record<string,unknown>};
  assert.equal(Object.hasOwn(data.update,'hero'),false);
  assert.equal(data.create.hero,'');
});
