import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";

export interface IdentityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUseRecoveryLink?: () => void;
}

export function IdentityModal({
  isOpen,
  onClose,
  onUseRecoveryLink,
}: IdentityModalProps) {
  const { loginUser } = useAppStore();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setEmail("");
    setSubmitting(false);
    setError("");
  }, [isOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !email.trim()) {
      setError("Name and email are required.");
      return;
    }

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
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Sign in to Splitr"
      maxWidthClass="md:max-w-[460px]"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-4 sm:p-5 space-y-4"
      >
        <p className="text-body-sm text-light-on-surface-muted">
          No password required. Your email loads your groups and balances.
        </p>

        <div className="space-y-1.5">
          <label
            htmlFor="identity-name"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Name
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="identity-name"
            type="text"
            required
            aria-required="true"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Prince"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="identity-email"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Email
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="identity-email"
            type="email"
            required
            aria-required="true"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="prince@example.com"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-warm-stone">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? "Loading..." : "Continue"}
          </Button>
        </div>

        {onUseRecoveryLink && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                onClose();
                onUseRecoveryLink();
              }}
              className="inline-flex items-center justify-center min-h-[48px] md:min-h-[40px] px-3 text-body-sm text-light-on-surface-muted hover:text-light-on-surface underline decoration-warm-stone underline-offset-4 cursor-pointer transition-colors"
            >
              Pair this browser with a recovery link
            </button>
          </div>
        )}
      </form>
    </BottomSheet>
  );
}

export interface JoinGroupModalProps {
  groupId: string | null;
  groupName?: string;
  onClose: () => void;
}

export function JoinGroupModal({
  groupId,
  groupName,
  onClose,
}: JoinGroupModalProps) {
  const { currentUser, joinGroupViaInvite } = useAppStore();
  const [name, setName] = useState(currentUser?.name || "");
  const [email, setEmail] = useState(currentUser?.email || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    setSubmitting(false);
    setName(currentUser?.name || "");
    setEmail(currentUser?.email || "");
  }, [groupId, currentUser]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupId) return;
    setError("");
    if (!name.trim() || !email.trim()) {
      setError("Name and email are required.");
      return;
    }

    setSubmitting(true);
    try {
      await joinGroupViaInvite(groupId, name.trim(), email.trim());
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not join group."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={!!groupId}
      onClose={onClose}
      title={`Join ${groupName || "Group"}`}
      maxWidthClass="md:max-w-[460px]"
    >
      {groupId && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 sm:p-5 space-y-4"
        >
        <p className="text-body-sm text-light-on-surface-muted">
          Enter your name and email to join this group and start splitting
          expenses.
        </p>

        <div className="space-y-1.5">
          <label
            htmlFor="join-group-name"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Your Name
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="join-group-name"
            type="text"
            required
            aria-required="true"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rahul Sharma"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="join-group-email"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Email
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="join-group-email"
            type="email"
            required
            aria-required="true"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="rahul@example.com"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        <p className="text-body-sm text-light-on-surface-muted bg-alabaster border border-warm-stone rounded-xl px-3.5 py-2.5">
          Already a member on a new device? Sign in with your email to approve,
          or ask the group owner for a recovery link.
        </p>

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-warm-stone">
          <Button variant="secondary" onClick={onClose}>
            View Only
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? "Joining..." : "Join Group"}
          </Button>
        </div>
        </form>
      )}
    </BottomSheet>
  );
}
