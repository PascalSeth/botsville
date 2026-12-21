'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { useSession } from 'next-auth/react';
import {
  ArrowDownRight,
  ArrowRight,
  CalendarDays,
  Check,
  Crown,
  Download,
  Flame,
  Loader2,
  Radio,
  Shield,
  Skull,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { exportDoubleElimBracketPng } from '@/lib/bracket-export';

export interface DoubleElimTeam {
  id?: string;
  name: string;
  tag: string;
  logo: string | null;
  seed?: number | null;
}

export interface DoubleElimMatch {
  id: string;
  scheduledAt: string;
  time: string;
  status: 'LIVE' | 'UPCOMING' | 'COMPLETED' | 'FORFEITED' | 'DISPUTED' | 'RESTING';
  scoreA: number;
  scoreB: number;
  winnerId?: string | null;
  stage: string;
  bestOf?: number;
  round?: number | null;
  playDay?: number | null;
  bracketType?: string | null;
  bracketPosition?: number | null;
  nextMatchId?: string | null;
  loserNextId?: string | null;
  teamA?: DoubleElimTeam | null;
  teamB?: DoubleElimTeam | null;
}

interface Props {
  title?: string;
  subtitle?: string;
  matches: DoubleElimMatch[];
  onSelectMatch?: (match: DoubleElimMatch) => void;
  canExport?: boolean;
}

const formatShortDate = (iso?: string) => {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBD';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' });
};

const formatTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Accra' });
};

const BRACKET_ROUTES: Record<number, {
  winTo: number | 'CHAMPION';
  loseTo: number | 'ELIMINATED';
  aLabel: string;
  bLabel: string;
  aIsDrop?: boolean;
  bIsDrop?: boolean;
}> = {
  1: { winTo: 7, loseTo: 5, aLabel: 'Seed #1', bLabel: 'Seed #8' },
  2: { winTo: 7, loseTo: 5, aLabel: 'Seed #5', bLabel: 'Seed #4' },
  3: { winTo: 8, loseTo: 6, aLabel: 'Seed #3', bLabel: 'Seed #6' },
  4: { winTo: 8, loseTo: 6, aLabel: 'Seed #7', bLabel: 'Seed #2' },
  5: { winTo: 9, loseTo: 'ELIMINATED', aLabel: 'Loser of 1', bLabel: 'Loser of 2', aIsDrop: true, bIsDrop: true },
  6: { winTo: 10, loseTo: 'ELIMINATED', aLabel: 'Loser of 3', bLabel: 'Loser of 4', aIsDrop: true, bIsDrop: true },
  7: { winTo: 11, loseTo: 10, aLabel: 'Winner of 1', bLabel: 'Winner of 2' },
  8: { winTo: 11, loseTo: 9, aLabel: 'Winner of 3', bLabel: 'Winner of 4' },
  9: { winTo: 12, loseTo: 'ELIMINATED', aLabel: 'Loser of 8', bLabel: 'Winner of 5', aIsDrop: true },
  10: { winTo: 12, loseTo: 'ELIMINATED', aLabel: 'Loser of 7', bLabel: 'Winner of 6', aIsDrop: true },
  11: { winTo: 14, loseTo: 13, aLabel: 'Winner of 7', bLabel: 'Winner of 8' },
  12: { winTo: 13, loseTo: 'ELIMINATED', aLabel: 'Winner of 9', bLabel: 'Winner of 10' },
  13: { winTo: 14, loseTo: 'ELIMINATED', aLabel: 'Loser of 11', bLabel: 'Winner of 12', aIsDrop: true },
  14: { winTo: 'CHAMPION', loseTo: 'ELIMINATED', aLabel: 'Winner of 11', bLabel: 'Winner of 13' },
  15: { winTo: 'CHAMPION', loseTo: 'ELIMINATED', aLabel: 'Bracket Reset', bLabel: '(If necessary)' },
};

function boTone(bestOf: number) {
  if (bestOf >= 7) return 'deb-bo-7';
  if (bestOf >= 5) return 'deb-bo-5';
  return 'deb-bo-3';
}

function getMatchOutcome(match?: DoubleElimMatch) {
  if (!match) return { isLive: false, isDone: false, aWon: false, bWon: false, winnerId: null as string | null, loserId: null as string | null };
  const isLive = match.status === 'LIVE';
  const isDone = match.status === 'COMPLETED' || match.status === 'FORFEITED';
  const aId = match.teamA?.id ?? null;
  const bId = match.teamB?.id ?? null;
  const aWon = Boolean(isDone && aId && (match.winnerId === aId || match.scoreA > match.scoreB));
  const bWon = Boolean(isDone && bId && (match.winnerId === bId || match.scoreB > match.scoreA));
  const winnerId = aWon ? aId : bWon ? bId : null;
  const loserId = aWon ? bId : bWon ? aId : null;
  return { isLive, isDone, aWon, bWon, winnerId, loserId };
}

function SmallLogo({ team, eliminated = false }: { team?: DoubleElimTeam | null; eliminated?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!team?.logo || failed) {
    return (
      <span className={`deb-logo-fallback ${eliminated ? 'deb-logo-elim' : ''}`}>
        <Shield size={10} />
      </span>
    );
  }
  return (
    <span className={`deb-logo ${eliminated ? 'deb-logo-elim' : ''}`}>
      <Image src={team.logo} alt="" fill sizes="14px" className="object-contain" onError={() => setFailed(true)} />
    </span>
  );
}

type HighlightRelation = 'none' | 'self' | 'win-target' | 'drop-target' | 'source' | 'team-win' | 'team-drop' | 'team-elim' | 'team-upcoming' | 'day';

