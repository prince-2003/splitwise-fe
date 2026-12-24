import { useState } from "react";
import { useAppStore } from "@/store";
import { useWaysBack, type WaysBack } from "@/features/auth/useAccountRecoveryQueries";
import { isPasskeySupported } from "@/lib/accountRecovery";
import { isSnoozed, snooze } from "@/lib/snooze";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";

/** What to suggest, or null when there is nothing to say (or `PasskeyPrompt` says it). */
function suggestion({ passkeys, count }: WaysBack): { title: string; body: string } | null {
  if (count > 1) return null;
  if (count === 1) {
    return {
      title: "Add a second way back into your account.",
      body: "You have one. If you lose it along with your devices, you could be locked out.",
    };
  }
  if (passkeys > 0) {
    return {
      title: "Your passkey only works on this device.",
      body: "Add a recovery email or backup codes in case you lose it.",
    };
  }
  if (isPasskeySupported()) return null;
  return {
    title: "Your email is the only way back into your account.",
    body: "Add backup codes or a recovery email, so reading your inbox is not enough to get in.",
  };
}

/** Asks a trusted account with fewer than two ways back in to add one. "Not now" snoozes it. */
export function RecoveryNudge(props: { isTrustedAccount: boolean; currentUserId: string }) {
  if (!props.isTrustedAccount || !props.currentUserId) return null;
  return <Reminder key={props.currentUserId} userId={props.currentUserId} />;
}

function Reminder({ userId }: { userId: string }) {
  const snoozeKey = `splitr_recovery_nudge_dismissed_${userId}`;
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const [snoozed, setSnoozed] = useState(() => isSnoozed(snoozeKey));
  const waysBack = useWaysBack(!snoozed);
  const text = !snoozed && waysBack ? suggestion(waysBack) : null;
  if (!text) return null;

  return (
    <section
      aria-label="Account backup reminder"
    >
      <Card
        variant="elevated"
        padding="md"
        className="p-4 flex flex-wrap items-center justify-between gap-3 border-warm-stone"
      >
        <div className="flex items-start gap-3 min-w-0 flex-[1_1_16rem]">
          <div className="w-9 h-9 rounded-full bg-light-surface-subtle text-light-on-surface flex items-center justify-center shrink-0">
            <Icon name="key" size={18} />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-title-md font-semibold text-light-on-surface">
              {text.title}
            </h2>
            <p className="text-body-sm text-light-on-surface-muted">
              {text.body}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              snooze(snoozeKey);
              setSnoozed(true);
            }}
            className="md:min-h-control"
          >
            Not now
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setActiveNav("devices")}
            className="md:min-h-control min-w-[80px]"
          >
            Set up
          </Button>
        </div>
      </Card>
    </section>
  );
}
