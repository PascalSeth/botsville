'use client';

import { useEffect, useState } from 'react';
import { ClipboardList, Crown, LogOut, Loader2, Search, Shield, Star, UserMinus, UserPlus } from 'lucide-react';
import TeamActionDialog, { buttonClass, primaryClass, fieldClass } from './TeamActionDialog';
import type { TeamPlayer, TeamStaffMember } from './team-types';

interface StaffSearchUser {
  id: string;
  ign: string;
  photo: string | null;
  mainRole: string | null;
  inTeam: boolean;
  onOtherTeam?: boolean;
  teamId?: string | null;
  teamName?: string | null;
}

export default function TeamLeadershipView({
  team,
  isCaptain,
  currentUserId,
  onTransferCaptaincy,
  onUpdateLeadership,
  onLeaveTeam,
  onLeaveStaff,
}: {
  team: {
    id: string;
    name: string;
    captainId: string | null;
    viceCaptainId?: string | null;
    coachId?: string | null;
    assistantCoachId?: string | null;
    captain?: TeamStaffMember | null;
    viceCaptain?: TeamStaffMember | null;
    coach?: TeamStaffMember | null;
    assistantCoach?: TeamStaffMember | null;
    players: TeamPlayer[];
  };
  isCaptain: boolean;
  currentUserId?: string;
  onTransferCaptaincy: (userId: string) => Promise<boolean>;
  onUpdateLeadership: (updates: {
    viceCaptainId?: string | null;
    coachId?: string | null;
    assistantCoachId?: string | null;
  }) => Promise<boolean>;
  onLeaveTeam: (playerId: string) => Promise<boolean>;
  onLeaveStaff: () => Promise<boolean>;
}) {
  const [dialog, setDialog] = useState<'transfer' | 'viceCaptain' | 'coach' | 'assistantCoach' | 'leave' | 'leaveStaff' | null>(null);
  const [successorId, setSuccessorId] = useState('');
  const [selectedVcId, setSelectedVcId] = useState('');
  const [staffQuery, setStaffQuery] = useState('');
  const [staffResults, setStaffResults] = useState<StaffSearchUser[]>([]);
  const [searchingStaff, setSearchingStaff] = useState(false);
  const [selectedStaffUser, setSelectedStaffUser] = useState<StaffSearchUser | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  const captain = team.players.find(p => p.user?.id === team.captainId);
  const captainIgn = team.captain?.ign || captain?.ign;
  const me = team.players.find(p => p.user?.id === currentUserId);
  const isMyStaffRole = Boolean(
    currentUserId && (team.coachId === currentUserId || team.assistantCoachId === currentUserId)
  );
  const eligible = team.players.filter(p => p.user?.id && p.user.id !== team.captainId);
  const successor = eligible.find(p => p.user?.id === successorId);
  const mustTransfer = isCaptain && eligible.length > 0;
  const leavingDisbands = isCaptain && !eligible.length;

  useEffect(() => {
    if (dialog !== 'coach' && dialog !== 'assistantCoach') return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingStaff(true);
      try {
        const res = await fetch(
          `/api/users/available?mode=staff&teamId=${encodeURIComponent(team.id)}&q=${encodeURIComponent(staffQuery.trim())}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json();
          setStaffResults(Array.isArray(data.users) ? data.users : []);
        }
      } catch {
        // ignore abort
      } finally {
        if (!controller.signal.aborted) setSearchingStaff(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [dialog, staffQuery, team.id]);

  const openStaffDialog = (role: 'coach' | 'assistantCoach') => {
    setStaffQuery('');
    setSelectedStaffUser(null);
    setDialog(role);
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      let ok = false;
      if (dialog === 'transfer' && successor && confirmed) {
        ok = await onTransferCaptaincy(successor.user!.id);
      } else if (dialog === 'viceCaptain') {
        ok = await onUpdateLeadership({ viceCaptainId: selectedVcId || null });
      } else if (dialog === 'coach' && selectedStaffUser) {
        ok = await onUpdateLeadership({ coachId: selectedStaffUser.id });
      } else if (dialog === 'assistantCoach' && selectedStaffUser) {
        ok = await onUpdateLeadership({ assistantCoachId: selectedStaffUser.id });
      } else if (dialog === 'leave' && me && !mustTransfer) {
        ok = await onLeaveTeam(me.id);
      } else if (dialog === 'leaveStaff') {
        ok = await onLeaveStaff();
      }
      if (ok) setDialog(null);
    } finally {
      setBusy(false);
    }
  };

  const clearRole = async (field: 'viceCaptainId' | 'coachId' | 'assistantCoachId') => {
    if (busy) return;
    setBusy(true);
    try {
      await onUpdateLeadership({ [field]: null });
    } finally {
      setBusy(false);
    }
  };

  const dialogTitle = {
    transfer: 'Transfer captaincy',
    viceCaptain: 'Assign Vice Captain',
    coach: 'Assign Head Coach',
    assistantCoach: 'Assign Assistant Coach',
    leave: leavingDisbands ? 'Leave and disband team' : 'Leave ' + team.name,
    leaveStaff: 'Step down from coaching staff',
  };

  const dialogDesc = {
    transfer: 'Choose an active teammate with a registered account.',
    viceCaptain: 'Vice Captain shares lineup, recruitment, and challenge permissions with the Captain.',
    coach: 'Head Coach can manage lineup, recruitment, and match challenges alongside the Captain.',
    assistantCoach: 'Assistant Coach joins your official coaching staff with access to the team hub.',
    leave: mustTransfer ? 'Your team needs a new captain before you can leave.' : 'Review this membership change before continuing.',
    leaveStaff: 'Remove yourself from this team’s coaching staff.',
  };

  const otherStaffId = dialog === 'coach' ? team.assistantCoachId : dialog === 'assistantCoach' ? team.coachId : null;
  const currentSlotId = dialog === 'coach' ? team.coachId : dialog === 'assistantCoach' ? team.assistantCoachId : null;

  return (
    <section className="w-full space-y-6 rounded-2xl border border-white/10 bg-[#101a28] p-4 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Crown size={20} className="text-amber-400" /> Leadership &amp; coaching staff
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          {captainIgn ? `${captainIgn} is your team captain.` : 'Manage team leadership, coaching staff, and membership.'}{' '}
          Vice Captain and Head Coach can manage lineup, recruitment, and match challenges.
        </p>
      </div>

      {/* Role Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Captain */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Crown size={13} /> Captain
            </span>
            <p className="text-base font-bold text-white">{captainIgn || 'Unassigned'}</p>
            <p className="text-xs text-zinc-400">Full squad control: roster, recruitment, challenges, leadership &amp; identity.</p>
          </div>
          {isCaptain && (
            <div className="pt-1">
              <button
                className={buttonClass}
                disabled={!eligible.length || busy}
                onClick={() => {
                  setSuccessorId('');
                  setConfirmed(false);
                  setDialog('transfer');
                }}
              >
                <Crown size={15} /> Transfer captaincy
              </button>
              {!eligible.length && (
                <p className="mt-2 text-xs text-amber-300">Add a registered teammate before transferring captaincy.</p>
              )}
            </div>
          )}
        </div>

        {/* Vice Captain */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-sky-400/20 bg-sky-400/5 p-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
              <Star size={13} /> Vice Captain
            </span>
            <p className="text-base font-bold text-white">{team.viceCaptain?.ign || 'Not assigned'}</p>
            <p className="text-xs text-zinc-400">Active teammate who manages lineup, recruitment, and challenges.</p>
          </div>
          {isCaptain && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                className={buttonClass}
                disabled={!eligible.length || busy}
                onClick={() => {
                  setSelectedVcId(team.viceCaptainId || '');
                  setDialog('viceCaptain');
                }}
              >
                <Shield size={15} /> {team.viceCaptain ? 'Change' : 'Assign'}
              </button>
              {team.viceCaptain && (
                <button
                  className={buttonClass + ' !text-red-400'}
                  disabled={busy}
                  onClick={() => void clearRole('viceCaptainId')}
                >
                  <UserMinus size={15} /> Clear
                </button>
              )}
            </div>
          )}
        </div>

        {/* Head Coach */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <ClipboardList size={13} /> Head Coach
            </span>
            <p className="text-base font-bold text-white">{team.coach?.ign || 'Not assigned'}</p>
            <p className="text-xs text-zinc-400">Manages lineup, recruitment, and match challenges (separate from playing slots).</p>
          </div>
          {isCaptain && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                className={buttonClass}
                disabled={busy}
                onClick={() => openStaffDialog('coach')}
              >
                <UserPlus size={15} /> {team.coach ? 'Change' : 'Assign coach'}
              </button>
              {team.coach && (
                <button
                  className={buttonClass + ' !text-red-400'}
                  disabled={busy}
                  onClick={() => void clearRole('coachId')}
                >
                  <UserMinus size={15} /> Remove
                </button>
              )}
            </div>
          )}
        </div>

        {/* Assistant Coach */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-violet-400/20 bg-violet-400/5 p-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-300">
              <ClipboardList size={13} /> Assistant Coach
            </span>
            <p className="text-base font-bold text-white">{team.assistantCoach?.ign || 'Not assigned'}</p>
            <p className="text-xs text-zinc-400">Official coaching staff with full visibility in the team hub.</p>
          </div>
          {isCaptain && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                className={buttonClass}
                disabled={busy}
                onClick={() => openStaffDialog('assistantCoach')}
              >
                <UserPlus size={15} /> {team.assistantCoach ? 'Change' : 'Assign asst. coach'}
              </button>
              {team.assistantCoach && (
                <button
                  className={buttonClass + ' !text-red-400'}
                  disabled={busy}
                  onClick={() => void clearRole('assistantCoachId')}
                >
                  <UserMinus size={15} /> Remove
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Staff self-resignation */}
      {isMyStaffRole && (
        <div className="flex flex-col justify-between gap-4 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-semibold text-white">Step down from coaching staff</h3>
            <p className="mt-1 text-sm text-zinc-400">
              Remove yourself as {team.coachId === currentUserId ? 'Head Coach' : 'Assistant Coach'} of {team.name}.
              {me ? ' You will remain on the playing roster.' : ''}
            </p>
          </div>
          <button
            className={buttonClass + ' shrink-0 !text-red-400'}
            onClick={() => setDialog('leaveStaff')}
          >
            <LogOut size={16} /> Step down
          </button>
        </div>
      )}

      {/* Leave team (for active playing roster members) */}
      {me && (
        <div className="flex flex-col justify-between gap-4 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-semibold text-white">Leave team</h3>
            <p className="mt-1 text-sm text-zinc-400">
              {mustTransfer
                ? 'Transfer captaincy before leaving the roster.'
                : leavingDisbands
                ? 'Leaving will disband the team because no teammate can take captaincy.'
                : 'Remove yourself from the active roster.'}
            </p>
          </div>
          <button className={buttonClass + ' shrink-0 !text-red-400'} onClick={() => setDialog('leave')}>
            <LogOut size={16} /> Leave team
          </button>
        </div>
      )}

      <TeamActionDialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        busy={busy}
        title={dialog ? dialogTitle[dialog] : ''}
        description={dialog ? dialogDesc[dialog] : ''}
      >
        <div className="space-y-5">
          {dialog === 'transfer' && (
            <>
              <label className="block space-y-2 text-sm text-zinc-300">
                <span>New captain</span>
                <select
                  className={fieldClass}
                  value={successorId}
                  disabled={busy}
                  onChange={e => {
                    setSuccessorId(e.target.value);
                    setConfirmed(false);
                  }}
                >
                  <option value="">Select a teammate</option>
                  {eligible.map(p => (
                    <option key={p.id} value={p.user!.id}>
                      {p.ign} · {p.isSubstitute ? 'Substitute' : 'Starter'}
                    </option>
                  ))}
                </select>
              </label>
              {successor && (
                <label className="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-relaxed text-amber-100">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-amber-400"
                    checked={confirmed}
                    disabled={busy}
                    onChange={e => setConfirmed(e.target.checked)}
                  />
                  <span>
                    I understand that {successor.ign} will become captain and I will lose captain controls. Pending applications will move to them.
                  </span>
                </label>
              )}
            </>
          )}

          {dialog === 'viceCaptain' && (
            <label className="block space-y-2 text-sm text-zinc-300">
              <span>Select teammate from roster</span>
              <select
                className={fieldClass}
                value={selectedVcId}
                disabled={busy}
                onChange={e => setSelectedVcId(e.target.value)}
              >
                <option value="">None (unassigned)</option>
                {eligible.map(p => (
                  <option key={p.id} value={p.user!.id}>
                    {p.ign} · {p.role} ({p.isSubstitute ? 'Substitute' : 'Starter'})
                  </option>
                ))}
              </select>
            </label>
          )}

          {(dialog === 'coach' || dialog === 'assistantCoach') && (
            <div className="space-y-4">
              <label className="block space-y-2 text-sm text-zinc-300">
                <span className="flex items-center gap-2">
                  <Search size={14} /> Search registered Botsville account
                </span>
                <input
                  className={fieldClass}
                  value={staffQuery}
                  onChange={e => setStaffQuery(e.target.value)}
                  placeholder="Type IGN to search..."
                  disabled={busy}
                />
              </label>

              {selectedStaffUser && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-100">
                  <span>
                    Selected: <strong>{selectedStaffUser.ign}</strong>
                  </span>
                  <button
                    type="button"
                    className="text-xs text-zinc-300 hover:text-white"
                    onClick={() => setSelectedStaffUser(null)}
                  >
                    Clear
                  </button>
                </div>
              )}

              <div className="max-h-56 divide-y divide-white/5 overflow-y-auto rounded-xl border border-white/10 bg-[#0b1220]">
                {searchingStaff ? (
                  <p className="p-4 text-xs text-zinc-400">Searching accounts…</p>
                ) : staffResults.length === 0 ? (
                  <p className="p-4 text-xs text-zinc-500">No matching Botsville accounts found.</p>
                ) : (
                  staffResults.slice(0, 12).map(u => {
                    const isSameTeam = u.teamId === team.id;
                    const blockedByOtherTeam = Boolean(u.onOtherTeam);
                    const isOtherSlot = otherStaffId === u.id;
                    const isCurrentSlot = currentSlotId === u.id;
                    const disabled = blockedByOtherTeam || isOtherSlot || isCurrentSlot;
                    const isPicked = selectedStaffUser?.id === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setSelectedStaffUser(u)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors ${
                          isPicked
                            ? 'bg-amber-400/15 text-amber-200'
                            : disabled
                            ? 'cursor-not-allowed opacity-40'
                            : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">{u.ign}</p>
                          <p className="text-xs text-zinc-400">
                            {isCurrentSlot
                              ? 'Already assigned here'
                              : isOtherSlot
                              ? 'Assigned to the other coach slot'
                              : blockedByOtherTeam
                              ? `On ${u.teamName || 'another team'}`
                              : isSameTeam
                              ? 'On your roster (player-coach)'
                              : u.mainRole || 'Registered user'}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-amber-300">
                          {isPicked ? 'Selected' : disabled ? 'Unavailable' : 'Select'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {dialog === 'leave' && (
            <p className="text-sm leading-relaxed text-zinc-300">
              {mustTransfer
                ? 'Choose a successor first. You can return here to leave once the transfer is complete.'
                : leavingDisbands
                ? 'This will disband ' + team.name + ', release its roster, and close its pending invites and challenges.'
                : 'You will leave the roster. Your match history will be preserved.'}
            </p>
          )}

          {dialog === 'leaveStaff' && (
            <p className="text-sm leading-relaxed text-zinc-300">
              You will step down from your coaching role on {team.name}. The team captain can re-assign you anytime.
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3">
            <button className={buttonClass} disabled={busy} onClick={() => setDialog(null)}>
              Cancel
            </button>
            {dialog === 'leave' && mustTransfer ? (
              <button
                className={primaryClass}
                onClick={() => {
                  setSuccessorId('');
                  setConfirmed(false);
                  setDialog('transfer');
                }}
              >
                Choose new captain
              </button>
            ) : (
              <button
                className={primaryClass}
                disabled={
                  busy ||
                  (dialog === 'transfer' && (!successor || !confirmed)) ||
                  ((dialog === 'coach' || dialog === 'assistantCoach') && !selectedStaffUser)
                }
                onClick={() => void submit()}
              >
                {busy && <Loader2 size={16} className="animate-spin" />}
                {dialog === 'transfer'
                  ? 'Transfer captaincy'
                  : dialog === 'viceCaptain'
                  ? 'Save Vice Captain'
                  : dialog === 'coach'
                  ? 'Assign Head Coach'
                  : dialog === 'assistantCoach'
                  ? 'Assign Assistant Coach'
                  : dialog === 'leaveStaff'
                  ? 'Confirm step down'
                  : leavingDisbands
                  ? 'Leave & disband'
                  : 'Confirm leave'}
              </button>
            )}
          </div>
        </div>
      </TeamActionDialog>
    </section>
  );
}
