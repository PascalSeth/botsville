/**
 * Apply the reviewed Season 3 timetable without recreating fixtures or results.
 * Default: validate the local plan. --apply: back up, lock, update, verify, commit.
 * --verify: read back the published timetable. Requires the local snapshot/plan.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PrismaClient, type Prisma } from '../app/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Redis } from '@upstash/redis';

type Fixture = { id: string; teamAId: string; teamBId: string; teamA: string; teamB: string; round: number; playDay: number; lobby: 'LOBBY_A' | 'LOBBY_B'; scheduledTime: string };
type Exposure = { name: string; tag: string; featured: number; at21: number; at22: number; days: number[] };
type Plan = { tournamentId: string; source: string; startDate: string; lastMatch: string; dates: string[]; exposure: Exposure[]; updates: Fixture[] };
const plan: Plan = JSON.parse(readFileSync('scratch/ragnarok-plan.json', 'utf8'));
const baseline = JSON.parse(readFileSync(plan.source, 'utf8')) as {
  id: string; seasonId: string; updatedAt: string; playDaysPerWeek: number[];
  registrations: { teamId: string; status: string }[];
  matches: { id: string; teamAId: string; teamBId: string; scheduledTime: string; lobby: string; round: number; playDay: number; status: string; scoreA: number; scoreB: number; winnerId: string | null; statsFinalized: boolean }[];
};
const rules = [
  '14 teams compete in one single round-robin group. Every team plays 13 best-of-three series; the top eight qualify for playoffs.',
  'Group matchdays run on Monday, Wednesday, Friday, Saturday and Sunday, from 30 November to 18 December 2026.',
  'All times are Ghana time (GMT / UTC). Five off-stream series start simultaneously at 8 pm in separate game rooms.',
  'Two featured series are broadcast each matchday, scheduled for 9 pm and 10 pm. The second broadcast follows the first if it overruns.',
  'Every team has a featured appearance by matchday four and three or four featured appearances across the group stage. No team is featured on consecutive matchdays.',
  'The 9 pm and 10 pm slots are balanced for each team, with a difference of at most one appearance.',
];

function validate() {
  assert.equal(plan.tournamentId, '8ab40749-5f43-4132-9a62-1805add84796');
  assert.equal(plan.tournamentId, baseline.id);
  assert.equal(plan.startDate, '2026-11-30T20:00:00.000Z');
  assert.equal(plan.lastMatch, '2026-12-18T22:00:00.000Z');
  assert.equal(plan.dates.length, 13);
  assert.equal(plan.updates.length, 91);
  assert.equal(new Set(plan.updates.map(m => m.id)).size, 91);
  assert.equal(new Set(plan.updates.map(m => [m.teamAId, m.teamBId].sort().join(':'))).size, 91);
  const teams = baseline.registrations.filter(r => r.status === 'APPROVED').map(r => r.teamId).sort();
  assert.equal(teams.length, 14);
  for (const [index, date] of plan.dates.entries()) {
    assert.ok(baseline.playDaysPerWeek.includes(new Date(`${date}T00:00:00Z`).getUTCDay()));
    if (index) assert.ok(date > plan.dates[index - 1]);
    const matches = plan.updates.filter(m => m.playDay === index + 1);
    assert.equal(matches.length, 7);
    assert.deepEqual(matches.flatMap(m => [m.teamAId, m.teamBId]).sort(), teams);
    assert.equal(matches.filter(m => m.lobby === 'LOBBY_A').length, 2);
    assert.equal(matches.filter(m => m.lobby === 'LOBBY_B').length, 5);
    assert.deepEqual(matches.map(m => m.scheduledTime.slice(11, 16)).sort(), ['20:00', '20:00', '20:00', '20:00', '20:00', '21:00', '22:00']);
    for (const match of matches) {
      assert.equal(match.scheduledTime.slice(0, 10), date);
      assert.equal(match.round, index + 1);
      assert.equal(match.lobby, match.scheduledTime.slice(11, 13) === '20' ? 'LOBBY_B' : 'LOBBY_A');
      const old = baseline.matches.find(m => m.id === match.id)!;
      assert.ok(old, 'A fixture cannot be added or replaced.');
      assert.deepEqual([match.teamAId, match.teamBId, match.round, match.playDay], [old.teamAId, old.teamBId, old.round, old.playDay]);
    }
  }
  const counts: number[] = [];
  for (const teamId of teams) {
    const matches = plan.updates.filter(m => m.teamAId === teamId || m.teamBId === teamId);
    assert.equal(matches.length, 13);
    const broadcasts = matches.filter(m => m.lobby === 'LOBBY_A').sort((a, b) => a.playDay - b.playDay);
    counts.push(broadcasts.length);
    assert.ok([3, 4].includes(broadcasts.length));
    assert.ok(broadcasts[0].playDay <= 4);
    assert.ok(broadcasts.every((m, i) => !i || m.playDay > broadcasts[i - 1].playDay + 1));
    const early = broadcasts.filter(m => m.scheduledTime.slice(11, 13) === '21').length;
    assert.ok(Math.abs(2 * early - broadcasts.length) <= 1);
  }
  assert.equal(counts.filter(count => count === 4).length, 10);
  assert.deepEqual(plan.updates.filter(m => m.playDay === 1 && m.lobby === 'LOBBY_A').map(m => m.id).sort(), ['1fefd2e9-efc5-4154-a9b4-71d668d515d1', '88e07fb9-9eec-48f4-9c90-0bcd236d58a2'].sort());
  console.log('Validated: 91 original pairings; 13 matchdays; 2 featured + 5 off-stream daily; one series per team per day; 3–4 broadcasts per team; both slots balanced; everyone featured by day 4.');
}

function renderReport(applied: boolean) {
  const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const pair = (m: Fixture) => `${escape(m.teamA)} <span class="vs">vs</span> ${escape(m.teamB)}`;
  const dateLabel = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const rows = plan.dates.map((date, i) => {
    const matches = plan.updates.filter(m => m.playDay === i + 1);
    return `<tr><th>${i + 1}<small>${dateLabel(date)}</small></th><td>${pair(matches.find(m => m.scheduledTime.slice(11, 13) === '21')!)}</td><td>${pair(matches.find(m => m.scheduledTime.slice(11, 13) === '22')!)}</td><td><details><summary>Five series at 8 pm</summary><ul>${matches.filter(m => m.lobby === 'LOBBY_B').map(m => `<li>${pair(m)}</li>`).join('')}</ul></details></td></tr>`;
  }).join('');
  const exposure = [...plan.exposure].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<tr><th>${escape(t.name)}</th><td>${t.featured}</td><td>${t.at21}</td><td>${t.at22}</td><td>${t.days.map(d => dateLabel(plan.dates[d - 1])).join(', ')}</td></tr>`).join('');
  const results = baseline.matches.filter(m => m.status === 'COMPLETED').map(m => `<li>${pair(plan.updates.find(p => p.id === m.id)!)} <b>${m.scoreA}–${m.scoreB}</b></li>`).join('');
  writeFileSync('plans/season-3-ragnarok.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Botsville Season 3 — Ragnarok</title><style>
  :root{color-scheme:dark;font-family:system-ui,sans-serif;background:#10151d;color:#eef2f6}body{max-width:1180px;margin:40px auto;padding:0 24px 60px;line-height:1.6}h1{font-size:clamp(30px,5vw,52px);line-height:1.1;margin:10px 0}h2{margin-top:36px;font-size:24px}.eyebrow,.accent{color:#ffd27c}p{max-width:900px;color:#c9d2dd}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:28px 0}.card{background:#192330;padding:20px;border-radius:12px}.card b{display:block;font-size:28px;color:#ffd27c}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:14px;text-align:left;border-bottom:1px solid #2e3948;vertical-align:top}thead{background:#1c2838}tbody tr:nth-child(even){background:#151e29}small{display:block;font-weight:400;white-space:nowrap;color:#b6c3d1}.vs{color:#91a0b2;font-size:12px}summary{cursor:pointer;color:#ffd27c;white-space:nowrap}li{margin:6px 0}.note{border-left:3px solid #ffd27c;padding:12px 18px;background:#192330}@media(max-width:700px){.cards{grid-template-columns:repeat(2,1fr)}body{padding:0 16px}th,td{padding:10px}}@media print{:root{color-scheme:light;background:#fff;color:#111}p,small,.vs{color:#333}.scroll{overflow:visible}.card,thead,tbody tr:nth-child(even),.note{background:#f1f3f5}.card b,.eyebrow,.accent{color:#654800}details>ul{display:block}body{margin:0;padding:0}tr{break-inside:avoid}}
  </style></head><body><span class="eyebrow">BOTSVILLE / SEASON 3 / ${applied ? 'APPLIED & VERIFIED' : 'VALIDATED SCHEDULE'}</span><h1>Ragnarok. Every team gets the spotlight.</h1><p>30 November – 18 December 2026 · All times Ghana / GMT (UTC). Monday, Wednesday, Friday, Saturday and Sunday.</p><div class="cards"><div class="card"><b>14</b>teams, one group</div><div class="card"><b>91</b>best-of-three series</div><div class="card"><b>26</b>featured broadcasts</div><div class="card"><b>8</b>playoff places</div></div>
  <h2>Format and broadcast policy</h2><p>Keep the single round robin: each team plays every opponent once, for 13 series each. All 91 original pairings and recorded results are preserved. Each matchday has five simultaneous off-stream series at 8 pm, then two featured broadcasts at 9 pm and 10 pm. Off-stream series need five separate game rooms.</p><p>All 14 teams receive their first feature by 5 December. Each team receives three or four features, with balanced early and late slots and no consecutive matchday features. The 26 broadcasts provide 52 team appearances, so equal totals are mathematically impossible: ten teams receive four and four receive three. The four teams with three are Autobots Genesis, Epitome, DiViNE GOONERS and RUUTZ ORIJIN.</p><p class="note">A best-of-three series may run past an hour. The 10 pm fixture should follow the first broadcast if it overruns. Any later feature swap must preserve each team's three-appearance minimum and time-slot balance.</p>
  <h2>Full matchday schedule</h2><div class="scroll"><table><thead><tr><th>Day / date</th><th>9 pm · Featured</th><th>10 pm · Featured</th><th>8 pm · Off-stream</th></tr></thead><tbody>${rows}</tbody></table></div>
  <h2>Team exposure audit</h2><div class="scroll"><table><thead><tr><th>Team</th><th>Features</th><th>9 pm</th><th>10 pm</th><th>Featured dates</th></tr></thead><tbody>${exposure}</tbody></table></div>
  <h2>Opening results checked on 1 December</h2><ul>${results}</ul><p>Results and match statuses are retained as recorded. At inspection, all seven results were marked completed but their statistics-finalization flags were still false; the existing playoff gate requires finalization before advancement.</p>
  <h2>Playoff recommendation — not yet scheduled</h2><p>The current eight qualification places stay in place. A suitable continuation is a seeded single-elimination bracket: 1 vs 8 and 4 vs 5 on one side, 2 vs 7 and 3 vs 6 on the other. Suggested broadcast dates: quarterfinals on 19–20 December (two per night), semifinals on 21 December (two), and the grand final on 23 December. These dates and playoff series lengths remain proposals; no playoff fixtures have been created.</p><p>Keep the current standard points system. A published tiebreak order is still needed: the database currently has none. Agree the head-to-head, game-difference and unresolved-tie rules before the final standings are used for seeding.</p>
  <h2>What changed</h2><p>The stored start was 27 November, with seven series 25 minutes apart and every fixture assigned to the broadcast lobby. The revised timetable starts on 30 November, uses the confirmed 8/9/10 pm windows, assigns 26 series to broadcast and 65 off-stream, and ends on 18 December. Tournament, group-stage and round date metadata are aligned with the fixtures.</p></body></html>`);
}

function resultState(m: { status: string; scoreA: number; scoreB: number; winnerId: string | null; statsFinalized: boolean }) {
  return { status: m.status, scoreA: m.scoreA, scoreB: m.scoreB, winnerId: m.winnerId, statsFinalized: m.statsFinalized };
}

async function verify(db: Prisma.TransactionClient) {
  const tournament = await db.tournament.findUniqueOrThrow({ where: { id: plan.tournamentId }, include: { season: true, matches: true, stages: { include: { rounds: true } } } });
  assert.equal(tournament.date.toISOString(), plan.startDate);
  assert.equal(tournament.season.startDate.toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(tournament.matches.length, 91);
  for (const update of plan.updates) {
    const actual = tournament.matches.find(m => m.id === update.id)!;
    assert.ok(actual);
    assert.equal(actual.scheduledTime.toISOString(), update.scheduledTime);
    assert.equal(actual.lobby, update.lobby);
    assert.equal(actual.round, update.round);
    assert.equal(actual.playDay, update.playDay);
    assert.deepEqual([actual.teamAId, actual.teamBId], [update.teamAId, update.teamBId]);
    assert.deepEqual(resultState(actual), resultState(baseline.matches.find(m => m.id === actual.id)!));
  }
  const stage = tournament.stages.find(s => s.stageType === 'GROUP_STAGE')!;
  assert.equal(stage.startsAt?.toISOString(), plan.startDate);
  assert.equal(stage.endsAt?.toISOString(), plan.lastMatch);
  assert.equal(stage.teamsAdvancingPerGroup, 8);
  for (const round of stage.rounds) {
    const date = plan.dates[round.number - 1];
    assert.equal(round.startsAt?.toISOString(), `${date}T20:00:00.000Z`);
    assert.equal(round.endsAt?.toISOString(), `${date}T22:00:00.000Z`);
  }
  return { matches: tournament.matches.length, broadcasts: tournament.matches.filter(m => m.lobby === 'LOBBY_A').length, offStream: tournament.matches.filter(m => m.lobby === 'LOBBY_B').length, preservedResults: tournament.matches.filter(m => m.status === 'COMPLETED').length, firstMatch: plan.startDate, lastMatch: plan.lastMatch };
}

async function main() {
  validate();
  if (!process.argv.includes('--apply') && !process.argv.includes('--verify')) { renderReport(false); return; }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, connectionTimeoutMillis: 10000 }) });
  try {
    if (process.argv.includes('--apply')) {
      await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM tournaments WHERE id = ${plan.tournamentId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM matches WHERE "tournamentId" = ${plan.tournamentId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM seasons WHERE id = ${baseline.seasonId} FOR UPDATE`;
        const before = await tx.tournament.findUniqueOrThrow({ where: { id: plan.tournamentId }, include: { season: true, matches: true, stages: { include: { rounds: true } }, registrations: true } });
        assert.equal(before.updatedAt.toISOString(), baseline.updatedAt, 'Tournament settings changed; refresh the plan.');
        assert.equal(before.matches.length, 91);
        assert.deepEqual(before.registrations.filter(r => r.status === 'APPROVED').map(r => r.teamId).sort(), baseline.registrations.filter(r => r.status === 'APPROVED').map(r => r.teamId).sort());
        assert.equal(before.stages.length, 1);
        assert.equal(before.stages[0].rounds.length, 13);
        for (const match of before.matches) {
          const old = baseline.matches.find(m => m.id === match.id)!;
          assert.ok(old);
          assert.equal(match.scheduledTime.toISOString(), old.scheduledTime, 'The schedule changed; refresh the plan.');
          assert.equal(match.lobby, old.lobby);
          assert.deepEqual(resultState(match), resultState(old), 'Results changed; refresh the snapshot before applying.');
        }
        const backup = `scratch/ragnarok-backup-${Date.now()}.json`;
        writeFileSync(backup, JSON.stringify(before, null, 2), { flag: 'wx' });
        console.log(`Backup saved: ${backup}`);
        for (const update of plan.updates) {
          await tx.match.update({ where: { id: update.id }, data: { scheduledTime: new Date(update.scheduledTime), lobby: update.lobby, playDay: update.playDay } });
        }
        await tx.tournament.update({ where: { id: plan.tournamentId }, data: { date: new Date(plan.startDate), description: 'RAGNAROK: 14 teams, one best-of-three round robin, and eight playoff places. Group stage: 30 November–18 December 2026. Each matchday has five off-stream series at 8 pm and featured broadcasts at 9 pm and 10 pm, Ghana time. Every team receives three or four broadcast appearances, with its first by 5 December.', rules: [...new Set([...before.rules, ...rules])] } });
        await tx.season.update({ where: { id: baseline.seasonId }, data: { startDate: new Date('2026-11-30T00:00:00Z') } });
        await tx.tournamentStage.update({ where: { id: before.stages[0].id }, data: { startsAt: new Date(plan.startDate), endsAt: new Date(plan.lastMatch) } });
        for (const round of before.stages[0].rounds) {
          const date = plan.dates[round.number - 1];
          await tx.round.update({ where: { id: round.id }, data: { startsAt: new Date(`${date}T20:00:00Z`), endsAt: new Date(`${date}T22:00:00Z`) } });
        }
        // Check all other match fields, including detailed scores and progression, unchanged.
        const after = await tx.match.findMany({ where: { tournamentId: plan.tournamentId } });
        const stable = (match: (typeof after)[number]) => Object.fromEntries(Object.entries(match).filter(([key]) => !['scheduledTime', 'lobby', 'playDay', 'updatedAt'].includes(key)));
        for (const match of after) assert.deepEqual(stable(match), stable(before.matches.find(m => m.id === match.id)!));
        console.log(JSON.stringify(await verify(tx)));
      }, { timeout: 60000, maxWait: 15000 });
      if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
        const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
        const keys = new Set<string>();
        for (const pattern of [`tournament:matches:${plan.tournamentId}:*`, 'tournaments:*', 'seasons:*', `tournament:${plan.tournamentId}*`, `season:${baseline.seasonId}*`]) {
          for (const key of await redis.keys(pattern)) keys.add(key);
        }
        if (keys.size) await redis.del(...keys);
        console.log(`Invalidated ${keys.size} cached entries.`);
      }
    }
    console.log('Database readback:', JSON.stringify(await verify(prisma)));
    renderReport(true);
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
