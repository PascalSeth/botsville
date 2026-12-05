export const FIXTURE_ROLES = ['SUPER_ADMIN', 'TOURNAMENT_ADMIN', 'REFEREE', 'COMMENTATOR', 'STREAMER', 'CONTENT_ADMIN', 'EDITOR'];

export interface FixtureTeam {
  id: string;
  name: string;
  tag: string;
  logo: string | null;
}

export interface FixtureMatch {
  id: string;
  scheduledTime: string;
  status: string;
  stage: string | null;
  bracketType?: string | null;
  lobby?: string;
  playDay?: number | null;
  bestOf: number;
  teamA: FixtureTeam;
  teamB: FixtureTeam | null;
  streamUrl?: string | null;
}

export interface FixtureGroup {
  id: string;
  name: string;
  teams: Array<{ teamId?: string; team: FixtureTeam }>;
}

export interface FixtureTournament {
  id: string;
  name: string;
  status: string;
  season?: { name: string };
  groups?: FixtureGroup[];
}

export function fixtureDateKey(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

export function fixtureDateLabel(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra',
  });
}

export function fixtureTime(value: string) {
  return new Date(value).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Accra' }).toUpperCase();
}

export function scheduledFixtures(matches: FixtureMatch[]) {
  return matches.filter(match => !['CANCELLED', 'RESTING'].includes(match.status) && fixtureDateKey(match.scheduledTime))
    .slice().sort((a, b) => Date.parse(a.scheduledTime) - Date.parse(b.scheduledTime) || a.id.localeCompare(b.id));
}

export function defaultFixtureDate(dates: string[], today = new Date().toISOString().slice(0, 10)) {
  const sorted = [...dates].sort();
  return sorted.find(date => date >= today) || sorted[sorted.length - 1] || '';
}

export function fixtureGroupName(match: FixtureMatch, groups: FixtureGroup[]) {
  const stage = (match.stage || '').trim();
  const explicit = [...groups].sort((a, b) => b.name.length - a.name.length).find(group => {
    const suffix = stage.slice(group.name.length);
    return stage.toLowerCase().startsWith(group.name.toLowerCase()) && (!suffix || /^[\s:—–/\-]/.test(suffix));
  });
  if (explicit) return explicit.name;
  if (match.bracketType !== 'GROUP_STAGE') return '';
  return groups.find(group => {
    const ids = new Set(group.teams.map(entry => entry.teamId || entry.team.id));
    return ids.has(match.teamA.id) && (!match.teamB || ids.has(match.teamB.id));
  })?.name || '';
}

export function splitFixturePoster(matches: FixtureMatch[], selectedIds: string[] | null) {
  const sorted = scheduledFixtures(matches);
  // Broadcast assignments are authoritative; a stream link or result is not an assignment.
  const ids = new Set((selectedIds ?? sorted.filter(match => match.lobby === 'LOBBY_A').map(match => match.id)).slice(0, 2));
  const featured = sorted.filter(match => ids.has(match.id));
  const remaining = sorted.filter(match => !ids.has(match.id));
  return { featured, remaining, remainingLabel: remaining.every(match => match.lobby === 'LOBBY_B') ? 'Self-hosted fixtures' : 'More fixtures' };
}

export interface FixturePosterOptions {
  tournamentName: string;
  seasonName: string;
  date: string;
  groupLabel: string;
  featured: FixtureMatch[];
  remaining: FixtureMatch[];
  remainingLabel: string;
  theme: 'red' | 'gold';
  channel: string;
  logo: string;
  portraits: Record<string, string>;
}
