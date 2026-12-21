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
  teamA: FixtureTeam | null;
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

export type FixtureStageCategory = 'Group Stage' | 'Playoffs' | 'Other';

const PLAYOFF_BRACKET_TYPES = new Set([
  'WINNER_BRACKET',
  'LOSER_BRACKET',
  'GRAND_FINAL',
  'BRACKET_RESET',
  'SINGLE_ELIMINATION',
]);

export function fixtureStageCategory(match: Pick<FixtureMatch, 'stage' | 'bracketType'>): FixtureStageCategory {
  if (match.bracketType === 'GROUP_STAGE') return 'Group Stage';
  if (match.bracketType && PLAYOFF_BRACKET_TYPES.has(match.bracketType)) return 'Playoffs';
  const stage = (match.stage || '').trim();
  if (!stage) return 'Other';
  if (/^group\b|group stage/i.test(stage)) return 'Group Stage';
  if (/playoff|bracket|quarter|semi|final|eliminat|round of/i.test(stage)) return 'Playoffs';
  return 'Other';
}

export function fixturePlayoffSubstage(match: Pick<FixtureMatch, 'stage' | 'bracketType'>): string {
  if (match.bracketType === 'WINNER_BRACKET') return 'Upper Bracket';
  if (match.bracketType === 'LOSER_BRACKET') return 'Lower Bracket';
  if (match.bracketType === 'GRAND_FINAL' || match.bracketType === 'BRACKET_RESET') return 'Grand Final';
  return (match.stage || '').trim();
}

export function detectCurrentFixtureStage(
  matches: FixtureMatch[],
  today = new Date().toISOString().slice(0, 10),
): FixtureStageCategory | '' {
  const scheduled = scheduledFixtures(matches);
  if (!scheduled.length) return '';
  const live = scheduled.find(m => m.status === 'LIVE');
  if (live) return fixtureStageCategory(live);
  const upcomingOnOrAfterToday = scheduled.find(
    m => m.status === 'UPCOMING' && fixtureDateKey(m.scheduledTime) >= today,
  );
  if (upcomingOnOrAfterToday) return fixtureStageCategory(upcomingOnOrAfterToday);
  const anyUpcoming = scheduled.find(m => m.status === 'UPCOMING');
  if (anyUpcoming) return fixtureStageCategory(anyUpcoming);
  return fixtureStageCategory(scheduled[scheduled.length - 1]);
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
    return (!match.teamA || ids.has(match.teamA.id)) && (!match.teamB || ids.has(match.teamB.id)) && Boolean(match.teamA || match.teamB);
  })?.name || '';
}

export function splitFixturePoster(
  matches: FixtureMatch[],
  selectedIds: string[] | null,
  maxFeatured = 2,
  allMainEvents = false,
) {
  const sorted = scheduledFixtures(matches);
  if (allMainEvents) {
    return { featured: sorted, remaining: [] as FixtureMatch[], remainingLabel: '' };
  }
  if (maxFeatured <= 0) {
    return { featured: [] as FixtureMatch[], remaining: sorted, remainingLabel: 'Match lineup' };
  }
  // Broadcast assignments are authoritative; a stream link or result is not an assignment.
  const ids = new Set((selectedIds ?? sorted.filter(match => match.lobby === 'LOBBY_A').map(match => match.id)).slice(0, maxFeatured));
  const featured = sorted.filter(match => ids.has(match.id));
  const remaining = sorted.filter(match => !ids.has(match.id));
  return { featured, remaining, remainingLabel: remaining.every(match => match.lobby === 'LOBBY_B') ? 'Self-hosted fixtures' : 'More fixtures' };
}

export interface FixturePortraitMeta {
  ign: string;
  role?: string;
}

export interface FixturePortraitAdjust {
  /** Bottom-anchored height/zoom multiplier (0.7 to 1.6, default 1) */
  scale: number;
  /** Horizontal nudge as % of slot width (-30 to 30, default 0) */
  offsetX: number;
  /** Vertical lift as % of slot height (-25 to 25, positive moves up, default 0) */
  offsetY: number;
}

export const DEFAULT_PORTRAIT_ADJUST: FixturePortraitAdjust = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

export interface FixturePosterOptions {
  templateId: string;
  tournamentName: string;
  seasonName: string;
  date: string;
  dayNumber?: number;
  groupLabel: string;
  featured: FixtureMatch[];
  remaining: FixtureMatch[];
  remainingLabel: string;
  theme: string;
  channel: string;
  logo: string;
  portraits: Record<string, string>;
  portraitMeta?: Record<string, FixturePortraitMeta>;
  portraitAdjust?: Record<string, FixturePortraitAdjust>;
}
