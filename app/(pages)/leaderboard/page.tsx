'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Shield, Zap, Swords, Star, Target, Wind, Crown, Trophy,
  Loader2, Calendar, ChevronLeft, ChevronRight, Medal, Brain,
  ArrowRight, ArrowUpRight, Users, AlertCircle, Download,
} from 'lucide-react';
import StandingsTable, { type StandingRow } from './StandingsTable';
import styles from './leaderboard.module.css';

const ROLE_META: Record<string, { color: string; icon: React.ReactNode }> = {
  EXP: { color: '#e8a000', icon: <Swords size={12} /> },
  JUNGLE: { color: '#e84040', icon: <Zap size={12} /> },
  MAGE: { color: '#9b59b6', icon: <Star size={12} /> },
  MARKSMAN: { color: '#27ae60', icon: <Target size={12} /> },
  ROAM: { color: '#4a90d9', icon: <Shield size={12} /> },
  Tank: { color: '#4a90d9', icon: <Shield size={12} /> },
  Fighter: { color: '#e8a000', icon: <Swords size={12} /> },
  Assassin: { color: '#e84040', icon: <Zap size={12} /> },
  Support: { color: '#16a085', icon: <Wind size={12} /> },
  MID: { color: '#3b82f6', icon: <Star size={12} /> },
  GOLD: { color: '#e8a000', icon: <Target size={12} /> },
};

interface ApiPlayerRanking {
  id: string; rank: number; mvpCount: number; kda: number; winRate: number; hero?: string | null;
  player: { id: string; ign: string; role: string; photo: string | null; team?: { id: string; name: string; tag: string; color: string | null }; signatureHero?: string; user?: { photo: string | null } };
}
interface ApiHeroMeta { id: string; heroName: string; role: string; pickRate: number; banRate: number; winRate: number; tier: string; }
interface MonthlyRow extends Omit<StandingRow, 'rank'> { rank: number | null; }
interface ActiveSeason { id: string; name: string; status: string; }
interface Tournament { id: string; name: string; status: string; }
interface TournamentStandingRow extends StandingRow { groupPoints: number; draws: number; }
interface SeasonPayload { cumulative: StandingRow[]; monthly: Record<string, MonthlyRow[]>; }

type Tab = 'season' | 'standings' | 'players' | 'meta';
type DataErrors = Partial<Record<Tab | 'tournaments', string>>;
const TABS = [
  { id: 'season', label: 'Team rankings', icon: Trophy },
  { id: 'standings', label: 'Team overview', icon: Users },
  { id: 'players', label: 'Players', icon: Medal },
  { id: 'meta', label: 'Hero meta', icon: Zap },
] as const;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

async function readJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  const data = await res.json();
  return data?.data ?? data;
}

function TierBadge({ tier }: { tier: string }) {
  const colors: Record<string, string> = { S_PLUS: '#e8a000', 'S+': '#e8a000', S: '#e8a000', A: '#4a90d9', B: '#9b59b6', C: '#888' };
  const c = colors[tier] ?? '#888';
  return <span className="text-[9px] font-black px-1.5 py-0.5 rounded-sm uppercase" style={{ color: c, background: `${c}22`, border: `1px solid ${c}44` }}>{tier === 'S_PLUS' ? 'S+' : tier}</span>;
}

function EmptyState({ error, title, description, onRetry }: { error?: boolean; title: string; description: string; onRetry?: () => void }) {
  return <div className={styles.emptyState} role={error ? 'alert' : 'status'}>
    {error ? <AlertCircle size={28} /> : <Trophy size={28} />}
    <h3>{title}</h3><p>{description}</p>
    {onRetry && <button onClick={onRetry}>Try again</button>}
  </div>;
}

