"use client";

/* eslint-disable @next/next/no-img-element */
import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleAlert,
  Image as ImageIcon,
  Info,
  ListChecks,
  Loader2,
  Save,
  Settings2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import { dashboardFetch } from "../../../lib/api";
import { fileToCompressedDataUrl } from "@/lib/supabase";
import type { PointSystem } from "@/lib/match-points";
import styles from "./settings.module.css";

type Tournament = {
  id: string;
  name: string;
  subtitle: string | null;
  format: string;
  location: string;
  isOnline: boolean;
  date: string;
  registrationDeadline: string;
  slots: number;
  prizePool: string | null;
  status: string;
  banner: string | null;
  heroImage: string | null;
  pointSystem: PointSystem;
  defaultBestOf: number;
  rules: string[];
  numGroups: number | null;
  roundRobinLegs: number;
  drawMode: string;
  playDaysPerWeek: number[];
  matchesPerDay: number;
  season?: { name: string };
  _count?: { matches: number };
  registrations?: { status: string }[];
};
type Form = {
  name: string;
  subtitle: string;
  format: string;
  location: string;
  isOnline: boolean;
  date: string;
  registrationDeadline: string;
  slots: number;
  prizePool: string;
  status: string;
  banner: string;
  heroImage: string;
  pointSystem: PointSystem;
  defaultBestOf: number;
  rulesText: string;
  numGroups: number;
  roundRobinLegs: number;
  drawMode: string;
  playDaysPerWeek: number[];
  matchesPerDay: number;
};
const sections = [
  {
    id: "overview",
    label: "Event details",
    description: "Name, format & teams",
    icon: Settings2,
  },
  {
    id: "scoring",
    label: "Scoring & standings",
    description: "How teams earn points",
    icon: Trophy,
  },
  {
    id: "schedule",
    label: "Dates & schedule",
    description: "Registration & match days",
    icon: CalendarDays,
  },
  {
    id: "rules",
    label: "Rules & prizes",
    description: "What teams need to know",
    icon: ListChecks,
  },
  {
    id: "images",
    label: "Event images",
    description: "Banner & featured image",
    icon: ImageIcon,
  },
] as const;
type Section = (typeof sections)[number]["id"];
const formatNames: Record<string, string> = {
  GROUP_STAGE: "Groups + playoffs",
  ROUND_ROBIN: "Round robin",
  SINGLE_ELIMINATION: "Single elimination",
  DOUBLE_ELIMINATION: "Double elimination",
  SWISS: "Swiss",
  SWISS_PLAYOFFS: "Swiss + playoffs",
};
const localDate = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ""
    : new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
};
const toForm = (t: Tournament): Form => ({
  name: t.name,
  subtitle: t.subtitle ?? "",
  format: t.format,
  location: t.location ?? "",
  isOnline: t.isOnline,
  date: localDate(t.date),
  registrationDeadline: localDate(t.registrationDeadline),
  slots: t.slots,
  prizePool: t.prizePool ?? "",
  status: t.status,
  banner: t.banner ?? "",
  heroImage: t.heroImage ?? "",
  pointSystem: t.pointSystem ?? "STANDARD",
  defaultBestOf: t.defaultBestOf ?? 3,
  rulesText: (t.rules ?? []).join("\n"),
  numGroups: t.numGroups ?? 2,
  roundRobinLegs: t.roundRobinLegs ?? 1,
  drawMode: t.drawMode ?? "SEEDED",
  playDaysPerWeek: t.playDaysPerWeek ?? [5, 6, 0],
  matchesPerDay: t.matchesPerDay ?? 4,
});
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        "aria-describedby": hint ? `${id}-hint` : undefined,
      })}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
