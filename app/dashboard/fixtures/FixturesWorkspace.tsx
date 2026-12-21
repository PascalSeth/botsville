'use client';

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  Radio,
  RefreshCw,
  Scissors,
  Shield,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import { dashboardFetch } from '../lib/api';
import {
  defaultFixtureDate,
  detectCurrentFixtureStage,
  fixtureDateKey,
  fixtureDateLabel,
  fixtureGroupName,
  fixturePlayoffSubstage,
  fixtureStageCategory,
  fixtureTime,
  scheduledFixtures,
  splitFixturePoster,
  type FixtureMatch,
  type FixturePosterOptions,
  type FixtureStageCategory,
  type FixtureTeam,
  type FixtureTournament,
} from '@/lib/fixtures';
import { optimizeImageUrl } from '@/lib/image-utils';
import styles from './fixtures.module.css';
import PlayerCutouts, { type CutoutState } from './PlayerCutouts';
import TemplateThumbnail from './TemplateThumbnail';
import TemplateGalleryModal from './TemplateGalleryModal';
import { DEFAULT_TEMPLATE_ID, FIXTURE_TEMPLATES, getFixtureTemplate } from './templates/registry';

type LoadedFixtures = { id: string; tournament: FixtureTournament; matches: FixtureMatch[] };
type PreviewState = { key: string; missing: number; error: string; width: number; height: number; pageCount: number };
type InspectorTab = 'design' | 'matches' | 'players';
type StageSelection = 'ALL' | FixtureStageCategory;

const STATUS_ORDER: Record<string, number> = { ONGOING: 0, OPEN: 1, CLOSED: 2, UPCOMING: 3, COMPLETED: 4, CANCELLED: 5 };
const STAGE_ORDER: FixtureStageCategory[] = ['Group Stage', 'Playoffs', 'Other'];
const DEFAULT_FLYER_LOGO = '/mlbb_logobg.png';

