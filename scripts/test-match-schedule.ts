import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMatchSchedulePage } from '../lib/match-schedule';

const dayOne = [
  { id: 'velocity-divine', scheduledAt: '2026-11-30T20:00:00Z', lobby: 'LOBBY_B' as const, status: 'COMPLETED', flyerUrl: 'flyer.jpg' },
  { id: 'dark-familia', scheduledAt: '2026-11-30T20:00:00Z', lobby: 'LOBBY_B' as const, status: 'COMPLETED' },
  { id: 'gpow-akatsuki', scheduledAt: '2026-11-30T20:00:00Z', lobby: 'LOBBY_B' as const, status: 'COMPLETED' },
  { id: 'orbit-autobots', scheduledAt: '2026-11-30T20:00:00Z', lobby: 'LOBBY_B' as const, status: 'COMPLETED' },
  { id: 'valhalla-epitome', scheduledAt: '2026-11-30T20:00:00Z', lobby: 'LOBBY_B' as const, status: 'COMPLETED' },
  { id: 'primelords-ruutz', scheduledAt: '2026-11-30T21:00:00Z', lobby: 'LOBBY_A' as const, status: 'COMPLETED' },
  { id: 'aura-xtreme', scheduledAt: '2026-11-30T22:00:00Z', lobby: 'LOBBY_A' as const, status: 'COMPLETED' },
];

test('30 November shows both assigned broadcasts and all five off-stream series on one page', () => {
  const result = getMatchSchedulePage(dayOne, 1);
  assert.deepEqual(result.featured.map(m => m.id), ['primelords-ruutz', 'aura-xtreme']);
  assert.deepEqual(result.remaining.map(m => m.id), dayOne.slice(0, 5).map(m => m.id));
  assert.equal(result.totalPages, 1);
  assert.equal(result.startIndex, 1);
  assert.equal(result.endIndex, 7);
});

test('status, flyers and bracket stage never promote off-stream fixtures to featured', () => {
  const result = getMatchSchedulePage(dayOne.map(m => ({ ...m, status: 'LIVE', stage: 'Grand Final' })).filter(m => m.lobby === 'LOBBY_B'), 1);
  assert.equal(result.featured.length, 0);
  assert.equal(result.remaining.length, 5);
  const unassigned = getMatchSchedulePage([{ id: 'no-lobby', scheduledAt: '2026-12-01T21:00:00Z' }], 1);
  assert.equal(unassigned.featured.length, 0);
  assert.equal(unassigned.remaining.length, 1);
});

test('completed broadcasts retain both spots and chronological order when a later broadcast is live', () => {
  const reversed = [...dayOne].reverse().map((m, i) => ({ ...m, status: i === 0 ? 'LIVE' : 'COMPLETED' }));
  const result = getMatchSchedulePage(reversed, 1);
  assert.deepEqual(result.featured.map(m => m.id), ['primelords-ruutz', 'aura-xtreme']);
  assert.equal(reversed[0].id, 'aura-xtreme', 'Rendering must not reorder the source data.');
});

test('all-days pagination renders all 91 fixtures once and retains featured cards on every page', () => {
  const matches = Array.from({ length: 13 }, (_, round) => dayOne.map(m => ({ ...m, id: `${round}-${m.id}` }))).flat();
  const seen: string[] = [];
  for (let page = 1; page <= 13; page++) {
    const result = getMatchSchedulePage(matches, page);
    assert.equal(result.featured.length, 2);
    assert.equal(result.remaining.length, 5);
    assert.equal(result.totalPages, 13);
    assert.equal(result.endIndex, page * 7);
    seen.push(...result.featured.map(m => m.id), ...result.remaining.map(m => m.id));
  }
  assert.equal(seen.length, 91);
  assert.equal(new Set(seen).size, 91);
});

test('empty filters and a reduced result set keep page bounds and counts correct', () => {
  const empty = getMatchSchedulePage([], 12);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  const reduced = getMatchSchedulePage(dayOne, 12);
  assert.equal(reduced.currentPage, 1);
  assert.equal(reduced.featured.length, 2);
  assert.equal(getMatchSchedulePage(dayOne, 0).currentPage, 1);
});
