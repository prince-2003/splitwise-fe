import { useEffect, useState } from "react";
import { Check, Copy, RefreshCw, ShieldAlert, Smartphone, Trash2, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useAppStore } from "@/utils/store";
import { getCurrentGroupKeyKid } from "@/utils/deviceAuth";
import { formatINR } from "@/utils/ledger";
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
    currentUser,
    groups,
    people,
    tokens,
    fetchInviteLink,
    rotateInviteLink,
    generateDeviceLinkUrl,
    fetchMyDevices,
    revokeDevice,
    generateMemberRecoveryUrl,
    pushToast,
  } = useAppStore();
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [linkingDevice, setLinkingDevice] = useState(false);
  const [deviceLinkCopied, setDeviceLinkCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [devices, setDevices] = useState<LinkedDevice[]>([]);
  const [currentKid, setCurrentKid] = useState<string | null>(null);
  const [recoverTargetId, setRecoverTargetId] = useState("");
  const [recovering, setRecovering] = useState(false);

  const canRotate = !!(groupId && tokens[groupId]?.keyRegistered);
  const group = groups.find((g) => g.id === groupId);
  const currentUserId = currentUser?.id || (groupId ? tokens[groupId]?.personId : "") || "";
  const isOwner = !!(group && currentUserId && (group.owner === currentUserId || group.memberIds[0] === currentUserId));
  const otherMembers = (group?.memberIds ?? [])
    .filter((id) => id !== currentUserId)
    .map((id) => people.find((p) => p.id === id))
    .filter(Boolean) as typeof people;

  useEffect(() => {
    if (!groupId) return;
    setLoading(true);
    fetchInviteLink(groupId)
      .then((url) => setLink(url))
      .catch(() => setLink(`${window.location.origin}/?group=${groupId}`))
      .finally(() => setLoading(false));

    if (tokens[groupId]?.keyRegistered) {
      getCurrentGroupKeyKid(groupId).then(setCurrentKid);
      fetchMyDevices(groupId).then(setDevices).catch(() => setDevices([]));
    } else {
      setDevices([]);
    }
  }, [groupId, fetchInviteLink, fetchMyDevices, tokens]);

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
            Anyone with this link can join <strong>{groupName}</strong> and start splitting expenses.
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={loading ? "Loading invite link..." : link}
              className="flex-1 px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] text-[12px] font-mono-nums text-[#09090B] focus:outline-none"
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
            <div className="pt-3 border-t border-[#E4E4E7] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#71717A]">
                  Opening on another phone/laptop? Generate a 5-min personal link.
                </span>
                <button
                  onClick={async () => {
                    setLinkingDevice(true);
                    try {
                      const url = await generateDeviceLinkUrl(groupId);
                      await navigator.clipboard.writeText(url);
                      setDeviceLinkCopied(true);
                      pushToast("5-min personal device link copied", "success");
                      setTimeout(() => setDeviceLinkCopied(false), 2500);
                    } catch (err) {
                      pushToast(
                        err instanceof Error ? err.message : "Could not generate link",
                        "error"
                      );
                    } finally {
                      setLinkingDevice(false);
                    }
                  }}
                  disabled={linkingDevice}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] disabled:opacity-50 cursor-pointer flex-shrink-0"
                >
                  {deviceLinkCopied ? <Check size={12} /> : <Smartphone size={12} />}
                  {deviceLinkCopied ? "Copied!" : "Link My Device"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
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

              {/* Linked Devices List + Revoke */}
              {devices.length > 0 && (
                <div className="pt-3 border-t border-[#E4E4E7] space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                    Your Linked Devices ({devices.length}/5)
                  </p>
                  <div className="border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] max-h-32 overflow-y-auto">
                    {devices.map((d) => {
                      const isCurrent = currentKid === d.kid;
                      return (
                        <div
                          key={d.kid}
                          className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[12px]"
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
                            </span>
                          </div>
                          {!isCurrent && (
                            <button
                              onClick={async () => {
                                await revokeDevice(groupId, d.kid);
                                setDevices((prev) => prev.filter((x) => x.kid !== d.kid));
                              }}
                              className="p-1 text-[#71717A] hover:text-[#F43F5E] cursor-pointer"
                              title="Revoke device"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Owner Recovery for Member Who Lost All Devices */}
              {isOwner && otherMembers.length > 0 && (
                <div className="pt-3 border-t border-[#E4E4E7] space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#71717A] flex items-center gap-1">
                    <ShieldAlert size={12} /> Owner Recovery (Lost Phone)
                  </p>
                  <div className="flex items-center gap-2">
                    <select
                      value={recoverTargetId || otherMembers[0]?.id || ""}
                      onChange={(e) => setRecoverTargetId(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E4E4E7] text-[12px] bg-white focus:outline-none"
                    >
                      {otherMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={async () => {
                        const target = recoverTargetId || otherMembers[0]?.id;
                        if (!target) return;
                        setRecovering(true);
                        try {
                          const url = await generateMemberRecoveryUrl(groupId, target);
                          await navigator.clipboard.writeText(url);
                          pushToast("5-min member recovery link copied", "success");
                        } catch (err) {
                          pushToast(
                            err instanceof Error ? err.message : "Failed to create recovery link",
                            "error"
                          );
                        } finally {
                          setRecovering(false);
                        }
                      }}
                      disabled={recovering}
                      className="px-2.5 py-1.5 rounded-lg bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] disabled:opacity-50 cursor-pointer flex-shrink-0"
                    >
                      {recovering ? "..." : "Copy Recovery Link"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── ACCOUNT-WIDE DEVICE LINK MODAL (QR + 5-min URL) ──────────────────────────
export function AccountDeviceLinkModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { generateAccountLinkUrl, pushToast } = useAppStore();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] w-full max-w-sm rounded-t-2xl sm:rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4E7] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#09090B]">
            Link Another Device
          </h2>
          <button onClick={onClose} className="p-1 text-[#71717A] hover:text-[#09090B] cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-4 text-center">
          <p className="text-[12px] text-[#71717A]">
            Scan this QR code or open the 5-minute single-use link on your other device to unlock all your groups at once.
          </p>
          <div className="flex justify-center py-2">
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
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] text-[11px] font-mono-nums text-[#09090B] focus:outline-none"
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
