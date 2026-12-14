import { useEffect, useState } from "react";
import type { EmailCodePurpose } from "@/core/apiClient";
import {
  EmailCodeFlow,
  type EmailCodeFlowProps,
} from "@/features/onboarding/EmailCodeFlow";
import {
  startEmailCode,
  type StartEmailCodeResult,
} from "@/features/onboarding/emailCode";

export interface EmailCodeSessionProps
  extends Omit<
    EmailCodeFlowProps,
    "email" | "purpose" | "initialCooldownSeconds" | "initialNotice"
  > {
  email: string;
  purpose: EmailCodePurpose;
}

/** Requests the code on mount, then runs the code step (loading / failure states included). */
export function EmailCodeSession({
  email,
  purpose,
  ...flowProps
}: EmailCodeSessionProps) {
  const [start, setStart] = useState<StartEmailCodeResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStart(null);
    void startEmailCode(email, purpose).then((res) => {
      if (!cancelled) setStart(res);
    });
    return () => {
      cancelled = true;
    };
  }, [email, purpose, attempt]);

  if (!start) {
    return (
      <p role="status" className="text-body-sm text-light-on-surface-muted">
        Sending a code to {email}...
      </p>
    );
  }
  if (start.kind === "error" || start.kind === "unsupported") {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-body-sm text-light-error">
          {start.kind === "error"
            ? start.message
            : "Email codes aren't available yet. Please try again later."}
        </p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="min-h-[44px] px-3 rounded-md text-body-sm font-semibold underline underline-offset-4 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          Try again
        </button>
      </div>
    );
  }
  return (
    <EmailCodeFlow
      {...flowProps}
      email={email}
      purpose={purpose}
      initialCooldownSeconds={
        start.kind === "sent" ? start.resendAfterSeconds : start.retryAfterSeconds
      }
      initialNotice={
        start.kind === "cooldown"
          ? "We just sent you a code. Check your inbox."
          : ""
      }
    />
  );
}
