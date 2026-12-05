'use client';

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, Download, ImagePlus, Loader2, Radio, RefreshCw, Shield, Swords } from 'lucide-react';
import { dashboardFetch } from '../lib/api';
import { defaultFixtureDate, fixtureDateKey, fixtureDateLabel, fixtureGroupName, fixtureTime, scheduledFixtures, splitFixturePoster, type FixtureMatch, type FixturePosterOptions, type FixtureTeam, type FixtureTournament } from '@/lib/fixtures';
import { optimizeImageUrl } from '@/lib/image-utils';
import styles from './fixtures.module.css';
import PlayerCutouts, { type CutoutState } from './PlayerCutouts';

type LoadedFixtures = { id: string; tournament: FixtureTournament; matches: FixtureMatch[] };
type PreviewState = { key: string; missing: number; error: string; width: number; height: number; pageCount: number };
const STATUS_ORDER: Record<string, number> = { ONGOING: 0, OPEN: 1, CLOSED: 2, UPCOMING: 3, COMPLETED: 4, CANCELLED: 5 };
const DEFAULT_FLYER_LOGO = '/mlbb_logobg.png';

function TeamMark({ team }: { team: FixtureTeam | null }) {
  const [failed, setFailed] = useState('');
  return <span className={styles.teamMark}>{team?.logo && failed !== team.logo ? <img src={optimizeImageUrl(team.logo, { width: 80 })} alt="" width={28} height={28} onError={() => setFailed(team.logo!)} /> : <span>{team?.tag?.slice(0, 3) || <Shield size={14} />}</span>}</span>;
}

