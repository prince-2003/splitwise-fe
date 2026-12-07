import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import type { ExternalInvitePromptPayload } from "@/hooks/useSyncLifecycle";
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
            <span className="text-light-error ml-0.5" aria-hidden="true">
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
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="identity-email"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Email
            <span className="text-light-error ml-0.5" aria-hidden="true">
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
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            loadingText="Loading..."
          >
            Continue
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
              className="inline-flex items-center justify-center min-h-[48px] md:min-h-[40px] px-3 rounded-md text-body-sm text-light-on-surface-muted hover:text-light-on-surface underline decoration-warm-stone underline-offset-4 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Sign in with a link from another device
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
  const { currentUser, joinGroupViaInvite, switchAccountCleanly } = useAppStore();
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
            <span className="text-light-error ml-0.5" aria-hidden="true">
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
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="join-group-email"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Email
            <span className="text-light-error ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="join-group-email"
            type="email"
            required
            aria-required="true"
            readOnly={!!currentUser}
            aria-readonly={currentUser ? true : undefined}
            value={email}
            onChange={(e) => {
              if (!currentUser) setEmail(e.target.value);
            }}
            placeholder="rahul@example.com"
            className={`min-h-[48px] w-full px-3.5 rounded-lg border border-light-outline-input text-base md:text-body-md placeholder:text-light-on-surface-muted focus:outline-none ${
              currentUser
                ? "bg-light-surface-subtle text-light-on-surface-muted cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                : "bg-alabaster text-light-on-surface focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
            }`}
          />
        </div>

        {currentUser ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-muted bg-alabaster border border-warm-stone rounded-xl px-3.5 py-2.5">
            <span>
              Signed in as{" "}
              <strong className="font-semibold text-light-on-surface">
                {currentUser.name}
              </strong>
              . Existing accounts keep their stored display name.
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                void switchAccountCleanly().then(() => onClose());
              }}
              className="rounded-md text-label-sm font-semibold text-obsidian underline decoration-warm-stone underline-offset-4 hover:opacity-80 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Switch account
            </button>
          </div>
        ) : (
          <p className="text-body-sm text-light-on-surface-muted bg-alabaster border border-warm-stone rounded-xl px-3.5 py-2.5">
            Already in this group on another phone? Sign in with your email to
            confirm, or ask the group owner for a personal link.
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-warm-stone">
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            View Only
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            loadingText="Joining..."
          >
            Join Group
          </Button>
        </div>
        </form>
      )}
    </BottomSheet>
  );
}

export interface ExternalInviteGuardModalProps {
  pendingInvite: ExternalInvitePromptPayload | null;
  onClose: () => void;
}

/**
 * Prevents a signed-in user from silently claiming another user's one-time
 * personal invite/recovery token or mixing device keys across accounts.
 */
export function ExternalInviteGuardModal({
  pendingInvite,
  onClose,
}: ExternalInviteGuardModalProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const openInviteGroup = useAppStore((s) => s.openInviteGroup);
  const completeAccountLink = useAppStore((s) => s.completeAccountLink);
  const switchAccountCleanly = useAppStore((s) => s.switchAccountCleanly);
  const [busyMode, setBusyMode] = useState<"switch" | "same" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setBusyMode(null);
    setError("");
  }, [pendingInvite]);

  const linkKindLabel = pendingInvite?.accountLinkToken
    ? "device sign-in link"
    : pendingInvite?.linkToken
      ? "personal access link"
      : "personal invite link";

  const executeLink = async (mode: "switch" | "same") => {
    if (!pendingInvite || busyMode) return;
    setBusyMode(mode);
    setError("");
    try {
      if (mode === "switch") {
        await switchAccountCleanly();
      }
      if (pendingInvite.accountLinkToken) {
        await completeAccountLink(pendingInvite.accountLinkToken);
      } else if (pendingInvite.groupId) {
        const ok = await openInviteGroup(
          pendingInvite.groupId,
          pendingInvite.groupSecret,
          pendingInvite.claimToken,
          pendingInvite.linkToken
        );
        if (!ok) {
          setError("This link is expired or invalid.");
          return;
        }
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Account link expired or invalid"
      );
    } finally {
      setBusyMode(null);
    }
  };

  if (!currentUser) {
    return (
      <BottomSheet
        isOpen={!!pendingInvite}
        onClose={onClose}
        title="Sign in with this link?"
        maxWidthClass="md:max-w-[480px]"
      >
        {pendingInvite && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="rounded-xl bg-amber-tint/40 border border-amber/30 px-3.5 py-3 text-body-sm text-light-on-surface">
              This {linkKindLabel} will sign this browser in to the Splitr
              account that created it. Only continue if you made this link
              yourself on your own phone or laptop — if someone else sent it to
              you, cancel.
            </div>

            {error && (
              <p
                role="alert"
                className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
              >
                {error}
              </p>
            )}

            <div className="flex flex-col gap-2 pt-2 border-t border-warm-stone">
              <Button
                variant="primary"
                loading={busyMode === "same"}
                loadingText="Signing in..."
                disabled={!!busyMode}
                onClick={() => void executeLink("same")}
              >
                I made this link — sign in
              </Button>
              <Button variant="ghost" disabled={!!busyMode} onClick={onClose}>
                Cancel (don&apos;t use link)
              </Button>
            </div>
          </div>
        )}
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      isOpen={!!pendingInvite}
      onClose={onClose}
      title="Switch to another account?"
      maxWidthClass="md:max-w-[480px]"
    >
      {pendingInvite && (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="rounded-xl bg-amber-tint/40 border border-amber/30 px-3.5 py-3 text-body-sm text-light-on-surface">
            You&apos;re signed in as{" "}
            <strong className="font-semibold">
              {currentUser?.name || "another user"}
            </strong>{" "}
            {currentUser?.email ? `(${currentUser.email})` : ""}. This one-time{" "}
            {linkKindLabel} may belong to someone else — opening it while signed
            in could mix up your accounts on this browser.
          </div>

          <p className="text-body-sm text-light-on-surface-muted">
            Switch accounts first if this link is for someone else, or keep your
            current session if it&apos;s for {currentUser?.name || "you"}.
          </p>

          {error && (
            <p
              role="alert"
              className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-2 border-t border-warm-stone">
            <Button
              variant="primary"
              loading={busyMode === "switch"}
              loadingText="Switching account..."
              disabled={!!busyMode}
              onClick={() => void executeLink("switch")}
            >
              Switch account &amp; open link
            </Button>
            <Button
              variant="secondary"
              loading={busyMode === "same"}
              loadingText="Opening..."
              disabled={!!busyMode}
              onClick={() => void executeLink("same")}
            >
              {`This link is for ${currentUser?.name || "me"} — keep session`}
            </Button>
            <Button variant="ghost" disabled={!!busyMode} onClick={onClose}>
              Cancel (don&apos;t use link)
            </Button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
