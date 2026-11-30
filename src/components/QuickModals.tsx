import { useState } from "react";
import { X } from "lucide-react";
import { useAppStore } from "@/utils/store";
import { formatINR } from "@/utils/ledger";
import type { DebtEdge } from "@/types";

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
            You&apos;ll be added as the creator. Share the group&apos;s invite link afterward so friends can join and claim their own rotating token.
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
            Enter your name and email to join this group and receive your private rotating token.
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
