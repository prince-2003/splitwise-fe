import { motion } from "motion/react";
import { useAppStore } from "@/store";
import { EmailCodeFlow } from "@/features/auth/EmailCodeFlow";
import { startEmailCode } from "@/features/auth/emailCode";
import { RecoveryCodeModal } from "@/features/auth/RecoveryCodeModal";
import { BrandLogo } from "@/components/BrandLogo";
import { Card } from "@/components/Card";
import { EASE_TACTILE } from "@/components/motion";
import {
  isPasskeyCancelledError,
  isPasskeySupported,
  loginWithPasskey,
} from "@/lib/accountRecovery";
import { AccountChoice } from "@/features/auth/welcome/AccountChoice";
import { CreateAccountForm } from "@/features/auth/welcome/CreateAccountForm";
import { SignInForm } from "@/features/auth/welcome/SignInForm";
import { SignInLinkForm } from "@/features/auth/welcome/SignInLinkForm";
import { WelcomeHero } from "@/features/auth/welcome/WelcomeHero";
import { useCallback, useEffect, useState, type FormEvent } from "react";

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
      setError("You're offline. Reconnect to sign in with a passkey.");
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

        </header>

        {/* Main Content: Centered on Mobile & Desktop; bottom-anchored recovery tray prevents vertical layout shifts */}
        <main className="flex-1 min-h-0 flex flex-col justify-center pt-[clamp(0.5rem,1.5dvh,1.25rem)] pb-[clamp(2.75rem,6dvh,3.75rem)] md:grid md:grid-cols-12 md:items-center md:gap-8 lg:gap-12 md:py-4 md:overflow-y-auto no-scrollbar">
          <WelcomeHero />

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
                <SignInLinkForm
                  link={recoveryLink}
                  setLink={setRecoveryLink}
                  error={recoveryError}
                  unlocking={unlocking}
                  onSubmit={handleUnlockSubmit}
                  onBack={() => setRecoveryMode(false)}
                />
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
                <AccountChoice
                  inviteContext={inviteContext}
                  remembered={rememberedList}
                  switchingId={switchingId}
                  error={error}
                  onSwitch={(id) => void handleSwitchRemembered(id)}
                  onChoose={chooseMode}
                />
              ) : mode === "new" ? (
                <CreateAccountForm
                  name={name}
                  setName={setName}
                  email={email}
                  setEmail={setEmail}
                  error={error}
                  submitting={submitting}
                  onSubmit={handleSubmit}
                  onBack={() => chooseMode("choose")}
                />
              ) : (
                <SignInForm
                  email={email}
                  setEmail={setEmail}
                  error={error}
                  submitting={submitting}
                  passkeySupported={passkeySupported}
                  passkeyLoading={passkeyLoading}
                  onSubmit={handleExistingSubmit}
                  onPasskey={() => void handlePasskeySignIn()}
                  onBackupCode={() => setBackupCodeOpen(true)}
                  onPasteLink={handlePairTrigger}
                  onBack={() => chooseMode("choose")}
                />
              )}
            </Card>

          </motion.section>
        </main>

        <RecoveryCodeModal
          isOpen={backupCodeOpen}
          onClose={() => setBackupCodeOpen(false)}
          initialEmail={email.trim()}
          onSuccess={onSuccess}
        />

        {/* Desktop Footer */}
        <footer className="hidden md:flex items-center justify-end text-light-on-surface-muted border-t border-warm-stone pt-4 mt-auto shrink-0">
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
          </span>
        </footer>
      </div>
    </div>
  );
}
