import { useEffect, useState, type FormEvent } from "react";
import { JOIN_NEEDS_SIGN_IN } from "@/store/groupsSlice";
import { useAppStore } from "@/store";
import type { ExternalInvitePromptPayload } from "@/domain/types";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";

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
            className="min-h-tap-lg w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
            className="min-h-tap-lg w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <Button variant="ghost" disabled={submitting} onClick={onClose}>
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
              className="inline-flex items-center justify-center min-h-tap-lg md:min-h-control px-3 rounded-md text-body-sm text-light-on-surface-muted hover:text-light-on-surface underline decoration-warm-stone underline-offset-4 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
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
  const currentUser = useAppStore((s) => s.currentUser);
  const joinGroupViaInvite = useAppStore((s) => s.joinGroupViaInvite);
  const switchAccountCleanly = useAppStore((s) => s.switchAccountCleanly);
  const setPendingJoinGroupId = useAppStore((s) => s.setPendingJoinGroupId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [needsOtherAccount, setNeedsOtherAccount] = useState(false);

  useEffect(() => {
    setError("");
    setSubmitting(false);
    setNeedsOtherAccount(false);
  }, [groupId, currentUser]);

  // Joining is signed by the account that is signed in here: no typing, no guest seats.
  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupId || !currentUser) return;
    setError("");
    setNeedsOtherAccount(false);
    setSubmitting(true);
    try {
      await joinGroupViaInvite(groupId, currentUser.name, currentUser.email);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join group.");
      setNeedsOtherAccount(
        (err as { code?: string } | null)?.code === JOIN_NEEDS_SIGN_IN
      );
    } finally {
      setSubmitting(false);
    }
  };

  // "This email has a Splitr account. Sign in to join": switch, sign in, then auto-join.
  const handleSwitchAndJoin = async () => {
    if (!groupId) return;
    setSubmitting(true);
    try {
      setPendingJoinGroupId(groupId);
      await switchAccountCleanly();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch account.");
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
      {groupId && currentUser && (
        <form
          onSubmit={(e) => void handleJoin(e)}
          className="p-4 sm:p-5 space-y-4"
        >
          <p className="text-body-sm text-light-on-surface-muted">
            Join this group as{" "}
            <strong className="font-semibold text-light-on-surface">
              {currentUser.name}
            </strong>{" "}
            (<span className="break-all">{currentUser.email}</span>).
          </p>

          {error && (
            <p
              role="alert"
              className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-muted bg-light-surface-subtle rounded-xl px-3.5 py-2.5">
            <span>Not you, or joining with another email?</span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSwitchAndJoin()}
              className="rounded-md text-label-sm font-semibold text-obsidian underline decoration-warm-stone underline-offset-4 hover:opacity-80 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              {needsOtherAccount ? "Sign in to join" : "Switch account"}
            </button>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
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
              {pendingInvite.accountLinkToken
                ? "This device sign-in link will sign this browser in to the Splitr account that created it. Only continue if you made this link yourself on your own phone or laptop. If someone else sent it to you, cancel."
                : "This personal access link will sign this browser in as the group member it was made for. Only continue if you made this link yourself, or asked the group owner for it. If someone sent it without you asking, cancel."}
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
                {pendingInvite.accountLinkToken
                  ? "I made this link, sign in"
                  : "This link is mine, sign in"}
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
            {linkKindLabel} may belong to someone else. Opening it while signed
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
              {`This link is for ${currentUser?.name || "me"}, keep session`}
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