export default function LeaderboardPage() {
  const [tab, setTab] = useState<Tab>('season');
  const [seasonTab, setSeasonTab] = useState<'cumulative' | 'monthly' | 'tournaments'>('cumulative');
  const [activeSeason, setActiveSeason] = useState<ActiveSeason | null>(null);
  const [seasonStandings, setSeasonStandings] = useState<StandingRow[]>([]);
  const [monthlyData, setMonthlyData] = useState<Record<string, MonthlyRow[]>>({});
  const [selectedMonthKey, setSelectedMonthKey] = useState('');
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('');
  const [tournamentStandings, setTournamentStandings] = useState<Record<string, TournamentStandingRow[]>>({});
  const [loadingTournament, setLoadingTournament] = useState(false);
  const [tournamentError, setTournamentError] = useState(false);
  const [tournamentReload, setTournamentReload] = useState(0);
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [playerRankings, setPlayerRankings] = useState<ApiPlayerRanking[]>([]);
  const [heroMeta, setHeroMeta] = useState<ApiHeroMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<DataErrors>({});
  const [reload, setReload] = useState(0);
  const [selectedRole, setSelectedRole] = useState('ALL');
  const [activeRoleIndex, setActiveRoleIndex] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ key: string; message: string; error: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLoading(true);
      setErrors({});
      const failures: DataErrors = {};
      const [seasons, teams, players, heroes] = await Promise.allSettled([
        readJson<ActiveSeason[]>('/api/seasons?status=ACTIVE', signal),
        readJson<{ standings: StandingRow[] }>('/api/leaderboards/teams', signal),
        readJson<{ rankings: ApiPlayerRanking[] }>('/api/leaderboards/players', signal),
        readJson<{ heroes: ApiHeroMeta[] }>('/api/leaderboards/heroes', signal),
      ]);
      if (signal.aborted) return;
      if (teams.status === 'fulfilled') setStandings(teams.value.standings ?? []);
      else failures.standings = 'Team rankings could not be loaded.';
      if (players.status === 'fulfilled') setPlayerRankings(players.value.rankings ?? []);
      else failures.players = 'Player rankings could not be loaded.';
      if (heroes.status === 'fulfilled') setHeroMeta(heroes.value.heroes ?? []);
      else failures.meta = 'Hero statistics could not be loaded.';
      const active = seasons.status === 'fulfilled' ? seasons.value[0] ?? null : null;
      setActiveSeason(active);
      if (seasons.status === 'rejected') failures.season = 'The active season could not be loaded.';
      if (active) {
        const [season, events] = await Promise.allSettled([
          readJson<SeasonPayload>(`/api/seasons/${active.id}/standings`, signal),
          readJson<{ tournaments: Tournament[] }>(`/api/tournaments?seasonId=${active.id}`, signal),
        ]);
        if (signal.aborted) return;
        if (season.status === 'fulfilled') {
          setSeasonStandings(season.value.cumulative ?? []);
          const monthly = season.value.monthly ?? {};
          setMonthlyData(monthly);
          const keys = Object.keys(monthly).sort();
          setSelectedMonthKey(current => keys.includes(current) ? current : keys[keys.length - 1] ?? '');
        } else failures.season = 'Season standings could not be loaded.';
        if (events.status === 'fulfilled') {
          const list = events.value.tournaments ?? [];
          setTournaments(list);
          setSelectedTournamentId(current => list.some(t => t.id === current) ? current : list[0]?.id ?? '');
        } else failures.tournaments = 'Tournaments could not be loaded.';
      } else {
        setSeasonStandings([]);
        setMonthlyData({});
        setTournaments([]);
        setSelectedTournamentId('');
      }
      setErrors(failures);
      setLoading(false);
    }
    void load();
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!selectedTournamentId || seasonTab !== 'tournaments') return;
    const controller = new AbortController();
    async function loadGroup() {
      setLoadingTournament(true);
      setTournamentError(false);
      setTournamentStandings({});
      try {
        const data = await readJson<{ groups: Record<string, TournamentStandingRow[]> }>(`/api/tournaments/${selectedTournamentId}/standings`, controller.signal);
        if (!controller.signal.aborted) setTournamentStandings(data.groups ?? {});
      } catch {
        if (!controller.signal.aborted) setTournamentError(true);
      } finally {
        if (!controller.signal.aborted) setLoadingTournament(false);
      }
    }
    void loadGroup();
    return () => controller.abort();
  }, [selectedTournamentId, seasonTab, tournamentReload]);

  const monthKeys = Object.keys(monthlyData).sort();
  const currentMonthIdx = monthKeys.indexOf(selectedMonthKey);
  const currentMonthRows = (monthlyData[selectedMonthKey] ?? []).map((row, index) => ({ ...row, rank: row.rank ?? index + 1 }));
  const [year, month] = selectedMonthKey.split('-');
  const parsedMonth = selectedMonthKey ? `${MONTH_NAMES[Number(month) - 1]} ${year}` : 'No monthly records';
  const uniqueStandings = Array.from(new Map(standings.map(row => [row.team.id, row])).values());
  const groups = Object.keys(selectedTournamentId ? tournamentStandings : {}).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const activeGroup = groups.includes(selectedGroup) ? selectedGroup : groups[0] ?? '';
  const groupRows = (tournamentStandings[activeGroup] ?? []).map((row, index) => ({ ...row, rank: row.rank ?? index + 1, points: row.groupPoints }));
  const selectedTournament = tournaments.find(event => event.id === selectedTournamentId);
  const rows = tab === 'standings' ? uniqueStandings : seasonTab === 'monthly' ? currentMonthRows : seasonTab === 'tournaments' ? groupRows : seasonStandings;
  const variant = tab === 'standings' ? 'overview' : seasonTab === 'tournaments' ? 'group' : seasonTab === 'monthly' ? 'monthly' : 'season';
  const isTeamView = tab === 'season' || tab === 'standings';
  const isGroupView = tab === 'season' && seasonTab === 'tournaments';
  const boardLabel = tab === 'standings' ? 'All teams' : seasonTab === 'monthly' ? parsedMonth : isGroupView ? activeGroup || 'Group stage' : activeSeason?.name || 'Botsville';
  const boardContext = isGroupView ? selectedTournament?.name || 'Tournament standings' : activeSeason?.name || 'Season standings';
  const dataError = isGroupView ? errors.tournaments || (!activeSeason && errors.season) : errors[tab];
  const busy = loading || (isGroupView && !!selectedTournamentId && loadingTournament);
  const exportKey = `${tab}-${seasonTab}-${selectedTournamentId}-${activeGroup}-${selectedMonthKey}`;
  const canExport = isTeamView && !busy && !dataError && !(isGroupView && tournamentError) && rows.length > 0;

  async function handleExport() {
    if (!canExport || exporting) return;
    setExporting(true);
    setExportNotice(null);
    try {
      const { exportStandingsPng } = await import('./export-standings');
      const { missingLogos } = await exportStandingsPng({ rows, label: boardLabel, context: boardContext, variant });
      setExportNotice({ key: exportKey, message: missingLogos ? 'PNG downloaded. Unavailable logos were replaced with team initials.' : `PNG downloaded · ${boardLabel}`, error: false });
    } catch {
      setExportNotice({ key: exportKey, message: 'Could not export the PNG. Please try again.', error: true });
    } finally {
      setExporting(false);
    }
  }
  const roles = Array.from(new Set(playerRankings.map(p => p.player.role))).filter(Boolean);
  const roleTopList = roles.map(role => {
    const sorted = playerRankings.filter(p => p.player.role === role).slice().sort((a, b) => b.mvpCount - a.mvpCount || b.kda - a.kda || b.winRate - a.winRate);
    return { role, top: sorted[0] ?? null };
  });
  useEffect(() => {
    if (!roleTopList.length) return;
    const interval = setInterval(() => setActiveRoleIndex(i => (i + 1) % roleTopList.length), 5000);
    return () => clearInterval(interval);
  }, [roleTopList.length]);
  const featuredRole = roleTopList[activeRoleIndex % roleTopList.length] ?? null;

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.container}>
          <div className={styles.breadcrumb}><Link href="/">Home</Link><ChevronRight size={10} /><span>Leaderboards</span></div>
          <div className={styles.heroContent}>
            <div>
              <p className={styles.eyebrow}>Botsville · MLBB Ghana</p>
              <h1>{isTeamView ? <>Team <em>rankings</em></> : tab === 'players' ? <>Player <em>rankings</em></> : <>Hero <em>meta</em></>}</h1>
              <p className={styles.heroCopy}>{isTeamView ? 'Every match matters. Every point counts.' : tab === 'players' ? 'The playmakers. The difference makers. The best in the game.' : 'The picks and bans shaping the battlefield.'}</p>
            </div>
            <div className={styles.heroBrand}><Image src="/mlbb_logo.png" alt="Botsville MLBB Ghana" width={78} height={78} unoptimized /><div><strong>BOTSVILLE</strong><small>MOBILE LEGENDS: BANG BANG</small></div></div>
          </div>
        </div>
      </header>
      <nav className={styles.navigation} aria-label="Leaderboard categories">
        <div className={`${styles.container} ${styles.navInner}`}>
          <div className={styles.tabs}>{TABS.map(({ id, label, icon: Icon }) => <button key={id} className={styles.tab} aria-pressed={tab === id} onClick={() => setTab(id)}><Icon size={14} />{label}</button>)}</div>
          <Link className={styles.triviaLink} href="/leaderboard/trivia" aria-label="Trivia rankings"><Brain size={15} /><span>Trivia rankings</span><ArrowUpRight size={13} /></Link>
        </div>
      </nav>
      <div className={`${styles.container} ${styles.content}`}>
        {isTeamView && <>
          <div className={styles.toolbar}>
            {tab === 'season' ? <div className={styles.viewTabs} aria-label="Standings period">
              {(['cumulative', 'monthly', 'tournaments'] as const).map(view => <button key={view} aria-pressed={seasonTab === view} onClick={() => setSeasonTab(view)}>{view === 'cumulative' ? 'Season' : view === 'monthly' ? 'Monthly' : 'Tournaments'}</button>)}
            </div> : <span className={styles.eyebrow}>Team overview</span>}
            <span className={styles.seasonNote}><span />{activeSeason?.name || (loading ? 'Loading season' : 'Botsville standings')}</span>
          </div>
          {tab === 'season' && seasonTab === 'monthly' && <div className={styles.monthPicker}>
            <button aria-label="Previous month" disabled={currentMonthIdx <= 0 || loading} onClick={() => setSelectedMonthKey(monthKeys[currentMonthIdx - 1])}><ChevronLeft size={16} /></button>
            <span><Calendar size={15} />{parsedMonth}</span>
            <button aria-label="Next month" disabled={currentMonthIdx < 0 || currentMonthIdx >= monthKeys.length - 1 || loading} onClick={() => setSelectedMonthKey(monthKeys[currentMonthIdx + 1])}><ChevronRight size={16} /></button>
          </div>}
          {isGroupView && tournaments.length > 0 && <div className={styles.filters}>
            <label className={styles.tournamentSelect}><span>Tournament</span><select value={selectedTournamentId} disabled={loading} onChange={event => { setSelectedTournamentId(event.target.value); setSelectedGroup(''); }}>
              {tournaments.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select></label>
            {!busy && <div className={styles.groupTabs} aria-label="Tournament group">{groups.map(group => <button key={group} aria-pressed={group === activeGroup} onClick={() => setSelectedGroup(group)}>{group}</button>)}</div>}
          </div>}
          <section aria-label="Team standings" aria-busy={busy}>
            <div className={styles.boardHeading}>
              <div className={styles.boardTitle}><span className={styles.ribbon}>{boardLabel}</span><h2>Standings</h2></div>
              <div className={styles.boardActions}>
                {canExport && <div className={styles.boardSummary}><span><strong>{rows.length.toString().padStart(2, '0')}</strong>Teams</span></div>}
                <button className={styles.exportButton} onClick={handleExport} disabled={!canExport || exporting} aria-busy={exporting}>
                  {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}{exporting ? 'Exporting…' : 'Export PNG'}
                </button>
              </div>
            </div>
            {exportNotice?.key === exportKey && <p className={styles.exportNotice} role={exportNotice.error ? 'alert' : 'status'}>{exportNotice.message}</p>}
            {busy ? <div className={styles.loadingRows} role="status"><span className="sr-only">Loading standings</span>{Array.from({ length: 8 }, (_, i) => <div key={i} />)}</div>
              : dataError || (isGroupView && tournamentError) ? <EmptyState error title="Standings unavailable" description={dataError || 'Tournament standings could not be loaded.'} onRetry={() => isGroupView && tournamentError ? setTournamentReload(n => n + 1) : setReload(n => n + 1)} />
              : rows.length === 0 ? <EmptyState title={!activeSeason && tab === 'season' ? 'No active season yet' : 'The next chapter starts here'} description={isGroupView ? 'Group standings will appear here when tournament results are recorded.' : seasonTab === 'monthly' && tab === 'season' ? 'There are no monthly standings to show yet.' : 'Team standings will appear here as results are recorded.'} />
              : <>
                <StandingsTable key={`${tab}-${seasonTab}-${selectedTournamentId}-${activeGroup}-${selectedMonthKey}`} rows={rows} caption={`${boardContext} — ${boardLabel}`} variant={variant} />
                <div className={styles.boardFooter}><span><Users size={15} />{isGroupView ? 'Group stage' : variant === 'monthly' ? 'Monthly rankings' : 'Season rankings'}</span><i aria-hidden="true" /><span><Calendar size={15} />{boardContext}</span></div>
                <div className={styles.legend}><div><span><b>W</b> Wins</span><span><b>L</b> Losses</span><span><b>{variant === 'group' ? 'D' : variant === 'overview' ? 'Tier' : 'FF'}</b> {variant === 'group' ? 'Draws' : variant === 'overview' ? 'Season tier' : 'Forfeits'}</span><span><b>PTS</b> Points</span></div><span>{variant === 'season' ? 'Arrows show movement from the previous ranking.' : variant === 'overview' ? 'Points reflect the current season. Expand a team for career prizes.' : 'Standings are ordered by the competition’s ranking rules.'}</span></div>
              </>}
          </section>
        </>}
        {!isTeamView && <div className={styles.darkPanel}>
          {loading ? <div className={styles.emptyState} role="status"><Loader2 className="animate-spin" /><p>Loading rankings…</p></div>
            : errors[tab] ? <EmptyState error title="Rankings unavailable" description={errors[tab]!} onRetry={() => setReload(n => n + 1)} />
            : (tab === 'players' && !playerRankings.length) || (tab === 'meta' && !heroMeta.length) ? <EmptyState title="No rankings yet" description="Statistics will appear here as match results are recorded." /> : <>
        {/* ── PLAYERS ── */}
        {tab === 'players' && (
          <div className="space-y-6">
            {/* Featured MVP Slider */}
            {featuredRole?.top && (
              <Link
                href={`/players/${featuredRole.top.player.id}`}
                className="relative overflow-hidden rounded-2xl bg-[#0f0f18] border border-white/[0.08] p-6 shadow-2xl block hover:border-[#e8a000]/30 transition-all group">
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <Crown size={120} className="rotate-12" />
                </div>

                <div className="relative z-10 flex flex-col md:flex-row gap-6 items-center">
                  <div className="relative group">
                    <div className="w-24 h-24 md:w-32 md:h-32 rounded-full border-4 border-[#e8a000]/30 p-1 relative">
                      <Image
                        src={featuredRole.top.player.photo || featuredRole.top.player.user?.photo || '/heroes/stun.png'}
                        alt="" fill className="object-cover rounded-full"
                      />
                    </div>
                    <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#e8a000] text-black text-[9px] font-black px-3 py-1 rounded-full uppercase">
                      #{featuredRole.top.rank}
                    </div>
                  </div>

                  <div className="flex-1 text-center md:text-left">
                    <div className="flex items-center justify-center md:justify-start gap-2 mb-1">
                      <span className="text-[#e8a000]" style={{ color: (ROLE_META[featuredRole.role] || ROLE_META.ROAM).color }}>
                        {(ROLE_META[featuredRole.role] || ROLE_META.ROAM).icon}
                      </span>
                      <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{featuredRole.role} Meta-Leader</span>
                    </div>
                    <h2 className="text-3xl font-black italic uppercase text-white mb-4 leading-none group-hover:text-[#e8a000] transition-colors">{featuredRole.top.player.ign}</h2>

                    <div className="grid grid-cols-3 gap-4">
                      <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                        <p className="text-[8px] font-black uppercase text-white/30 mb-1">MVP Wins</p>
                        <p className="text-lg font-black text-[#e8a000]">{featuredRole.top.mvpCount}</p>
                      </div>
                      <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                        <p className="text-[8px] font-black uppercase text-white/30 mb-1">KDA Ratio</p>
                        <p className="text-lg font-black text-white">{featuredRole.top.kda.toFixed(1)}</p>
                      </div>
                      <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                        <p className="text-[8px] font-black uppercase text-white/30 mb-1">Win Rate</p>
                        <p className="text-lg font-black text-[#27ae60]">{Math.round(featuredRole.top.winRate * 100)}%</p>
                      </div>
                    </div>
                    <p className="text-[9px] text-[#e8a000]/60 font-black uppercase tracking-widest mt-3 flex items-center gap-1 justify-center md:justify-start">
                      View Full Profile <ArrowRight size={10} />
                    </p>
                  </div>
                </div>
              </Link>
            )}

            {/* Role Filter - Horizontal Scroll optimized */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4">
              <button
                onClick={() => setSelectedRole('ALL')}
                className={`flex-shrink-0 px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-widest border transition-all
                  ${selectedRole === 'ALL' ? 'bg-[#e8a000] text-black border-[#e8a000]' : 'bg-white/5 text-white/40 border-white/10'}`}
              >All</button>
              {roles.map(r => (
                <button
                  key={r}
                  onClick={() => setSelectedRole(r)}
                  className={`flex-shrink-0 px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest border transition-all flex items-center gap-2
                    ${selectedRole === r ? 'bg-white text-black border-white' : 'bg-white/5 text-white/40 border-white/10'}`}
                >
                  <span style={{ color: selectedRole === r ? 'black' : (ROLE_META[r] || ROLE_META.ROAM).color }}>
                    {(ROLE_META[r] || ROLE_META.ROAM).icon}
                  </span>
                  {r}
                </button>
              ))}
            </div>

            {/* Player List */}
            <div className="space-y-2">
              {playerRankings
                .filter(p => selectedRole === 'ALL' || p.player.role === selectedRole)
                .slice()
                .sort((a, b) => b.mvpCount - a.mvpCount)
                .map((p, idx) => (
                  <Link
                    key={p.id}
                    href={`/players/${p.player.id}`}
                    className="bg-[#0f0f18] p-3 rounded-xl border border-white/5 flex items-center gap-4 transition-all hover:bg-white/[0.05] hover:border-[#e8a000]/20 group cursor-pointer block"
                  >
                    <span className="w-6 text-xs font-black italic text-white/20">{idx + 1}</span>
                    <div className="w-12 h-12 rounded-full bg-white/5 p-0.5 border border-white/10 overflow-hidden relative">
                      <Image src={p.player.photo || p.player.user?.photo || '/heroes/stun.png'} alt="" fill className="object-cover rounded-full" />
                    </div>
                    <div className="flex-1">
                      <p className="font-black text-sm uppercase tracking-tighter group-hover:text-[#e8a000] transition-colors">{p.player.ign}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-white/5 text-white/40">
                          {p.player.role}
                        </span>
                        <span className="text-[8px] font-black text-[#e8a000] flex items-center gap-1">
                          <Medal size={8} /> {p.mvpCount} MVPs
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-black text-white">{p.kda.toFixed(1)}</p>
                      <p className="text-[8px] font-black uppercase text-white/20">KDA Ratio</p>
                    </div>
                    <ArrowRight size={12} className="text-white/10 group-hover:text-[#e8a000] transition-colors shrink-0" />
                  </Link>
                ))}
            </div>
          </div>
        )}

        {/* ── HERO META ── */}
        {tab === 'meta' && (
          <div className="grid grid-cols-1 gap-3">
            {heroMeta.map((h) => {
              const meta = ROLE_META[h.role] || ROLE_META.ROAM;
              return (
                <div key={h.id} className="bg-[#0f0f18] p-4 rounded-xl border border-white/5">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center font-black text-lg italic text-[#e8a000]">
                        {h.heroName.charAt(0)}
                      </div>
                      <div>
                        <h3 className="font-black uppercase tracking-tight text-sm">{h.heroName}</h3>
                        <span className="text-[9px] font-black uppercase flex items-center gap-1" style={{ color: meta.color }}>
                          {meta.icon} {h.role}
                        </span>
                      </div>
                    </div>
                    <TierBadge tier={h.tier} />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-black uppercase text-white/30">
                        <span>Pick</span>
                        <span>{Math.round(h.pickRate * 100)}%</span>
                      </div>
                      <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500" style={{ width: `${h.pickRate * 100}%` }} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-black uppercase text-white/30">
                        <span>Ban</span>
                        <span>{Math.round(h.banRate * 100)}%</span>
                      </div>
                      <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                        <div className="h-full bg-red-500" style={{ width: `${h.banRate * 100}%` }} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[8px] font-black uppercase text-white/30">
                        <span>Win</span>
                        <span>{Math.round(h.winRate * 100)}%</span>
                      </div>
                      <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                        <div className="h-full bg-[#27ae60]" style={{ width: `${h.winRate * 100}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

          </>}
        </div>}
        <div className={styles.lowerLinks}><span>The competition continues. Follow every match.</span><Link href="/tournaments">Explore tournaments <ArrowUpRight size={14} /></Link></div>
      </div>
    </main>
  );
}
