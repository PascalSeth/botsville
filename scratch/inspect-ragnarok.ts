import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { PrismaClient } from '../app/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, connectionTimeoutMillis: 10000 }) });
async function main() {
  const seasons = await prisma.season.findMany({ select: { id: true, name: true, status: true, startDate: true, endDate: true }, orderBy: { startDate: 'desc' } });
  const tournaments = await prisma.tournament.findMany({ where: { deletedAt: null }, select: { id: true, seasonId: true, name: true, format: true, date: true, status: true, _count: { select: { matches: true, registrations: true } } }, orderBy: { date: 'desc' } });
  console.log(JSON.stringify({ seasons, tournaments }, null, 2));
  const targets = tournaments.filter(t => /ragn/i.test(t.name) || seasons.some(s => /(?:season\s*3\b|s3\b)/i.test(s.name) && s.id === t.seasonId));
  for (const target of targets) {
    const tournament = await prisma.tournament.findUnique({ where: { id: target.id }, include: {
      stages: { include: { rounds: true }, orderBy: { order: 'asc' } },
      registrations: { select: { id: true, teamId: true, status: true, seed: true, isEliminated: true, team: { select: { id: true, name: true, tag: true } } } },
      groups: { include: { teams: { select: { teamId: true } } } },
      fixtureDraft: true,
      matches: { orderBy: { scheduledTime: 'asc' }, select: { id: true, teamAId: true, teamBId: true, scheduledTime: true, status: true, scoreA: true, scoreB: true, stage: true, bestOf: true, round: true, lobby: true, playDay: true, bracketType: true, winnerId: true, statsFinalized: true, streamUrl: true, teamA: { select: { name: true } }, teamB: { select: { name: true } } } },
    } });
    if (!tournament) continue;
    writeFileSync(`scratch/ragnarok-${target.id}.json`, JSON.stringify(tournament, null, 2));
    const { matches } = tournament;
    console.log(JSON.stringify({ name: tournament.name, date: tournament.date, results: matches.filter(m => m.status !== 'UPCOMING' || m.scoreA || m.scoreB).map(m => ({ id: m.id, a: m.teamA?.name ?? 'TBD', b: m.teamB?.name ?? 'TBD', at: m.scheduledTime, status: m.status, score: `${m.scoreA}-${m.scoreB}`, finalized: m.statsFinalized, round: m.round, lobby: m.lobby, day: m.playDay })) }, null, 2));
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
