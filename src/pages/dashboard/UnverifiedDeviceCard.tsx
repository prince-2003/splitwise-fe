import { useState, type FormEvent } from "react";
import { useAppStore } from "@/store";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";

/** Shown when this device cannot open any group yet. */
export function UnverifiedDeviceCard({
  hasApprovalBanner,
  onNewGroup,
}: {
  hasApprovalBanner: boolean;
  onNewGroup: () => void;
}) {
  const unlockWithLinkUrl = useAppStore((s) => s.unlockWithLinkUrl);
  const [pastedLink, setPastedLink] = useState("");
  const [unlockingLink, setUnlockingLink] = useState(false);
  const [linkError, setLinkError] = useState("");

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLinkError("");
    if (!pastedLink.trim()) {
      setLinkError("Please paste an invite or recovery link.");
      return;
    }
    setUnlockingLink(true);
    try {
      await unlockWithLinkUrl(pastedLink);
      setPastedLink("");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not unlock with that link.";
      // Shown inline (role="alert") next to the field; a toast too would
      // announce the same error twice.
      setLinkError(msg);
    } finally {
      setUnlockingLink(false);
    }
  };

  return (
    <Card variant="elevated" padding="lg" className="py-8 px-5 text-center space-y-4">
      <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
        <Icon name="lock" size={20} />
      </div>
      <div className="space-y-1">
        <h3 className="text-title-md font-semibold text-light-on-surface">
          {hasApprovalBanner
            ? "Have an invite or sign-in link?"
            : "Confirm this device"}
        </h3>
        <p className="text-body-sm text-light-on-surface-muted max-w-md mx-auto">
          {hasApprovalBanner
            ? "Paste an invite or sign-in link to unlock a group."
            : "Approve it from a signed-in device or paste a sign-in link."}
        </p>
      </div>

      <form
        onSubmit={handleUnlockSubmit}
        className="max-w-md mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <label htmlFor="dashboard-unlock-link" className="sr-only">
          Paste your Splitr invite or device link
        </label>
        <input
          id="dashboard-unlock-link"
          type="text"
          value={pastedLink}
          onChange={(e) => setPastedLink(e.target.value)}
          aria-invalid={linkError ? true : undefined}
          aria-describedby={linkError ? "dashboard-unlock-error" : undefined}
          placeholder="Paste your Splitr invite or device link"
          className="min-h-tap-lg flex-1 min-w-0 px-4 rounded-full border border-light-outline-input bg-alabaster font-mono text-base md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!pastedLink.trim()}
          loading={unlockingLink}
          loadingText="Unlocking..."
          className="shrink-0"
        >
          Unlock
        </Button>
      </form>

      {linkError && (
        <p
          id="dashboard-unlock-error"
          role="alert"
          className="text-body-sm text-light-error"
        >
          {linkError}
        </p>
      )}

      <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
        <Button variant="secondary" size="sm" onClick={onNewGroup}>
          <Icon name="add" size={15} />
          <span>Create group</span>
        </Button>
      </div>
    </Card>
  );
}