function MediaField({
  label,
  hint,
  value,
  file,
  onUrl,
  onFile,
}: {
  label: string;
  hint: string;
  value: string;
  file: File | null;
  onUrl: (value: string) => void;
  onFile: (file: File | null) => void;
}) {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPreview(String(reader.result));
    reader.readAsDataURL(file);
    return () => {
      reader.onload = null;
      reader.abort();
    };
  }, [file]);
  const source = file ? preview : value;
  return (
    <div className={styles.mediaField}>
      <Field label={label} hint={hint}>
        <input
          type="url"
          value={value}
          placeholder="https://example.com/image.jpg"
          onChange={(e) => {
            onFile(null);
            onUrl(e.target.value);
          }}
        />
      </Field>
      <div className={styles.uploadRow}>
        <label className={styles.upload}>
          <Upload size={15} /> Choose image
          <input
            type="file"
            accept="image/*"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <span>{file?.name || "Paste an image URL or upload a file"}</span>
        {(file || value) && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => {
              onFile(null);
              onUrl("");
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <div className={styles.imagePreview}>
        {source ? (
          <img src={source} alt={`${label} preview`} />
        ) : (
          <>
            <ImageIcon size={28} />
            <span>No image selected</span>
          </>
        )}
      </div>
    </div>
  );
}
export default function EditTournamentPage() {
  const { id } = useParams<{ id: string }>();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Form | null>(null);
  const [active, setActive] = useState<Section>("overview");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [heroFile, setHeroFile] = useState<File | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty =
    !!form &&
    (JSON.stringify(form) !== JSON.stringify(saved) ||
      !!bannerFile ||
      !!heroFile);
  const scoringChanged =
    !!form && !!saved && form.pointSystem !== saved.pointSystem;
  useEffect(() => {
    let cancelled = false;
    dashboardFetch<Tournament>(`/api/tournaments/${id}`).then(
      ({ data, error }) => {
        if (cancelled) return;
        if (!data || error) setError(error || "Tournament not found.");
        else {
          setTournament(data);
          setForm(toForm(data));
          setSaved(toForm(data));
        }
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const change = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setSuccess("");
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || !saved || submitting || !dirty) return;
    setError("");
    setSuccess("");
    const invalid = formRef.current?.querySelector<HTMLInputElement>(
      "input:invalid, select:invalid, textarea:invalid",
    );
    if (invalid) {
      setActive(
        (invalid.closest<HTMLElement>("[data-section]")?.dataset
          .section as Section) || "overview",
      );
      requestAnimationFrame(() => {
        invalid.focus();
        invalid.reportValidity();
      });
      return;
    }
    if (!form.name.trim()) {
      setActive("overview");
      setError("Enter a tournament name.");
      return;
    }
    if (new Date(form.registrationDeadline) >= new Date(form.date)) {
      setActive("schedule");
      setError("Registration must close before the tournament starts.");
      return;
    }
    if (!form.isOnline && !form.location.trim()) {
      setActive("schedule");
      setError("Enter a venue for this in-person event.");
      return;
    }
    if (!form.playDaysPerWeek.length) {
      setActive("schedule");
      setError("Select at least one match day.");
      return;
    }
    setSubmitting(true);
    try {
      const upload = async (file: File) => {
        const response = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: await fileToCompressedDataUrl(file),
            type: "tournaments",
            bucket: "images",
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.url)
          throw new Error(
            data.error || "Image upload failed. Please try again.",
          );
        return data.url as string;
      };
      const banner = bannerFile ? await upload(bannerFile) : form.banner.trim();
      const heroImage = heroFile
        ? await upload(heroFile)
        : form.heroImage.trim();
      const { rulesText, ...values } = form;
      const { data, error } = await dashboardFetch<{
        message: string;
        tournament: Tournament;
      }>(`/api/tournaments/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...values,
          name: form.name.trim(),
          subtitle: form.subtitle.trim() || null,
          prizePool: form.prizePool.trim() || null,
          date: new Date(form.date).toISOString(),
          registrationDeadline: new Date(
            form.registrationDeadline,
          ).toISOString(),
          banner: banner || null,
          heroImage: heroImage || null,
          location: form.isOnline ? "Online" : form.location.trim(),
          rules: rulesText
            .split("\n")
            .map((rule) => rule.trim())
            .filter(Boolean),
          numGroups:
            form.numGroups !== saved.numGroups && form.format === "GROUP_STAGE"
              ? form.numGroups
              : undefined,
        }),
      });
      if (error || !data) throw new Error(error || "Unable to save settings.");
      const next = toForm(data.tournament);
      setForm(next);
      setSaved(next);
      setTournament((current) => ({ ...current, ...data.tournament }));
      setBannerFile(null);
      setHeroFile(null);
      setSuccess(data.message);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to save settings.",
      );
    } finally {
      setSubmitting(false);
    }
  };
  if (loading)
    return (
      <div className={styles.loading} role="status">
        <Loader2 size={24} className={styles.spin} /> Loading event settings…
      </div>
    );
  if (!form || !tournament)
    return (
      <div className={styles.page}>
        <Link href="/dashboard/tournaments">Back to tournaments</Link>
        <p role="alert">{error || "Tournament not found."}</p>
      </div>
    );
  const published = (tournament._count?.matches ?? 0) > 0;
  const approved =
    tournament.registrations?.filter((team) => team.status === "APPROVED")
      .length ?? 0;
  const currentSection = sections.find((section) => section.id === active)!;
  const ActiveIcon = currentSection.icon;
  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link href={`/dashboard/tournaments/${id}`}>
          <ArrowLeft size={14} /> {tournament.name}
        </Link>
        <span>/</span>
        <span>Event settings</span>
      </nav>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Tournament management</span>
          <h1>Event settings</h1>
          <p>Manage your event, scoring and schedule.</p>
        </div>
        <Link
          className={styles.secondary}
          href={`/dashboard/tournaments/${id}#standings`}
        >
          View standings <ArrowRight size={15} />
        </Link>
      </header>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <div className={styles.eventSummary}>
            <span className={styles.status}>
              <i />
              {tournament.status.toLowerCase()}
            </span>
            <strong>{tournament.name}</strong>
            <small>
              {tournament.season?.name || "Tournament"} · {approved} approved
              teams
            </small>
          </div>
          <nav className={styles.sectionNav} aria-label="Settings sections">
            {sections.map((section, index) => (
              <button
                key={section.id}
                type="button"
                aria-pressed={active === section.id}
                aria-controls={section.id}
                onClick={() => setActive(section.id)}
              >
                <section.icon size={18} />
                <span>
                  <strong>{section.label}</strong>
                  <small>{section.description}</small>
                </span>
                <b>{String(index + 1).padStart(2, "0")}</b>
              </button>
            ))}
          </nav>
          <p className={styles.sidebarNote}>
            <Info size={14} /> Changes across all sections are saved together.
          </p>
        </aside>
        <form
          ref={formRef}
          noValidate
          onSubmit={submit}
          className={styles.form}
        >
          <div className={styles.panelHeader}>
            <div className={styles.sectionIcon}>
              <ActiveIcon size={21} />
            </div>
            <div>
              <span className={styles.eyebrow}>
                Settings /{" "}
                {String(
                  sections.findIndex((s) => s.id === active) + 1,
                ).padStart(2, "0")}
              </span>
              <h2>{currentSection.label}</h2>
            </div>
          </div>
          {error && (
            <div className={styles.error} role="alert">
              <CircleAlert size={18} />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className={styles.success} role="status">
              <CheckCircle2 size={18} />
              <span>{success}</span>
              <Link href={`/dashboard/tournaments/${id}#standings`}>
                View standings <ArrowRight size={14} />
              </Link>
            </div>
          )}
          <fieldset disabled={submitting} className={styles.fields}>
            <section
              id="overview"
              data-section="overview"
              hidden={active !== "overview"}
              aria-label="Event details"
            >
              <p className={styles.intro}>
                The essentials players see when they find your tournament.
              </p>
              <Field label="Tournament name">
                <input
                  value={form.name}
                  required
                  onChange={(e) => change("name", e.target.value)}
                  placeholder="e.g. Botsville Season 3"
                />
              </Field>
              <Field
                label="Subtitle"
                hint="Optional. A short line about your event."
              >
                <input
                  value={form.subtitle}
                  onChange={(e) => change("subtitle", e.target.value)}
                  placeholder="The road to the finals"
                />
              </Field>
              <div className={styles.grid}>
                <Field label="Status">
                  <select
                    value={form.status}
                    onChange={(e) => change("status", e.target.value)}
                  >
                    {[
                      "UPCOMING",
                      "OPEN",
                      "CLOSED",
                      "ONGOING",
                      "COMPLETED",
                      "CANCELLED",
                    ].map((status) => (
                      <option key={status} value={status}>
                        {status.charAt(0) + status.slice(1).toLowerCase()}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Team capacity">
                  <input
                    type="number"
                    required
                    min={Math.max(2, approved)}
                    value={form.slots}
                    onChange={(e) => change("slots", Number(e.target.value))}
                  />
                </Field>
              </div>
              <div className={styles.divider} />
              <h3>Competition format</h3>
              {published && (
                <div className={styles.note}>
                  <Info size={16} />
                  <span>
                    Fixtures are published, so the format and group structure
                    are locked. Scoring can still be updated.
                  </span>
                </div>
              )}
              <div className={styles.grid}>
                <Field label="Format">
                  <select
                    disabled={published}
                    value={form.format}
                    onChange={(e) => change("format", e.target.value)}
                  >
                    {Object.entries(formatNames).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Default series length"
                  hint="Used for new fixtures. Existing fixtures keep their series length."
                >
                  <select
                    value={form.defaultBestOf}
                    onChange={(e) =>
                      change("defaultBestOf", Number(e.target.value))
                    }
                  >
                    {[1, 3, 5, 7, 9].map((n) => (
                      <option key={n} value={n}>
                        Best of {n}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {["GROUP_STAGE", "ROUND_ROBIN"].includes(form.format) && (
                <>
                  <div className={styles.grid}>
                    <Field label="Number of groups">
                      <input
                        type="number"
                        min={1}
                        max={32}
                        required
                        disabled={published || form.format === "ROUND_ROBIN"}
                        value={
                          form.format === "ROUND_ROBIN" ? 1 : form.numGroups
                        }
                        onChange={(e) =>
                          change("numGroups", Number(e.target.value))
                        }
                      />
                    </Field>
                    <Field label="Meetings per pair">
                      <select
                        disabled={published}
                        value={form.roundRobinLegs}
                        onChange={(e) =>
                          change("roundRobinLegs", Number(e.target.value))
                        }
                      >
                        <option value={1}>Once · single round robin</option>
                        <option value={2}>Twice · double round robin</option>
                      </select>
                    </Field>
                  </div>
                  <Field label="Group draw">
                    <select
                      disabled={published}
                      value={form.drawMode}
                      onChange={(e) => change("drawMode", e.target.value)}
                    >
                      <option value="SEEDED">Seeded · snake order</option>
                      <option value="RANDOM">Random draw</option>
                    </select>
                  </Field>
                  <Link
                    className={styles.textLink}
                    href={`/dashboard/tournaments/${id}#bracket`}
                  >
                    Open competition workspace <ArrowRight size={14} />
                  </Link>
                </>
              )}
            </section>
            <section
              id="scoring"
              data-section="scoring"
              hidden={active !== "scoring"}
              aria-label="Scoring and standings"
            >
              <p className={styles.intro}>
                Choose how match results translate into ranking points.
              </p>
              <fieldset className={styles.scoringChoices}>
                <legend>Ranking point system</legend>
                {(["STANDARD", "MLBB_WEIGHTED"] as const).map((system) => (
                  <label
                    key={system}
                    className={styles.scoringChoice}
                    data-selected={form.pointSystem === system}
                  >
                    <input
                      type="radio"
                      name="pointSystem"
                      value={system}
                      checked={form.pointSystem === system}
                      onChange={() => change("pointSystem", system)}
                    />
                    <span>
                      <strong>
                        {system === "STANDARD" ? "Standard" : "MLBB weighted"}
                      </strong>
                      <small>
                        {system === "STANDARD"
                          ? "Every series win is worth the same."
                          : "Reward clean sweeps and close contests."}
                      </small>
                    </span>
                    {form.pointSystem === system && <Check size={18} />}
                  </label>
                ))}
              </fieldset>
              <div className={styles.pointsTable}>
                <table>
                  <caption>Points per team · best-of-3 examples</caption>
                  <thead>
                    <tr>
                      <th>Match result</th>
                      <th>Standard</th>
                      <th>MLBB weighted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["Win 2–0", 3, 3],
                      ["Win 2–1", 3, 2],
                      ["Lose 1–2", 0, 1],
                      ["Lose 0–2", 0, 0],
                      ["Draw", 1, 1],
                      ["Forfeit loss", -1, -1],
                    ].map(([label, standard, weighted]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td data-active={form.pointSystem === "STANDARD"}>
                          {standard}
                        </td>
                        <td data-active={form.pointSystem === "MLBB_WEIGHTED"}>
                          {weighted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={styles.helper}>
                The same sweep / close-series rule applies to longer series.
                Forfeit wins and completed byes award 3 points.
              </p>
              <div
                className={scoringChanged ? styles.scoringNotice : styles.note}
              >
                <Trophy size={19} />
                <div>
                  <strong>
                    {scoringChanged
                      ? "Standings will update when you save"
                      : "Existing results follow your scoring system"}
                  </strong>
                  <p>
                    Changing the system recalculates tournament standings from
                    recorded results and updates season and monthly ranking
                    points. Match scores stay intact.
                  </p>
                </div>
              </div>
            </section>
            <section
              id="schedule"
              data-section="schedule"
              hidden={active !== "schedule"}
              aria-label="Dates and schedule"
            >
              <p className={styles.intro}>
                Set registration dates and the weekly rhythm of your event.
              </p>
              <div className={styles.grid}>
                <Field label="Tournament starts">
                  <input
                    type="datetime-local"
                    required
                    value={form.date}
                    onChange={(e) => change("date", e.target.value)}
                  />
                </Field>
                <Field label="Registration closes">
                  <input
                    type="datetime-local"
                    required
                    value={form.registrationDeadline}
                    onChange={(e) =>
                      change("registrationDeadline", e.target.value)
                    }
                  />
                </Field>
              </div>
              <p className={styles.helper}>
                Times use your local timezone:{" "}
                {Intl.DateTimeFormat().resolvedOptions().timeZone}.
              </p>
              <div className={styles.divider} />
              <fieldset className={styles.days}>
                <legend>Weekly match days</legend>
                <div>
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (day, index) => (
                      <label key={day}>
                        <input
                          type="checkbox"
                          checked={form.playDaysPerWeek.includes(index)}
                          onChange={() =>
                            change(
                              "playDaysPerWeek",
                              form.playDaysPerWeek.includes(index)
                                ? form.playDaysPerWeek.filter(
                                    (d) => d !== index,
                                  )
                                : [...form.playDaysPerWeek, index].sort(),
                            )
                          }
                        />
                        <span>{day}</span>
                      </label>
                    ),
                  )}
                </div>
              </fieldset>
              <Field
                label="Series per day"
                hint="Scheduling defaults apply to future drafts; published fixtures keep their kickoff times."
              >
                <input
                  type="number"
                  required
                  min={1}
                  max={48}
                  value={form.matchesPerDay}
                  onChange={(e) =>
                    change("matchesPerDay", Number(e.target.value))
                  }
                />
              </Field>
              <div className={styles.divider} />
              <Field label="Event location">
                <select
                  value={form.isOnline ? "online" : "venue"}
                  onChange={(e) =>
                    change("isOnline", e.target.value === "online")
                  }
                >
                  <option value="online">Online</option>
                  <option value="venue">In person / LAN</option>
                </select>
              </Field>
              {!form.isOnline && (
                <Field label="Venue">
                  <input
                    required
                    value={form.location}
                    onChange={(e) => change("location", e.target.value)}
                    placeholder="Venue name and address"
                  />
                </Field>
              )}
            </section>
            <section
              id="rules"
              data-section="rules"
              hidden={active !== "rules"}
              aria-label="Rules and prizes"
            >
              <p className={styles.intro}>
                Give teams the details they need before joining.
              </p>
              <Field
                label="Prize pool"
                hint="Optional. Include the currency and any additional rewards."
              >
                <input
                  value={form.prizePool}
                  onChange={(e) => change("prizePool", e.target.value)}
                  placeholder="e.g. GHS 10,000 + trophies"
                />
              </Field>
              <Field
                label="Tournament rules"
                hint="Write one rule per line. Each becomes a separate item on the event page."
              >
                <textarea
                  rows={10}
                  value={form.rulesText}
                  onChange={(e) => change("rulesText", e.target.value)}
                  placeholder="All players must be registered before the deadline."
                />
              </Field>
            </section>
            <section
              id="images"
              data-section="images"
              hidden={active !== "images"}
              aria-label="Event images"
            >
              <p className={styles.intro}>
                Make your tournament recognizable across the site.
              </p>
              <MediaField
                label="Tournament banner"
                hint="A wide image works best. The preview shows the full artwork."
                value={form.banner}
                file={bannerFile}
                onUrl={(url) => change("banner", url)}
                onFile={setBannerFile}
              />
              <div className={styles.divider} />
              <MediaField
                label="Featured image"
                hint="Used as the event's featured artwork."
                value={form.heroImage}
                file={heroFile}
                onUrl={(url) => change("heroImage", url)}
                onFile={setHeroFile}
              />
            </section>
          </fieldset>
          <footer className={styles.saveBar}>
            <div>
              <span className={dirty ? styles.dirtyDot : styles.savedDot} />
              <span>
                {submitting
                  ? scoringChanged
                    ? "Saving & recalculating…"
                    : "Saving changes…"
                  : dirty
                    ? "You have unsaved changes"
                    : "All changes saved"}
                {scoringChanged && !submitting && (
                  <small>Standings will be recalculated</small>
                )}
              </span>
            </div>
            <div className={styles.saveActions}>
              <button
                className={styles.secondary}
                type="button"
                disabled={!dirty || submitting}
                onClick={() => {
                  setForm(saved);
                  setBannerFile(null);
                  setHeroFile(null);
                  setError("");
                  setSuccess("");
                }}
              >
                Discard
              </button>
              <button
                type="submit"
                className={styles.primary}
                disabled={!dirty || submitting}
              >
                {submitting ? (
                  <Loader2 size={15} className={styles.spin} />
                ) : (
                  <Save size={15} />
                )}
                {submitting ? "Saving…" : "Save changes"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
