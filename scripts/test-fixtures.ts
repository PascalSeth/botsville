import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultFixtureDate, fixtureDateKey, fixtureGroupName, fixtureTime, scheduledFixtures, splitFixturePoster, type FixtureGroup, type FixtureMatch } from '../lib/fixtures';
import { paginateFixtureRows, pngWithDpi } from '../lib/fixture-print';

const teamA = { id: 'a', name: 'Alpha', tag: 'A', logo: null };
const teamB = { id: 'b', name: 'Beta', tag: 'B', logo: null };
function match(id: string, patch: Partial<FixtureMatch> = {}): FixtureMatch {
  return { id, teamA, teamB, scheduledTime: '2026-12-04T21:00:00Z', status: 'UPCOMING', bestOf: 3, stage: 'Group A — Match 1', lobby: 'LOBBY_B', ...patch };
}

test('matchday dates and times stay in Ghana regardless of source offset', () => {
  assert.equal(fixtureDateKey('2026-12-05T00:30:00+03:00'), '2026-12-04');
  assert.match(fixtureTime('2026-12-05T00:30:00+03:00'), /9:30\s*PM/);
  assert.equal(defaultFixtureDate(['2026-12-03', '2026-12-06', '2026-12-04'], '2026-12-04'), '2026-12-04');
  assert.equal(defaultFixtureDate(['2026-12-03', '2026-12-06'], '2026-12-04'), '2026-12-06');
  assert.equal(defaultFixtureDate(['2026-12-03', '2026-12-02'], '2026-12-04'), '2026-12-03');
  assert.equal(defaultFixtureDate([]), '');
});

test('only resting, cancelled and undated slots are excluded, retaining undecided opponents', () => {
  const input = [match('late', { scheduledTime: '2026-12-04T22:00:00Z' }), match('rest', { status: 'RESTING' }), match('cancel', { status: 'CANCELLED' }), match('invalid', { scheduledTime: 'bad-date' }), match('tbd', { teamB: null }), match('played', { status: 'COMPLETED' })];
  const result = scheduledFixtures(input);
  assert.deepEqual(result.map(item => item.id), ['played', 'tbd', 'late']);
  assert.equal(input[0].id, 'late', 'The source schedule must not be mutated.');
});

test('group filters use explicit stages and only infer membership for group-stage fixtures', () => {
  const groups: FixtureGroup[] = [{ id: 'g1', name: 'Group A', teams: [{ team: teamA }, { team: teamB }] }, { id: 'g2', name: 'Group A2', teams: [] }];
  assert.equal(fixtureGroupName(match('a'), groups), 'Group A');
  assert.equal(fixtureGroupName(match('a2', { stage: 'Group A2 — Match 3' }), groups), 'Group A2');
  assert.equal(fixtureGroupName(match('final', { stage: 'Grand Final', bracketType: 'GRAND_FINAL' }), groups), '');
  assert.equal(fixtureGroupName(match('group', { stage: null, bracketType: 'GROUP_STAGE' }), groups), 'Group A');
});

test('only assigned broadcasts auto-feature and every fixture appears exactly once', () => {
  const input = [match('self', { streamUrl: 'https://example.com/stream', status: 'LIVE' }), match('b1', { lobby: 'LOBBY_A' }), match('b2', { lobby: 'LOBBY_A' }), match('b3', { lobby: 'LOBBY_A' })];
  const result = splitFixturePoster(input, null);
  assert.deepEqual(result.featured.map(item => item.id), ['b1', 'b2']);
  assert.equal(result.remainingLabel, 'More fixtures', 'A third broadcast must not be labelled self-hosted.');
  const ids = [...result.featured, ...result.remaining].map(item => item.id);
  assert.equal(ids.length, input.length);
  assert.equal(new Set(ids).size, input.length);
  assert.equal(splitFixturePoster([input[0]], null).featured.length, 0);
});

test('poster spotlights do not change the stored broadcast assignments', () => {
  const input = [match('self'), match('broadcast', { lobby: 'LOBBY_A' })];
  const result = splitFixturePoster(input, ['self']);
  assert.deepEqual(result.featured.map(item => item.id), ['self']);
  assert.equal(result.remainingLabel, 'More fixtures');
  assert.equal(input[0].lobby, 'LOBBY_B');
  assert.equal(splitFixturePoster(input, []).featured.length, 0);
});

test('A4 overflow keeps every fixture in order, including a row exactly at the page boundary', () => {
  const rows = Array.from({ length: 30 }, (_, id) => ({ id, height: id === 4 ? 93 : 62 }));
  const pages = paginateFixtureRows(rows, 341, 890);
  assert.equal(pages[0].length, 5);
  assert.deepEqual(pages.flat(), rows);
  pages.forEach((page, i) => assert.ok(page.reduce((sum, row) => sum + row.height, 0) <= (i ? 890 : 341)));
  assert.deepEqual(paginateFixtureRows([{ height: 62 }], 0, 890), [[], [{ height: 62 }]]);
  assert.deepEqual(paginateFixtureRows([], 0, 890), [[]]);
  assert.throws(() => paginateFixtureRows([{ height: 891 }], 0, 890), /too tall/);
});

test('PNG export replaces resolution with 300 DPI while preserving encoded image data', () => {
  const original = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7N8AAAAASUVORK5CYII=', 'base64');
  const result = Buffer.from(pngWithDpi(pngWithDpi(original, 96)));
  const chunks = (buffer: Buffer) => {
    const list: { type: string; bytes: Buffer }[] = [];
    for (let i = 8; i < buffer.length;) {
      const end = i + buffer.readUInt32BE(i) + 12;
      list.push({ type: buffer.toString('ascii', i + 4, i + 8), bytes: buffer.subarray(i, end) });
      i = end;
    }
    return list;
  };
  const physical = chunks(result).filter(chunk => chunk.type === 'pHYs');
  assert.equal(physical.length, 1);
  // 11811 pixels per metre on both axes; metre unit and standard PNG CRC.
  assert.equal(physical[0].bytes.subarray(8).toString('hex'), '00002e2300002e230178a53f76');
  assert.deepEqual(chunks(result).filter(chunk => chunk.type !== 'pHYs'), chunks(original));
  assert.throws(() => pngWithDpi(new Uint8Array([1, 2, 3])), /Invalid PNG/);
});
