import { useEffect, useState } from "react";
import { useAppStore } from "@/store";
import {
  useAccountPasskeysQuery,
  useAccountRecoveryCodesStatusQuery,
  useAccountRecoveryEmailQuery,
} from "@/features/auth/useAccountRecoveryQueries";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";

const RECOVERY_NUDGE_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/** Asks a trusted account with no way back in to add one. "Not now" snoozes it. */
export function RecoveryNudge({
  isTrustedAccount,
  currentUserId,
}: {
  isTrustedAccount: boolean;
  currentUserId: string;
}) {
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);

  useEffect(() => {
    if (!currentUserId) {
      setNudgeDismissed(true);
      return;
    }
    try {
      // "Not now" snoozes the reminder; it comes back after a week because
      // without a way back in, losing this device loses the account.
      const raw = localStorage.getItem(
        `splitr_recovery_nudge_dismissed_${currentUserId}`
      );
      const snoozedAt = raw ? Number(raw) : NaN;
      setNudgeDismissed(
        Number.isFinite(snoozedAt) &&
          snoozedAt > 1 &&
          Date.now() - snoozedAt < RECOVERY_NUDGE_SNOOZE_MS
      );
    } catch {
      setNudgeDismissed(false);
    }
  }, [currentUserId]);

  // Shown from the very first visit (right after onboarding), not only once
  // the user has a group: without a passkey, backup codes or a recovery email,
  // this device is the only way into the account.
  const shouldCheckRecoveryNudge =
    isTrustedAccount && !!currentUserId && !nudgeDismissed;

  const passkeysQuery = useAccountPasskeysQuery(shouldCheckRecoveryNudge);
  const recoveryStatusQuery = useAccountRecoveryCodesStatusQuery(
    shouldCheckRecoveryNudge
  );
  const recoveryEmailQuery = useAccountRecoveryEmailQuery(shouldCheckRecoveryNudge);

  const showRecoveryNudge =
    shouldCheckRecoveryNudge &&
    passkeysQuery.isSuccess &&
    passkeysQuery.data.count === 0 &&
    recoveryStatusQuery.isSuccess &&
    recoveryStatusQuery.data.remainingCount === 0 &&
    recoveryEmailQuery.isSuccess &&
    !recoveryEmailQuery.data.maskedEmail;

  const handleDismissRecoveryNudge = () => {
    if (currentUserId) {
      try {
        localStorage.setItem(
          `splitr_recovery_nudge_dismissed_${currentUserId}`,
          String(Date.now())
        );
      } catch {
        // Ignore storage unavailability
      }
    }
    setNudgeDismissed(true);
  };

  if (!showRecoveryNudge) return null;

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
              You have no way back in if you lose this device.
            </h2>
            <p className="text-body-sm text-light-on-surface-muted">
              Add a passkey, backup codes or a recovery email.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDismissRecoveryNudge}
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
