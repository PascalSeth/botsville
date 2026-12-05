"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CircleAlert,
  ImagePlus,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Shield,
  Sparkles,
  Star,
  Trophy,
  X,
} from "lucide-react";
import { dashboardFetch } from "../../lib/api";
import {
  normalizeSide,
  suggestPlayers,
  validatePerformances,
  type MatchSide,
  type StatsPlayer,
} from "@/lib/match-performance";
import {
  readScoreboard,
  type ScreenshotLayout,
} from "@/lib/scoreboard-ocr-client";
import { matchScoreboardRows, type OcrRow } from "@/lib/scoreboard-ocr";
import styles from "./match-stats.module.css";

type Team = { id: string; name: string; tag: string; logo: string | null };
type Recorded = {
  id: string;
  gameNumber: number;
  playerId: string;
  hero: string;
  kills: number;
  deaths: number;
  assists: number;
  maniacs: number;
  savages: number;
  isMvp: boolean;
  won: boolean;
  side: string;
  player: { id: string; ign: string; role: string };
};
type Match = {
  id: string;
  teamA: Team;
  teamB: Team | null;
  bestOf: number;
  stage: string;
  status: string;
  statsFinalized: boolean;
  updatedAt: string;
  scoreA: number;
  scoreB: number;
  tournament: { name: string };
  performances: Recorded[];
  gameResults: { gameNumber: number; winnerTeamId: string }[];
};

type Entry = {
  key: string;
  playerId: string;
  name: string;
  role: string;
  side: MatchSide;
  hero: string;
  kills: number | "";
  deaths: number | "";
  assists: number | "";
  maniacs: number;
  savages: number;
  isMvp: boolean;
  confidence?: number;
  sourceImage?: string;
  sourceName?: string;
};
type Draft = {
  rows: Entry[];
  winnerId: string;
  imported: boolean;
  reviewed: boolean;
};
const blank = (side: MatchSide): Entry => ({
  key: crypto.randomUUID(),
  playerId: "",
  name: "",
  role: "",
  side,
  hero: "",
  kills: "",
  deaths: "",
  assists: "",
  maniacs: 0,
  savages: 0,
  isMvp: false,
});
const present = (row: Entry) =>
  !!(
    row.name.trim() ||
    row.playerId ||
    row.hero.trim() ||
    row.kills !== "" ||
    row.deaths !== "" ||
    row.assists !== ""
  );
const snapshot = (draft: Draft) => JSON.stringify(draft);
const playerEntry = (player: StatsPlayer, side: MatchSide): Entry => ({
  ...blank(side),
  playerId: player.id,
  name: player.ign,
  role: player.role,
});

function initialDrafts(match: Match, players: StatsPlayer[]) {
  const drafts: Record<number, Draft> = {};
  for (let game = 1; game <= match.bestOf; game++) {
    const recorded = match.performances.filter(
      (row) => row.gameNumber === game,
    );
    const rows: Entry[] = recorded.map((row) => ({
      key: row.id,
      playerId: row.playerId,
      name: row.player.ign,
      role: row.player.role,
      side: normalizeSide(row.side),
      hero: row.hero,
      kills: row.kills,
      deaths: row.deaths,
      assists: row.assists,
      isMvp: row.isMvp,
      maniacs: row.maniacs ?? 0,
      savages: row.savages ?? 0,
    }));
    if (!recorded.length) {
      for (const side of ["BLUE", "RED"] as const) {
        const team = side === "BLUE" ? match.teamA : match.teamB;
        if (!team) continue;
        const starters = players
          .filter((player) => player.teamId === team.id && !player.isSubstitute)
          .slice(0, 5);
        rows.push(...starters.map((player) => playerEntry(player, side)));
        for (let slot = starters.length; slot < 5; slot++)
          rows.push(blank(side));
      }
    }
    const won = recorded.find((row) => row.won);
    drafts[game] = {
      rows,
      winnerId:
        match.gameResults.find((result) => result.gameNumber === game)
          ?.winnerTeamId ??
        (won
          ? normalizeSide(won.side) === "BLUE"
            ? match.teamA.id
            : (match.teamB?.id ?? "")
          : ""),
      imported: false,
      reviewed: true,
    };
  }
  return drafts;
}

