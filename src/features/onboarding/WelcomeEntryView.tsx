import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import { RecoveryCodeModal } from "@/features/onboarding/RecoveryCodeModal";
import { BrandLogo } from "@/ui/BrandLogo";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";
import {
  isPasskeyCancelledError,
  isPasskeySupported,
  loginWithPasskey,
} from "@/utils/accountRecovery";

export interface WelcomeEntryViewProps {
  initialRecoveryMode?: boolean;
  onLinkExistingDevice?: () => void;
  onSuccess?: () => void;
}

export function WelcomeEntryView({
  initialRecoveryMode = false,
  onLinkExistingDevice,
  onSuccess,
}: WelcomeEntryViewProps) {
  const loginUser = useAppStore((s) => s.loginUser);
  const unlockWithLinkUrl = useAppStore((s) => s.unlockWithLinkUrl);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [recoveryMode, setRecoveryMode] = useState(initialRecoveryMode);
  const [recoveryLink, setRecoveryLink] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [backupCodeOpen, setBackupCodeOpen] = useState(false);

  const passkeySupported = isPasskeySupported();

  useEffect(() => {
    setRecoveryMode(initialRecoveryMode);
  }, [initialRecoveryMode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("Your name and email address are required.");
      return;
    }
    setSubmitting(true);
    try {
      await loginUser(trimmedName, trimmedEmail);
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not connect to Splitr."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePairTrigger = () => {
    if (onLinkExistingDevice) {
      onLinkExistingDevice();
      return;
    }
    setRecoveryError("");
    setRecoveryMode((prev) => !prev);
  };

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setRecoveryError("");
    if (!recoveryLink.trim()) {
      setRecoveryError("Please paste an invite or recovery link.");
      return;
    }
    setUnlocking(true);
    try {
      await unlockWithLinkUrl(recoveryLink);
      setRecoveryLink("");
      onSuccess?.();
    } catch (err) {
      setRecoveryError(
        err instanceof Error ? err.message : "Could not unlock with that link."
      );
    } finally {
      setUnlocking(false);
    }
  };

  const handlePasskeySignIn = async () => {
    if (passkeyLoading) return;
    setError("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("You are offline — reconnect to sign in with a passkey.");
      return;
    }
    setPasskeyLoading(true);
    try {
      const candidateEmail = email.trim();
      const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)
        ? candidateEmail
        : undefined;
      await loginWithPasskey(validEmail);
      onSuccess?.();
    } catch (err) {
      if (isPasskeyCancelledError(err)) {
        return;
      }
      setError(
        err instanceof Error ? err.message : "Could not sign in with passkey."
      );
    } finally {
      setPasskeyLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-alabaster text-light-on-surface">
      <div className="min-h-screen w-full max-w-[480px] md:max-w-[1280px] mx-auto px-4 md:px-6 py-4 md:py-6 flex flex-col justify-between gap-5 md:gap-0">
        {/* Top Brand Header */}
        <header className="flex items-center justify-between pt-2 md:pt-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} className="md:w-10 md:h-10" />
            <span className="text-title-md font-semibold text-light-on-surface tracking-tight">
              Splitr
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-surface-subtle border border-warm-stone font-mono text-mono-sm text-light-on-surface-muted tabular-mono">
              INR ₹
            </span>
            <button
              type="button"
              onClick={handlePairTrigger}
              className="hidden md:inline-flex min-h-[48px] px-4 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface text-label-sm font-semibold items-center hover:bg-light-surface-subtle transition-colors cursor-pointer"
            >
              Link existing device
            </button>
          </div>
        </header>

        {/* Main Content: Mobile Stacked / Desktop 12-Col Split */}
        <main className="flex-1 flex flex-col justify-center py-4 md:py-8 md:grid md:grid-cols-12 md:items-center md:gap-8">
          {/* Editorial Hero (Mobile top / Desktop Left 7 cols) */}
          <div className="md:col-span-7 flex flex-col items-start gap-4 md:gap-5 mb-4 md:mb-0">
            <div
              role="status"
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface-muted order-3 md:order-1"
            >
              <Icon
                name="verified_user"
                size={16}
                filled
                className="text-light-success"
              />
              <span className="text-label-sm font-semibold">
                Secured automatically by this device
              </span>
            </div>

            <h1 className="text-display-lg-mobile md:text-display-lg font-bold text-light-on-surface text-balance max-w-xl order-1 md:order-2">
              Split trips &amp; rent. Zero passwords.
            </h1>

            <p className="text-body-md text-light-on-surface-muted text-pretty max-w-prose order-2 md:order-3">
              Track flatmate bills, Goa weekends, and UPI settlements
              offline-first. Your cryptographic identity stays in your browser
              vault and syncs automatically when you’re back online.
            </p>

            {/* Tactile Ledger Preview Strip (Desktop) */}
            <div className="hidden md:flex md:order-4 bg-light-surface-card border border-warm-stone rounded-xl p-4 items-center gap-6">
              <div>
                <span className="text-label-sm font-semibold text-light-on-surface-muted block">
                  Pune Flatmates
                </span>
                <CurrencyText
                  amount={4120}
                  showSign
                  className="text-mono-lg font-semibold text-light-success block mt-0.5"
                />
              </div>
              <div className="w-px h-10 bg-warm-stone" aria-hidden="true" />
              <div>
                <span className="text-label-sm font-semibold text-light-on-surface-muted block">
                  Goa Long Weekend
                </span>
                <CurrencyText
                  amount={-1680}
                  showSign
                  className="text-mono-lg font-semibold text-light-error block mt-0.5"
                />
              </div>
            </div>
          </div>

          {/* Entry Card (Mobile bottom-anchored / Desktop Right 5 cols) */}
          <section
            aria-label="Create your local device profile"
            className="md:col-span-5"
          >
            <Card variant="elevated" padding="lg" className="p-5 md:p-6 space-y-4 md:space-y-5">
              {recoveryMode ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-headline-md font-semibold text-light-on-surface">
                        Pair this browser
                      </h2>
                      <p className="text-body-sm text-light-on-surface-muted mt-1">
                        Paste a Splitr account link, device recovery link, or
                        group invite URL.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleUnlockSubmit} className="space-y-3">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="welcome-recovery-link"
                        className="text-label-sm font-semibold text-light-on-surface"
                      >
                        Invite or recovery link
                      </label>
                      <input
                        id="welcome-recovery-link"
                        type="text"
                        value={recoveryLink}
                        onChange={(e) => setRecoveryLink(e.target.value)}
                        placeholder="Paste https://…?accountLink=… or group link"
                        className="min-h-[48px] w-full rounded-lg bg-alabaster border border-warm-stone px-4 font-mono text-[16px] md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
                      />
                    </div>

                    {recoveryError && (
                      <p role="alert" className="text-body-sm text-light-error">
                        {recoveryError}
                      </p>
                    )}

                    <Button
                      type="submit"
                      variant="primary"
                      disabled={unlocking || !recoveryLink.trim()}
                      className="w-full"
                    >
                      {unlocking ? "Unlocking..." : "Unlock"}
                    </Button>
                  </form>

                  <div className="pt-3 border-t border-warm-stone text-center">
                    <button
                      type="button"
                      onClick={() => setRecoveryMode(false)}
                      className="inline-flex items-center justify-center min-h-[44px] px-2 text-body-sm font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer"
                    >
                      Back to name &amp; email sign in
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="hidden md:block">
                    <h2 className="text-headline-md font-semibold text-light-on-surface">
                      Create local profile
                    </h2>
                    <p className="text-body-sm text-light-on-surface-muted mt-1">
                      No OTP spam or passwords required.
                    </p>
                  </div>

                  <form
                    onSubmit={handleSubmit}
                    className="flex flex-col gap-3"
                  >
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="entry-name"
                        className="text-label-sm font-semibold text-light-on-surface"
                      >
                        Your name
                      </label>
                      <input
                        id="entry-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Ananya Sharma"
                        required
                        className="min-h-[48px] w-full rounded-lg bg-alabaster border border-warm-stone px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="entry-email"
                        className="text-label-sm font-semibold text-light-on-surface"
                      >
                        Email address
                      </label>
                      <input
                        id="entry-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ananya@example.in"
                        required
                        className="min-h-[48px] w-full rounded-lg bg-alabaster border border-warm-stone px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
                      />
                    </div>

                    {error && (
                      <p role="alert" className="text-body-sm text-light-error">
                        {error}
                      </p>
                    )}

                    <Button
                      type="submit"
                      variant="primary"
                      disabled={submitting || passkeyLoading}
                      className="mt-1 w-full"
                    >
                      {submitting ? "Connecting..." : "Continue"}
                    </Button>
                  </form>

                  <div className="space-y-2.5 pt-2 border-t border-warm-stone">
                    {passkeySupported && (
                      <div className="space-y-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={submitting || passkeyLoading}
                          onClick={() => void handlePasskeySignIn()}
                          className="w-full min-h-[48px]"
                        >
                          <Icon name="key" size={16} />
                          <span>
                            {passkeyLoading
                              ? "Checking passkey..."
                              : "Sign in with Passkey"}
                          </span>
                        </Button>
                        <p className="text-[12px] leading-[16px] text-light-on-surface-muted text-center">
                          Passkey on another phone? Choose &lsquo;Use a phone or
                          tablet&rsquo; (QR) to sign in nearby.
                        </p>
                      </div>
                    )}

                    <div className="flex flex-col items-center gap-1 text-center">
                      <button
                        type="button"
                        onClick={() => setBackupCodeOpen(true)}
                        className="inline-flex items-center justify-center min-h-[44px] px-3 text-body-sm font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer"
                      >
                        Use a Backup Recovery Code
                      </button>

                      <p className="md:hidden text-body-sm text-light-on-surface-muted">
                        No OTP spam or passwords. Your key stays in this
                        browser&rsquo;s vault.
                      </p>
                      <p className="text-body-sm text-light-on-surface-muted">
                        Already using Splitr on your phone?{" "}
                        <button
                          type="button"
                          onClick={handlePairTrigger}
                          className="inline-flex items-center min-h-[44px] text-light-on-surface font-semibold underline underline-offset-4 cursor-pointer"
                        >
                          Pair this browser
                        </button>
                      </p>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </section>
        </main>

        <RecoveryCodeModal
          isOpen={backupCodeOpen}
          onClose={() => setBackupCodeOpen(false)}
          initialEmail={email.trim()}
          onSuccess={onSuccess}
        />

        {/* Desktop Footer */}
        <footer className="hidden md:flex items-center justify-between text-light-on-surface-muted border-t border-warm-stone pt-4">
          <span className="text-body-sm">
            Offline-first local vault • End-to-end device pairing
          </span>
          <span className="font-mono text-mono-sm tabular-mono">v2.4 PWA</span>
        </footer>
      </div>
    </div>
  );
}
