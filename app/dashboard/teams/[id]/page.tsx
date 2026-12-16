"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import { dashboardFetch } from "../../lib/api";

type Player = {
  id: string;
  ign: string;
  role: string;
  secondaryRole?: string | null;
  signatureHero?: string | null;
  photo?: string | null;
  realName?: string | null;
  isSubstitute: boolean;
  user?: { id: string; ign: string; photo: string | null } | null;
};

type StaffRef = { id: string; ign: string; photo: string | null };

type Team = {
  id: string;
  name: string;
  tag: string;
  region: string;
  status: string;
  color?: string | null;
  logo?: string | null;
  captainId?: string | null;
  viceCaptainId?: string | null;
  coachId?: string | null;
  assistantCoachId?: string | null;
  captain?: StaffRef | null;
  viceCaptain?: StaffRef | null;
  coach?: StaffRef | null;
  assistantCoach?: StaffRef | null;
  players: Player[];
  _count?: { players: number; registrations: number; matchesAsA: number; matchesAsB: number };
};

function playerPhoto(p: Player): string | null {
  return p.photo ?? p.user?.photo ?? null;
}

function Avatar({ src, ign }: { src: string | null; ign: string }) {
  const [err, setErr] = useState(false);
  if (!src || err) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#1a1a2e] text-[#e8a000] font-black text-xl select-none">
        {ign.slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={ign}
      fill
      className="object-cover"
      onError={() => setErr(true)}
    />
  );
}