export default function FixturesWorkspace({ requestedTournamentId = '', requestedDate = '' }: { requestedTournamentId?: string; requestedDate?: string }) {
  const [tournaments, setTournaments] = useState<FixtureTournament[]>([]);
  const [tournamentId, setTournamentId] = useState(requestedTournamentId);
  const [loaded, setLoaded] = useState<LoadedFixtures | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [listError, setListError] = useState('');
  const [dataError, setDataError] = useState('');
  const [reload, setReload] = useState(0);
  const [selectedDate, setSelectedDate] = useState(requestedDate);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [featuredIds, setFeaturedIds] = useState<string[] | null>(null);
  const [theme, setTheme] = useState<'red' | 'gold'>('red');
  const [channel, setChannel] = useState('');
  const [eventLogo, setEventLogo] = useState('');
  const [logoFileName, setLogoFileName] = useState('');
  const [loadingLogo, setLoadingLogo] = useState(false);
  const [cutouts, setCutouts] = useState<Record<string, CutoutState>>({});
  const updateCutout = useCallback((teamId: string, state: CutoutState) => {
    setCutouts(current => current[teamId]?.url === state.url && current[teamId]?.ready === state.ready ? current : { ...current, [teamId]: state });
  }, []);
  const [uploadError, setUploadError] = useState('');
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewRetry, setPreviewRetry] = useState(0);
  const [previewPage, setPreviewPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ key: string; message: string; error: boolean } | null>(null);
  const previewHost = useRef<HTMLDivElement>(null);
  const previewPages = useRef<HTMLCanvasElement[]>([]);
  const localUrls = useRef(new Set<string>());
  const logoRequest = useRef({ version: 0 });

  useEffect(() => {
    const urls = localUrls.current;
    const request = logoRequest.current;
    return () => { request.version++; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadList() {
      setLoadingList(true); setListError('');
      type List = { tournaments: FixtureTournament[]; pagination?: { total: number } };
      const first = await dashboardFetch<List>('/api/tournaments?limit=100', { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (first.error || !first.data) { setListError(first.error || 'Unable to load tournaments.'); setLoadingList(false); return; }
      const list = [...first.data.tournaments];
      for (let skip = 100; skip < (first.data.pagination?.total ?? 0); skip += 100) {
        const next = await dashboardFetch<List>(`/api/tournaments?limit=100&skip=${skip}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (next.error || !next.data) { setListError(next.error || 'Unable to load tournaments.'); setLoadingList(false); return; }
        list.push(...next.data.tournaments);
      }
      if (requestedTournamentId && !list.some(event => event.id === requestedTournamentId)) {
        const requested = await dashboardFetch<FixtureTournament>(`/api/tournaments/${encodeURIComponent(requestedTournamentId)}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (requested.error || !requested.data) { setListError('The requested tournament could not be loaded.'); setLoadingList(false); return; }
        list.push(requested.data);
      }
      list.sort((a, b) => (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99) || a.name.localeCompare(b.name));
      setTournaments(list);
      setTournamentId(current => list.some(event => event.id === current) ? current : list[0]?.id || '');
      setLoadingList(false);
    }
    void loadList();
    return () => controller.abort();
  }, [reload, requestedTournamentId]);

  useEffect(() => {
    if (!tournamentId) return;
    const controller = new AbortController();
    async function loadFixtures() {
      setLoadingData(true); setDataError('');
      const [event, matches] = await Promise.all([
        dashboardFetch<FixtureTournament>(`/api/tournaments/${encodeURIComponent(tournamentId)}`, { signal: controller.signal }),
        dashboardFetch<FixtureMatch[]>(`/api/tournaments/${encodeURIComponent(tournamentId)}/matches`, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      if (event.error || matches.error || !event.data || !Array.isArray(matches.data)) {
        setDataError(event.error || matches.error || 'Unable to load fixtures.'); setLoaded(null);
      } else setLoaded({ id: tournamentId, tournament: event.data, matches: matches.data });
      setLoadingData(false);
    }
    void loadFixtures();
    return () => controller.abort();
  }, [tournamentId, reload]);

  const data = loaded?.id === tournamentId ? loaded : null;
  const busy = loadingList || loadingData || (!!tournamentId && !data && !dataError);
  const error = listError || dataError;
  const allMatches = scheduledFixtures(data?.matches || []);
  const dates = [...new Set(allMatches.map(match => fixtureDateKey(match.scheduledTime)))].sort();
  const date = dates.includes(selectedDate) ? selectedDate : defaultFixtureDate(dates);
  const dateIndex = dates.indexOf(date);
  const dayMatches = allMatches.filter(match => fixtureDateKey(match.scheduledTime) === date);
  const groups = data?.tournament.groups || [];
  const groupNames = [...new Set(dayMatches.map(match => fixtureGroupName(match, groups)).filter(Boolean))].sort();
  const group = groupNames.includes(selectedGroup) ? selectedGroup : '';
  const matches = dayMatches.filter(match => !group || fixtureGroupName(match, groups) === group);
  const { featured, remaining, remainingLabel } = splitFixturePoster(matches, featuredIds);
  const featuredTeams = [...new Map(featured.flatMap(match => [match.teamA, match.teamB].filter((team): team is FixtureTeam => Boolean(team))).map(team => [team.id, team])).values()];
  const cutoutsReady = featuredTeams.every(team => cutouts[team.id]?.ready);
  const poster: FixturePosterOptions | null = !busy && !error && data && matches.length ? {
    tournamentName: data.tournament.name, seasonName: data.tournament.season?.name || '', date,
    groupLabel: group || (groupNames.length === 1 ? groupNames[0] : 'All stages'), featured, remaining, remainingLabel,
    theme, channel: channel.trim(), logo: eventLogo || DEFAULT_FLYER_LOGO,
    portraits: Object.fromEntries(featuredTeams.filter(team => cutouts[team.id]?.url).map(team => [team.id, cutouts[team.id].url])),
  } : null;
  const posterKey = poster ? JSON.stringify(poster) : '';
  const previewReady = !!posterKey && preview?.key === posterKey && !preview.error;
  const previewFailed = !!posterKey && preview?.key === posterKey && !!preview.error;

  useEffect(() => {
    if (!posterKey) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { renderFixturesPoster } = await import('./fixtures-poster');
        const result = await renderFixturesPoster(JSON.parse(posterKey) as FixturePosterOptions, controller.signal);
        if (controller.signal.aborted) return;
        result.pages.forEach((canvas, index) => {
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `A4 fixture poster, page ${index + 1} of ${result.pages.length}. Teams and times are listed in the match selection panel.`);
        });
        previewHost.current?.replaceChildren(result.canvas);
        previewPages.current = result.pages;
        setPreviewPage(0);
        setPreview({ key: posterKey, missing: result.missingAssets, error: '', width: result.canvas.width, height: result.canvas.height, pageCount: result.pages.length });
      } catch (err) {
        if (!controller.signal.aborted) setPreview({ key: posterKey, missing: 0, error: err instanceof Error ? err.message : 'Could not create the preview.', width: 0, height: 0, pageCount: 0 });
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [posterKey, previewRetry]);

  function changeDate(value: string) { setSelectedDate(value); setSelectedGroup(''); setFeaturedIds(null); }
  function changePreviewPage(index: number) {
    const canvas = previewPages.current[index];
    if (!previewReady || !canvas) return;
    previewHost.current?.replaceChildren(canvas);
    if (previewHost.current?.parentElement) previewHost.current.parentElement.scrollTop = 0;
    setPreviewPage(index);
  }
  function toggleFeature(id: string) {
    const current = featured.map(match => match.id);
    if (current.includes(id)) setFeaturedIds(current.filter(value => value !== id));
    else if (current.length < 2) setFeaturedIds([...current, id]);
  }
  async function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const request = ++logoRequest.current.version;
    setUploadError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setUploadError('Choose a PNG, JPG, or WebP logo up to 8 MB.'); setLoadingLogo(false); return;
    }
    setLoadingLogo(true);
    try {
      // Validate decoding before replacing the working logo or changing the exported artwork.
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      if (request !== logoRequest.current.version) return;
      const url = URL.createObjectURL(file); localUrls.current.add(url);
      if (eventLogo) { URL.revokeObjectURL(eventLogo); localUrls.current.delete(eventLogo); }
      setEventLogo(url); setLogoFileName(file.name);
    } catch {
      if (request === logoRequest.current.version) setUploadError('This image could not be read. Choose another logo file.');
    } finally {
      if (request === logoRequest.current.version) setLoadingLogo(false);
    }
  }
  function resetLogo() {
    logoRequest.current.version++;
    if (eventLogo) { URL.revokeObjectURL(eventLogo); localUrls.current.delete(eventLogo); }
    setEventLogo(''); setLogoFileName(''); setUploadError(''); setLoadingLogo(false);
  }
  async function exportPng() {
    if (!previewReady || !cutoutsReady || loadingLogo || !previewPages.current.length || !poster || exporting) return;
    const pages = previewPages.current;
    setExporting(true); setNotice(null);
    try {
      const { downloadFixturesPoster } = await import('./fixtures-poster');
      await downloadFixturesPoster(pages, poster.tournamentName, date, poster.groupLabel);
      setNotice({ key: posterKey, message: pages.length > 1 ? `${pages.length} A4 PNGs downloaded in a ZIP.` : 'A4 fixture PNG downloaded at 300 DPI.', error: false });
    } catch (err) { setNotice({ key: posterKey, message: err instanceof Error ? err.message : 'Could not export the PNG.', error: true }); }
    finally { setExporting(false); }
  }

  return <div className={styles.workspace}>
    <header className={styles.heading}>
      <div><span className={styles.eyebrow}>Competition / Matchday studio</span><h1>Fixtures</h1><p>Turn your match schedule into a graphic worth sharing.</p></div>
      <div className={styles.headerActions}><button className={styles.button} onClick={() => setReload(value => value + 1)} disabled={busy}><RefreshCw size={14} />Refresh</button><button className={styles.primary} disabled={!previewReady || !cutoutsReady || loadingLogo || exporting} onClick={exportPng}>{exporting ? <Loader2 size={15} className={styles.spin} /> : <Download size={15} />}{exporting ? 'Exporting…' : previewReady && preview.pageCount > 1 ? 'Export PNGs' : 'Export PNG'}</button></div>
    </header>
    {notice?.key === posterKey && <p className={notice.error ? styles.error : styles.notice} role={notice.error ? 'alert' : 'status'}>{!notice.error && <Check size={14} />}{notice.message}</p>}
    <div className={styles.filters}>
      <label>Tournament<select value={tournamentId} disabled={loadingList || !tournaments.length} onChange={event => { setTournamentId(event.target.value); changeDate(''); }}><option value="" disabled>{loadingList ? 'Loading tournaments…' : 'Choose a tournament'}</option>{tournaments.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>
      <label>Match day · GMT<div className={styles.dateControl}><button aria-label="Previous match day" disabled={busy || dateIndex <= 0} onClick={() => changeDate(dates[dateIndex - 1])}><ChevronLeft size={15} /></button><select aria-label="Match day" value={date} disabled={busy || !dates.length} onChange={event => changeDate(event.target.value)}>{!dates.length && <option value="">No match days</option>}{dates.map(day => <option key={day} value={day}>{fixtureDateLabel(day)}</option>)}</select><button aria-label="Next match day" disabled={busy || dateIndex < 0 || dateIndex >= dates.length - 1} onClick={() => changeDate(dates[dateIndex + 1])}><ChevronRight size={15} /></button></div></label>
      <label>Group<select value={group} disabled={busy || !groupNames.length} onChange={event => { setSelectedGroup(event.target.value); setFeaturedIds(null); }}><option value="">All groups / stages</option>{groupNames.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
    </div>
    {error ? <section className={styles.empty} role="alert"><Swords size={28} /><h2>Could not load fixtures</h2><p>{error}</p><button className={styles.button} onClick={() => setReload(value => value + 1)}>Try again</button></section>
      : busy ? <section className={styles.empty} role="status"><Loader2 size={24} className={styles.spin} /><p>Loading the match schedule…</p></section>
      : !matches.length ? <section className={styles.empty}><CalendarDays size={30} /><h2>{tournaments.length ? 'No published fixtures yet' : 'No tournaments yet'}</h2><p>{tournaments.length ? 'Publish a tournament schedule to start making matchday graphics.' : 'Create a tournament and schedule its matches to get started.'}</p><Link className={styles.button} href={tournamentId ? `/dashboard/tournaments/${tournamentId}` : '/dashboard/tournaments'}>Open tournaments <ArrowUpRight size={14} /></Link></section>
      : <div className={styles.editor}>
        <aside className={styles.controls}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><span className={styles.step}>01</span><h2>Match lineup</h2></div><span>{matches.length} fixtures</span></div>
            <p className={styles.help}>Spotlight up to two matches. Broadcast assignments are selected automatically.</p>
            <div className={styles.matchList}>{matches.map(match => {
              const selected = featured.some(item => item.id === match.id);
              return <article className={styles.match} key={match.id} data-featured={selected}>
                <div className={styles.matchMeta}><span><Radio size={11} />{match.lobby === 'LOBBY_A' ? 'Broadcast' : match.lobby === 'LOBBY_B' ? 'Self-hosted' : 'Unassigned'}</span><time dateTime={match.scheduledTime}>{fixtureTime(match.scheduledTime)} GMT</time></div>
                <div className={styles.matchTeams}><div><TeamMark team={match.teamA} /><strong>{match.teamA.name}</strong></div><span>vs</span><div><TeamMark team={match.teamB} /><strong>{match.teamB?.name || 'To be decided'}</strong></div></div>
                <div className={styles.matchFooter}><label><input type="checkbox" checked={selected} disabled={!selected && featured.length >= 2} onChange={() => toggleFeature(match.id)} />Spotlight</label><span>BO{match.bestOf} · {match.status.replaceAll('_', ' ').toLowerCase()}</span><Link href={`/dashboard/matches/${match.id}`} aria-label={`Manage ${match.teamA.name} versus ${match.teamB?.name || 'to be decided'}`}><ArrowUpRight size={13} /></Link></div>
              </article>;
            })}</div>
            <p className={styles.help}>Spotlights change this graphic only. <Link href={`/dashboard/matches?tournamentId=${encodeURIComponent(tournamentId)}`}>Manage the schedule <ArrowUpRight size={11} /></Link></p>
          </section>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><span className={styles.step}>02</span><h2>Poster style</h2></div></div>
            <div className={styles.artDirection}><span>A4 / THE MATCHDAY EDIT</span><strong>Built for the big stage.</strong><p>Torn paper. Electric red. Your players in the spotlight.</p></div>
            <div className={styles.themes} aria-label="Poster theme"><button aria-pressed={theme === 'red'} onClick={() => setTheme('red')}><i className={styles.redSwatch} />Matchday red</button><button aria-pressed={theme === 'gold'} onClick={() => setTheme('gold')}><i className={styles.goldSwatch} />Botsville gold</button></div>
            <div className={styles.logoEditor} role="group" aria-label="Botsville flyer logo">
              <div className={styles.logoCurrent}><span className={styles.logoThumb}><img src={eventLogo || DEFAULT_FLYER_LOGO} alt="Current flyer logo" /></span><div><strong>Botsville logo</strong><span title={logoFileName || 'Default Botsville logo'}>{logoFileName || 'Default Botsville logo'}</span></div></div>
              <label className={styles.upload} aria-disabled={loadingLogo}>{loadingLogo ? <Loader2 size={15} className={styles.spin} /> : <ImagePlus size={15} />}{loadingLogo ? 'Reading logo…' : 'Replace Botsville logo'}<input type="file" aria-label="Replace Botsville logo" accept="image/png,image/jpeg,image/webp" disabled={loadingLogo} onChange={uploadLogo} /></label>
              {eventLogo && <button className={styles.resetLogo} onClick={resetLogo}><RefreshCw size={12} />Reset to default logo</button>}
              <p className={styles.help}>Replaces the upper-left Botsville logo in your flyer and PNG. Use a transparent PNG for the cleanest result. PNG, JPG or WebP · up to 8 MB.</p>
              {uploadError && <p className={styles.logoError} role="alert">{uploadError}</p>}
            </div>
            <label className={styles.field}>Broadcast channel <span>Optional</span><input value={channel} maxLength={100} onChange={event => setChannel(event.target.value)} placeholder="e.g. Goblin Playz on YouTube" /></label>
          </section>
          {!!featuredTeams.length && <PlayerCutouts teams={featuredTeams} onChange={updateCutout} />}
        </aside>
        <section className={styles.previewPanel} aria-label="Fixture poster preview">
          <div className={styles.previewHeading}><div><span className={styles.previewDot} /><h2>A4 poster preview</h2></div><span>{previewReady ? `${preview.width} × ${preview.height} · 300 DPI` : 'Preparing artwork'}</span></div>
          {previewReady && preview.pageCount > 1 && <nav className={styles.pageNav} aria-label="Flyer pages"><button aria-label="Previous flyer page" disabled={previewPage === 0} onClick={() => changePreviewPage(previewPage - 1)}><ChevronLeft size={15} /></button><span aria-live="polite">Page {previewPage + 1} of {preview.pageCount}</span><button aria-label="Next flyer page" disabled={previewPage >= preview.pageCount - 1} onClick={() => changePreviewPage(previewPage + 1)}><ChevronRight size={15} /></button></nav>}
          <div className={styles.previewStage}>
            <div ref={previewHost} className={styles.canvasHost} hidden={!previewReady} />
            {!previewReady && <div className={styles.previewPlaceholder} role={previewFailed ? 'alert' : 'status'}>{previewFailed ? <><ImagePlus size={28} /><p>{preview?.error}</p><button className={styles.button} onClick={() => setPreviewRetry(value => value + 1)}>Retry preview</button></> : <><Loader2 size={24} className={styles.spin} /><p>Building your matchday graphic…</p></>}</div>}
          </div>
          <div className={styles.previewFooter}><span><Check size={13} />All {matches.length} fixtures included</span><span>Times in Ghana · GMT</span></div>
          {!cutoutsReady && <p className={styles.assetNotice} role="status">Player cutouts are being prepared. Resolve any photo errors before exporting.</p>}
          {previewReady && preview.missing > 0 && <p className={styles.assetNotice} role="status">Some images could not load. Team initials replace missing logos, and team marks replace unavailable player cutouts.</p>}
          <p className={styles.previewHelp}>210 × 297 mm · A4 portrait. {previewReady && preview.pageCount > 1 ? 'Every page exports as a full-resolution PNG in one ZIP.' : 'Your PNG matches this preview and is ready to share or print at 300 DPI.'}</p>
        </section>
      </div>}
  </div>;
}
