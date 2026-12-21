'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { Check, Loader2, MoveHorizontal, MoveVertical, RotateCcw, Scaling, UserRound } from 'lucide-react';
import { dashboardFetch } from '../lib/api';
import { optimizeImageUrl } from '@/lib/image-utils';
import { DEFAULT_PORTRAIT_ADJUST, type FixturePortraitAdjust, type FixtureTeam } from '@/lib/fixtures';
import { createPortraitProcessor } from './portrait-client';
import styles from './fixtures.module.css';

type Player = { id: string; ign: string; role?: string; photo: string | null; isSubstitute?: boolean; user?: { photo?: string | null } };
export type CutoutState = {
  url: string;
  ready: boolean;
  ign?: string;
  role?: string;
  adjust?: FixturePortraitAdjust;
};
type OnChange = (teamId: string, state: CutoutState) => void;
type Processor = ReturnType<typeof createPortraitProcessor>;

function TeamPlayer({ team, processor, onChange }: { team: FixtureTeam; processor: Processor; onChange: OnChange }) {
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState('');
  const [retry, setRetry] = useState(0);
  const [cutout, setCutout] = useState({ source: '', url: '', error: '' });
  const [progress, setProgress] = useState('');
  const [rosterRetry, setRosterRetry] = useState(0);
  const [adjust, setAdjust] = useState<FixturePortraitAdjust>(DEFAULT_PORTRAIT_ADJUST);

  const available = players?.filter(player => player.photo || player.user?.photo) || [];
  const playerId = selected ?? available.find(player => !player.isSubstitute)?.id ?? available[0]?.id ?? '';
  const player = available.find(item => item.id === playerId);
  const source = optimizeImageUrl(player?.photo || player?.user?.photo || '', { width: 1400, quality: 95 });
  const ready = selected === '' || (players !== null && (!source || (cutout.source === source && !!cutout.url)));
  const url = cutout.source === source ? cutout.url : '';
  const isModified =
    adjust.scale !== DEFAULT_PORTRAIT_ADJUST.scale ||
    adjust.offsetX !== DEFAULT_PORTRAIT_ADJUST.offsetX ||
    adjust.offsetY !== DEFAULT_PORTRAIT_ADJUST.offsetY;

  useEffect(() => {
    const controller = new AbortController();
    void dashboardFetch<{ players: Player[] }>(`/api/teams/${encodeURIComponent(team.id)}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.error || !result.data) setRosterError(result.error || 'The team roster could not load.');
      else { setRosterError(''); setPlayers(result.data.players || []); }
    });
    return () => controller.abort();
  }, [team.id, rosterRetry]);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    if (source) {
      void (async () => {
        try {
          const blob = await processor.process(source, message => { if (active) setProgress(message); });
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          setCutout({ source, url: objectUrl, error: '' });
        } catch (error) {
          if (active) setCutout({ source, url: '', error: error instanceof Error ? error.message : 'Could not remove the background.' });
        }
      })();
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [source, processor, retry]);

  useEffect(() => {
    onChange(team.id, { url, ready, ign: player?.ign, role: player?.role, adjust });
  }, [team.id, url, ready, player?.ign, player?.role, adjust, onChange]);

  useEffect(() => () => onChange(team.id, { url: '', ready: false }), [team.id, onChange]);

  function choose(value: string) {
    onChange(team.id, { url: '', ready: value === '', adjust: DEFAULT_PORTRAIT_ADJUST });
    setSelected(value);
    setAdjust(DEFAULT_PORTRAIT_ADJUST);
    setCutout({ source: '', url: '', error: '' });
    setProgress('');
  }

  function tryAgain() {
    onChange(team.id, { url: '', ready: false, adjust });
    if (rosterError) { setRosterError(''); setRosterRetry(value => value + 1); }
    else { setCutout({ source: '', url: '', error: '' }); setRetry(value => value + 1); }
  }

  const error = rosterError || (source === cutout.source ? cutout.error : '');
  return (
    <div className={styles.playerCard}>
      <div className={styles.playerSelection}>
        <div className={styles.cutoutThumb}>
          {url ? <img src={url} alt={`${player?.ign || team.name} background-removed cutout`} /> : <UserRound size={22} />}
        </div>
        <label>
          <strong>{team.name}</strong>
          <select
            aria-label={`Featured player for ${team.name}`}
            value={playerId}
            disabled={players === null && !rosterError}
            onChange={event => choose(event.target.value)}
          >
            <option value="">{players === null && !rosterError ? 'Loading saved players…' : 'No player image'}</option>
            {available.map(item => (
              <option key={item.id} value={item.id}>
                {item.ign}{item.role ? ` · ${item.role.replaceAll('_', ' ')}` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!ready && !error && (
        <p className={styles.cutoutStatus} role="status">
          <Loader2 size={12} className={styles.spin} />
          {players === null ? 'Loading team photos…' : progress || 'Preparing player cutout…'}
        </p>
      )}
      {url && <p className={styles.cutoutStatus}><Check size={12} />Background removed</p>}

      {url && (
        <div className={styles.framingControls}>
          <div className={styles.framingHeader}>
            <span>Position &amp; height (bottom-locked)</span>
            {isModified && (
              <button
                type="button"
                className={styles.framingReset}
                onClick={() => setAdjust(DEFAULT_PORTRAIT_ADJUST)}
                title="Reset framing to default"
              >
                <RotateCcw size={10} /> Reset
              </button>
            )}
          </div>

          <label className={styles.sliderRow}>
            <span><Scaling size={11} /> Height</span>
            <input
              type="range"
              min={70}
              max={165}
              step={1}
              value={Math.round(adjust.scale * 100)}
              onChange={e => setAdjust(prev => ({ ...prev, scale: Number(e.target.value) / 100 }))}
              aria-label={`Height scale for ${team.name}`}
            />
            <b>{Math.round(adjust.scale * 100)}%</b>
          </label>

          <label className={styles.sliderRow}>
            <span><MoveVertical size={11} /> Vertical</span>
            <input
              type="range"
              min={-25}
              max={25}
              step={1}
              value={adjust.offsetY}
              onChange={e => setAdjust(prev => ({ ...prev, offsetY: Number(e.target.value) }))}
              aria-label={`Vertical lift for ${team.name}`}
            />
            <b>{adjust.offsetY > 0 ? `+${adjust.offsetY}` : adjust.offsetY}%</b>
          </label>

          <label className={styles.sliderRow}>
            <span><MoveHorizontal size={11} /> Horizontal</span>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={adjust.offsetX}
              onChange={e => setAdjust(prev => ({ ...prev, offsetX: Number(e.target.value) }))}
              aria-label={`Horizontal position for ${team.name}`}
            />
            <b>{adjust.offsetX > 0 ? `+${adjust.offsetX}` : adjust.offsetX}%</b>
          </label>
        </div>
      )}

      {players !== null && !available.length && <p className={styles.help}>No saved player photos for this team yet.</p>}
      {error && selected !== '' && (
        <div className={styles.cutoutError} role="alert">
          <p>{error}</p>
          <div>
            <button type="button" onClick={tryAgain}>Try again</button>
            <button type="button" onClick={() => choose('')}>Continue without player</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlayerCutouts({ teams, onChange }: { teams: FixtureTeam[]; onChange: OnChange }) {
  const [processor] = useState(createPortraitProcessor);
  useEffect(() => () => processor.dispose(), [processor]);
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <div><span className={styles.step}>03</span><h2>Featured players</h2></div>
        <span>From team rosters</span>
      </div>
      <p className={styles.help}>
        Choose a player photo for each team and fine-tune their height or framing while keeping the bottom grounded behind the match bar.
      </p>
      <div className={styles.portraits}>
        {teams.map(team => <TeamPlayer key={team.id} team={team} processor={processor} onChange={onChange} />)}
      </div>
      <p className={styles.help}>The first cutout may take a moment. Original team photos stay unchanged.</p>
    </section>
  );
}