export default function TeamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);
  const [dlError, setDlError] = useState<string | null>(null);

  const [selectedNewCaptain, setSelectedNewCaptain] = useState<string>("");
  const [transferring, setTransferring] = useState(false);
  const [transferMsg, setTransferMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Leadership & Coaching Staff Admin Controls
  const [selectedViceCaptain, setSelectedViceCaptain] = useState<string>("");
  const [selectedCoach, setSelectedCoach] = useState<string>("");
  const [selectedAsstCoach, setSelectedAsstCoach] = useState<string>("");
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffMsg, setStaffMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Direct Add Player State
  const [showAddModal, setShowAddModal] = useState(false);
  const [addIgn, setAddIgn] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [addRole, setAddRole] = useState("EXP");
  const [addIsSub, setAddIsSub] = useState(false);
  const [addMakeCaptain, setAddMakeCaptain] = useState(false);
  const [addingPlayer, setAddingPlayer] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [registeredUsers, setRegisteredUsers] = useState<Array<{
    id: string;
    ign: string;
    email: string;
    mainRole?: string | null;
    player?: { team?: { name: string } | null } | null;
  }>>([]);
  const [addMsg, setAddMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadRegisteredUsers = useCallback(async () => {
    setLoadingUsers(true);
    const { data } = await dashboardFetch<{ users: Array<{
      id: string;
      ign: string;
      email: string;
      mainRole?: string | null;
      player?: { team?: { name: string } | null } | null;
    }> }>("/api/admin/users?limit=100");
    if (data?.users && Array.isArray(data.users)) {
      setRegisteredUsers(data.users);
    }
    setLoadingUsers(false);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await dashboardFetch<Team>(`/api/teams/${id}`);
    setLoading(false);
    if (err) { setError(err); return; }
    setTeam(data ?? null);
    if (data) {
      setSelectedViceCaptain(data.viceCaptainId ?? data.viceCaptain?.id ?? "");
      setSelectedCoach(data.coachId ?? data.coach?.id ?? "");
      setSelectedAsstCoach(data.assistantCoachId ?? data.assistantCoach?.id ?? "");
    }
  }, [id]);

  useEffect(() => { void load(); void loadRegisteredUsers(); }, [load, loadRegisteredUsers]);

  useEffect(() => {
    if (showAddModal) {
      void loadRegisteredUsers();
    }
  }, [showAddModal, loadRegisteredUsers]);

  async function handleTransferCaptaincy() {
    if (!selectedNewCaptain || !team) return;
    setTransferring(true);
    setTransferMsg(null);

    const { error: err } = await dashboardFetch(`/api/teams/${team.id}`, {
      method: "PUT",
      body: JSON.stringify({ captainId: selectedNewCaptain }),
    });

    setTransferring(false);
    if (err) {
      setTransferMsg({ type: "error", text: err });
    } else {
      setTransferMsg({ type: "success", text: "Captaincy transferred successfully!" });
      load();
    }
  }

  async function handleSaveLeadershipStaff() {
    if (!team) return;
    setSavingStaff(true);
    setStaffMsg(null);
    const { error: err } = await dashboardFetch(`/api/teams/${team.id}`, {
      method: "PUT",
      body: JSON.stringify({
        viceCaptainId: selectedViceCaptain || null,
        coachId: selectedCoach || null,
        assistantCoachId: selectedAsstCoach || null,
      }),
    });
    setSavingStaff(false);
    if (err) {
      setStaffMsg({ type: "error", text: err });
    } else {
      setStaffMsg({ type: "success", text: "Vice Captain & Coaching Staff updated successfully!" });
      load();
    }
  }

  async function handleAddPlayerDirectly(e: React.FormEvent) {
    e.preventDefault();
    if (!team) return;

    const chosenUser = registeredUsers.find((u) => u.id === selectedUserId);
    const finalIgn = chosenUser ? chosenUser.ign : addIgn.trim();

    if (!finalIgn) {
      setAddMsg({ type: "error", text: "Please select a registered player or enter IGN." });
      return;
    }

    setAddingPlayer(true);
    setAddMsg(null);

    const { error: err } = await dashboardFetch(`/api/teams/${team.id}/players`, {
      method: "POST",
      body: JSON.stringify({
        userId: selectedUserId || undefined,
        ign: finalIgn,
        role: addRole,
        isSubstitute: addIsSub,
        makeCaptain: addMakeCaptain,
      }),
    });

    setAddingPlayer(false);
    if (err) {
      setAddMsg({ type: "error", text: err });
    } else {
      setAddMsg({ type: "success", text: `Player ${finalIgn} added to team successfully!` });
      setAddIgn("");
      setSelectedUserId("");
      setShowAddModal(false);
      load();
    }
  }

  const playersWithPhoto = team?.players.filter((p) => playerPhoto(p) !== null) ?? [];

  function toggle(playerId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(playerId) ? next.delete(playerId) : next.add(playerId);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(playersWithPhoto.map((p) => p.id)));
  }

  function deselectAll() {
    setSelected(new Set());
  }

  async function downloadZip() {
    if (selected.size === 0) return;
    setDownloading(true);
    setDlError(null);
    try {
      const res = await fetch(`/api/admin/teams/${id}/photos-zip`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerIds: Array.from(selected) }),
      });
      if (!res.ok) {
        const json = await res.json() as { error?: string };
        setDlError(json.error ?? `Error ${res.status}`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${team?.tag ?? id}-photos.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setDlError(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-[#666]">Loading team...</div>
    );
  }

  if (error || !team) {
    return (
      <div className="space-y-4">
        <button onClick={() => router.back()} className="text-sm text-[#888] hover:text-white transition-colors">
          ← Back
        </button>
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error ?? "Team not found"}
        </div>
      </div>
    );
  }

  const starters = team.players.filter((p) => !p.isSubstitute);
  const subs = team.players.filter((p) => p.isSubstitute);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-4">
        <button onClick={() => router.back()} className="mt-1 text-sm text-[#888] hover:text-white transition-colors shrink-0">
          ← Back
        </button>
        {team.logo && (
          <div className="group relative w-14 h-14 shrink-0 rounded-lg overflow-hidden border border-white/10 bg-[#0d0d14]">
            <Image src={team.logo} alt={`${team.name} logo`} fill className="object-contain p-1" />
            <a
              href={team.logo}
              download
              target="_blank"
              rel="noreferrer"
              className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity"
              title="Download logo"
            >
              <svg className="w-5 h-5 text-white" viewBox="0 0 20 20" fill="none">
                <path d="M10 3v10m0 0l-3-3m3 3l3-3M4 16h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </div>
        )}
        <div className="flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-black text-2xl tracking-tight text-white uppercase tracking-[0.08em]">
              {team.name}
            </h1>
            <span className="font-mono text-[#e8a000] text-sm font-bold">[{team.tag}]</span>
            <span
              className={`px-2 py-0.5 rounded text-xs font-bold ${
                team.status === "ACTIVE"
                  ? "bg-emerald-500/20 text-emerald-400"
                  : team.status === "SUSPENDED"
                    ? "bg-red-500/20 text-red-400"
                    : "bg-[#666]/20 text-[#888]"
              }`}
            >
              {team.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#666] flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{team.region}</span>
            <span>· Captain: <span className="text-[#e8a000] font-bold">{team.captain?.ign ?? "—"}</span></span>
            <span>· Vice Captain: <span className="text-sky-400 font-bold">{team.viceCaptain?.ign ?? "—"}</span></span>
            <span>· Coach: <span className="text-emerald-400 font-bold">{team.coach?.ign ?? "—"}</span></span>
            <span>· Asst. Coach: <span className="text-violet-400 font-bold">{team.assistantCoach?.ign ?? "—"}</span></span>
          </p>
        </div>
      </div>

      {/* Admin Emergency Captaincy Transfer Panel */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-400">
              Admin Emergency Captaincy Transfer
            </h3>
            <p className="text-[11px] text-[#888]">
              Transfer team ownership and captaincy if the primary captain is unavailable or inactive.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap pt-1">
          <select
            value={selectedNewCaptain}
            onChange={(e) => setSelectedNewCaptain(e.target.value)}
            className="flex-1 min-w-[220px] bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#e8a000]"
          >
            <option value="" disabled>Select New Captain from Roster</option>
            {team.players.map((p) => {
              const targetId = p.user?.id || p.id;
              const isCurrent = targetId === team.captain?.id;
              return (
                <option key={p.id} value={targetId} disabled={isCurrent}>
                  {p.ign} ({p.role}) {isCurrent ? "— Current Captain" : ""}
                </option>
              );
            })}
          </select>
          <button
            onClick={handleTransferCaptaincy}
            disabled={!selectedNewCaptain || transferring}
            className="px-4 py-2 bg-[#e8a000] text-black text-xs font-black uppercase tracking-wider rounded-lg hover:bg-[#ffb800] transition-colors disabled:opacity-40"
          >
            {transferring ? "Transferring..." : "Reassign Captain"}
          </button>
        </div>

        {transferMsg && (
          <p className={`text-xs font-bold ${transferMsg.type === "success" ? "text-emerald-400" : "text-red-400"}`}>
            {transferMsg.text}
          </p>
        )}
      </div>

      {/* Admin Leadership & Coaching Staff Panel */}
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4 space-y-3">
        <div>
          <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400">
            Leadership &amp; Coaching Staff Assignment
          </h3>
          <p className="text-[11px] text-[#888]">
            Assign or update Vice Captain (active roster member), Head Coach, and Assistant Coach for this team.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <div>
            <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">Vice Captain (From Roster)</label>
            <select
              value={selectedViceCaptain}
              onChange={(e) => setSelectedViceCaptain(e.target.value)}
              className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
            >
              <option value="">— Unassigned —</option>
              {team.players
                .filter((p) => p.user?.id && p.user.id !== team.captain?.id)
                .map((p) => (
                  <option key={p.id} value={p.user!.id}>
                    {p.ign} ({p.role})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">Head Coach (Botsville User)</label>
            <select
              value={selectedCoach}
              onChange={(e) => setSelectedCoach(e.target.value)}
              className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-400"
            >
              <option value="">— Unassigned —</option>
              {team.coach && !registeredUsers.some((u) => u.id === team.coach?.id) && (
                <option value={team.coach.id}>{team.coach.ign} (Current Coach)</option>
              )}
              {registeredUsers.map((u) => (
                <option key={u.id} value={u.id} disabled={u.id === selectedAsstCoach}>
                  {u.ign} ({u.email}){u.player?.team?.name ? ` — ${u.player.team.name}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">Assistant Coach (Botsville User)</label>
            <select
              value={selectedAsstCoach}
              onChange={(e) => setSelectedAsstCoach(e.target.value)}
              className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-violet-400"
            >
              <option value="">— Unassigned —</option>
              {team.assistantCoach && !registeredUsers.some((u) => u.id === team.assistantCoach?.id) && (
                <option value={team.assistantCoach.id}>{team.assistantCoach.ign} (Current Asst. Coach)</option>
              )}
              {registeredUsers.map((u) => (
                <option key={u.id} value={u.id} disabled={u.id === selectedCoach}>
                  {u.ign} ({u.email}){u.player?.team?.name ? ` — ${u.player.team.name}` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <div>
            {staffMsg && (
              <p className={`text-xs font-bold ${staffMsg.type === "success" ? "text-emerald-400" : "text-red-400"}`}>
                {staffMsg.text}
              </p>
            )}
          </div>
          <button
            onClick={handleSaveLeadershipStaff}
            disabled={savingStaff}
            className="px-4 py-2 bg-emerald-500 text-black text-xs font-black uppercase tracking-wider rounded-lg hover:bg-emerald-400 transition-colors disabled:opacity-40"
          >
            {savingStaff ? "Saving..." : "Save Leadership & Staff"}
          </button>
        </div>
      </div>

      {/* Admin Direct Add Free Player Panel */}
      <div className="rounded-xl border border-white/10 bg-[#0a0a0f] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Direct Add Player to Roster (Alternative Option)
            </h3>
            <p className="text-[11px] text-[#888]">
              Add a registered player to this team directly without invite codes, with optional instant captain assignment.
            </p>
          </div>
          <button
            onClick={() => setShowAddModal(!showAddModal)}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase rounded-lg border border-white/15 transition-colors"
          >
            {showAddModal ? "Close" : "+ Add Player"}
          </button>
        </div>

        {showAddModal && (
          <form onSubmit={handleAddPlayerDirectly} className="space-y-4 pt-2 border-t border-white/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">
                  Select Registered Player / User (Botsville Account)
                </label>
                {loadingUsers ? (
                  <div className="h-9 bg-white/5 animate-pulse rounded-lg flex items-center px-3 text-xs text-[#666]">
                    Loading registered players...
                  </div>
                ) : (
                  <select
                    value={selectedUserId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setSelectedUserId(uid);
                      const u = registeredUsers.find((user) => user.id === uid);
                      if (u) {
                        setAddIgn(u.ign);
                        if (u.mainRole) setAddRole(u.mainRole);
                      }
                    }}
                    className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#e8a000]"
                  >
                    <option value="">-- Choose Registered Player --</option>
                    {registeredUsers.map((u) => {
                      const onTeam = u.player?.team?.name;
                      return (
                        <option key={u.id} value={u.id}>
                          {u.ign} ({u.email}) {u.mainRole ? `[${u.mainRole}]` : ""} {onTeam ? `— Current Team: ${onTeam}` : "— Free Agent"}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">Player In-Game Name (IGN)</label>
                <input
                  type="text"
                  value={addIgn}
                  onChange={(e) => setAddIgn(e.target.value)}
                  placeholder="e.g. BlackStar"
                  required
                  className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#e8a000]"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">Primary Game Role</label>
                <select
                  value={addRole}
                  onChange={(e) => setAddRole(e.target.value)}
                  className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#e8a000]"
                >
                  <option value="EXP">EXP Laner</option>
                  <option value="JUNGLE">Jungler</option>
                  <option value="MID">Mid Laner</option>
                  <option value="GOLD">Gold Laner</option>
                  <option value="ROAM">Roamer</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold uppercase text-[#888] block mb-1">Roster Designation</label>
                <select
                  value={addIsSub ? "sub" : "starter"}
                  onChange={(e) => setAddIsSub(e.target.value === "sub")}
                  className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-[#e8a000]"
                >
                  <option value="starter">Starter Lineup</option>
                  <option value="sub">Substitute Player</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addMakeCaptain}
                  onChange={(e) => setAddMakeCaptain(e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 accent-[#e8a000]"
                />
                <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                  👑 Make this player Team Captain immediately
                </span>
              </label>

              <button
                type="submit"
                disabled={addingPlayer || !addIgn.trim()}
                className="px-5 py-2 bg-[#e8a000] text-black text-xs font-black uppercase tracking-wider rounded-lg hover:bg-[#ffb800] transition-colors disabled:opacity-40"
              >
                {addingPlayer ? "Adding..." : "Add to Team"}
              </button>
            </div>

            {addMsg && (
              <p className={`text-xs font-bold ${addMsg.type === "success" ? "text-emerald-400" : "text-red-400"}`}>
                {addMsg.text}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Download controls */}
      <div className="rounded-lg border border-white/10 bg-[#0a0a0f]/80 p-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-[#888] font-semibold uppercase tracking-widest text-[10px]">
          Player Photos
        </span>
        <span className="text-xs text-[#666]">
          {playersWithPhoto.length} photo{playersWithPhoto.length !== 1 ? "s" : ""} available
        </span>
        <div className="ml-auto flex items-center gap-2 flex-wrap">
          {selected.size > 0 && (
            <span className="text-xs text-[#e8a000]">{selected.size} selected</span>
          )}
          <button
            onClick={selectAll}
            className="px-3 py-1.5 text-[10px] font-bold tracking-widest uppercase border border-white/10 text-[#888] hover:text-white hover:border-white/30 transition-colors"
          >
            Select All
          </button>
          {selected.size > 0 && (
            <button
              onClick={deselectAll}
              className="px-3 py-1.5 text-[10px] font-bold tracking-widest uppercase border border-white/10 text-[#888] hover:text-white hover:border-white/30 transition-colors"
            >
              Deselect All
            </button>
          )}
          <button
            onClick={downloadZip}
            disabled={selected.size === 0 || downloading}
            className="px-4 py-1.5 text-[10px] font-bold tracking-widest uppercase bg-[#e8a000]/10 border border-[#e8a000]/30 text-[#e8a000] hover:bg-[#e8a000]/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {downloading ? "Zipping…" : `Download ZIP${selected.size > 0 ? ` (${selected.size})` : ""}`}
          </button>
        </div>
      </div>

      {dlError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {dlError}
        </div>
      )}

      {/* Roster sections */}
      {[
        { label: "Starters", list: starters },
        { label: "Substitutes", list: subs },
      ]
        .filter(({ list }) => list.length > 0)
        .map(({ label, list }) => (
          <div key={label} className="space-y-3">
            <h2 className="text-[10px] font-black uppercase tracking-widest text-[#666]">{label}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {list.map((player) => {
                const photo = playerPhoto(player);
                const isSelected = selected.has(player.id);
                const hasPhoto = photo !== null;
                return (
                  <div
                    key={player.id}
                    onClick={() => hasPhoto && toggle(player.id)}
                    className={`relative rounded-lg overflow-hidden border transition-all select-none ${
                      hasPhoto ? "cursor-pointer" : "cursor-default opacity-60"
                    } ${
                      isSelected
                        ? "border-[#e8a000] ring-1 ring-[#e8a000]/50"
                        : "border-white/10 hover:border-white/20"
                    }`}
                  >
                    {/* Photo */}
                    <div className="relative aspect-square w-full bg-[#0d0d14]">
                      <Avatar src={photo} ign={player.ign} />
                      {/* Checkbox overlay */}
                      {hasPhoto && (
                        <div className={`absolute top-2 right-2 w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                          isSelected
                            ? "bg-[#e8a000] border-[#e8a000]"
                            : "bg-black/40 border-white/40"
                        }`}>
                          {isSelected && (
                            <svg className="w-3 h-3 text-black" viewBox="0 0 12 12" fill="none">
                              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </div>
                      )}
                      {/* No photo badge */}
                      {!hasPhoto && (
                        <div className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/60 text-[9px] text-[#666] font-bold uppercase tracking-wider rounded">
                          No photo
                        </div>
                      )}
                    </div>
                    {/* Info */}
                    <div className="p-2 bg-[#0a0a0f]">
                      <p className="text-white text-xs font-bold truncate">{player.ign}</p>
                      <p className="text-[#666] text-[10px] truncate">{player.role}{player.secondaryRole ? ` / ${player.secondaryRole}` : ""}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

      {team.players.length === 0 && (
        <div className="p-8 text-center text-[#666]">No players on this team.</div>
      )}
    </div>
  );
}