function MatchNode({
  matchNum,
  match,
  relation,
  dimmed,
  tracedTeamId,
  onHover,
  onSelect,
  defaultBestOf,
}: {
  matchNum: number;
  match?: DoubleElimMatch;
  relation: HighlightRelation;
  dimmed: boolean;
  tracedTeamId: string | null;
  onHover: (num: number | null) => void;
  onSelect?: (m: DoubleElimMatch) => void;
  defaultBestOf: number;
}) {
  const route = BRACKET_ROUTES[matchNum] || { winTo: 'CHAMPION', loseTo: 'ELIMINATED', aLabel: 'TBD', bLabel: 'TBD' };
  const teamA = match?.teamA?.id ? match.teamA : null;
  const teamB = match?.teamB?.id ? match.teamB : null;
  const bestOf = match?.bestOf ?? defaultBestOf;
  const { isLive, isDone, aWon, bWon } = getMatchOutcome(match);
  const showScore = Boolean(match && (isLive || isDone));
  const clickable = Boolean(match && onSelect && (teamA || teamB));

  const isEliminationMatch = route.loseTo === 'ELIMINATED';
  const isGrandFinal = matchNum === 14 || matchNum === 15;
  const aDropped = Boolean(isDone && bWon && !isEliminationMatch);
  const bDropped = Boolean(isDone && aWon && !isEliminationMatch);
  const aEliminated = Boolean(isDone && bWon && isEliminationMatch);
  const bEliminated = Boolean(isDone && aWon && isEliminationMatch);

  const relationClass = relation !== 'none' ? `deb-rel-${relation}` : '';

  const renderRow = (
    team: DoubleElimTeam | null,
    score: number,
    won: boolean,
    dropped: boolean,
    eliminated: boolean,
    placeholder: string,
    isDropSlot?: boolean
  ) => {
    const isTraced = Boolean(tracedTeamId && team?.id === tracedTeamId);
    const rowStateClass = won
      ? isGrandFinal
        ? 'deb-row-champ'
        : 'deb-row-win'
      : eliminated
      ? 'deb-row-elim'
      : dropped
      ? 'deb-row-drop'
      : isDropSlot && !team
      ? 'deb-row-drop-slot'
      : '';

    return (
      <div className={`deb-row ${rowStateClass} ${isTraced ? 'deb-row-traced' : ''}`}>
        <span className={`deb-seed ${team?.seed ? '' : 'deb-seed-empty'} ${won ? 'deb-seed-win' : eliminated ? 'deb-seed-elim' : dropped ? 'deb-seed-drop' : ''}`}>
          {team?.seed ?? (isDropSlot && !team ? <ArrowDownRight size={9} className="deb-drop-icon" /> : '')}
        </span>

        {team && <SmallLogo team={team} eliminated={eliminated} />}

        <span className={`deb-name ${team ? '' : 'deb-tbd'} ${eliminated ? 'deb-name-elim' : ''}`} title={team?.name || placeholder}>
          {team ? team.name : placeholder}
        </span>

        <span className="deb-fx-slot">
          {won && (
            <span className={`deb-outcome-pill ${isGrandFinal ? 'deb-pill-champ' : 'deb-pill-win'}`}>
              {isGrandFinal ? <Crown size={8} /> : <ArrowRight size={8} />}
              {isGrandFinal ? 'CHAMP' : 'WIN'}
            </span>
          )}
          {dropped && (
            <span className="deb-outcome-pill deb-pill-drop" title={`Dropped to M${route.loseTo}`}>
              ↓M{route.loseTo}
            </span>
          )}
          {eliminated && (
            <span className="deb-outcome-pill deb-pill-elim" title="Eliminated">
              <Skull size={8} />
            </span>
          )}
        </span>

        <span className={`deb-score ${won ? (isGrandFinal ? 'deb-score-champ' : 'deb-score-win') : eliminated ? 'deb-score-elim' : dropped ? 'deb-score-drop' : ''}`}>
          {showScore ? score : '–'}
        </span>
      </div>
    );
  };

  return (
    <div
      className={`deb-node ${relationClass} ${dimmed ? 'deb-node-dim' : ''} ${isLive ? 'deb-node-live' : ''}`}
      onMouseEnter={() => onHover(matchNum)}
      onMouseLeave={() => onHover(null)}
    >
      <span className="deb-num" title={`Match ${matchNum}`}>{matchNum}</span>
      <button
        type="button"
        disabled={!clickable}
        onClick={() => clickable && match && onSelect?.(match)}
        onFocus={() => onHover(matchNum)}
        onBlur={() => onHover(null)}
        className={`deb-card ${isGrandFinal ? 'deb-card-gf' : ''} ${clickable ? 'deb-card-clickable' : ''}`}
      >
        {/* Compact floating destination tag only when another hovered match points here */}
        {relation === 'win-target' && (
          <span className="deb-float-tag deb-ft-win"><ArrowRight size={8} /> Advances here</span>
        )}
        {relation === 'drop-target' && (
          <span className="deb-float-tag deb-ft-drop"><ArrowDownRight size={8} /> Drops here</span>
        )}

        <div className="deb-card-meta">
          <span className="deb-date">
            {isLive ? (
              <span className="deb-live-tag"><Radio size={9} /> LIVE</span>
            ) : match?.scheduledAt ? (
              `${formatShortDate(match.scheduledAt)} · ${formatTime(match.scheduledAt)}`
            ) : (
              'TBD'
            )}
          </span>
          <span className="deb-meta-right">
            {isEliminationMatch && !isGrandFinal && !isDone && (
              <span className="deb-elim-dot" title="Elimination match"><Flame size={8} /></span>
            )}
            <span className={`deb-bo ${boTone(bestOf)}`}>BO{bestOf}</span>
          </span>
        </div>

        {renderRow(teamA, match?.scoreA ?? 0, aWon, aDropped, aEliminated, route.aLabel, route.aIsDrop)}
        {renderRow(teamB, match?.scoreB ?? 0, bWon, bDropped, bEliminated, route.bLabel, route.bIsDrop)}
      </button>
    </div>
  );
}