function PlayerPicker({
  row,
  players,
  teamId,
  used,
  disabled,
  onChange,
}: {
  row: Entry;
  players: StatsPlayer[];
  teamId: string;
  used: string[];
  disabled: boolean;
  onChange: (patch: Partial<Entry>) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = players.find(
    (player) => player.id === row.playerId && player.teamId === teamId,
  );
  const roster = useMemo(
    () =>
      players.filter(
        (player) =>
          player.teamId === teamId &&
          (!used.includes(player.id) || player.id === row.playerId),
      ),
    [players, teamId, used, row.playerId],
  );
  const suggestions = suggestPlayers(row.name, roster).suggestions.map(
    (item) => item.player,
  );
  const options = [
    ...suggestions,
    ...roster.filter(
      (player) => !suggestions.some((item) => item.id === player.id),
    ),
  ];
  return (
    <div className={styles.playerPicker}>
      <div className={styles.nameInput}>
        <Search size={13} />
        <input
          aria-label={
            row.side === "BLUE"
              ? "First team player name"
              : "Second team player name"
          }
          value={row.name}
          disabled={disabled}
          placeholder="Find starter or substitute"
          onFocus={() => setOpen(true)}
          onBlur={(event) => {
            if (
              !event.currentTarget.parentElement?.parentElement?.contains(
                event.relatedTarget,
              )
            )
              setOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          onChange={(event) => {
            const name = event.target.value;
            const exact = suggestPlayers(name, roster).selected;
            onChange({
              name,
              playerId: exact?.id ?? "",
              role: exact?.role ?? "",
            });
            setOpen(true);
          }}
        />
      </div>
      <small
        className={styles.identity}
        data-unmatched={!selected && !!row.name}
      >
        {selected
          ? (selected.isSubstitute ? "Substitute" : "Starter") +
            " · " +
            selected.role
          : row.name
            ? "Select the matching roster player"
            : "Choose a starter or substitute"}
      </small>
      {open && !disabled && (
        <div
          className={styles.playerMenu}
          onBlur={(event) => {
            if (
              !event.currentTarget.parentElement?.contains(event.relatedTarget)
            )
              setOpen(false);
          }}
        >
          {options.map((player) => (
            <button
              type="button"
              key={player.id}
              onClick={() => {
                onChange({
                  playerId: player.id,
                  name: player.ign,
                  role: player.role,
                });
                setOpen(false);
              }}
            >
              <span>
                <strong>{player.ign}</strong>
                <small>
                  {player.isSubstitute ? "Substitute" : "Starter"} ·{" "}
                  {player.role}
                </small>
              </span>
              {row.playerId === player.id && <Check size={14} />}
            </button>
          ))}
          {!options.length && (
            <p>
              No available players on this team’s roster. The captain can update
              the roster from My Team.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function MatchStatsWorkspace({ matchId }: { matchId: string }) {
  const [match, setMatch] = useState<Match | null>(null);
  const [players, setPlayers] = useState<StatsPlayer[]>([]);

  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [saved, setSaved] = useState<Record<number, string>>({});
  const [game, setGame] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [layout, setLayout] = useState<ScreenshotLayout>("mlbb");
  const [firstSide, setFirstSide] = useState<MatchSide | "">("");
  const [progress, setProgress] = useState(0);
  const [scanMessage, setScanMessage] = useState("");
  const [beforeScan, setBeforeScan] = useState<Draft | null>(null);
  const [scanCount, setScanCount] = useState(0);
  const [rawText, setRawText] = useState("");
  const scanController = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const draft = drafts[game];
  const dirty = !!draft && snapshot(draft) !== saved[game];
  const anyDirty = Object.entries(drafts).some(
    ([key, value]) => snapshot(value) !== saved[Number(key)],
  );
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [m, p] = await Promise.all([
      dashboardFetch<Match>(`/api/matches/${matchId}`),
      dashboardFetch<{ players: StatsPlayer[] }>(
        `/api/matches/${matchId}/players`,
      ),
    ]);
    if (m.error || !m.data || p.error || !p.data)
      setError(m.error || p.error || "Unable to load the match.");
    else {
      const initial = initialDrafts(m.data, p.data.players);
      setMatch(m.data);
      setPlayers(p.data.players);

      setDrafts(initial);
      setSaved(
        Object.fromEntries(
          Object.entries(initial).map(([game, value]) => [
            game,
            snapshot(value),
          ]),
        ),
      );
    }
    setLoading(false);
  }, [matchId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(
    () => () => {
      scanController.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    },
    [imageUrl],
  );
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);
  const update = (patch: Partial<Draft>) => {
    setDrafts((current) => ({
      ...current,
      [game]: { ...current[game], ...patch },
    }));
    setNotice("");
  };
  const updateRow = (key: string, patch: Partial<Entry>) =>
    update({
      reviewed: !draft.imported,
      rows: draft.rows.map((row) =>
        row.key === key
          ? { ...row, ...patch }
          : patch.isMvp &&
              row.side === draft.rows.find((item) => item.key === key)?.side
            ? { ...row, isMvp: false }
            : row,
      ),
    });
  const chooseImage = (file?: File) => {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 15 * 1024 * 1024
    ) {
      setError("Choose a PNG, JPG or WebP screenshot smaller than 15 MB.");
      return;
    }
    setImageFile(file);
    setImageUrl(URL.createObjectURL(file));
    setBeforeScan(null);
    setScanCount(0);
    setRawText("");
    setError("");
  };
  const scan = async () => {
    if (!imageFile || !firstSide || busy) return;
    const controller = new AbortController();
    scanController.current = controller;
    setBusy("scan");
    setError("");
    setProgress(0);
    setScanMessage("Opening screenshot…");
    try {
      const result = await readScoreboard(imageFile, {
        layout,
        firstSide,
        heroes: [],
        signal: controller.signal,
        onProgress: (value, message) => {
          setProgress(value);
          setScanMessage(message);
        },
      });
      if (controller.signal.aborted) return;
      setRawText(result.rawText);
      if (!result.rows.length)
        setError(
          "No player rows were found. Try a full, sharp result screen or enter the stats below.",
        );
      else if (
        result.rows.some(
          (row) =>
            result.rows.filter((other) => other.side === row.side).length > 5,
        )
      )
        setError(
          "More than five rows were detected for a team. Try the MLBB result-screen layout or crop to one team and scan again.",
        );
      else applyExtracted(result.rows);
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof Error
            ? error.message
            : "Could not read this screenshot. Manual entry is still available.",
        );
    } finally {
      if (scanController.current === controller) {
        setBusy("");
        scanController.current = null;
      }
    }
  };
  const applyExtracted = (extracted: OcrRow[]) => {
    if (!match) return;
    const rows = matchScoreboardRows(
      extracted,
      players,
      match.teamA.id,
      match.teamB?.id ?? null,
    ).map((item) => ({ ...blank(item.side), ...item, hero: "" }));
    const sides = new Set(extracted.map((row) => row.side));
    setBeforeScan(draft);
    update({
      rows: [...draft.rows.filter((row) => !sides.has(row.side)), ...rows],
      imported: true,
      reviewed: false,
    });
    setScanCount(rows.length);
    setNotice(
      "Scanned K/D/A is now in the table below. Unmatched names keep their scores; choose the correct roster player, then review every number.",
    );
  };
  const swapScannedTeams = () => {
    if (!match?.teamB) return;
    const rows = draft.rows.map((row) => {
      if (!row.sourceName && row.confidence === undefined) return row;
      const side: MatchSide = row.side === "BLUE" ? "RED" : "BLUE";
      const teamId = side === "BLUE" ? match.teamA.id : match.teamB!.id;
      const player = suggestPlayers(
        row.sourceName ?? row.name,
        players.filter((player) => player.teamId === teamId),
      ).selected;
      return {
        ...row,
        side,
        playerId: player?.id ?? "",
        name: player?.ign ?? row.sourceName ?? row.name,
        role: player?.role ?? "",
      };
    });
    update({ rows, reviewed: false });
    setFirstSide(firstSide === "BLUE" ? "RED" : "BLUE");
    setNotice(
      "Screenshot teams swapped. K/D/A values were kept with their original screenshot rows. Review the player matches again.",
    );
  };
  const save = async () => {
    if (!match || busy || !dirty) return;
    setError("");
    setNotice("");
    try {
      if (draft.imported && !draft.reviewed)
        throw new Error(
          "Confirm that you reviewed the screenshot entries before saving.",
        );
      if (!draft.winnerId) throw new Error("Choose the winner of this game.");
      const rows = draft.rows.filter(present);
      const performances = rows.map((row) => ({
        gameNumber: game,
        playerId: row.playerId || undefined,

        kills: row.kills,
        deaths: row.deaths,
        assists: row.assists,
        maniacs: row.maniacs,
        savages: row.savages,
        isMvp: row.isMvp,
        side: row.side,
      }));
      validatePerformances(
        performances,
        {
          bestOf: match.bestOf,
          teamAId: match.teamA.id,
          teamBId: match.teamB?.id ?? null,
        },
        draft.winnerId,
      );
      setBusy("save");
      const { data, error } = await dashboardFetch<{
        message: string;
        performances: Recorded[];
        updatedAt: string;
      }>(`/api/matches/${matchId}/performance`, {
        method: "POST",
        body: JSON.stringify({
          performances,
          winnerId: draft.winnerId,
          expectedUpdatedAt: match.updatedAt,
        }),
      });
      if (!data || error)
        throw new Error(error || "Unable to save game stats.");
      const nextMatch = {
        ...match,
        updatedAt: data.updatedAt,
        statsFinalized: false,
        performances: [
          ...match.performances.filter((row) => row.gameNumber !== game),
          ...data.performances,
        ],
        gameResults: [
          ...match.gameResults.filter((result) => result.gameNumber !== game),
          { gameNumber: game, winnerTeamId: draft.winnerId },
        ],
      };
      const nextDraft = initialDrafts(nextMatch, players)[game];
      setMatch(nextMatch);
      setBeforeScan(null);
      setScanCount(0);
      setDrafts((current) => ({ ...current, [game]: nextDraft }));
      setSaved((current) => ({ ...current, [game]: snapshot(nextDraft) }));
      const { data: directory } = await dashboardFetch<{
        players: StatsPlayer[];
      }>(`/api/matches/${matchId}/players`);
      if (directory) setPlayers(directory.players);
      setNotice(
        `Game ${game} saved. ${data.performances.length} player entries recorded.`,
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to save game stats.",
      );
    } finally {
      setBusy("");
    }
  };
  const finalize = async () => {
    if (anyDirty || busy) return;
    setBusy("finalize");
    setError("");
    const { data, error } = await dashboardFetch<{ message: string }>(
      `/api/matches/${matchId}/finalize`,
      { method: "POST" },
    );
    if (error) setError(error);
    else {
      setNotice(data?.message || "Player stats and leaderboards updated.");
      await load();
    }
    setBusy("");
  };
  if (loading)
    return (
      <div className={styles.loading} role="status">
        <Loader2 className={styles.spin} size={22} /> Loading match workspace…
      </div>
    );
  if (!match || !draft)
    return (
      <div className={styles.page}>
        <Link href="/dashboard/matches">Back to matches</Link>
        <p role="alert">{error || "Match not found."}</p>
        <button className={styles.button} onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  const usedIds = draft.rows.map((row) => row.playerId).filter(Boolean);
  const recordedGames = new Set(
    match.performances.map((row) => row.gameNumber),
  );
  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb}>
        <Link href="/dashboard/matches">
          <ArrowLeft size={14} /> Matches
        </Link>
        <span>/</span>
        <span>Player stats</span>
      </nav>
      <header className={styles.header}>
        <div>
          <span className={styles.kicker}>
            {match.tournament?.name} · {match.stage || "Match workspace"}
          </span>
          <h1>Match stats, made simpler.</h1>
          <p>Read a screenshot. Review the lineup. Save the game.</p>
        </div>
        <button
          className={styles.button}
          disabled={anyDirty || !!busy}
          onClick={() => void load()}
        >
          <RefreshCw size={14} /> Reload
        </button>
      </header>
      <section className={styles.matchBar}>
        <div>
          <span className={styles.teamMark}>{match.teamA.tag}</span>
          <strong>{match.teamA.name}</strong>
        </div>
        <div className={styles.score}>
          <b>
            {match.scoreA} <span>:</span> {match.scoreB}
          </b>
          <small>
            BO{match.bestOf} · {match.status.toLowerCase()}
          </small>
        </div>
        <div>
          <strong>{match.teamB?.name ?? "Bye"}</strong>
          <span className={styles.teamMark}>{match.teamB?.tag ?? "—"}</span>
        </div>
      </section>
      <div className={styles.gameBar}>
        <nav aria-label="Games">
          {Array.from({ length: match.bestOf }, (_, index) => index + 1).map(
            (number) => (
              <button
                key={number}
                aria-pressed={game === number}
                disabled={!!busy}
                onClick={() => {
                  setGame(number);
                  setBeforeScan(null);
                  setScanCount(0);
                  setImageFile(null);
                  setImageUrl("");
                  setRawText("");
                  setError("");
                  setNotice("");
                }}
              >
                {recordedGames.has(number) ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <span className={styles.gameNumber}>{number}</span>
                )}{" "}
                Game {number}
                {snapshot(drafts[number]) !== saved[number] && <i />}
              </button>
            ),
          )}
        </nav>
        <span>{recordedGames.size} games recorded</span>
      </div>
      {error && (
        <div className={styles.error} role="alert">
          <CircleAlert size={17} />
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {notice && (
        <div className={styles.notice} role="status">
          <CheckCircle2 size={17} />
          <span>{notice}</span>
        </div>
      )}
      <section className={styles.importPanel} aria-label="Screenshot import">
        <div className={styles.importHeading}>
          <div className={styles.scanIcon}>
            <ScanLine size={22} />
          </div>
          <div>
            <span className={styles.kicker}>01 / Bring in the scoreboard</span>
            <h2>Start with a screenshot</h2>
            <p>Names and K/D/A are read on your device. No API key needed.</p>
          </div>
          <span className={styles.localBadge}>
            <Shield size={12} /> Local OCR
          </span>
        </div>
        <div className={styles.importBody}>
          <div
            className={styles.dropZone}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!busy) chooseImage(event.dataTransfer.files[0]);
            }}
            onPaste={(event) => {
              const file = [...event.clipboardData.items]
                .find((item) => item.type.startsWith("image/"))
                ?.getAsFile();
              if (file && !busy) {
                event.preventDefault();
                chooseImage(file);
              }
            }}
          >
            <button
              type="button"
              disabled={!!busy}
              onClick={() => fileInput.current?.click()}
            >
              {imageUrl ? (
                <img src={imageUrl} alt="Scoreboard to read" />
              ) : (
                <>
                  <ImagePlus size={29} />
                  <strong>Drop a result screenshot here</strong>
                  <span>or click to choose · paste with Ctrl+V</span>
                  <small>PNG, JPG or WebP · up to 15 MB</small>
                </>
              )}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Choose scoreboard screenshot"
              onChange={(event) => {
                chooseImage(event.target.files?.[0]);
                event.target.value = "";
              }}
              hidden
            />
            {imageFile && (
              <div className={styles.imageCaption}>
                <span>{imageFile.name}</span>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    setImageFile(null);
                    setImageUrl("");
                    setBeforeScan(null);
                    setScanCount(0);
                  }}
                >
                  Remove
                </button>
              </div>
            )}
          </div>
          <div className={styles.importOptions}>
            <label>
              Screenshot layout
              <select
                value={layout}
                disabled={!!busy}
                onChange={(event) =>
                  setLayout(event.target.value as ScreenshotLayout)
                }
              >
                <option value="mlbb">MLBB full result screen</option>
                <option value="columns">Other · teams side by side</option>
                <option value="stacked">Other · teams top and bottom</option>
                <option value="single">Cropped · one team only</option>
              </select>
            </label>
            <label>
              {layout === "stacked"
                ? "Top"
                : layout === "single"
                  ? "This"
                  : "Left"}{" "}
              team in the image
              <select
                value={firstSide}
                disabled={!!busy || scanCount > 0}
                onChange={(event) =>
                  setFirstSide(event.target.value as MatchSide)
                }
              >
                <option value="">Choose the team shown here</option>
                <option value="BLUE">{match.teamA.name}</option>
                {match.teamB && <option value="RED">{match.teamB.name}</option>}
              </select>
            </label>
            <p className={styles.hint}>
              {layout === "mlbb"
                ? "Use the full result screen, with all five rows on each side visible. Check every score against the image; unclear numbers remain empty."
                : "For text scoreboards, include player names and K/D/A on the same row."}
            </p>
            <button
              className={styles.primary}
              disabled={!imageFile || !firstSide || !!busy}
              type="button"
              onClick={() => void scan()}
            >
              {busy === "scan" ? (
                <Loader2 size={15} className={styles.spin} />
              ) : (
                <ScanLine size={15} />
              )}{" "}
              {dirty ? "Read & replace draft" : "Read into draft"} · Game {game}
            </button>
          </div>
        </div>
        {busy === "scan" && (
          <div className={styles.progress} role="status">
            <div>
              <span>{scanMessage}</span>
              <strong>{progress}%</strong>
              <button
                type="button"
                onClick={() => scanController.current?.abort()}
              >
                Cancel
              </button>
            </div>
            <progress max={100} value={progress} />
          </div>
        )}
        {scanCount > 0 && (
          <div className={styles.extractReady} role="status">
            <Sparkles size={20} />
            <div>
              <strong>
                {scanCount} screenshot rows added to game {game}
              </strong>
              <p>
                The table now contains the scanned scores. Resolve unmatched
                names without re-entering K/D/A. Nothing is saved yet.
              </p>
            </div>
            {layout !== "single" && match.teamB && (
              <button
                type="button"
                className={styles.button}
                disabled={!!busy}
                onClick={swapScannedTeams}
              >
                Swap screenshot teams
              </button>
            )}
            <button
              type="button"
              className={styles.button}
              disabled={!!busy || !beforeScan}
              onClick={() => {
                if (beforeScan)
                  setDrafts((current) => ({ ...current, [game]: beforeScan }));
                setBeforeScan(null);
                setScanCount(0);
                setNotice("Restored the draft from before the scan.");
              }}
            >
              Undo scan
            </button>
          </div>
        )}
        {rawText && (
          <details className={styles.rawText}>
            <summary>View text read from the image</summary>
            <pre>{rawText}</pre>
          </details>
        )}
      </section>
      <section className={styles.reviewPanel} aria-label="Review player stats">
        <header className={styles.reviewHeader}>
          <div>
            <span className={styles.kicker}>02 / Review & correct</span>
            <h2>Game {game} lineup & stats</h2>
            <p>
              Scanned scores stay with their screenshot row. Select the matching
              starter or substitute; heroes are handled separately by the admin.
            </p>
          </div>
          <label className={styles.winner}>
            Game winner
            <select
              aria-label="Game winner"
              disabled={!!busy}
              value={draft.winnerId}
              onChange={(event) => update({ winnerId: event.target.value })}
            >
              <option value="">Choose winner</option>
              <option value={match.teamA.id}>{match.teamA.name}</option>
              {match.teamB && (
                <option value={match.teamB.id}>{match.teamB.name}</option>
              )}
            </select>
          </label>
        </header>
        <div className={styles.toolbar}>
          <label>
            <input
              type="checkbox"
              checked={showExtras}
              onChange={(event) => setShowExtras(event.target.checked)}
            />{" "}
            Show maniacs & savages
          </label>
          {game > 1 && (
            <button
              className={styles.textButton}
              disabled={!!busy || dirty}
              onClick={() =>
                update({
                  rows: drafts[game - 1].rows.map((row) => ({
                    ...blank(row.side),
                    playerId: row.playerId,
                    name: row.name,
                    role: row.role,
                  })),
                })
              }
            >
              Use previous game’s lineup
            </button>
          )}
          <span>Tab moves through the inputs</span>
        </div>
        {(["BLUE", "RED"] as const).map((side) => {
          const team = side === "BLUE" ? match.teamA : match.teamB;
          if (!team) return null;
          const rows = draft.rows.filter((row) => row.side === side);
          return (
            <section
              key={side}
              className={styles.teamSection}
              data-side={side}
              aria-label={`${team.name} stats`}
            >
              <div className={styles.teamHeading}>
                <span />
                <h3>{team.name}</h3>
                <small>{rows.filter(present).length} / 5 players</small>
                <button
                  className={styles.textButton}
                  disabled={rows.length >= 5 || !!busy}
                  onClick={() => update({ rows: [...draft.rows, blank(side)] })}
                >
                  <Plus size={13} /> Add player
                </button>
              </div>
              <p className={styles.teamTotals}>
                Team totals ·{" "}
                {(["kills", "deaths", "assists"] as const)
                  .map(
                    (stat) =>
                      stat +
                      ": " +
                      (rows.length && rows.every((row) => row[stat] !== "")
                        ? rows.reduce((sum, row) => sum + Number(row[stat]), 0)
                        : "incomplete"),
                  )
                  .join(" / ")}{" "}
                · Compare with the screenshot
              </p>
              <div className={styles.tableHead}>
                <span>Player / profile</span>

                <span>Kills</span>
                <span>Deaths</span>
                <span>Assists</span>
                <span>MVP</span>
                <span />
              </div>
              {rows.map((row) => (
                <div
                  className={styles.entry}
                  key={row.key}
                  data-review={
                    row.confidence !== undefined && row.confidence < 75
                  }
                >
                  <PlayerPicker
                    row={row}
                    players={players}
                    teamId={team.id}
                    used={usedIds}
                    disabled={!!busy}
                    onChange={(patch) => updateRow(row.key, patch)}
                  />
                  {(["kills", "deaths", "assists"] as const).map((stat) => (
                    <label
                      className={styles.statInput}
                      key={stat}
                      data-stat={stat}
                    >
                      <span>{stat}</span>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        inputMode="numeric"
                        aria-label={`${stat} for ${row.name || "unnamed player"}`}
                        value={row[stat]}
                        placeholder="—"
                        disabled={!!busy}
                        onFocus={(event) => event.target.select()}
                        onChange={(event) =>
                          updateRow(row.key, {
                            [stat]:
                              event.target.value === ""
                                ? ""
                                : Number(event.target.value),
                          })
                        }
                      />
                    </label>
                  ))}
                  <button
                    className={styles.mvp}
                    type="button"
                    disabled={!!busy}
                    aria-label={`MVP ${row.name || "unnamed player"}`}
                    aria-pressed={row.isMvp}
                    onClick={() => updateRow(row.key, { isMvp: !row.isMvp })}
                  >
                    <Star size={18} />
                  </button>
                  <button
                    className={styles.remove}
                    type="button"
                    disabled={!!busy}
                    aria-label={`Remove ${row.name || "empty slot"}`}
                    onClick={() =>
                      update({
                        rows: draft.rows.filter((item) => item.key !== row.key),
                      })
                    }
                  >
                    <X size={15} />
                  </button>
                  {row.sourceName && (
                    <div className={styles.sourceName}>
                      Screenshot name: {row.sourceName}
                      {!row.playerId &&
                        " · Match this row to the roster; its scores are already filled."}
                    </div>
                  )}
                  {row.sourceImage && (
                    <div className={styles.sourceRow}>
                      <span>
                        Original scoreboard row — compare K / D / A before
                        saving
                      </span>
                      <img
                        src={row.sourceImage}
                        alt={`Original scoreboard row for ${row.name || "unmatched player"}`}
                      />
                    </div>
                  )}
                  {showExtras && (
                    <div className={styles.extras}>
                      {(["maniacs", "savages"] as const).map((stat) => (
                        <label key={stat}>
                          {stat}
                          <input
                            aria-label={`${stat} for ${row.name}`}
                            type="number"
                            min={0}
                            max={99}
                            disabled={!!busy}
                            value={row[stat]}
                            onChange={(event) =>
                              updateRow(row.key, {
                                [stat]: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          );
        })}
        <div className={styles.reviewNote}>
          <Info size={16} />
          <p>
            Only players on each captain’s roster can be selected. Substitutes
            are available in every player picker. Recording a game does not
            change the starting lineup.
          </p>
        </div>
        {draft.imported && (
          <label className={styles.confirmReview}>
            <input
              type="checkbox"
              checked={draft.reviewed}
              disabled={!!busy}
              onChange={(event) => update({ reviewed: event.target.checked })}
            />
            <span>
              I reviewed the player matches, MVPs and K/D/A against the
              screenshot.
            </span>
          </label>
        )}
        <footer className={styles.saveBar}>
          <div>
            <span className={dirty ? styles.dirty : styles.saved} />
            <span>
              {busy === "save"
                ? "Saving game stats…"
                : dirty
                  ? `Game ${game} has unsaved changes`
                  : "Game draft is up to date"}
              <small>
                {draft.rows.filter(present).length} player entries · changes
                apply to this game
              </small>
            </span>
          </div>
          <div>
            <button
              className={styles.button}
              disabled={!dirty || !!busy}
              onClick={() => {
                setDrafts((current) => ({
                  ...current,
                  [game]: JSON.parse(saved[game]),
                }));
                setError("");
                setNotice("");
                setBeforeScan(null);
                setScanCount(0);
              }}
            >
              Discard changes
            </button>
            <button
              className={styles.primary}
              disabled={!dirty || !!busy || (draft.imported && !draft.reviewed)}
              onClick={() => void save()}
            >
              {busy === "save" ? (
                <Loader2 className={styles.spin} size={15} />
              ) : (
                <Save size={15} />
              )}{" "}
              Save game {game}
            </button>
          </div>
        </footer>
      </section>
      <section className={styles.finalize}>
        <Trophy size={22} />
        <div>
          <h2>Publish player statistics</h2>
          <p>
            {match.statsFinalized
              ? "Player leaderboards reflect the saved match stats."
              : "After saving every played game, update player KDA, win rates and MVP rankings."}
          </p>
          {anyDirty && (
            <small>Save or discard your drafts before finalizing.</small>
          )}
        </div>
        <button
          className={styles.button}
          disabled={
            !!busy ||
            anyDirty ||
            !match.performances.length ||
            !["COMPLETED", "FORFEITED"].includes(match.status)
          }
          onClick={() => void finalize()}
        >
          {busy === "finalize" ? (
            <Loader2 size={15} className={styles.spin} />
          ) : (
            <CheckCircle2 size={15} />
          )}{" "}
          Finalize stats
        </button>
      </section>
    </div>
  );
}
