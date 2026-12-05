'use client';

/* eslint-disable @next/next/no-img-element */

import { Fragment, useId, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, Minus, Shield } from 'lucide-react';
import { optimizeImageUrl } from '@/lib/image-utils';
import styles from './leaderboard.module.css';

export interface StandingRow {
  id: string;
  rank: number;
  previousRank?: number | null;
  wins: number;
  losses: number;
  forfeits?: number;
  draws?: number;
  points: number;
  tier?: string;
  streak?: string | null;
  team: { id: string; name: string; tag: string; logo: string | null; totalPrizeMoney?: number };
  tournamentBreakdown?: Array<{ tournamentId: string; tournamentName: string; points: number }>;
}

export type StandingVariant = 'season' | 'monthly' | 'group' | 'overview';

function TeamLogo({ team }: { team: StandingRow['team'] }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return (
    <span className={styles.teamLogo} aria-hidden="true">
      {team.logo && failedSource !== team.logo ? (
        <img src={optimizeImageUrl(team.logo, { width: 100, quality: 85 })} alt="" width={44} height={44} loading="lazy" onError={() => setFailedSource(team.logo)} />
      ) : <span>{team.tag?.slice(0, 3) || <Shield size={20} />}</span>}
    </span>
  );
}

function RankMovement({ rank, previous }: { rank: number; previous?: number | null }) {
  if (!previous || previous === rank) return <span className={styles.noMovement} aria-label="No rank change"><Minus size={10} /></span>;
  const change = previous - rank;
  return <span className={change > 0 ? styles.rankUp : styles.rankDown} aria-label={`${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} ${Math.abs(change) === 1 ? 'place' : 'places'}`}>
    {change > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />}{Math.abs(change)}
  </span>;
}

export default function StandingsTable({ rows, caption, variant = 'season' }: {
  rows: StandingRow[];
  caption: string;
  variant?: StandingVariant;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const tableId = useId();
  const hasDetails = variant === 'season' || variant === 'overview';
  const thirdHeading = variant === 'group' ? 'D' : variant === 'overview' ? 'Tier' : 'FF';
  const thirdLabel = variant === 'group' ? 'Draws' : variant === 'overview' ? 'Season tier' : 'Forfeits';

  return (
    <div className={styles.tableFrame}>
      <table className={styles.standingsTable}>
        <caption className="sr-only">{caption}</caption>
        <colgroup><col className={styles.rankColumn} /><col /><col className={styles.statColumn} /><col className={styles.statColumn} /><col className={styles.statColumn} /><col className={styles.pointsColumn} /></colgroup>
        <thead><tr>
          <th scope="col" aria-label="Rank">#</th>
          <th scope="col">Team</th>
          <th scope="col"><abbr title="Wins">W</abbr></th>
          <th scope="col"><abbr title="Losses">L</abbr></th>
          <th scope="col"><abbr title={thirdLabel}>{thirdHeading}</abbr></th>
          <th scope="col"><abbr title="Points">PTS</abbr></th>
        </tr></thead>
        <tbody>
          {rows.map((row) => {
            const expanded = expandedId === row.id;
            const detailId = `${tableId}-${row.id}`;
            return (
              <Fragment key={row.id}>
                <tr className={styles.standingRow} data-leading={row.rank === 1 || undefined}>
                  <td><div className={styles.rankCell}><strong>{row.rank}</strong>{variant === 'season' && <RankMovement rank={row.rank} previous={row.previousRank} />}</div></td>
                  <th scope="row">
                    <div className={styles.teamCell}>
                      <Link href={`/teams/${row.team.id}`} className={styles.teamLink}>
                        <TeamLogo team={row.team} />
                        <span className={styles.teamIdentity}><strong>{row.team.name}</strong><small>{row.team.tag}</small></span>
                      </Link>
                      {hasDetails && <button className={styles.expandButton} aria-label={`${row.team.name} details`} aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpandedId(expanded ? null : row.id)}><ChevronDown size={14} /></button>}
                    </div>
                  </th>
                  <td className={styles.statCell}>{row.wins}</td>
                  <td className={styles.statCell}>{row.losses}</td>
                  <td className={styles.statCell}>{variant === 'group' ? row.draws ?? 0 : variant === 'overview' ? <span className={styles.tableTier}>{row.tier === 'S_PLUS' ? 'S+' : row.tier || '—'}</span> : row.forfeits ?? 0}</td>
                  <td className={styles.pointsCell}><span>{row.points.toLocaleString()}</span></td>
                </tr>
                {hasDetails && <tr id={detailId} hidden={!expanded} className={styles.detailRow}><td colSpan={6}>
                  <div className={styles.teamDetails}>
                    <div className={styles.detailStats}>
                      <span>Season tier <strong>{row.tier === 'S_PLUS' ? 'S+' : row.tier || '—'}</strong></span>
                      {row.streak && <span>Current streak <strong>{row.streak}</strong></span>}
                      {row.team.totalPrizeMoney != null && <span>Career prize money <strong>₵{(row.team.totalPrizeMoney / 100).toLocaleString()}</strong></span>}
                      <Link href={`/teams/${row.team.id}`}>Team profile <ArrowUpRight size={13} /></Link>
                    </div>
                    {!!row.tournamentBreakdown?.length && <div className={styles.breakdown}>
                      <p>Tournament points</p>
                      {row.tournamentBreakdown.map((event, index) => <div key={`${event.tournamentId}-${index}`}><Link href={`/tournaments/${event.tournamentId}`}>{event.tournamentName}</Link><strong>{event.points} PTS</strong></div>)}
                    </div>}
                  </div>
                </td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