export function DoubleElimBracket({ title, subtitle, matches, onSelectMatch, canExport }: Props) {
  const { data: session } = useSession();
  const isAdmin = canExport ?? Boolean(session?.user?.role);

  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [hoveredMatchNum, setHoveredMatchNum] = useState<number | null>(null);
  const [tracedTeamId, setTracedTeamId] = useState<string | null>(null);
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'done'>('idle');

  const byPos = useMemo(() => {
    const map = new Map<number, DoubleElimMatch>();
    for (const m of matches) {
      if (m.bracketPosition && m.bracketPosition >= 1 && m.bracketPosition <= 15) {
        map.set(m.bracketPosition, m);
      }
    }
    return map;
  }, [matches]);

  const teamTracker = useMemo(() => {
    const teams = new Map<string, {
      id: string;
      name: string;
      tag: string;
      logo: string | null;
      seed: number;
      state: 'CHAMPION' | 'UPPER' | 'LOWER' | 'ELIMINATED';
    }>();

    for (const m of matches) {
      for (const t of [m.teamA, m.teamB]) {
        if (t?.id && !teams.has(t.id)) {
          teams.set(t.id, {
            id: t.id,
            name: t.name,
            tag: t.tag,
            logo: t.logo,
            seed: t.seed ?? 99,
            state: 'UPPER',
          });
        }
      }
    }

    for (let pos = 1; pos <= 15; pos++) {
      const m = byPos.get(pos);
      if (!m) continue;
      const { isDone, winnerId, loserId } = getMatchOutcome(m);
      if (!isDone) continue;
      const route = BRACKET_ROUTES[pos];
      if (loserId && teams.has(loserId)) {
        teams.get(loserId)!.state = route?.loseTo === 'ELIMINATED' ? 'ELIMINATED' : 'LOWER';
      }
      if (winnerId && teams.has(winnerId) && route?.winTo === 'CHAMPION') {
        teams.get(winnerId)!.state = 'CHAMPION';
      }
    }

    return Array.from(teams.values()).sort((a, b) => a.seed - b.seed);
  }, [matches, byPos]);

  const champion = useMemo(() => {
    const gf = byPos.get(15) || byPos.get(14);
    const { isDone, winnerId } = getMatchOutcome(gf);
    if (!isDone || !winnerId || !gf) return null;
    return gf.teamA?.id === winnerId ? gf.teamA : gf.teamB?.id === winnerId ? gf.teamB : null;
  }, [byPos]);

  const streamDays = useMemo(() => {
    const dayMap = new Map<string, { key: string; label: string; count: number; matchNums: number[]; sortTs: number; bestOf: number }>();
    const ordered = [...matches].sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    for (const m of ordered) {
      const key = formatShortDate(m.scheduledAt);
      const existing = dayMap.get(key);
      if (existing) {
        existing.count += 1;
        if (m.bracketPosition) existing.matchNums.push(m.bracketPosition);
        if (m.bestOf && m.bestOf > existing.bestOf) existing.bestOf = m.bestOf;
      } else {
        dayMap.set(key, {
          key,
          label: key,
          count: 1,
          matchNums: m.bracketPosition ? [m.bracketPosition] : [],
          sortTs: new Date(m.scheduledAt).getTime(),
          bestOf: m.bestOf ?? 3,
        });
      }
    }
    return Array.from(dayMap.values())
      .sort((a, b) => a.sortTs - b.sortTs)
      .map((d, idx) => ({ ...d, dayNum: idx + 1 }));
  }, [matches]);

  const activeDay = useMemo(
    () => (selectedDayKey ? streamDays.find(d => d.key === selectedDayKey) ?? null : null),
    [selectedDayKey, streamDays]
  );

  const activeDayNums = useMemo(
    () => (activeDay ? new Set(activeDay.matchNums) : null),
    [activeDay]
  );

  const hoveredRouteInfo = useMemo(() => {
    if (hoveredMatchNum === null) return null;
    const r = BRACKET_ROUTES[hoveredMatchNum];
    if (!r) return null;
    return {
      num: hoveredMatchNum,
      win: r.winTo === 'CHAMPION' ? 'Crowned Champion' : `Advances to M${r.winTo}`,
      lose: r.loseTo === 'ELIMINATED' ? 'Eliminated' : `Drops to M${r.loseTo}`,
      isElim: r.loseTo === 'ELIMINATED',
    };
  }, [hoveredMatchNum]);

  const connStatus = (sourceNums: number[], targetNum: number) => {
    const isHovered =
      (hoveredMatchNum !== null && sourceNums.includes(hoveredMatchNum)) ||
      hoveredMatchNum === targetNum;
    const isCompleted = sourceNums.some(n => getMatchOutcome(byPos.get(n)).isDone);
    if (isHovered) return 'deb-conn-hot-win';
    if (isCompleted) return 'deb-conn-done';
    return '';
  };

  const getNodeState = (num: number): { relation: HighlightRelation; dimmed: boolean } => {
    const m = byPos.get(num);

    if (tracedTeamId) {
      const hasTeam = m?.teamA?.id === tracedTeamId || m?.teamB?.id === tracedTeamId;
      if (!hasTeam) return { relation: 'none', dimmed: true };
      const { isDone, winnerId, loserId } = getMatchOutcome(m);
      if (!isDone) return { relation: 'team-upcoming', dimmed: false };
      if (winnerId === tracedTeamId) return { relation: 'team-win', dimmed: false };
      if (loserId === tracedTeamId) {
        return { relation: BRACKET_ROUTES[num]?.loseTo === 'ELIMINATED' ? 'team-elim' : 'team-drop', dimmed: false };
      }
      return { relation: 'team-upcoming', dimmed: false };
    }

    if (hoveredMatchNum !== null) {
      if (hoveredMatchNum === num) return { relation: 'self', dimmed: false };
      const hr = BRACKET_ROUTES[hoveredMatchNum];
      if (hr?.winTo === num) return { relation: 'win-target', dimmed: false };
      if (hr?.loseTo === num) return { relation: 'drop-target', dimmed: false };
      const mr = BRACKET_ROUTES[num];
      if (mr?.winTo === hoveredMatchNum || mr?.loseTo === hoveredMatchNum) {
        return { relation: 'source', dimmed: false };
      }
      return { relation: 'none', dimmed: true };
    }

    if (activeDayNums) {
      return activeDayNums.has(num)
        ? { relation: 'day', dimmed: false }
        : { relation: 'none', dimmed: true };
    }

    return { relation: 'none', dimmed: false };
  };

  const nodeProps = (num: number, defaultBestOf: number) => {
    const { relation, dimmed } = getNodeState(num);
    return {
      matchNum: num,
      match: byPos.get(num),
      defaultBestOf,
      relation,
      dimmed,
      tracedTeamId,
      onHover: setHoveredMatchNum,
      onSelect: onSelectMatch,
    };
  };

  const handleExport = async () => {
    if (exportState === 'busy') return;
    setExportState('busy');
    try {
      await exportDoubleElimBracketPng({
        title: title || 'Playoffs Bracket',
        subtitle: subtitle || 'Double Elimination · Top 8',
        matches,
      });
      setExportState('done');
      setTimeout(() => setExportState('idle'), 2200);
    } catch (err) {
      console.error('Bracket PNG export failed:', err);
      setExportState('idle');
    }
  };

  const resetMatch = byPos.get(15);

  return (
    <div className="deb-wrap">
      <style>{bracketStyles}</style>

      {/* Champion Banner */}
      {champion && (
        <div className="deb-champ-banner">
          <div className="deb-champ-glow" aria-hidden="true" />
          <div className="deb-champ-left">
            <span className="deb-champ-crown"><Crown size={16} /></span>
            <div>
              <span className="deb-champ-eyebrow"><Sparkles size={9} /> PLAYOFFS CHAMPION</span>
              <h4 className="deb-champ-name">{champion.name} <span>[{champion.tag}]</span></h4>
            </div>
          </div>
          <span className="deb-champ-badge"><Trophy size={12} /> CROWNED</span>
        </div>
      )}

      {/* Slim Header + Admin Export */}
      <div className="deb-head">
        <div className="deb-head-left">
          <span className="deb-kicker"><Trophy size={10} /> DOUBLE ELIMINATION · TOP 8</span>
          <h3 className="deb-title">
            {title || 'Playoffs Bracket'}
            {subtitle && <span> · {subtitle}</span>}
          </h3>
        </div>

        <div className="deb-head-right">
          <div className="deb-micro-legend">
            <span><i className="deb-dot deb-dot-win" />Win</span>
            <span><i className="deb-dot deb-dot-drop" />Drop</span>
            <span><i className="deb-dot deb-dot-elim" />Elim</span>
          </div>
          {isAdmin && (
            <button
              type="button"
              className={`deb-export-btn ${exportState === 'done' ? 'is-done' : ''}`}
              disabled={exportState === 'busy'}
              onClick={() => void handleExport()}
              title="Download high-resolution PNG of this bracket (Admin only)"
            >
              {exportState === 'busy' ? (
                <><Loader2 size={12} className="deb-spin" /> Exporting…</>
              ) : exportState === 'done' ? (
                <><Check size={12} /> Saved PNG</>
              ) : (
                <><Download size={12} /> Export PNG</>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Reworked Sleek Controls: Segmented Date Rail + Compact Team Trace */}
      <div className="deb-controls">
        {streamDays.length > 0 && (
          <div className="deb-date-rail" role="group" aria-label="Playoff stream dates">
            <button
              type="button"
              className={`deb-date-seg deb-date-all ${selectedDayKey === null && !tracedTeamId ? 'is-active' : ''}`}
              onClick={() => { setSelectedDayKey(null); setTracedTeamId(null); }}
            >
              <CalendarDays size={11} />
              <span>All</span>
            </button>
            <span className="deb-rail-sep" aria-hidden="true" />
            <div className="deb-date-track">
              {streamDays.map(d => {
                const isSelected = selectedDayKey === d.key;
                const isFinalDay = d.bestOf >= 7;
                return (
                  <button
                    key={d.key}
                    type="button"
                    className={`deb-date-seg ${isSelected ? 'is-active' : ''} ${isFinalDay ? 'is-final' : ''}`}
                    onClick={() => {
                      setTracedTeamId(null);
                      setSelectedDayKey(prev => (prev === d.key ? null : d.key));
                    }}
                    title={`Day ${d.dayNum} (${d.label}): Match ${d.matchNums.join(' & ')} · BO${d.bestOf}`}
                  >
                    <small>D{d.dayNum}</small>
                    <strong>{d.label}</strong>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Single-line compact info + team trace strip */}
        <div className="deb-subbar">
          {teamTracker.length > 0 && (
            <div className="deb-team-strip" role="group" aria-label="Trace team">
              {teamTracker.map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedDayKey(null);
                    setTracedTeamId(prev => (prev === t.id ? null : t.id));
                  }}
                  className={`deb-tchip deb-tc-${t.state.toLowerCase()} ${tracedTeamId === t.id ? 'is-active' : ''}`}
                  title={`Trace ${t.name}`}
                >
                  <span>{t.seed}</span>
                  <b>{t.tag}</b>
                </button>
              ))}
              {tracedTeamId && (
                <button type="button" className="deb-reset-link" onClick={() => setTracedTeamId(null)}>
                  Clear
                </button>
              )}
            </div>
          )}

          {/* Live Hover / Selected Day Micro-Status */}
          <div className="deb-live-hint">
            {hoveredRouteInfo ? (
              <>
                <span className="deb-hint-m">M{hoveredRouteInfo.num}</span>
                <span className="deb-hint-win">W → {hoveredRouteInfo.win}</span>
                <span className={hoveredRouteInfo.isElim ? 'deb-hint-elim' : 'deb-hint-drop'}>
                  L → {hoveredRouteInfo.lose}
                </span>
              </>
            ) : activeDay ? (
              <>
                <span className="deb-hint-m">Day {activeDay.dayNum} · {activeDay.label}</span>
                <span>Matches {activeDay.matchNums.map(n => `M${n}`).join(' & ')} · BO{activeDay.bestOf}</span>
              </>
            ) : (
              <span>Hover any match to trace progression &amp; drop-downs</span>
            )}
          </div>
        </div>
      </div>

      {/* Compact Scrollable Bracket Tree (890px — fits cleanly inside desktop container!) */}
      <div className="deb-scroll">
        {/* ══ UPPER BRACKET + GRAND FINAL ══ */}
        <div className="deb-section-label">
          <span>UPPER BRACKET</span>
          <span className="deb-section-note">1v8 · 4v5 · 3v6 · 2v7</span>
        </div>

        <div className="deb-upper-grid">
          <div className="deb-col">
            <div className="deb-col-head"><span>Upper QF</span><span className="deb-bo deb-bo-3">BO3</span></div>
            <div className="deb-ub-r1">
              <div className="deb-pair">
                <MatchNode {...nodeProps(1, 3)} />
                <MatchNode {...nodeProps(2, 3)} />
              </div>
              <div className="deb-pair">
                <MatchNode {...nodeProps(3, 3)} />
                <MatchNode {...nodeProps(4, 3)} />
              </div>
            </div>
          </div>

          <div className="deb-conn deb-conn-r1-r2" aria-hidden="true">
            <div className={`deb-fork ${connStatus([1, 2], 7)}`} />
            <div className={`deb-fork ${connStatus([3, 4], 8)}`} />
          </div>

          <div className="deb-col">
            <div className="deb-col-head"><span>Upper SF</span><span className="deb-bo deb-bo-3">BO3</span></div>
            <div className="deb-ub-r2">
              <MatchNode {...nodeProps(7, 3)} />
              <MatchNode {...nodeProps(8, 3)} />
            </div>
          </div>

          <div className="deb-conn deb-conn-r2-r3" aria-hidden="true">
            <div className={`deb-fork deb-fork-tall ${connStatus([7, 8], 11)}`} />
          </div>

          <div className="deb-col">
            <div className="deb-col-head"><span>Upper Final</span><span className="deb-bo deb-bo-5">BO5</span></div>
            <div className="deb-ub-r3">
              <MatchNode {...nodeProps(11, 5)} />
            </div>
          </div>

          <div className="deb-conn deb-conn-straight" aria-hidden="true">
            <div className={`deb-line ${connStatus([11], 14)}`} />
          </div>

          <div className="deb-col">
            <div className="deb-col-head deb-col-head-gf"><span><Trophy size={10} /> Grand Final</span><span className="deb-bo deb-bo-7">BO7</span></div>
            <div className="deb-ub-r3">
              <div className="deb-gf-stack">
                <MatchNode {...nodeProps(14, 7)} />
                {resetMatch && <MatchNode {...nodeProps(15, 7)} />}
              </div>
            </div>
          </div>
        </div>

        {/* ══ DROP-DOWN DIVIDER ══ */}
        <div className="deb-drop-bridge">
          <span className="deb-bridge-line" />
          <span className="deb-bridge-pill">
            <ArrowDownRight size={10} className="deb-drop-icon" />
            UB LOSERS DROP DOWN · LB LOSS = ELIMINATION
          </span>
          <span className="deb-bridge-line" />
        </div>

        {/* ══ LOWER BRACKET ══ */}
        <div className="deb-section-label deb-section-label-lb">
          <span>LOWER BRACKET</span>
          <span className="deb-section-note">Cross-seeded: L(M8)→M9 · L(M7)→M10 · L(M11)→M13</span>
        </div>

        <div className="deb-lower-grid">
          <div className="deb-col">
            <div className="deb-col-head deb-col-head-lb"><span>Lower R1</span><span className="deb-bo deb-bo-3">BO3</span></div>
            <div className="deb-lb-pair">
              <MatchNode {...nodeProps(5, 3)} />
              <MatchNode {...nodeProps(6, 3)} />
            </div>
          </div>

          <div className="deb-conn deb-conn-lb-straight" aria-hidden="true">
            <div className={`deb-line ${connStatus([5], 9)}`} />
            <div className={`deb-line ${connStatus([6], 10)}`} />
          </div>

          <div className="deb-col">
            <div className="deb-col-head deb-col-head-lb"><span>Lower QF</span><span className="deb-bo deb-bo-3">BO3</span></div>
            <div className="deb-lb-pair">
              <MatchNode {...nodeProps(9, 3)} />
              <MatchNode {...nodeProps(10, 3)} />
            </div>
          </div>

          <div className="deb-conn deb-conn-lb-fork" aria-hidden="true">
            <div className={`deb-fork deb-fork-lb ${connStatus([9, 10], 12)}`} />
          </div>

          <div className="deb-col">
            <div className="deb-col-head deb-col-head-lb"><span>Lower SF</span><span className="deb-bo deb-bo-5">BO5</span></div>
            <div className="deb-lb-single">
              <MatchNode {...nodeProps(12, 5)} />
            </div>
          </div>

          <div className="deb-conn deb-conn-straight" aria-hidden="true">
            <div className={`deb-line ${connStatus([12], 13)}`} />
          </div>

          <div className="deb-col">
            <div className="deb-col-head deb-col-head-lb"><span>Lower Final</span><span className="deb-bo deb-bo-5">BO5</span></div>
            <div className="deb-lb-single">
              <MatchNode {...nodeProps(13, 5)} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const bracketStyles = `
@keyframes debSheen{0%{transform:translateX(-120%) skewX(-18deg)}100%{transform:translateX(260%) skewX(-18deg)}}
@keyframes debDropBob{0%,100%{transform:translate(0,0)}50%{transform:translate(1px,1.5px)}}
@keyframes debSpin{to{transform:rotate(360deg)}}
@keyframes debLivePulse{0%,100%{box-shadow:0 0 0 1px rgba(239,68,68,.55),0 0 14px rgba(239,68,68,.2)}50%{box-shadow:0 0 0 1.5px rgba(239,68,68,.9),0 0 20px rgba(239,68,68,.38)}}
@keyframes debWinPulse{0%,100%{box-shadow:0 0 0 1px rgba(16,185,129,.6),0 0 14px rgba(16,185,129,.18)}50%{box-shadow:0 0 0 1.5px rgba(52,211,153,.95),0 0 20px rgba(16,185,129,.34)}}
@keyframes debDropPulse{0%,100%{box-shadow:0 0 0 1px rgba(249,115,22,.6),0 0 14px rgba(249,115,22,.18)}50%{box-shadow:0 0 0 1.5px rgba(251,146,60,.95),0 0 20px rgba(249,115,22,.34)}}

.deb-wrap{background:radial-gradient(circle at top right,#151c26 0%,#0c1016 55%,#090c11 100%);border:1px solid #ffffff14;border-radius:12px;padding:14px 16px;margin-bottom:18px;color:#e8ece7}
.deb-spin{animation:debSpin .9s linear infinite}

/* Champion Banner */
.deb-champ-banner{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;margin-bottom:12px;border-radius:8px;background:linear-gradient(90deg,#eab64b22,#eab64b0a,#10b98114);border:1px solid #eab64b55}
.deb-champ-glow{position:absolute;inset:0;width:45%;background:linear-gradient(90deg,transparent,rgba(255,225,140,.18),transparent);animation:debSheen 3.6s ease-in-out infinite;pointer-events:none}
.deb-champ-left{display:flex;align-items:center;gap:10px;position:relative;z-index:1}
.deb-champ-crown{width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:#eab64b22;border:1px solid #eab64b55;color:#f6d06f}
.deb-champ-eyebrow{display:inline-flex;align-items:center;gap:4px;font-size:8px;font-weight:800;letter-spacing:1.4px;color:#f3cb74}
.deb-champ-name{margin:1px 0 0;font-size:15px;font-weight:900;text-transform:uppercase;color:#fff}
.deb-champ-name span{color:#f3cb74;font-family:monospace;font-size:11px}
.deb-champ-badge{position:relative;z-index:1;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:#eab64b;color:#110d04;font-size:9px;font-weight:900;letter-spacing:1px}

/* Compact Header */
.deb-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid #ffffff10}
.deb-head-left{min-width:0}
.deb-kicker{display:inline-flex;align-items:center;gap:5px;font-size:8.5px;font-weight:800;letter-spacing:1.4px;color:#eab64b;text-transform:uppercase}
.deb-title{margin:3px 0 0;font-size:15px;font-weight:800;letter-spacing:-0.2px;color:#fff}
.deb-title span{color:#84908e;font-weight:600;font-size:11.5px}
.deb-head-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap}

.deb-micro-legend{display:inline-flex;align-items:center;gap:10px;font-size:9.5px;color:#8e9a98}
.deb-micro-legend span{display:inline-flex;align-items:center;gap:4px}
.deb-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.deb-dot-win{background:#34d399}
.deb-dot-drop{background:#fb923c}
.deb-dot-elim{background:#f87171}

.deb-export-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:7px;background:#eab64b1a;border:1px solid #eab64b55;color:#f5d07a;font-size:10px;font-weight:800;letter-spacing:.4px;cursor:pointer;transition:all .16s;white-space:nowrap}
.deb-export-btn:hover:not(:disabled){background:#eab64b;color:#120d04;border-color:#eab64b}
.deb-export-btn.is-done{background:#10b98124;border-color:#10b98160;color:#6ee7b7}
.deb-export-btn:disabled{opacity:.65;cursor:wait}

/* Reworked Segmented Date Rail */
.deb-controls{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.deb-date-rail{display:flex;align-items:center;gap:4px;padding:3px;border-radius:9px;background:#090c11;border:1px solid #ffffff12;overflow-x:auto;scrollbar-width:thin}
.deb-date-track{display:flex;align-items:center;gap:2px;flex:1;min-width:0}
.deb-rail-sep{width:1px;height:18px;background:#ffffff14;flex-shrink:0;margin:0 2px}
.deb-date-seg{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:5px 9px;border-radius:6px;border:1px solid transparent;background:transparent;color:#8a9694;font-size:10px;white-space:nowrap;cursor:pointer;transition:all .15s;flex:1 0 auto}
.deb-date-all{flex:0 0 auto;padding:5px 10px;font-weight:700}
.deb-date-seg small{font-size:8.5px;font-family:monospace;font-weight:700;color:#626e6d;letter-spacing:.3px}
.deb-date-seg strong{font-weight:700;font-size:10px;color:inherit}
.deb-date-seg:hover{color:#e6ece7;background:#ffffff08}
.deb-date-seg.is-final strong{color:#fca5a5}
.deb-date-seg.is-active{background:#eab64b1c;border-color:#eab64b55;color:#f7d787}
.deb-date-seg.is-active small{color:#eab64b}
.deb-date-seg.is-active:after{content:'';position:absolute;left:18%;right:18%;bottom:-1px;height:2px;border-radius:2px;background:#eab64b}
.deb-date-seg.is-final.is-active{background:#ef444420;border-color:#ef444460;color:#fecaca}
.deb-date-seg.is-final.is-active:after{background:#ef4444}

/* Compact Team Trace + Live Hint Subbar */
.deb-subbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.deb-team-strip{display:flex;align-items:center;gap:4px;overflow-x:auto;scrollbar-width:none}
.deb-tchip{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:5px;background:#12171f;border:1px solid #ffffff12;color:#b8c2bf;font-size:9.5px;cursor:pointer;transition:all .15s;white-space:nowrap}
.deb-tchip span{font-family:monospace;font-size:8.5px;color:#687473}
.deb-tchip b{font-weight:700;letter-spacing:.3px}
.deb-tchip:hover{border-color:#eab64b65;color:#fff}
.deb-tchip.is-active{background:#eab64b22;border-color:#eab64b;color:#fff}
.deb-tc-lower{border-color:#f9731640;color:#fdba74}
.deb-tc-eliminated{border-color:#ef444430;color:#7e6568;text-decoration:line-through}
.deb-tc-champion{border-color:#eab64b70;color:#fde68a}
.deb-reset-link{background:none;border:0;color:#eab64b;font-size:9.5px;font-weight:700;cursor:pointer;padding:2px 4px;text-decoration:underline}

.deb-live-hint{display:inline-flex;align-items:center;gap:8px;font-size:9.5px;color:#737f7e;white-space:nowrap;margin-left:auto}
.deb-hint-m{padding:1px 6px;border-radius:4px;background:#ffffff0d;color:#e2e7e2;font-family:monospace;font-weight:800;font-size:9px}
.deb-hint-win{color:#34d399;font-weight:700}
.deb-hint-drop{color:#fb923c;font-weight:700}
.deb-hint-elim{color:#f87171;font-weight:700}

/* Compact BO pills */
.deb-bo{display:inline-flex;align-items:center;padding:1px 5px;border-radius:3px;font-size:8px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;white-space:nowrap}
.deb-bo-3{background:#10b98118;color:#34d399;border:1px solid #10b98138}
.deb-bo-5{background:#eab64b18;color:#f3c86a;border:1px solid #eab64b42}
.deb-bo-7{background:#ef444420;color:#f87171;border:1px solid #ef44444a}

/* Compact Bracket Tree (886px total width!) */
.deb-scroll{overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.deb-section-label{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:7px;font-size:9px;font-weight:800;letter-spacing:1.3px;color:#eab64b;min-width:886px}
.deb-section-label-lb{color:#f87171}
.deb-section-note{font-size:8.5px;font-weight:500;letter-spacing:.3px;color:#6f7b7a}

.deb-drop-bridge{display:flex;align-items:center;gap:10px;margin:14px 0 11px;min-width:886px}
.deb-bridge-line{flex:1;height:1px;background:linear-gradient(90deg,transparent,#f9731640,transparent)}
.deb-bridge-pill{display:inline-flex;align-items:center;gap:5px;padding:2.5px 10px;border-radius:999px;background:#f9731612;border:1px solid #f9731638;color:#fb923c;font-size:8px;font-weight:800;letter-spacing:.9px;white-space:nowrap}
.deb-drop-icon{animation:debDropBob 1.8s ease-in-out infinite}

.deb-upper-grid,.deb-lower-grid{display:grid;grid-template-columns:205px 22px 205px 22px 205px 22px 205px;align-items:stretch;min-width:886px}
.deb-col{display:flex;flex-direction:column}
.deb-col-head{display:flex;align-items:center;justify-content:space-between;gap:4px;padding:4px 8px;margin-bottom:7px;background:#131820;border:1px solid #ffffff0f;border-radius:5px;font-size:9px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#aeb8b5}
.deb-col-head-gf{border-color:#eab64b55;background:linear-gradient(90deg,#eab64b16,#ef444414);color:#fde68a}
.deb-col-head-gf>span:first-child{display:inline-flex;align-items:center;gap:4px}
.deb-col-head-lb{border-color:#ef444422;background:linear-gradient(90deg,#ef44440d,#131820)}

.deb-ub-r1{display:flex;flex-direction:column;gap:14px;flex:1;justify-content:space-between}
.deb-pair{display:flex;flex-direction:column;gap:7px}
.deb-ub-r2{display:flex;flex-direction:column;justify-content:space-around;flex:1;padding:6px 0}
.deb-ub-r3{display:flex;flex-direction:column;justify-content:center;flex:1}
.deb-gf-stack{display:flex;flex-direction:column;gap:8px}

.deb-lb-pair{display:flex;flex-direction:column;gap:10px;flex:1;justify-content:space-around}
.deb-lb-single{display:flex;flex-direction:column;justify-content:center;flex:1}

/* Connectors matched to compact 68px cards */
.deb-conn{display:flex;flex-direction:column;padding-top:26px}
.deb-conn-r1-r2{justify-content:space-around;gap:14px}
.deb-conn-r2-r3,.deb-conn-straight,.deb-conn-lb-fork{justify-content:center}
.deb-conn-lb-straight{justify-content:space-around;gap:10px}

.deb-fork{position:relative;height:75px;border-top:1.5px solid #ffffff24;border-bottom:1.5px solid #ffffff24;border-right:1.5px solid #ffffff24;border-radius:0 5px 5px 0;width:11px;transition:border-color .2s,filter .2s}
.deb-fork:after{content:'';position:absolute;right:-11px;top:50%;width:11px;height:1.5px;background:#ffffff24;transition:background .2s}
.deb-fork-tall{height:158px}
.deb-fork-lb{height:78px}
.deb-line{width:22px;height:1.5px;background:#ffffff24;transition:background .2s,box-shadow .2s}

.deb-conn-done{border-color:#10b98188!important}
.deb-conn-done.deb-line,.deb-conn-done.deb-fork:after{background:#10b98188!important}
.deb-conn-hot-win{border-color:#34d399!important;filter:drop-shadow(0 0 5px rgba(52,211,153,.7))}
.deb-conn-hot-win.deb-line,.deb-conn-hot-win.deb-fork:after{background:#34d399!important}

/* Compact Match Node */
.deb-node{display:flex;align-items:center;gap:4px;transition:opacity .18s ease,transform .18s ease}
.deb-node-dim{opacity:.24;filter:saturate(.45)}
.deb-node-live .deb-card{border-color:#ef444490;animation:debLivePulse 2.2s ease-in-out infinite}

.deb-rel-self{transform:translateY(-1px)}
.deb-rel-self .deb-card{border-color:#eab64b;box-shadow:0 0 0 1px #eab64b65,0 6px 16px rgba(234,182,75,.18)}
.deb-rel-win-target .deb-card{border-color:#34d399;animation:debWinPulse 1.8s ease-in-out infinite}
.deb-rel-drop-target .deb-card{border-color:#fb923c;animation:debDropPulse 1.8s ease-in-out infinite}
.deb-rel-source .deb-card{border-color:#94a3b875}
.deb-rel-day .deb-card{border-color:#eab64b;box-shadow:0 0 0 1px #eab64b55,0 6px 14px rgba(234,182,75,.15)}
.deb-rel-team-win .deb-card{border-color:#34d399}
.deb-rel-team-drop .deb-card{border-color:#fb923c}
.deb-rel-team-elim .deb-card{border-color:#ef4444}
.deb-rel-team-upcoming .deb-card{border-color:#eab64b}

.deb-num{width:13px;text-align:right;font-size:8.5px;font-weight:800;font-family:monospace;color:#626d6c;flex-shrink:0}
.deb-rel-self .deb-num,.deb-rel-day .deb-num{color:#eab64b}
.deb-rel-win-target .deb-num{color:#34d399}
.deb-rel-drop-target .deb-num{color:#fb923c}

.deb-card{position:relative;flex:1;min-width:0;text-align:left;padding:0;background:#131820;border:1px solid #ffffff16;border-radius:6px;overflow:visible;color:inherit;transition:border-color .16s,background .16s}
.deb-card-clickable{cursor:pointer}
.deb-card-clickable:hover{background:#181f29}
.deb-card:disabled{cursor:default}
.deb-card-gf{border-color:#eab64b55;background:linear-gradient(180deg,#1c1613,#131820)}

/* Floating destination callout (zero layout shift!) */
.deb-float-tag{position:absolute;top:-16px;right:4px;z-index:5;display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:4px;font-size:7.5px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;pointer-events:none;white-space:nowrap}
.deb-ft-win{background:#064e3b;border:1px solid #34d399;color:#a7f3d0}
.deb-ft-drop{background:#431407;border:1px solid #fb923c;color:#fed7aa}

.deb-card-meta{display:flex;align-items:center;justify-content:space-between;gap:4px;padding:3px 6px;background:#0e1218;border-bottom:1px solid #ffffff0c;border-radius:5px 5px 0 0;font-size:8px;color:#7e8a89}
.deb-meta-right{display:inline-flex;align-items:center;gap:3px}
.deb-live-tag{display:inline-flex;align-items:center;gap:3px;color:#f87171;font-weight:800}
.deb-elim-dot{display:inline-flex;align-items:center;color:#f87171;opacity:.85}

/* Compact 24px team rows */
.deb-row{position:relative;overflow:hidden;display:grid;grid-template-columns:18px auto minmax(0,1fr) auto 22px;align-items:center;gap:4px;height:24px;padding-right:3px;border-bottom:1px solid #ffffff08}
.deb-row:last-child{border-bottom:0;border-radius:0 0 5px 5px}
.deb-row:not(:has(.deb-logo)):not(:has(.deb-logo-fallback)) .deb-name{grid-column:2 / 4}

.deb-row-win{background:linear-gradient(90deg,#10b98120,#10b98108 75%,transparent)}
.deb-row-win:before{content:'';position:absolute;inset:0;width:38%;background:linear-gradient(90deg,transparent,rgba(52,211,153,.16),transparent);animation:debSheen 3.8s ease-in-out infinite;pointer-events:none}
.deb-row-champ{background:linear-gradient(90deg,#eab64b2e,#eab64b0d 75%,transparent)}
.deb-row-champ:before{content:'';position:absolute;inset:0;width:42%;background:linear-gradient(90deg,transparent,rgba(253,224,71,.24),transparent);animation:debSheen 2.8s ease-in-out infinite;pointer-events:none}
.deb-row-drop{background:repeating-linear-gradient(-45deg,#f9731610,#f9731610 5px,#f9731605 5px,#f9731605 10px)}
.deb-row-drop-slot{background:linear-gradient(90deg,#f9731610,transparent 65%)}
.deb-row-elim{background:linear-gradient(90deg,#ef44441c,#ef444406 75%,transparent)}
.deb-row-traced{box-shadow:inset 2px 0 0 #eab64b}

.deb-seed{height:100%;display:flex;align-items:center;justify-content:center;background:#1a212b;color:#c7cfcb;font-size:8.5px;font-weight:800;font-family:monospace;border-right:1px solid #ffffff0d}
.deb-seed-empty{background:#11161d;color:#fb923c}
.deb-seed-win{background:#10b9812c;color:#6ee7b7}
.deb-seed-drop{background:#f9731626;color:#fdba74}
.deb-seed-elim{background:#ef444426;color:#fca5a5}

.deb-logo,.deb-logo-fallback{position:relative;width:13px;height:13px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;color:#6e7c7b}
.deb-logo-elim{filter:grayscale(1) brightness(.6);opacity:.6}

.deb-name{font-size:9.5px;font-weight:700;color:#edf1ec;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.15px;text-transform:uppercase;padding-left:1px}
.deb-tbd{color:#6f7b7a;font-weight:500;font-style:italic;text-transform:none}
.deb-row-drop-slot .deb-tbd{color:#fdba74bf}
.deb-name-elim{color:#947679;text-decoration:line-through;text-decoration-color:#ef4444b0;text-decoration-thickness:1.4px}

.deb-fx-slot{display:inline-flex;align-items:center}
.deb-outcome-pill{display:inline-flex;align-items:center;gap:2px;padding:1px 4px;border-radius:3px;font-size:7px;font-weight:900;letter-spacing:.3px;text-transform:uppercase;white-space:nowrap}
.deb-pill-win{background:#10b98126;color:#6ee7b7}
.deb-pill-champ{background:#eab64b;color:#120d03}
.deb-pill-drop{background:#f9731624;color:#fdba74}
.deb-pill-elim{background:#ef444426;color:#fca5a5}

.deb-score{height:100%;display:flex;align-items:center;justify-content:center;background:#0f141a;color:#8e9997;font-size:10px;font-weight:800;font-family:monospace;border-left:1px solid #ffffff0b}
.deb-score-win{background:#10b98126;color:#6ee7b7}
.deb-score-champ{background:#eab64b36;color:#fde047}
.deb-score-drop{background:#f973161e;color:#fdba74}
.deb-score-elim{background:#ef44441e;color:#f87171}

@media(prefers-reduced-motion:reduce){
  .deb-champ-glow,.deb-drop-icon,.deb-node-live .deb-card,.deb-rel-win-target .deb-card,.deb-rel-drop-target .deb-card,.deb-row-win:before,.deb-row-champ:before{animation:none!important}
  .deb-node,.deb-fork,.deb-line,.deb-card{transition:none!important}
}
`;
