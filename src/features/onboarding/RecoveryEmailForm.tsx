import { useId, useState, type FormEvent, type ReactNode } from "react";
import { EmailCodeFlow } from "@/features/onboarding/EmailCodeFlow";
import { startEmailCode } from "@/features/onboarding/emailCode";
import { Button } from "@/components/Button";

/** Types a recovery email and enters the code sent to it. Used to add one and to sign in with one. */
export function RecoveryEmailForm({
  intro,
  request,
  verify,
  finish,
  sentText,
  finishingText,
  onDone,
}: {
  intro: ReactNode;
  request: (address: string) => Promise<{ resendAfterSeconds?: number }>;
  /** Returns the token handed to `finish`. */
  verify: (address: string, code: string) => Promise<string>;
  finish?: (address: string, token: string) => Promise<void>;
  sentText?: ReactNode;
  finishingText?: string;
  onDone: () => void;
}) {
  const inputId = useId();
  const [address, setAddress] = useState("");
  const [cooldown, setCooldown] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const typed = address.trim();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    if (!navigator.onLine) {
      setError("You're offline. Reconnect to get a code.");
      return;
    }
    setSending(true);
    const res = await startEmailCode(typed, "sign_in", () => request(typed));
    setSending(false);
    if (res.kind === "sent" || res.kind === "cooldown") {
      setNotice(res.kind === "sent" ? "" : "A code was just sent. Check your inbox.");
      setCooldown(res.kind === "sent" ? res.resendAfterSeconds : res.retryAfterSeconds);
    } else {
      setError(
        res.kind === "error"
          ? res.message
          : "Recovery email isn't available right now. Please try again later."
      );
    }
  };

  if (cooldown !== null) {
    return (
      <EmailCodeFlow
        email={typed}
        request={() => request(typed)}
        verify={(code) => verify(typed, code)}
        finish={async (token) => finish?.(typed, token)}
        sentText={sentText}
        finishingText={finishingText}
        initialCooldownSeconds={cooldown}
        initialNotice={notice}
        onComplete={onDone}
        onChangeEmail={() => setCooldown(null)}
      />
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <p className="text-body-md text-light-on-surface">{intro}</p>
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-label-sm font-semibold text-light-on-surface">
          Recovery email
        </label>
        <input
          id={inputId}
          name="recovery-email"
          type="email"
          autoComplete="email"
          autoFocus
          required
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            if (error) setError("");
          }}
          placeholder="ravi@example.in"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="min-h-tap-lg w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-base md:text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
        />
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-body-sm text-light-error">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        loading={sending}
        loadingText="Sending..."
        disabled={sending || !typed}
        className="w-full min-h-tap-lg"
      >
        Send code
      </Button>
    </form>
  );
}
