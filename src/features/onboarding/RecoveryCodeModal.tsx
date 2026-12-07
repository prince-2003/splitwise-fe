import { useEffect, useState, type FormEvent } from "react";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import {
  formatRecoveryCodeInput,
  recoverAccountWithBackupCode,
} from "@/utils/accountRecovery";

export interface RecoveryCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEmail?: string;
  onSuccess?: () => void;
}

export function RecoveryCodeModal({
  isOpen,
  onClose,
  initialEmail = "",
  onSuccess,
}: RecoveryCodeModalProps) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setEmail(initialEmail);
      setCode("");
      setError("");
    }
  }, [isOpen, initialEmail]);

  const alnumCount = code.replace(/[^a-zA-Z0-9]/g, "").length;
  const canSubmit = !submitting && !!email.trim() && alnumCount === 12;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim()) {
      setError("Please enter your account email address.");
      return;
    }
    if (alnumCount !== 12) {
      setError("Enter a complete 12-character backup code (XXXX-XXXX-XXXX).");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("You are offline — reconnect to unlock with a recovery code.");
      return;
    }

    setSubmitting(true);
    try {
      await recoverAccountWithBackupCode(email, code);
      onClose();
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not unlock account with that backup code."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Sign in with a backup code"
      subtitle="Enter your email and one of your 8 single-use codes."
      maxWidthClass="md:max-w-[440px]"
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="recovery-code-email"
            className="text-label-sm font-semibold text-light-on-surface"
          >
            Email address
          </label>
          <input
            id="recovery-code-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ananya@example.in"
            required
            className="min-h-[48px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-[16px] md:text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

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
            value={code}
            onChange={(e) => setCode(formatRecoveryCodeInput(e.target.value))}
            placeholder="XXXX-XXXX-XXXX"
            required
            className="min-h-[48px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 font-mono text-[16px] md:text-mono-sm tabular-mono uppercase tracking-wider text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
          <span className="text-body-sm text-light-on-surface-muted">
            Each code can only be used once.
          </span>
        </div>

        {error && (
          <p role="alert" className="text-body-sm text-light-error">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          loadingText="Signing in..."
          disabled={!canSubmit}
          className="w-full min-h-[48px]"
        >
          <Icon name="lock_open" size={16} />
          <span>Sign in</span>
        </Button>
      </form>
    </BottomSheet>
  );
}
