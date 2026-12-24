import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { formatRecoveryCodeInput, recoverAccountWithBackupCode } from "@/lib/accountRecovery";

/** Signs this browser in to `email` with one of its backup codes. */
export function BackupCodeForm({ email, onSuccess }: { email: string; onSuccess?: () => void }) {
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const complete = code.replace(/-/g, "").length === 12;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !complete) return;
    setError("");
    if (!navigator.onLine) {
      setError("You're offline. Reconnect to use a backup code.");
      return;
    }
    setSubmitting(true);
    try {
      await recoverAccountWithBackupCode(email, code);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in with that backup code.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="flex flex-col gap-1">
        <label
          htmlFor="recovery-code-input"
          className="text-label-sm font-semibold text-light-on-surface"
        >
          Backup code
        </label>
        <input
          id="recovery-code-input"
          name="recoveryCode"
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          value={code}
          onChange={(e) => {
            setCode(formatRecoveryCodeInput(e.target.value));
            if (error) setError("");
          }}
          placeholder="XXXX-XXXX-XXXX"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "recovery-code-error" : "recovery-code-hint"}
          className="min-h-tap-lg w-full rounded-lg bg-alabaster border border-light-outline-input px-4 font-mono text-base md:text-mono-sm uppercase tracking-wider text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
        />
        <span id="recovery-code-hint" className="text-body-sm text-light-on-surface-muted">
          Each code works once.
        </span>
      </div>
      {error && (
        <p id="recovery-code-error" role="alert" className="text-body-sm text-light-error">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        loading={submitting}
        loadingText="Signing in..."
        disabled={submitting || !complete}
        className="w-full min-h-tap-lg"
      >
        Sign in
      </Button>
    </form>
  );
}