function TeamMark({ team }: { team: FixtureTeam | null }) {
  const [failed, setFailed] = useState('');
  return (
    <span className={styles.teamMark}>
      {team?.logo && failed !== team.logo ? (
        <img src={optimizeImageUrl(team.logo, { width: 80 })} alt="" width={28} height={28} onError={() => setFailed(team.logo!)} />
      ) : (
        <span>{team?.tag?.slice(0, 3) || <Shield size={14} />}</span>
      )}
    </span>
  );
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

  // Stage-aware filtering state
  const [selectedStage, setSelectedStage] = useState<StageSelection | null>(null);
  const [selectedDate, setSelectedDate] = useState(requestedDate);
  const [selectedSubFilter, setSelectedSubFilter] = useState('');
  const [featuredIds, setFeaturedIds] = useState<string[] | null>(null);

  // Studio design state
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('design');
  const [templateId, setTemplateId] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [theme, setTheme] = useState<string>(() => getFixtureTemplate(DEFAULT_TEMPLATE_ID).themes[0]?.id || 'red');
  const [cardThemePreview, setCardThemePreview] = useState<Record<string, string>>({});
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [previewZoom, setPreviewZoom] = useState<'fit' | 'fill'>('fit');

  // Brand & broadcast state
  const [channel, setChannel] = useState('');
  const [eventLogo, setEventLogo] = useState('');
  const [logoFileName, setLogoFileName] = useState('');
  const [loadingLogo, setLoadingLogo] = useState(false);
  const [cutouts, setCutouts] = useState<Record<string, CutoutState>>({});
  const updateCutout = useCallback((teamId: string, state: CutoutState) => {
    setCutouts(current => {
      const prev = current[teamId];
      if (
        prev?.url === state.url &&
        prev?.ready === state.ready &&
        prev?.ign === state.ign &&
        prev?.role === state.role &&
        prev?.adjust?.scale === state.adjust?.scale &&
        prev?.adjust?.offsetX === state.adjust?.offsetX &&
        prev?.adjust?.offsetY === state.adjust?.offsetY
      ) {
        return current;
      }
      return { ...current, [teamId]: state };
    });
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

  const activeTemplate = getFixtureTemplate(templateId);
  const activeTheme = activeTemplate.themes.some(item => item.id === theme)
    ? theme
    : activeTemplate.themes[0]?.id || 'red';

  function selectTemplate(nextId: string, nextTheme?: string) {
    const next = getFixtureTemplate(nextId);
    setTemplateId(next.id);
    if (nextTheme && next.themes.some(item => item.id === nextTheme)) {
      setTheme(nextTheme);
    } else if (!next.themes.some(item => item.id === theme)) {
      setTheme(next.themes[0]?.id || 'red');
    }
    if (!next.supportsCutouts && inspectorTab === 'players') {
      setInspectorTab('design');
    }
  }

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
      setTournamentId(current => (list.some(event => event.id === current) ? current : list[0]?.id || ''));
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
      } else {
        setLoaded({ id: tournamentId, tournament: event.data, matches: matches.data });
      }
      setLoadingData(false);
    }
    void loadFixtures();
    return () => controller.abort();
  }, [tournamentId, reload]);

  const data = loaded?.id === tournamentId ? loaded : null;
  const busy = loadingList || loadingData || (!!tournamentId && !data && !dataError);
  const error = listError || dataError;
  const allMatches = useMemo(() => scheduledFixtures(data?.matches || []), [data]);

  // Available tournament stages + automatically detected current stage
  const availableStages = useMemo(
    () => STAGE_ORDER.filter(stage => allMatches.some(match => fixtureStageCategory(match) === stage)),
    [allMatches],
  );
  const currentDetectedStage = useMemo(() => detectCurrentFixtureStage(allMatches), [allMatches]);

  // If a requestedDate was passed via URL, honor its stage initially; otherwise default to the detected current stage
  const resolvedDefaultStage: StageSelection = useMemo(() => {
    if (requestedDate) {
      const requestedMatch = allMatches.find(match => fixtureDateKey(match.scheduledTime) === requestedDate);
      if (requestedMatch) return fixtureStageCategory(requestedMatch);
    }
    if (currentDetectedStage && availableStages.includes(currentDetectedStage)) return currentDetectedStage;
    return availableStages.length === 1 ? availableStages[0] : 'ALL';
  }, [allMatches, availableStages, currentDetectedStage, requestedDate]);

  const activeStage: StageSelection =
    selectedStage && (selectedStage === 'ALL' || availableStages.includes(selectedStage))
      ? selectedStage
      : resolvedDefaultStage;

  // Stage-scoped matches & dates
  const stageMatches = useMemo(
    () => (activeStage === 'ALL' ? allMatches : allMatches.filter(match => fixtureStageCategory(match) === activeStage)),
    [allMatches, activeStage],
  );
  const dates = useMemo(
    () => [...new Set(stageMatches.map(match => fixtureDateKey(match.scheduledTime)))].sort(),
    [stageMatches],
  );
  const date = dates.includes(selectedDate) ? selectedDate : defaultFixtureDate(dates);
  const dateIndex = dates.indexOf(date);
  const dayMatches = useMemo(
    () => stageMatches.filter(match => fixtureDateKey(match.scheduledTime) === date),
    [stageMatches, date],
  );

  // Dynamic sub-filter: Group for Group Stage, Bracket for Playoffs
  const groups = useMemo(() => data?.tournament.groups || [], [data]);
  const getSubFilterValue = useCallback(
    (match: FixtureMatch) => {
      const cat = fixtureStageCategory(match);
      if (activeStage === 'Playoffs' || cat === 'Playoffs') {
        return fixturePlayoffSubstage(match);
      }
      return fixtureGroupName(match, groups) || (match.stage || '').trim();
    },
    [activeStage, groups],
  );

  const subFilterOptions = useMemo(
    () => [...new Set(dayMatches.map(getSubFilterValue).filter(Boolean))].sort(),
    [dayMatches, getSubFilterValue],
  );
  const subFilter = subFilterOptions.includes(selectedSubFilter) ? selectedSubFilter : '';
  const matches = useMemo(
    () => dayMatches.filter(match => !subFilter || getSubFilterValue(match) === subFilter),
    [dayMatches, subFilter, getSubFilterValue],
  );

  const subFilterHeading = activeStage === 'Playoffs' ? 'Bracket / Round' : activeStage === 'Group Stage' ? 'Group' : 'Group / Bracket';
  const subFilterAllLabel = activeStage === 'Playoffs' ? 'All playoff brackets' : activeStage === 'Group Stage' ? 'All groups' : 'All groups / brackets';

  const isPlayoffDay = matches.length > 0 && matches.every(match => fixtureStageCategory(match) === 'Playoffs');
  const { featured, remaining, remainingLabel } = splitFixturePoster(matches, featuredIds, activeTemplate.maxFeatured, isPlayoffDay);
  const featuredTeams = activeTemplate.supportsCutouts
    ? [...new Map(featured.flatMap(match => [match.teamA, match.teamB].filter((team): team is FixtureTeam => Boolean(team))).map(team => [team.id, team])).values()]
    : [];
  const cutoutsReady = !activeTemplate.supportsCutouts || featuredTeams.every(team => cutouts[team.id]?.ready);

  const resolvedGroupLabel =
    subFilter ||
    (subFilterOptions.length === 1 ? subFilterOptions[0] : activeStage === 'ALL' ? 'All stages' : activeStage);

  const poster: FixturePosterOptions | null = !busy && !error && data && matches.length ? {
    templateId: activeTemplate.id,
    tournamentName: data.tournament.name,
    seasonName: data.tournament.season?.name || '',
    date,
    dayNumber: dateIndex >= 0 ? dateIndex + 1 : undefined,
    groupLabel: resolvedGroupLabel,
    featured,
    remaining,
    remainingLabel,
    theme: activeTheme,
    channel: channel.trim(),
    logo: eventLogo || DEFAULT_FLYER_LOGO,
    portraits: activeTemplate.supportsCutouts
      ? Object.fromEntries(featuredTeams.filter(team => cutouts[team.id]?.url).map(team => [team.id, cutouts[team.id].url]))
      : {},
    portraitMeta: activeTemplate.supportsCutouts
      ? Object.fromEntries(
          featuredTeams
            .filter(team => cutouts[team.id]?.ign)
            .map(team => [team.id, { ign: cutouts[team.id].ign!, role: cutouts[team.id].role }]),
        )
      : {},
    portraitAdjust: activeTemplate.supportsCutouts
      ? Object.fromEntries(
          featuredTeams
            .filter(team => cutouts[team.id]?.adjust)
            .map(team => [team.id, cutouts[team.id].adjust!]),
        )
      : {},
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
        const options = JSON.parse(posterKey) as FixturePosterOptions;
        const tpl = getFixtureTemplate(options.templateId);
        const result = await renderFixturesPoster(options, controller.signal);
        if (controller.signal.aborted) return;
        result.pages.forEach((canvas, index) => {
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `${tpl.name} fixture graphic, page ${index + 1} of ${result.pages.length}. Teams and times are listed in the match selection panel.`);
        });
        previewHost.current?.replaceChildren(result.canvas);
        previewPages.current = result.pages;
        setPreviewPage(0);
        setPreview({ key: posterKey, missing: result.missingAssets, error: '', width: result.canvas.width, height: result.canvas.height, pageCount: result.pages.length });
      } catch (err) {
        if (!controller.signal.aborted) setPreview({ key: posterKey, missing: 0, error: err instanceof Error ? err.message : 'Could not create the preview.', width: 0, height: 0, pageCount: 0 });
      }
    }, 90);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [posterKey, previewRetry]);

  function changeTournament(nextId: string) {
    setTournamentId(nextId);
    setSelectedStage(null);
    setSelectedDate('');
    setSelectedSubFilter('');
    setFeaturedIds(null);
  }

  function changeStage(nextStage: StageSelection) {
    setSelectedStage(nextStage);
    setSelectedDate('');
    setSelectedSubFilter('');
    setFeaturedIds(null);
  }

  function changeDate(value: string) {
    setSelectedDate(value);
    setSelectedSubFilter('');
    setFeaturedIds(null);
  }

  function changePreviewPage(index: number) {
    const canvas = previewPages.current[index];
    if (!previewReady || !canvas) return;
    previewHost.current?.replaceChildren(canvas);
    if (previewHost.current?.parentElement) previewHost.current.parentElement.scrollTop = 0;
    setPreviewPage(index);
  }

  function toggleFeature(id: string) {
    if (activeTemplate.maxFeatured <= 0) return;
    const current = featured.map(match => match.id);
    if (current.includes(id)) setFeaturedIds(current.filter(value => value !== id));
    else if (current.length < activeTemplate.maxFeatured) setFeaturedIds([...current, id]);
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
      await downloadFixturesPoster(pages, poster.tournamentName, date, poster.groupLabel, activeTemplate.id);
      setNotice({
        key: posterKey,
        message: pages.length > 1
          ? `${pages.length} ${activeTemplate.name} PNGs downloaded in a ZIP.`
          : `${activeTemplate.name} PNG downloaded (${activeTemplate.dimensions.formatLabel}).`,
        error: false,
      });
    } catch (err) {
      setNotice({ key: posterKey, message: err instanceof Error ? err.message : 'Could not export the PNG.', error: true });
    } finally {
      setExporting(false);
    }
  }

  const stageTabs: StageSelection[] = availableStages.length > 1 ? ['ALL', ...availableStages] : availableStages;

  return (
    <div className={styles.workspace}>
      {/* Studio Header */}
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}><Sparkles size={10} /> Competition / Matchday Studio</span>
          <h1>Fixtures Graphics</h1>
          <p>Preview templates visually, scope by active tournament stage, and export print- or social-ready PNGs.</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.button} onClick={() => setGalleryOpen(true)}>
            <LayoutGrid size={14} />
            Templates ({FIXTURE_TEMPLATES.length})
          </button>
          <button type="button" className={styles.button} onClick={() => setReload(value => value + 1)} disabled={busy} aria-label="Refresh fixtures">
            <RefreshCw size={14} className={busy ? styles.spin : undefined} />
            Refresh
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={!previewReady || !cutoutsReady || loadingLogo || exporting}
            onClick={exportPng}
          >
            {exporting ? <Loader2 size={15} className={styles.spin} /> : <Download size={15} />}
            {exporting ? 'Exporting…' : previewReady && preview.pageCount > 1 ? `Export ${preview.pageCount} PNGs` : 'Export PNG'}
          </button>
        </div>
      </header>

      {notice?.key === posterKey && (
        <p className={notice.error ? styles.error : styles.notice} role={notice.error ? 'alert' : 'status'}>
          {!notice.error && <Check size={14} />}
          {notice.message}
        </p>
      )}

      {/* Stage-Aware Studio Bar */}
      <div className={styles.studioBar}>
        <div className={styles.filters}>
          <label>
            Tournament
            <select
              value={tournamentId}
              disabled={loadingList || !tournaments.length}
              onChange={event => changeTournament(event.target.value)}
            >
              <option value="" disabled>{loadingList ? 'Loading tournaments…' : 'Choose a tournament'}</option>
              {tournaments.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select>
          </label>

          <label>
            <span className={styles.labelRow}>
              Match day · GMT
              {dates.length > 0 && <span className={styles.labelMeta}>Day {dateIndex + 1} of {dates.length}</span>}
            </span>
            <div className={styles.dateControl}>
              <button type="button" aria-label="Previous match day" disabled={busy || dateIndex <= 0} onClick={() => changeDate(dates[dateIndex - 1])}>
                <ChevronLeft size={15} />
              </button>
              <select aria-label="Match day" value={date} disabled={busy || !dates.length} onChange={event => changeDate(event.target.value)}>
                {!dates.length && <option value="">No match days</option>}
                {dates.map(day => <option key={day} value={day}>{fixtureDateLabel(day)}</option>)}
              </select>
              <button type="button" aria-label="Next match day" disabled={busy || dateIndex < 0 || dateIndex >= dates.length - 1} onClick={() => changeDate(dates[dateIndex + 1])}>
                <ChevronRight size={15} />
              </button>
            </div>
          </label>

          <label>
            {subFilterHeading}
            <select
              value={subFilter}
              disabled={busy || subFilterOptions.length <= 1}
              onChange={event => { setSelectedSubFilter(event.target.value); setFeaturedIds(null); }}
            >
              {subFilterOptions.length === 1 ? (
                <option value="">{subFilterOptions[0]}</option>
              ) : (
                <>
                  <option value="">{subFilterAllLabel}</option>
                  {subFilterOptions.map(name => <option key={name} value={name}>{name}</option>)}
                </>
              )}
            </select>
          </label>
        </div>

        {/* Dynamic Stage Selector Rail */}
        {stageTabs.length > 0 && (
          <div className={styles.stageRail}>
            <span className={styles.stageRailLabel}>Stage</span>
            <div className={styles.stagePills} role="tablist" aria-label="Tournament stage">
              {stageTabs.map(stage => {
                const isSelected = activeStage === stage;
                const isCurrent = stage !== 'ALL' && stage === currentDetectedStage;
                const count = stage === 'ALL'
                  ? allMatches.length
                  : allMatches.filter(m => fixtureStageCategory(m) === stage).length;
                return (
                  <button
                    key={stage}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={styles.stagePill}
                    data-active={isSelected}
                    onClick={() => changeStage(stage)}
                  >
                    {isCurrent && <span className={styles.currentDot} title="Current tournament stage" />}
                    <span>{stage === 'ALL' ? 'All stages' : stage}</span>
                    {isCurrent && <em className={styles.currentTag}>Current</em>}
                    <small>{count}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      {error ? (
        <section className={styles.empty} role="alert">
          <Swords size={28} />
          <h2>Could not load fixtures</h2>
          <p>{error}</p>
          <button type="button" className={styles.button} onClick={() => setReload(value => value + 1)}>Try again</button>
        </section>
      ) : busy ? (
        <section className={styles.empty} role="status">
          <Loader2 size={24} className={styles.spin} />
          <p>Loading the match schedule…</p>
        </section>
      ) : !matches.length ? (
        <section className={styles.empty}>
          <CalendarDays size={30} />
          <h2>{tournaments.length ? 'No scheduled matches for this selection' : 'No tournaments yet'}</h2>
          <p>{tournaments.length ? 'Try switching the stage or match day above, or publish fixtures in your tournament.' : 'Create a tournament and schedule its matches to get started.'}</p>
          <Link className={styles.button} href={tournamentId ? `/dashboard/tournaments/${tournamentId}` : '/dashboard/tournaments'}>
            Open tournaments <ArrowUpRight size={14} />
          </Link>
        </section>
      ) : (
        <div className={styles.editor}>
          {/* Left Studio Inspector */}
          <aside className={styles.controls}>
            <nav className={styles.inspectorTabs} aria-label="Studio controls">
              <button
                type="button"
                className={styles.inspectorTab}
                data-active={inspectorTab === 'design'}
                onClick={() => setInspectorTab('design')}
              >
                <Palette size={13} />
                <span>Templates</span>
              </button>
              <button
                type="button"
                className={styles.inspectorTab}
                data-active={inspectorTab === 'matches'}
                onClick={() => setInspectorTab('matches')}
              >
                <Swords size={13} />
                <span>Matches</span>
                <em>{matches.length}</em>
              </button>
              <button
                type="button"
                className={styles.inspectorTab}
                data-active={inspectorTab === 'players'}
                disabled={!activeTemplate.supportsCutouts || !featuredTeams.length}
                onClick={() => setInspectorTab('players')}
                title={!activeTemplate.supportsCutouts ? `${activeTemplate.name} uses logos instead of player cutouts` : undefined}
              >
                <Users size={13} />
                <span>Players</span>
                {activeTemplate.supportsCutouts && featuredTeams.length > 0 && (
                  <em data-status={cutoutsReady ? 'ready' : 'busy'}>
                    {cutoutsReady ? <Check size={10} /> : <Loader2 size={10} className={styles.spin} />}
                  </em>
                )}
              </button>
            </nav>

            {/* Tab 1: Visual Templates & Branding */}
            <div hidden={inspectorTab !== 'design'} className={styles.tabPane}>
              <section className={styles.panel}>
                <div className={styles.panelHeading}>
                  <div><span className={styles.step}>01</span><h2>Visual templates</h2></div>
                  <button type="button" className={styles.galleryTrigger} onClick={() => setGalleryOpen(true)}>
                    <Expand size={11} /> Compare all
                  </button>
                </div>
                <p className={styles.help}>Preview layout and color themes on each card before selecting.</p>

                <div className={styles.templateGrid} role="radiogroup" aria-label="Graphic template">
                  {FIXTURE_TEMPLATES.map(tpl => {
                    const selected = tpl.id === activeTemplate.id;
                    const cardTheme =
                      cardThemePreview[tpl.id] ??
                      (selected ? activeTheme : tpl.themes[0]?.id);
                    return (
                      <div key={tpl.id} className={styles.templateCard} data-active={selected}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={styles.templateCardHit}
                          onClick={() => selectTemplate(tpl.id, cardTheme)}
                        >
                          <div className={styles.templateThumbStage}>
                            <div
                              className={styles.templateThumbPaper}
                              data-orientation={tpl.dimensions.width > tpl.dimensions.height ? 'landscape' : 'portrait'}
                              style={{ aspectRatio: `${tpl.dimensions.width} / ${tpl.dimensions.height}` }}
                            >
                              <TemplateThumbnail template={tpl} themeId={cardTheme} compact />
                            </div>
                            <span className={styles.templateAspect}>{tpl.dimensions.aspectLabel}</span>
                            {selected && (
                              <span className={styles.templateCheck} aria-hidden="true">
                                <Check size={11} />
                              </span>
                            )}
                          </div>
                          <div className={styles.templateMeta}>
                            <strong>{tpl.name}</strong>
                            <span>{tpl.tagline}</span>
                          </div>
                        </button>
                        <div className={styles.templateCardFoot}>
                          <div className={styles.miniSwatches}>
                            {tpl.themes.map(t => (
                              <button
                                key={t.id}
                                type="button"
                                className={styles.miniSwatch}
                                data-active={cardTheme === t.id}
                                title={`Preview ${t.label}`}
                                aria-label={`Preview ${tpl.name} in ${t.label}`}
                                onClick={() => {
                                  setCardThemePreview(prev => ({ ...prev, [tpl.id]: t.id }));
                                  if (selected) setTheme(t.id);
                                }}
                              >
                                <i style={{ background: t.swatch }} />
                              </button>
                            ))}
                          </div>
                          <span className={styles.templateCapTag}>
                            {tpl.supportsCutouts ? <><Scissors size={9} /> Cutouts</> : 'Logo-first'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Active template theme pills */}
                {activeTemplate.themes.length > 0 && (
                  <div className={styles.subSection}>
                    <span className={styles.subLabel}>Color palette</span>
                    <div className={styles.themes} role="group" aria-label="Template colour theme">
                      {activeTemplate.themes.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={activeTheme === item.id}
                          onClick={() => {
                            setTheme(item.id);
                            setCardThemePreview(prev => ({ ...prev, [activeTemplate.id]: item.id }));
                          }}
                        >
                          <i style={{ background: item.swatch }} />
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeTemplate.supportsLogo && (
                  <div className={styles.logoEditor} role="group" aria-label="Event flyer logo">
                    <div className={styles.logoCurrent}>
                      <span className={styles.logoThumb}>
                        <img src={eventLogo || DEFAULT_FLYER_LOGO} alt="Current flyer logo" />
                      </span>
                      <div>
                        <strong>Event logo</strong>
                        <span title={logoFileName || 'Default Botsville logo'}>{logoFileName || 'Default Botsville logo'}</span>
                      </div>
                    </div>
                    <label className={styles.upload} aria-disabled={loadingLogo}>
                      {loadingLogo ? <Loader2 size={14} className={styles.spin} /> : <ImagePlus size={14} />}
                      {loadingLogo ? 'Reading logo…' : 'Replace logo'}
                      <input type="file" aria-label="Replace event logo" accept="image/png,image/jpeg,image/webp" disabled={loadingLogo} onChange={uploadLogo} />
                    </label>
                    {eventLogo && (
                      <button type="button" className={styles.resetLogo} onClick={resetLogo}>
                        <RefreshCw size={11} /> Reset to default logo
                      </button>
                    )}
                    {uploadError && <p className={styles.logoError} role="alert">{uploadError}</p>}
                  </div>
                )}

                {activeTemplate.supportsChannel && (
                  <label className={styles.field}>
                    Broadcast channel <span>Optional</span>
                    <input value={channel} maxLength={100} onChange={event => setChannel(event.target.value)} placeholder="e.g. Goblin Playz on YouTube" />
                  </label>
                )}
              </section>
            </div>

            {/* Tab 2: Match Lineup & Spotlights */}
            <div hidden={inspectorTab !== 'matches'} className={styles.tabPane}>
              <section className={styles.panel}>
                <div className={styles.panelHeading}>
                  <div><span className={styles.step}>02</span><h2>Match lineup</h2></div>
                  <span>
                    {isPlayoffDay
                      ? `${matches.length} main ${matches.length === 1 ? 'event' : 'events'}`
                      : activeTemplate.maxFeatured > 0
                        ? `${featured.length}/${activeTemplate.maxFeatured} spotlight`
                        : `${matches.length} fixtures`}
                  </span>
                </div>
                <p className={styles.help}>
                  {isPlayoffDay
                    ? 'Playoff day — every match on this date is showcased as a Main Event with no other fixtures section.'
                    : activeTemplate.maxFeatured === 0
                      ? 'This template displays every match in a unified lineup.'
                      : activeTemplate.maxFeatured === 1
                        ? 'Pick 1 hero match for the top showcase card.'
                        : `Spotlight up to ${activeTemplate.maxFeatured} matches. Broadcast assignments are picked automatically.`}
                </p>
                <div className={styles.matchList}>
                  {matches.map(match => {
                    const selected = featured.some(item => item.id === match.id);
                    const teamAName = match.teamA?.name || 'To be decided';
                    const teamBName = match.teamB?.name || 'To be decided';
                    return (
                      <article className={styles.match} key={match.id} data-featured={selected}>
                        <div className={styles.matchMeta}>
                          <span>
                            <Radio size={11} />
                            {match.lobby === 'LOBBY_A' ? 'Broadcast' : match.lobby === 'LOBBY_B' ? 'Self-hosted' : 'Unassigned'}
                            {match.stage ? ` · ${match.stage}` : ''}
                          </span>
                          <time dateTime={match.scheduledTime}>{fixtureTime(match.scheduledTime)} GMT</time>
                        </div>
                        <div className={styles.matchTeams}>
                          <div><TeamMark team={match.teamA} /><strong>{teamAName}</strong></div>
                          <span>vs</span>
                          <div><TeamMark team={match.teamB} /><strong>{teamBName}</strong></div>
                        </div>
                        <div className={styles.matchFooter}>
                          {isPlayoffDay ? (
                            <span className={styles.mainEventBadge}>Main Event</span>
                          ) : activeTemplate.maxFeatured > 0 ? (
                            <label>
                              <input
                                type="checkbox"
                                checked={selected}
                                disabled={!selected && featured.length >= activeTemplate.maxFeatured}
                                onChange={() => toggleFeature(match.id)}
                              />
                              Spotlight
                            </label>
                          ) : null}
                          <span>BO{match.bestOf} · {match.status.replaceAll('_', ' ').toLowerCase()}</span>
                          <Link href={`/dashboard/matches/${match.id}`} aria-label={`Manage ${teamAName} versus ${teamBName}`}>
                            <ArrowUpRight size={13} />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
                <p className={styles.help}>
                  Spotlights change this graphic only.{' '}
                  <Link href={`/dashboard/matches?tournamentId=${encodeURIComponent(tournamentId)}`}>
                    Manage schedule <ArrowUpRight size={11} />
                  </Link>
                </p>
              </section>
            </div>

            {/* Tab 3: Featured Players (kept mounted while cutouts template is active so worker cache persists across tab switches) */}
            {activeTemplate.supportsCutouts && !!featuredTeams.length && (
              <div hidden={inspectorTab !== 'players'} className={styles.tabPane}>
                <PlayerCutouts teams={featuredTeams} onChange={updateCutout} />
              </div>
            )}
          </aside>

          {/* Right Live Canvas Stage */}
          <section className={styles.previewPanel} aria-label="Fixture graphic preview">
            <div className={styles.previewHeading}>
              <div className={styles.previewTitleGroup}>
                <span className={styles.previewDot} />
                <h2>{activeTemplate.name}</h2>
                <span className={styles.previewPill}>{activeTemplate.dimensions.aspectLabel}</span>
                {activeStage !== 'ALL' && <span className={styles.previewStagePill}>{activeStage}</span>}
              </div>
              <div className={styles.previewTools}>
                <span className={styles.previewDims}>
                  {previewReady ? `${preview.width} × ${preview.height}` : 'Rendering…'}
                </span>
                <button
                  type="button"
                  className={styles.iconToolBtn}
                  onClick={() => setPreviewZoom(z => (z === 'fit' ? 'fill' : 'fit'))}
                  title={previewZoom === 'fit' ? 'Expand preview to full width' : 'Fit preview inside viewport'}
                  aria-label={previewZoom === 'fit' ? 'Expand preview' : 'Fit preview'}
                >
                  {previewZoom === 'fit' ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                  <span>{previewZoom === 'fit' ? 'Fill' : 'Fit'}</span>
                </button>
                <button
                  type="button"
                  className={styles.iconToolBtn}
                  onClick={() => setGalleryOpen(true)}
                >
                  <LayoutGrid size={13} />
                  <span>Switch</span>
                </button>
              </div>
            </div>

            {previewReady && preview.pageCount > 1 && (
              <nav className={styles.pageNav} aria-label="Flyer pages">
                <button type="button" aria-label="Previous flyer page" disabled={previewPage === 0} onClick={() => changePreviewPage(previewPage - 1)}>
                  <ChevronLeft size={14} />
                </button>
                <div className={styles.pageDots}>
                  {Array.from({ length: preview.pageCount }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      className={styles.pageChip}
                      data-active={previewPage === i}
                      onClick={() => changePreviewPage(i)}
                    >
                      Page {i + 1}
                    </button>
                  ))}
                </div>
                <button type="button" aria-label="Next flyer page" disabled={previewPage >= preview.pageCount - 1} onClick={() => changePreviewPage(previewPage + 1)}>
                  <ChevronRight size={14} />
                </button>
              </nav>
            )}

            <div className={styles.previewStage} data-zoom={previewZoom}>
              <div ref={previewHost} className={styles.canvasHost} data-zoom={previewZoom} hidden={!previewReady} />
              {!previewReady && (
                <div className={styles.previewPlaceholder} role={previewFailed ? 'alert' : 'status'}>
                  {previewFailed ? (
                    <>
                      <ImagePlus size={28} />
                      <p>{preview?.error}</p>
                      <button type="button" className={styles.button} onClick={() => setPreviewRetry(value => value + 1)}>Retry preview</button>
                    </>
                  ) : (
                    <>
                      <Loader2 size={24} className={styles.spin} />
                      <p>Rendering {activeTemplate.name}…</p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className={styles.previewFooter}>
              <span><Check size={13} /> {matches.length} {matches.length === 1 ? 'fixture' : 'fixtures'} · {resolvedGroupLabel}</span>
              <span>{activeTemplate.dimensions.formatLabel} · GMT</span>
            </div>
            {!cutoutsReady && (
              <div className={styles.assetBanner} role="status">
                <span><Loader2 size={12} className={styles.spin} /> Preparing player cutouts…</span>
                <button type="button" onClick={() => setInspectorTab('players')}>Open Players tab</button>
              </div>
            )}
            {previewReady && preview.missing > 0 && (
              <p className={styles.assetNotice} role="status">
                Some remote images could not load — team initials/marks were used as fallbacks.
              </p>
            )}
            <p className={styles.previewHelp}>
              {activeTemplate.dimensions.exportNote}
              {previewReady && preview.pageCount > 1 ? ' Every page exports as a full-resolution PNG in one ZIP.' : ''}
            </p>
          </section>
        </div>
      )}

      {/* Visual Template Gallery Modal */}
      <TemplateGalleryModal
        open={galleryOpen}
        templates={FIXTURE_TEMPLATES}
        activeTemplateId={activeTemplate.id}
        activeThemeId={activeTheme}
        onSelect={(nextId, nextTheme) => selectTemplate(nextId, nextTheme)}
        onClose={() => setGalleryOpen(false)}
      />
    </div>
  );
}
