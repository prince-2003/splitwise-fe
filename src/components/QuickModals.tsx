import { useEffect, useMemo, useState } from "react";
import { Check, Copy, RefreshCw, ShieldAlert, Trash2, UserMinus, UserPlus, Users, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getActiveVerifiedToken, isTokenForUser, useAppStore } from "@/utils/store";
import { getCurrentGroupKeyKid } from "@/utils/deviceAuth";
import { computeGroupBalances, formatINR } from "@/utils/ledger";
import type { DebtEdge, LinkedDevice } from "@/types";

// ── IDENTITY MODAL (Sign in / Identify yourself) ──────────────────────────────
export function IdentityModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { loginUser } = useAppStore();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !email.trim()) return setError("Name and email are required.");
    setSubmitting(true);
    try {
      await loginUser(name.trim(), email.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">Sign in to Splitr</h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <p className="text-[12px] text-[#71717A]">
            No password required. Your email loads your groups and balances.
          </p>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Prince"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prince@example.com"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>
          {error && <p className="text-[12px] text-[#F43F5E]">{error}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#E4E4E7] text-[13px] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Loading..." : "Continue"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── CREATE GROUP MODAL (Creator only; invite others via shared link) ──────────
export function GroupFormModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { currentUser, createGroup } = useAppStore();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("trip");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!currentUser) return setError("Please sign in with your name and email first.");
    if (!name.trim()) return setError("Group name is required.");

    setSubmitting(true);
    try {
      await createGroup({
        name: name.trim(),
        category,
        members: [{ name: currentUser.name, email: currentUser.email }],
      });
      setName("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">Create Group</h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Group Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Goa Trip"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] bg-white focus:outline-none focus:border-[#09090B]"
            >
              <option value="trip">Trip</option>
              <option value="travel">Travel</option>
              <option value="rent">Rent / Flat</option>
              <option value="food">Food</option>
              <option value="default">General</option>
            </select>
          </div>

          <p className="text-[11px] text-[#71717A] bg-[#FAFAFA] border border-[#E4E4E7] rounded-lg px-3 py-2">
            You&apos;ll be added as the group creator. Share the invite link afterward so friends can join.
          </p>

          {error && <p className="text-[12px] text-[#F43F5E]">{error}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#E4E4E7] text-[13px] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Creating..." : "Create Group"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── JOIN GROUP VIA INVITE LINK MODAL ──────────────────────────────────────────
export function JoinGroupModal({
  groupId,
  groupName,
  onClose,
}: {
  groupId: string | null;
  groupName?: string;
  onClose: () => void;
}) {
  const { currentUser, joinGroupViaInvite } = useAppStore();
  const [name, setName] = useState(currentUser?.name || "");
  const [email, setEmail] = useState(currentUser?.email || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!groupId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !email.trim()) return setError("Name and email are required.");
    setSubmitting(true);
    try {
      await joinGroupViaInvite(groupId, name.trim(), email.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join group.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">
            Join {groupName || "Group"}
          </h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <p className="text-[12px] text-[#71717A]">
            Enter your name and email to join this group and start splitting expenses.
          </p>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Your Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rahul Sharma"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="rahul@example.com"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>
          {error && <p className="text-[12px] text-[#F43F5E]">{error}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#E4E4E7] text-[13px] font-medium cursor-pointer"
            >
              View Only
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Joining..." : "Join Group"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── ADD FRIEND / MEMBER MODAL ─────────────────────────────────────────────────
export function FriendFormModal({
  isOpen,
  onClose,
  targetGroupId,
}: {
  isOpen: boolean;
  onClose: () => void;
  targetGroupId?: string | null;
}) {
  const { addFriend, addMemberToGroup } = useAppStore();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !email.trim()) return setError("Name and email are required.");
    setSubmitting(true);
    try {
      if (targetGroupId) {
        await addMemberToGroup(targetGroupId, name.trim(), email.trim());
      } else {
        await addFriend(name.trim(), email.trim());
      }
      setName("");
      setEmail("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">
            {targetGroupId ? "Add Member to Group" : "Add Friend"}
          </h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kabir Mehta"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kabir@example.com"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>
          {error && <p className="text-[12px] text-[#F43F5E]">{error}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#E4E4E7] text-[13px] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Adding..." : "Add"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── SETTLE UP CONFIRMATION MODAL ──────────────────────────────────────────────
export function SettleConfirmModal({
  target,
  onClose,
}: {
  target: { edge: DebtEdge; groupId: string } | null;
  onClose: () => void;
}) {
  const { currentUser, people, groups, recordSettlement } = useAppStore();
  const [note, setNote] = useState("");
  const [customAmt, setCustomAmt] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!target) return null;

  const { edge, groupId } = target;
  const currentUserId = currentUser?.id ?? "";
  const fromPerson = people.find((p) => p.id === edge.from);
  const toPerson = people.find((p) => p.id === edge.to);
  const group = groups.find((g) => g.id === groupId);
  const amt = customAmt ? parseFloat(customAmt) || edge.amount : edge.amount;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amt <= 0) return;
    setSubmitting(true);
    try {
      await recordSettlement({
        groupId,
        from: edge.from,
        to: edge.to,
        amount: Math.round(amt * 100) / 100,
        note: note.trim() || undefined,
      });
      setNote("");
      setCustomAmt("");
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">Record Settlement</h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] space-y-1">
            <p className="text-[12px] text-[#71717A]">{group?.name}</p>
            <p className="text-[14px] font-medium text-[#09090B]">
              {edge.from === currentUserId ? "You" : fromPerson?.name} →{" "}
              {edge.to === currentUserId ? "You" : toPerson?.name}
            </p>
            <p className="text-xl font-semibold font-mono-nums text-[#09090B]">
              {formatINR(amt)}
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Amount (₹)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={customAmt || String(edge.amount)}
              onChange={(e) => setCustomAmt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] font-mono-nums focus:outline-none focus:border-[#09090B]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#71717A] mb-1">
              Payment Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Settled via GPay"
              className="w-full px-3 py-2 rounded-lg border border-[#E4E4E7] text-[13px] focus:outline-none focus:border-[#09090B]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#E4E4E7] text-[13px] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Recording..." : "Mark as Settled"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── GOOGLE DRIVE-STYLE SHARE / INVITE LINK MODAL ──────────────────────────────
export function ShareGroupModal({
  groupId,
  groupName,
  onClose,
}: {
  groupId: string | null;
  groupName?: string;
  onClose: () => void;
}) {
  const {
    tokens,
    fetchInviteLink,
    rotateInviteLink,
    pushToast,
  } = useAppStore();
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);

  const canRotate = !!(groupId && isTokenForUser(tokens[groupId], useAppStore.getState().currentUser?.id, true));

  useEffect(() => {
    if (!groupId) return;
    setLoading(true);
    fetchInviteLink(groupId)
      .then((url) => setLink(url))
      .catch(() => setLink(`${window.location.origin}/?group=${groupId}`))
      .finally(() => setLoading(false));
  }, [groupId, fetchInviteLink]);

  if (!groupId) return null;

  const handleCopy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    pushToast("Invite link copied", "success");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRotate = async () => {
    setRotating(true);
    try {
      const nextUrl = await rotateInviteLink(groupId);
      setLink(nextUrl);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Failed to reset link", "error");
    } finally {
      setRotating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-md rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">
            Share {groupName || "Group"}
          </h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[12px] text-[#71717A]">
            Anyone with this link or QR code can join <strong>{groupName}</strong> and start splitting expenses.
          </p>

          <div className="flex justify-center py-1">
            {loading || !link ? (
              <div className="w-40 h-40 rounded-xl bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center text-[12px] text-[#71717A]">
                Loading QR...
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-white border border-[#E4E4E7] inline-block">
                <QRCodeSVG value={link} size={152} fgColor="#09090B" bgColor="#FFFFFF" />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={loading ? "Loading invite link..." : link}
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] text-[12px] font-mono-nums text-[#09090B] focus:outline-none"
            />
            <button
              onClick={handleCopy}
              disabled={loading || !link}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] disabled:opacity-50 cursor-pointer flex-shrink-0"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          {canRotate && (
            <div className="pt-3 border-t border-[#E4E4E7] flex items-center justify-between gap-3">
              <span className="text-[11px] text-[#71717A]">
                Link leaked? Reset to invalidate old invite links.
              </span>
              <button
                onClick={handleRotate}
                disabled={rotating}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E4E4E7] text-[11px] font-medium text-[#09090B] hover:bg-[#FAFAFA] disabled:opacity-50 cursor-pointer flex-shrink-0"
              >
                <RefreshCw size={12} className={rotating ? "animate-spin" : ""} />
                Reset Link
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── GROUP MEMBERS MODAL (View all members, Owner Kick & Owner Recovery) ───────
export function GroupMembersModal({
  groupId,
  onClose,
  onAddMember,
}: {
  groupId: string | null;
  onClose: () => void;
  onAddMember?: (groupId: string) => void;
}) {
  const {
    currentUser,
    groups,
    people,
    expenses,
    settlements,
    tokens,
    generateMemberRecoveryUrl,
    kickMember,
    pushToast,
  } = useAppStore();

  const [recoveringId, setRecoveringId] = useState<string | null>(null);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const [kickingId, setKickingId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmKickId(null);
    setKickingId(null);
    setRecoveringId(null);
  }, [groupId]);

  const group = groups.find((g) => g.id === groupId);

  const memberRows = useMemo(() => {
    if (!group) return [];
    const groupExpenses = expenses.filter((e) => e.groupId === group.id);
    const groupSettlements = settlements.filter((s) => s.groupId === group.id);
    const netMap = computeGroupBalances(
      group.memberIds,
      groupExpenses,
      groupSettlements
    );
    const ownerId = group.owner || group.memberIds[0];
    return group.memberIds.map((id) => {
      const person = people.find((p) => p.id === id);
      const balance = netMap[id] ?? 0;
      return {
        id,
        name: person?.name || "Unknown member",
        email: person?.email || "",
        isOwner: id === ownerId,
        net: balance,
      };
    });
  }, [group, people, expenses, settlements]);

  if (!groupId || !group) return null;

  const currentUserId = currentUser?.id || tokens[groupId]?.personId || "";
  const ownerId = group.owner || group.memberIds[0];
  const isOwner = !!(currentUserId && ownerId === currentUserId && tokens[groupId]?.keyRegistered);
  const hasSecret = !!tokens[groupId]?.groupSecret;

  const handleRecover = async (targetPersonId: string, name: string) => {
    setRecoveringId(targetPersonId);
    try {
      const url = await generateMemberRecoveryUrl(groupId, targetPersonId);
      await navigator.clipboard.writeText(url);
      pushToast(`5-min recovery link copied for ${name}`, "success");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to create recovery link",
        "error"
      );
    } finally {
      setRecoveringId(null);
    }
  };

  const handleKick = async (targetPersonId: string) => {
    setKickingId(targetPersonId);
    try {
      await kickMember(groupId, targetPersonId);
      setConfirmKickId(null);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not remove member",
        "error"
      );
      setConfirmKickId(null);
    } finally {
      setKickingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-md rounded-t-2xl sm:rounded-xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Users size={16} className="text-[#71717A] flex-shrink-0" />
            <h2 className="text-[15px] font-semibold text-[#09090B] truncate">
              Members ({memberRows.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {hasSecret && onAddMember && (
              <button
                onClick={() => {
                  onClose();
                  onAddMember(groupId);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] cursor-pointer"
              >
                <UserPlus size={12} /> Add
              </button>
            )}
            <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto divide-y divide-[#E4E4E7]">
          {memberRows.map((m) => {
            const isSelf = m.id === currentUserId;
            const settled = Math.abs(m.net) < 0.01;
            const isConfirming = confirmKickId === m.id;
            const isKicking = kickingId === m.id;
            const isRecovering = recoveringId === m.id;

            return (
              <div
                key={m.id}
                className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[13px] font-medium text-[#09090B] truncate">
                      {m.name}
                    </span>
                    {m.isOwner && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E4E4E7] text-[10px] font-medium text-[#09090B]">
                        Owner
                      </span>
                    )}
                    {isSelf && (
                      <span className="text-[11px] text-[#71717A]">(You)</span>
                    )}
                  </div>
                  {m.email && (
                    <p className="text-[11px] text-[#71717A] truncate">{m.email}</p>
                  )}
                  <p
                    className={`text-[11px] font-mono-nums mt-0.5 ${
                      settled
                        ? "text-[#71717A]"
                        : m.net > 0
                        ? "text-[#10B981]"
                        : "text-[#F43F5E]"
                    }`}
                  >
                    {settled
                      ? "Settled up"
                      : m.net > 0
                      ? `Gets back ${formatINR(m.net)}`
                      : `Owes ${formatINR(Math.abs(m.net))}`}
                  </p>
                </div>

                {isOwner && !m.isOwner && !isSelf && (
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRecover(m.id, m.name)}
                      disabled={isRecovering}
                      title="Copy 5-min lost-device recovery link"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E4E4E7] text-[11px] font-medium text-[#09090B] hover:bg-[#FAFAFA] disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldAlert size={11} />
                      {isRecovering ? "..." : "Recover"}
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleKick(m.id)}
                          disabled={isKicking}
                          className="px-2 py-1 rounded-md bg-[#F43F5E] text-white text-[11px] font-medium hover:bg-[#E11D48] disabled:opacity-50 cursor-pointer"
                        >
                          {isKicking ? "..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmKickId(null)}
                          className="px-1.5 py-1 rounded-md border border-[#E4E4E7] text-[11px] text-[#71717A] hover:text-[#09090B] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!settled) {
                            pushToast("Settle this member's balance before removing them.", "error");
                            return;
                          }
                          setConfirmKickId(m.id);
                        }}
                        title={
                          settled
                            ? "Remove member from group"
                            : "Cannot remove member with unsettled balance"
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                          settled
                            ? "border-[#E4E4E7] text-[#F43F5E] hover:bg-[#FFF1F2]"
                            : "border-[#E4E4E7] text-[#A1A1AA] hover:bg-[#FAFAFA]"
                        }`}
                      >
                        <UserMinus size={11} />
                        Kick
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── ACCOUNT-WIDE DEVICE LINK MODAL (QR + 5-min URL + Linked Devices) ─────────
export function AccountDeviceLinkModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const {
    currentUser,
    groups,
    tokens,
    generateAccountLinkUrl,
    fetchAccountDevices,
    revokeAccountDevice,
    pushToast,
  } = useAppStore();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [devices, setDevices] = useState<(LinkedDevice & { legacyKid?: string; groupCount?: number })[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [revokingKid, setRevokingKid] = useState<string | null>(null);
  const [currentKid, setCurrentKid] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setDevicesLoading(true);
    setUrl("");

    generateAccountLinkUrl()
      .then((u) => {
        if (active) setUrl(u);
      })
      .catch((err) => {
        pushToast(err instanceof Error ? err.message : "Could not create account link", "error");
        onClose();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const proofEntry = getActiveVerifiedToken(groups, tokens, currentUser?.id);
    if (proofEntry) {
      getCurrentGroupKeyKid(proofEntry[0]).then((kid) => {
        if (active) setCurrentKid(kid);
      });
    }

    fetchAccountDevices()
      .then((list) => {
        if (active) setDevices(list);
      })
      .catch(() => {
        if (active) setDevices([]);
      })
      .finally(() => {
        if (active) setDevicesLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    pushToast("5-min account link copied", "success");
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRevoke = async (kid: string) => {
    setRevokingKid(kid);
    try {
      await revokeAccountDevice(kid);
      setDevices((prev) => prev.filter((x) => x.kid !== kid));
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not revoke device", "error");
    } finally {
      setRevokingKid(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">
            Link Another Device
          </h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-[12px] text-[#71717A] text-center">
            Scan this QR code or open the 5-minute single-use link on your other device to unlock all your groups at once.
          </p>
          <div className="flex justify-center py-1">
            {loading || !url ? (
              <div className="w-40 h-40 rounded-xl bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center text-[12px] text-[#71717A]">
                Generating...
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-white border border-[#E4E4E7] inline-block">
                <QRCodeSVG value={url} size={152} fgColor="#09090B" bgColor="#FFFFFF" />
              </div>
            )}
          </div>
          {url && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={url}
                onClick={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] text-[11px] font-mono-nums text-[#09090B] focus:outline-none"
              />
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] cursor-pointer flex-shrink-0"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          )}

          {/* Account-Wide Linked Devices List + Revoke */}
          <div className="pt-3 border-t border-[#E4E4E7] space-y-2 text-left">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
              Your Linked Devices ({devices.length}/5)
            </p>
            {devicesLoading ? (
              <p className="text-[11px] text-[#71717A]">Loading devices...</p>
            ) : devices.length === 0 ? (
              <p className="text-[11px] text-[#71717A]">No linked devices found.</p>
            ) : (
              <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] max-h-40 overflow-y-auto">
                {devices.map((d) => {
                  const isCurrent =
                    !!currentKid && (currentKid === d.kid || currentKid === d.legacyKid);
                  const isRevoking = revokingKid === d.kid;
                  return (
                    <div
                      key={d.kid}
                      className="px-2.5 py-2 flex items-center justify-between gap-2 text-[12px]"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#09090B] truncate block">
                          {d.label}
                          {isCurrent && (
                            <span className="ml-1.5 text-[10px] text-[#10B981] font-medium">
                              (This device)
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] font-mono-nums text-[#71717A]">
                          {d.kid}
                          {typeof d.groupCount === "number" && d.groupCount > 0
                            ? ` · ${d.groupCount} ${d.groupCount === 1 ? "group" : "groups"}`
                            : ""}
                        </span>
                      </div>
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => handleRevoke(d.kid)}
                          disabled={isRevoking}
                          className="p-1 text-[#71717A] hover:text-[#F43F5E] disabled:opacity-40 cursor-pointer"
                          title="Revoke device"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── TOAST NOTIFICATIONS ───────────────────────────────────────────────────────
export function ToastStack() {
  const { toasts, dismissToast } = useAppStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-xs w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto bg-[#09090B] text-white px-3.5 py-2.5 rounded-lg border border-white/10 flex items-center justify-between gap-3 text-[12px] font-medium"
        >
          <span className="flex items-center gap-2">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                t.type === "error"
                  ? "bg-[#F43F5E]"
                  : t.type === "info"
                  ? "bg-[#71717A]"
                  : "bg-[#10B981]"
              }`}
            />
            {t.message}
          </span>
          <button
            onClick={() => dismissToast(t.id)}
            className="text-white/60 hover:text-white cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
