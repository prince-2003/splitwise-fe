import { useState } from "react";
import { useAppStore } from "@/core/store";
import { useEmailVerification } from "@/hooks/useEmailVerification";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";

export const VERIFY_BANNER_COPY = {
  verify: {
    title: "Verify your email",
    body: "Verify your email to unlock groups you're invited to.",
  },
  upgrade: {
    title: "Verify your email to use Splitr fully",
    body: "You're in this group on this device only. Verify your email to get your own account, your other groups and your UPI ID.",
  },
} as const;

interface EmailVerificationBannerProps {
  /** "global" = dismissable strip above the workspace; "settings" = permanent card on the devices page. */
  placement?: "global" | "settings";
}

/** Non-blocking prompt to prove ownership of the account email with a one-time code. */
export function EmailVerificationBanner({
  placement = "global",
}: EmailVerificationBannerProps) {
  const { kind, verified } = useEmailVerification();
  const openEmailSheet = useAppStore((s) => s.openEmailSheet);
  const activeNav = useAppStore((s) => s.activeNav);
  const isOnline = useAppStore((s) => s.isOnline);
  const [dismissed, setDismissed] = useState(false);

  if (placement === "settings" && kind === "none" && verified) {
    return (
      <div
        className="flex items-center gap-2 text-body-sm text-light-on-surface-muted"
        data-testid="email-verified-note"
      >
        <Icon name="verified_user" size={16} filled className="text-light-success" />
        <span>Your email is verified.</span>
      </div>
    );
  }
  if (kind === "none") return null;
  if (placement === "global" && (dismissed || activeNav === "devices")) {
    return null;
  }

  const copy = VERIFY_BANNER_COPY[kind];
  return (
    <Card
      variant="amber"
      padding="md"
      role="region"
      aria-label="Email verification"
      className="space-y-3"
      data-testid="email-verification-banner"
    >
      <div className="flex items-start gap-2 text-on-amber-tint">
        <Icon name="verified_user" size={18} className="text-amber shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="text-body-sm font-semibold">{copy.title}</p>
          <p className="text-body-sm">{copy.body}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={!isOnline}
          onClick={() => openEmailSheet(kind)}
        >
          Verify email
        </Button>
        {placement === "global" && (
          <Button variant="secondary" size="sm" onClick={() => setDismissed(true)}>
            Later
          </Button>
        )}
      </div>
    </Card>
  );
}
