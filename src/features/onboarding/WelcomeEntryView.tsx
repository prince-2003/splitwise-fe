import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAppStore } from "@/core/store";
import { EmailCodeFlow } from "@/features/onboarding/EmailCodeFlow";
import { startEmailCode } from "@/features/onboarding/emailCode";
import { RecoveryCodeModal } from "@/features/onboarding/RecoveryCodeModal";
import { BrandLogo } from "@/ui/BrandLogo";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";
import { EASE_TACTILE } from "@/ui/motion";
import {
  isPasskeyCancelledError,
  isPasskeySupported,
  loginWithPasskey,
} from "@/utils/accountRecovery";

export type WelcomeMode = "choose" | "new" | "existing";

export interface WelcomeEntryViewProps {
  /** Which screen to start on: the two-button chooser (default), sign-up, or sign-in. */
  initialMode?: WelcomeMode;
  /** Set when the user arrived from a group invite link: they sign in first, then join. */
  inviteContext?: { groupName?: string; onPreviewViewOnly?: () => void };
  initialRecoveryMode?: boolean;
  onLinkExistingDevice?: () => void;
  onSuccess?: () => void;
}

export function WelcomeEntryView({
  initialMode = "choose",
  inviteContext,
  initialRecoveryMode = false,
  onLinkExistingDevice,
  onSuccess,
}: WelcomeEntryViewProps) {
  const loginUser = useAppStore((s) => s.loginUser);
  const unlockWithLinkUrl = useAppStore((s) => s.unlockWithLinkUrl);
  const startApprovalSignIn = useAppStore((s) => s.startApprovalSignIn);
  const switchToRememberedAccount = useAppStore(
    (s) => s.switchToRememberedAccount
  );
  const rememberedAccounts = useAppStore((s) => s.rememberedAccounts);
  const rememberedList = Object.values(rememberedAccounts).sort(
    (a, b) => b.lastUsedAt - a.lastUsedAt
  );
  const [mode, setMode] = useState<WelcomeMode>(initialMode);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  // "code" = the user asked for an emailed one-time code and is entering it.
  const [step, setStep] = useState<"details" | "code">("details");
  const [codeCooldown, setCodeCooldown] = useState(60);
  const [codeNotice, setCodeNotice] = useState("");

  const [recoveryMode, setRecoveryMode] = useState(initialRecoveryMode);
  const [recoveryLink, setRecoveryLink] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [backupCodeOpen, setBackupCodeOpen] = useState(false);
  const [showRecoverOptions, setShowRecoverOptions] = useState(false);

  const passkeySupported = isPasskeySupported();

  useEffect(() => {
    setRecoveryMode(initialRecoveryMode);
  }, [initialRecoveryMode]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const chooseMode = (next: WelcomeMode) => {
    setError("");
    setStep("details");
    setShowRecoverOptions(false);
    setMode(next);
  };

  const handleSwitchRemembered = async (personId: string) => {
    if (switchingId) return;
    setSwitchingId(personId);
    setError("");
    try {
      await switchToRememberedAccount(personId);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch account.");
    } finally {
      setSwitchingId(null);
    }
  };

  // "I already use Splitr": approval first (needs only the email).
  const handleExistingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter the email address you use with Splitr.");
      return;
    }
    setSubmitting(true);
    try {
      await startApprovalSignIn(trimmedEmail);
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not connect to Splitr."
      );
    } finally {
      setSubmitting(false);
    }
  };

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
      const started = await startEmailCode(trimmedEmail, "sign_in");
      if (started.kind === "unsupported") {
        // Older backend without email codes: keep the previous sign-up flow.
        await loginUser(trimmedName, trimmedEmail);
        onSuccess?.();
        return;
      }
      if (started.kind === "error") {
        setError(started.message);
        return;
      }
      if (started.kind === "cooldown") {
        setCodeCooldown(started.retryAfterSeconds);
        setCodeNotice("We just sent you a code. Check your inbox.");
      } else {
        setCodeCooldown(started.resendAfterSeconds);
        setCodeNotice("");
      }
      setStep("code");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not connect to Splitr."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const finishEmailSignIn = useCallback(
    async (
      emailProofToken: string,
      opts: { replaceExistingDevices: boolean }
    ) => {
      await loginUser(name.trim(), email.trim(), {
        emailProofToken,
        replaceExistingDevices: opts.replaceExistingDevices,
      });
    },
    [loginUser, name, email]
  );

  // "Approve from another device": the existing approval flow, no proof.
  const approveFromAnotherDevice = useCallback(async () => {
    await loginUser(name.trim(), email.trim());
    onSuccess?.();
  }, [loginUser, name, email, onSuccess]);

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
    <div className="min-h-[100dvh] md:h-[100dvh] md:overflow-hidden bg-alabaster bg-ledger-paper text-light-on-surface">
      <div className="min-h-[100dvh] md:h-full w-full max-w-[480px] md:max-w-[1280px] mx-auto px-4 md:px-6 py-[clamp(0.75rem,2dvh,1.5rem)] flex flex-col justify-between gap-[clamp(0.5rem,1.2dvh,1rem)] md:gap-0">
        {/* Top Brand Header */}
        <header className="flex items-center justify-between pt-0 shrink-0">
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
              disabled={submitting || passkeyLoading}
              className="hidden md:inline-flex min-h-[48px] px-4 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface text-label-sm font-semibold items-center hover:bg-light-surface-subtle transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Already have an account?
            </button>
          </div>
        </header>

        {/* Main Content: Centered on Mobile & Desktop; bottom-anchored recovery tray prevents vertical layout shifts */}
        <main className="flex-1 min-h-0 flex flex-col justify-center pt-[clamp(0.5rem,1.5dvh,1.25rem)] pb-[clamp(2.75rem,6dvh,3.75rem)] md:grid md:grid-cols-12 md:items-center md:gap-8 lg:gap-12 md:py-4 md:overflow-y-auto no-scrollbar">
          {/* Editorial Hero (Mobile top / Desktop Left 7 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_TACTILE }}
            className="md:col-span-7 flex flex-col items-start text-left gap-[clamp(0.375rem,1dvh,1rem)] mb-[clamp(0.75rem,1.8dvh,1.25rem)] md:mb-0"
          >
            <div
              role="status"
              className="hidden md:inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface-muted md:order-1"
            >
              <Icon
                name="verified_user"
                size={16}
                filled
                className="text-light-success"
              />
              <span className="text-label-sm font-semibold">
                Automatic protection • No passwords needed
              </span>
            </div>

            <h1 className="text-[clamp(1.625rem,3.4vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em] text-light-on-surface text-balance max-w-xl md:order-2">
              Split trips &amp; rent. Zero passwords.
            </h1>

            <p className="text-[clamp(0.8125rem,1.5dvh,0.9375rem)] leading-[1.35] text-light-on-surface-muted text-pretty max-w-prose md:order-3">
              Track flatmate bills and group trips cleanly — works offline, zero
              passwords.
            </p>

            {/* Itemized Ledger Specimen Card (Desktop) */}
            <aside
              aria-label="Example Splitr bill breakdown"
              className="hidden md:block md:order-4 w-full max-w-md bg-light-surface-card border border-warm-stone rounded-xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-warm-stone bg-alabaster/70 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-caption leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted block">
                    Ledger Specimen
                  </span>
                  <p className="text-title-md font-semibold text-light-on-surface truncate">
                    Sunday House Dinner
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <CurrencyText
                    amount={1800}
                    className="text-mono-lg font-semibold text-light-on-surface block"
                  />
                  <span className="text-label-sm text-light-on-surface-muted block">
                    Paid once · Split 3 ways
                  </span>
                </div>
              </div>

              <div className="px-4 py-3 divide-y divide-warm-stone">
                <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
                  <span className="text-light-on-surface">
                    <strong className="font-semibold">You</strong>{" "}
                    <span className="text-light-on-surface-muted">get back</span>
                  </span>
                  <CurrencyText
                    amount={1200}
                    showSign
                    className="text-mono-md font-semibold text-light-success"
                  />
                </div>
                <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
                  <span className="text-light-on-surface">
                    <strong className="font-semibold">Meera</strong>{" "}
                    <span className="text-light-on-surface-muted">owes</span>
                  </span>
                  <CurrencyText
                    amount={-600}
                    showSign
                    className="text-mono-md font-semibold text-light-error"
                  />
                </div>
                <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-body-sm">
                  <span className="text-light-on-surface">
                    <strong className="font-semibold">Arjun</strong>{" "}
                    <span className="text-light-on-surface-muted">owes</span>
                  </span>
                  <CurrencyText
                    amount={-600}
                    showSign
                    className="text-mono-md font-semibold text-light-error"
                  />
                </div>
              </div>

              <div className="px-4 py-2.5 border-t border-warm-stone bg-light-surface-subtle/60 flex items-center justify-between gap-2 text-label-sm">
                <span className="text-light-on-surface-muted">Simplified net</span>
                <span className="font-mono text-mono-sm font-semibold text-light-on-surface tabular-mono">
                  1 transfer settles all
                </span>
              </div>
            </aside>
          </motion.div>

          {/* Entry Card (Centered with relative bottom recovery tray so opening Recover never shifts page) */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, delay: 0.06, ease: EASE_TACTILE }}
            aria-label="Create your local device profile"
            className="md:col-span-5 relative"
          >
            <Card
              variant="elevated"
              padding="none"
              className="p-[clamp(0.875rem,2.2dvh,1.5rem)] space-y-[clamp(0.625rem,1.6dvh,1rem)]"
            >
              {recoveryMode ? (
                <div className="space-y-[clamp(0.625rem,1.6dvh,1rem)]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-headline-md font-semibold text-light-on-surface">
                        Sign in on this browser
                      </h2>
                      <p className="text-body-sm text-light-on-surface-muted mt-1">
                        Paste a sign-in link from your other device, or a group
                        invite link.
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={handleUnlockSubmit}
                    className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
                  >
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="welcome-recovery-link"
                        className="text-label-sm font-semibold text-light-on-surface"
                      >
                        Sign-in or invite link
                      </label>
                      <input
                        id="welcome-recovery-link"
                        type="text"
                        value={recoveryLink}
                        onChange={(e) => setRecoveryLink(e.target.value)}
                        placeholder="Paste your Splitr link here"
                        className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-[40px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 font-mono text-base md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
                      loading={unlocking}
                      loadingText="Signing in..."
                      disabled={unlocking || !recoveryLink.trim()}
                      className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
                    >
                      Continue
                    </Button>
                  </form>

                  <div className="pt-2.5 border-t border-warm-stone text-center">
                    <button
                      type="button"
                      disabled={unlocking}
                      onClick={() => setRecoveryMode(false)}
                      className="inline-flex items-center justify-center min-h-[40px] px-2 rounded-md text-body-sm font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                    >
                      Back to name &amp; email sign in
                    </button>
                  </div>
                </div>
              ) : step === "code" ? (
                <EmailCodeFlow
                  email={email.trim()}
                  purpose="sign_in"
                  initialCooldownSeconds={codeCooldown}
                  initialNotice={codeNotice}
                  finish={finishEmailSignIn}
                  onApproveElsewhere={approveFromAnotherDevice}
                  onComplete={() => onSuccess?.()}
                  onChangeEmail={() => setStep("details")}
                />
              ) : mode === "choose" ? (
                <div className="space-y-[clamp(0.625rem,1.6dvh,1rem)]">
                  <div>
                    <h2 className="text-headline-md font-semibold text-light-on-surface">
                      {inviteContext?.groupName
                        ? `Sign in to join ${inviteContext.groupName}`
                        : "Get started"}
                    </h2>
                    {inviteContext && (
                      <p className="text-body-sm text-light-on-surface-muted mt-1">
                        Sign up or sign in first, then you&apos;ll join this group
                        automatically.
                      </p>
                    )}
                  </div>

                  {rememberedList.length > 0 && (
                    <div className="space-y-1.5" data-testid="remembered-accounts">
                      <p className="text-label-sm font-semibold text-light-on-surface-muted">
                        Signed in on this device
                      </p>
                      {rememberedList.map((acct) => (
                        <button
                          key={acct.id}
                          type="button"
                          disabled={!!switchingId}
                          onClick={() => void handleSwitchRemembered(acct.id)}
                          className="w-full min-h-[48px] px-4 rounded-xl bg-light-surface-card border border-warm-stone text-left flex items-center justify-between gap-2 hover:bg-light-surface-subtle cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          <span className="min-w-0">
                            <span className="block text-label-lg font-semibold text-light-on-surface truncate">
                              Continue as {acct.name}
                            </span>
                            <span className="block text-label-sm text-light-on-surface-muted truncate">
                              {acct.email}
                            </span>
                          </span>
                          <Icon name="chevron_right" size={18} />
                        </button>
                      ))}
                    </div>
                  )}

                  {error && (
                    <p role="alert" className="text-body-sm text-light-error">
                      {error}
                    </p>
                  )}

                  <div className="flex flex-col gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => chooseMode("new")}
                      className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
                    >
                      I&apos;m new to Splitr
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => chooseMode("existing")}
                      className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
                    >
                      I already use Splitr
                    </Button>
                    {inviteContext?.onPreviewViewOnly && (
                      <button
                        type="button"
                        onClick={inviteContext.onPreviewViewOnly}
                        className="inline-flex items-center justify-center min-h-[44px] md:min-h-[36px] px-3 rounded-md text-body-sm font-semibold cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian text-light-on-surface-muted underline underline-offset-4"
                      >
                        Just preview the group
                      </button>
                    )}
                  </div>

                  <p className="text-center text-label-sm leading-snug text-light-on-surface-muted">
                    By continuing you agree to the{" "}
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm">
                      Terms
                    </a>{" "}
                    and{" "}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm">
                      Privacy Policy
                    </a>
                    .
                  </p>
                </div>
              ) : mode === "new" ? (
                <>
                  <div>
                    <h2 className="text-headline-md font-semibold text-light-on-surface">
                      Create your account
                    </h2>
                  </div>

                  <form
                    onSubmit={handleSubmit}
                    className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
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
                        className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-[40px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
                        className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-[40px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
                      loading={submitting}
                      loadingText="Connecting..."
                      disabled={submitting}
                      className="mt-0.5 w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
                    >
                      Continue
                    </Button>
                  </form>

                  <p className="text-center text-label-sm leading-snug text-light-on-surface-muted">
                    We&apos;ll email you a 6-digit code to confirm it&apos;s you.
                  </p>

                  <div className="pt-2 border-t border-warm-stone text-center">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => chooseMode("choose")}
                      className="inline-flex items-center justify-center min-h-[44px] md:min-h-[36px] px-3 rounded-md text-body-sm font-semibold cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian text-light-on-surface underline underline-offset-4"
                    >
                      Back
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h2 className="text-headline-md font-semibold text-light-on-surface">
                      Welcome back
                    </h2>
                    <p className="text-body-sm text-light-on-surface-muted mt-1">
                      Enter your email and we&apos;ll ask your other signed-in
                      devices to approve this one.
                    </p>
                  </div>

                  <form
                    onSubmit={handleExistingSubmit}
                    className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
                  >
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="entry-existing-email"
                        className="text-label-sm font-semibold text-light-on-surface"
                      >
                        Email address
                      </label>
                      <input
                        id="entry-existing-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ananya@example.in"
                        required
                        className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-[40px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
                      loading={submitting}
                      loadingText="Asking your devices..."
                      disabled={submitting || passkeyLoading}
                      className="mt-0.5 w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
                    >
                      Continue
                    </Button>
                  </form>

                  <div className="space-y-[clamp(0.375rem,1dvh,0.625rem)] pt-2 border-t border-warm-stone">
                    {passkeySupported && (
                      <Button
                        type="button"
                        variant="secondary"
                        loading={passkeyLoading}
                        loadingText="Checking passkey..."
                        disabled={submitting || passkeyLoading}
                        onClick={() => void handlePasskeySignIn()}
                        className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
                      >
                        <Icon name="key" size={16} />
                        <span>Use a passkey</span>
                      </Button>
                    )}

                    <div className="flex flex-col items-center gap-0.5 text-center">
                      <button
                        type="button"
                        aria-expanded={showRecoverOptions}
                        disabled={submitting || passkeyLoading}
                        onClick={() => setShowRecoverOptions((prev) => !prev)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-[36px] px-3 rounded-md text-body-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                      >
                        <span>More ways to sign in</span>
                        <Icon
                          name={showRecoverOptions ? "expand_less" : "expand_more"}
                          size={16}
                        />
                      </button>
                      <button
                        type="button"
                        disabled={submitting || passkeyLoading}
                        onClick={() => chooseMode("choose")}
                        className="inline-flex items-center justify-center min-h-[44px] md:min-h-[36px] px-3 rounded-md text-body-sm font-semibold cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian text-light-on-surface underline underline-offset-4"
                      >
                        Back
                      </button>
                    </div>
                  </div>
                </>
              )}
            </Card>

            <AnimatePresence>
              {!recoveryMode && mode === "existing" && showRecoverOptions && (
                <motion.div
                  key="recover-tray"
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: EASE_TACTILE }}
                  className="absolute left-0 right-0 top-[calc(100%+8px)] z-10 rounded-xl bg-light-surface-card border border-warm-stone px-3 py-1 flex flex-row items-center justify-center gap-2 sm:gap-3 flex-nowrap"
                >
                  <button
                    type="button"
                    disabled={submitting || passkeyLoading}
                    onClick={() => setBackupCodeOpen(true)}
                    className="inline-flex items-center justify-center min-h-[44px] md:min-h-[36px] px-1.5 rounded-md whitespace-nowrap text-[clamp(0.75rem,3.2vw,0.875rem)] font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    Use a backup code
                  </button>

                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px bg-warm-stone shrink-0"
                  />

                  <button
                    type="button"
                    disabled={submitting || passkeyLoading}
                    onClick={handlePairTrigger}
                    className="inline-flex items-center justify-center min-h-[44px] md:min-h-[36px] px-1.5 rounded-md whitespace-nowrap text-[clamp(0.75rem,3.2vw,0.875rem)] font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    Sign in with a link
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        </main>

        <RecoveryCodeModal
          isOpen={backupCodeOpen}
          onClose={() => setBackupCodeOpen(false)}
          initialEmail={email.trim()}
          onSuccess={onSuccess}
        />

        {/* Desktop Footer */}
        <footer className="hidden md:flex items-center justify-between text-light-on-surface-muted border-t border-warm-stone pt-4 mt-auto shrink-0">
          <span className="text-body-sm">
            Works offline • Syncs securely across your devices
          </span>
          <span className="flex items-center gap-3">
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-body-sm font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm"
            >
              Privacy
            </a>
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="text-body-sm font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm"
            >
              Terms
            </a>
            <span className="font-mono text-mono-sm tabular-mono">v1.0.0</span>
          </span>
        </footer>
      </div>
    </div>
  );
}
