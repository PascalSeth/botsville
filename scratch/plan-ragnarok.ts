import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = 'scratch/ragnarok-8ab40749-5f43-4132-9a62-1805add84796.json';
const t = JSON.parse(readFileSync(source, 'utf8'));
type Match = typeof t.matches[number];
const teams: { id: string; name: string; tag: string }[] = t.registrations.map((r: typeof t.registrations[number]) => r.team);
const ids = teams.map(team => team.id);
const rounds: Match[][] = Array.from({ length: 13 }, (_, i) => t.matches.filter((m: Match) => m.round === i + 1));
assert.equal(t.matches.length, 91);
assert.equal(teams.length, 14);
assert.ok(rounds.every(matches => matches.length === 7 && new Set(matches.flatMap(m => [m.teamAId, m.teamBId])).size === 14));
type Option = { early: Match; late: Match; a: number[]; b: number[] };
const options: Option[][] = rounds.map((matches, round) => {
  const choices: Option[] = [];
  for (const early of matches) for (const late of matches) {
    if (early.id === late.id) continue;
    if (round === 0 && (early.id !== '1fefd2e9-efc5-4154-a9b4-71d668d515d1' || late.id !== '88e07fb9-9eec-48f4-9c90-0bcd236d58a2')) continue;
    choices.push({ early, late, a: [ids.indexOf(early.teamAId), ids.indexOf(early.teamBId)], b: [ids.indexOf(late.teamAId), ids.indexOf(late.teamBId)] });
  }
  return choices;
});
type State = { counts: number[]; early: number[]; last: number[]; choices: Option[]; score: number };
let beam: State[] = [{ counts: Array(14).fill(0), early: Array(14).fill(0), last: Array(14).fill(-1), choices: [], score: 0 }];
for (let round = 0; round < 13; round++) {
  const candidates: State[] = [];
  for (const state of beam) for (const option of options[round]) {
    const featured = [...option.a, ...option.b];
    // No repeated appearance in the first three matchdays, and no back-to-back broadcasts.
    if (featured.some(i => (round < 3 && state.counts[i] > 0) || (round > 0 && state.last[i] === round - 1))) continue;
    const counts = [...state.counts], early = [...state.early], last = [...state.last];
    for (const i of featured) { counts[i]++; last[i] = round; }
    for (const i of option.a) early[i]++;
    if (counts.some((n, i) => n > 4 || early[i] > 2 || n - early[i] > 2 || n + 12 - round < 3 || (round >= 3 && n === 0) || round - last[i] > 5)) continue;
    const score = counts.reduce((sum, n, i) => sum + n * n * 30 + (round - last[i]) ** 2 * 3 + (early[i] - n / 2) ** 2, 0);
    candidates.push({ counts, early, last, choices: [...state.choices, option], score });
  }
  candidates.sort((a, b) => a.score - b.score);
  beam = candidates.slice(0, 6000);
  console.log(`Round ${round + 1}: ${candidates.length} candidates`);
  assert.ok(beam.length, 'No fair schedule found.');
}
const selected = beam[0];
const dates: string[] = [];
const date = new Date('2026-11-30T00:00:00Z');
while (dates.length < 13) {
  if (t.playDaysPerWeek.includes(date.getUTCDay())) dates.push(date.toISOString().slice(0, 10));
  date.setUTCDate(date.getUTCDate() + 1);
}
const updates = rounds.flatMap((matches, round) => matches.map(m => {
  const slot = selected.choices[round].early.id === m.id ? 21 : selected.choices[round].late.id === m.id ? 22 : 20;
  return { id: m.id, teamAId: m.teamAId, teamBId: m.teamBId, teamA: m.teamA.name.trim(), teamB: m.teamB.name.trim(), round: round + 1, playDay: round + 1, lobby: slot === 20 ? 'LOBBY_B' : 'LOBBY_A', scheduledTime: `${dates[round]}T${slot}:00:00.000Z` };
}));
const exposure = teams.map((team, i) => ({ name: team.name.trim(), tag: team.tag, featured: selected.counts[i], at21: selected.early[i], at22: selected.counts[i] - selected.early[i], days: selected.choices.flatMap((c, r) => [...c.a, ...c.b].includes(i) ? [r + 1] : []) }));
assert.ok(exposure.every(team => team.featured >= 3 && team.featured <= 4 && Math.abs(team.at21 - team.at22) <= 1));
assert.equal(exposure.filter(team => team.featured === 4).length, 10);
assert.ok(exposure.every(team => team.days[0] <= 4));
assert.equal(new Set(updates.map(m => [m.teamAId, m.teamBId].sort().join(':'))).size, 91);
for (const day of dates) {
  const matches = updates.filter(m => m.scheduledTime.startsWith(day));
  assert.equal(matches.filter(m => m.lobby === 'LOBBY_A').length, 2);
  assert.equal(matches.filter(m => m.lobby === 'LOBBY_B').length, 5);
}
const plan = { tournamentId: t.id, source, startDate: updates[0].scheduledTime.slice(0, 10) + 'T20:00:00.000Z', lastMatch: dates.at(-1) + 'T22:00:00.000Z', dates, exposure, updates };
writeFileSync('scratch/ragnarok-plan.json', JSON.stringify(plan, null, 2));
console.log(JSON.stringify({ dates, exposure, broadcast: updates.filter(m => m.lobby === 'LOBBY_A') }, null, 2));
