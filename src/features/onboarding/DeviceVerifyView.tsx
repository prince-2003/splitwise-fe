import { useCallback, useState, type FormEvent } from "react";
import type { LoginOutcome } from "@/core/store/types";
import { motion } from "motion/react";
import { getDeviceLabel } from "@/core/deviceAuth";
import { useAppStore } from "@/core/store";
import { EmailCodeSession } from "@/features/onboarding/EmailCodeSession";
import { RecoveryCodeModal } from "@/features/onboarding/RecoveryCodeModal";
import { Badge } from "@/ui/Badge";
import { BrandLogo } from "@/ui/BrandLogo";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { SNAPPY_SPRING, staggerDelay } from "@/ui/motion";
import {
  isPasskeyCancelledError,
  isPasskeySupported,
  loginWithPasskey,
} from "@/utils/accountRecovery";

export interface DeviceVerifyViewProps {
  wsConnected?: boolean;
  onCreateGroup?: () => void;
  onSwitchAccount?: () => void;
  onUnlocked?: () => void;
  onDismiss?: () => void;
}

function formatApprovalCode(raw?: string | null): string {
  if (!raw) return "••• •••";
  const cleaned = raw.replace(/\s+/g, "").toUpperCase();
  if (cleaned.length === 6) {
    return `${cleaned.slice(0, 3)} ${cleaned.slice(3, 6)}`;
  }
  return cleaned;
}

export function DeviceVerifyView({
  wsConnected = false,
  onSwitchAccount,
  onUnlocked,
  onDismiss,
}: DeviceVerifyViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const isOnline = useAppStore((s) => s.isOnline);
  const pendingApprovalRequest = useAppStore((s) => s.pendingApprovalRequest);
  const approvalStatus = useAppStore((s) => s.approvalStatus);
  const resendOutgoingApproval = useAppStore((s) => s.resendOutgoingApproval);
  const switchAccountCleanly = useAppStore((s) => s.switchAccountCleanly);
  const unlockWithLinkUrl = useAppStore((s) => s.unlockWithLinkUrl);
  const loginUser = useAppStore((s) => s.loginUser);
  const pushToast = useAppStore((s) => s.pushToast);

  const [resending, setResending] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyError, setPasskeyError] = useState("");
  const [backupCodeOpen, setBackupCodeOpen] = useState(false);
  const [emailCodeOpen, setEmailCodeOpen] = useState(false);
  const [emailCodeNotice, setEmailCodeNotice] = useState("");

  const passkeySupported = isPasskeySupported();

  const handleResend = async () => {
    if (resending) return;
    setResending(true);
    try {
      await resendOutgoingApproval();
    } finally {
      setResending(false);
    }
  };

  const handleSwitchAccount = () => {
    void switchAccountCleanly().then(() => {
      onSwitchAccount?.();
    });
  };

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLinkError("");
    if (!linkInput.trim()) {
      setLinkError("Please paste an invite or recovery link.");
      return;
    }
    setUnlocking(true);
    try {
      await unlockWithLinkUrl(linkInput);
      setLinkInput("");
      onUnlocked?.();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not unlock with that link.";
      setLinkError(msg);
      pushToast(msg, "error");
    } finally {
      setUnlocking(false);
    }
  };

  const handlePasskeySignIn = async () => {
    if (passkeyLoading) return;
    setPasskeyError("");
    if (!isOnline) {
      setPasskeyError("You are offline — reconnect to sign in with a passkey.");
      return;
    }
    setPasskeyLoading(true);
    try {
      await loginWithPasskey(currentUser?.email);
      onUnlocked?.();
    } catch (err) {
      if (isPasskeyCancelledError(err)) {
        return;
      }
      const msg =
        err instanceof Error ? err.message : "Could not sign in with passkey.";
      setPasskeyError(msg);
      pushToast(msg, "error");
    } finally {
      setPasskeyLoading(false);
    }
  };

  // Last resort: an emailed code. A verified account still answers "needs
  // approval" (the inbox alone never takes over an account with credentials).
  const finishEmailCode = useCallback(
    async (
      emailProofToken: string,
      opts: { replaceExistingDevices: boolean }
    ) =>
      loginUser(currentUser?.name ?? "", currentUser?.email ?? "", {
        emailProofToken,
        replaceExistingDevices: opts.replaceExistingDevices,
      }),
    [loginUser, currentUser?.name, currentUser?.email]
  );

  const handleEmailCodeDone = (outcome?: LoginOutcome) => {
    setEmailCodeOpen(false);
    if (outcome === "needs_approval") {
      setEmailCodeNotice(
        "This account needs approval from one of your devices, a passkey or a recovery code."
      );
      return;
    }
    onUnlocked?.();
  };

  const formattedCode = formatApprovalCode(pendingApprovalRequest?.code);
  const cleanedCode =
    pendingApprovalRequest?.code?.replace(/\s+/g, "").toUpperCase() ?? "";
  const hasSixDigitCode = cleanedCode.length === 6;
  const deviceLabel = getDeviceLabel();

  const renderApprovalStatus = () => {
    if (!isOnline) {
      return (
        <div
          className="flex items-center gap-2.5 text-amber-tint"
          role="status"
          aria-live="polite"
        >
          <span className="w-2 h-2 rounded-full bg-amber shrink-0" aria-hidden="true" />
          <span className="text-body-sm text-warm-stone">
            You are offline — reconnect to send or receive device approval.
          </span>
        </div>
      );
    }

    if (approvalStatus === "expired") {
      return (
        <div
          className="flex items-center gap-2.5"
          role="status"
          aria-live="polite"
        >
          <Icon name="warning" size={16} className="text-amber shrink-0" />
          <span className="text-body-sm text-warm-stone">
            Code expired — tap Resend to generate a fresh 6-digit approval code.
          </span>
        </div>
      );
    }

    if (approvalStatus === "denied") {
      return (
        <div
          className="flex items-center gap-2.5"
          role="status"
          aria-live="polite"
        >
          <Icon name="error" size={16} className="text-coral shrink-0" />
          <span className="text-body-sm text-coral-tint">
            Sign-in request was denied on your other device. Tap Resend to try
            again.
          </span>
        </div>
      );
    }

    if (approvalStatus === "no_device") {
      return (
        <div
          className="flex items-center gap-2.5"
          role="status"
          aria-live="polite"
        >
          <Icon name="info" size={16} className="text-warm-stone shrink-0" />
          <span className="text-body-sm text-warm-stone">
            No verified device found yet for{" "}
            {currentUser?.email || "this account"}. Open or paste your group
            invite link below.
          </span>
        </div>
      );
    }

    return (
      <div
        className="flex items-center justify-between gap-3"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full bg-amber shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <span className="text-body-sm text-warm-stone block truncate">
              Waiting for approval from your other device…
            </span>
            <span className="text-caption leading-4 text-warm-stone/75 block truncate">
              Requesting from {deviceLabel}
            </span>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-caption leading-4 font-mono tabular-mono shrink-0 ${
            wsConnected
              ? "bg-amber-tint text-on-amber-tint"
              : "bg-light-secondary text-warm-stone"
          }`}
        >
          {wsConnected ? "Live" : "Polling"}
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-alabaster bg-ledger-paper text-light-on-surface">
      <div className="min-h-screen w-full max-w-[480px] md:max-w-[1280px] mx-auto px-4 md:px-6 py-6 flex flex-col justify-between gap-5">
        {/* Top Brand Header */}
        <header className="flex items-center justify-between pt-2 md:pt-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} className="md:w-10 md:h-10" />
            <span className="text-title-md font-semibold text-light-on-surface tracking-tight">
              Splitr
            </span>
          </div>

          <Badge variant="amber" size="md">
            <Icon name="lock" size={14} />
            <span>New device</span>
          </Badge>
        </header>

        {/* Top-Anchored Security Verification Column */}
        <main className="flex-1 flex flex-col items-center justify-start pt-[clamp(1rem,4dvh,3rem)] pb-6">
          <div className="w-full max-w-[480px] flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:text-center">
              <h1 className="text-headline-lg font-bold text-light-on-surface">
                Confirm it&apos;s you
              </h1>
              <p className="text-body-md text-light-on-surface-muted text-pretty">
                Enter this code on your other signed-in device to load your
                groups and balances.
              </p>
              {currentUser?.email && (
                <p className="text-body-sm text-light-on-surface-muted font-mono tabular-mono mt-0.5">
                  {currentUser.email}
                </p>
              )}
            </div>

            {/* Obsidian 6-Digit Approval Card */}
            <Card variant="obsidian" padding="lg" className="p-4 sm:p-6 flex flex-col gap-5">
              <header className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-6 h-6 shrink-0">
                    <Icon
                      name="verified_user"
                      size={20}
                      className="text-on-obsidian"
                    />
                  </span>
                  <span className="text-label-sm font-semibold text-warm-stone">
                    6-digit confirmation code
                  </span>
                </div>
                {approvalStatus && approvalStatus !== "waiting" && (
                  <Badge
                    variant={
                      approvalStatus === "denied" ? "coral" : "amber"
                    }
                    size="sm"
                  >
                    {approvalStatus === "expired"
                      ? "Expired"
                      : approvalStatus === "denied"
                        ? "Denied"
                        : "No device"}
                  </Badge>
                )}
              </header>

              <div className="bg-light-secondary rounded-lg py-6 px-4 flex items-center justify-center">
                {hasSixDigitCode ? (
                  <span
                    key={cleanedCode}
                    className="font-mono text-mono-xl font-bold text-on-obsidian tracking-widest tabular-mono select-all inline-flex items-center whitespace-pre"
                  >
                    <motion.span
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...SNAPPY_SPRING, delay: staggerDelay(0, 0.06) }}
                    >
                      {cleanedCode.slice(0, 3)}
                    </motion.span>
                    {" "}
                    <motion.span
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...SNAPPY_SPRING, delay: staggerDelay(1, 0.06) }}
                    >
                      {cleanedCode.slice(3, 6)}
                    </motion.span>
                  </span>
                ) : (
                  <span className="font-mono text-mono-xl font-bold text-on-obsidian tracking-widest tabular-mono select-all">
                    {formattedCode}
                  </span>
                )}
              </div>

              <div className="min-h-[40px] flex flex-col justify-center">
                {renderApprovalStatus()}
              </div>

              <footer className="flex items-center justify-between pt-3 border-t border-light-secondary">
                <button
                  type="button"
                  onClick={() => void handleResend()}
                  disabled={!isOnline || resending}
                  className="min-h-[48px] px-2 rounded-md text-label-lg font-semibold text-on-obsidian underline decoration-warm-stone underline-offset-4 hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
                >
                  {resending ? "Sending..." : "Resend"}
                </button>
                <button
                  type="button"
                  disabled={passkeyLoading || unlocking}
                  onClick={handleSwitchAccount}
                  className="min-h-[48px] px-2 rounded-md inline-flex items-center text-label-lg font-semibold text-warm-stone hover:text-on-obsidian cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
                >
                  Switch account
                </button>
              </footer>
            </Card>

            {/* Quiet Consolidated Alternative Recovery Section */}
            <section
              aria-label="Alternative sign-in and recovery"
              className="rounded-xl border border-warm-stone bg-light-surface-card/80 p-4 sm:p-5 space-y-4"
            >
              <div className="space-y-3">
                <h2 className="text-label-lg font-semibold text-light-on-surface">
                  Don&apos;t have your other device handy?
                </h2>

                {passkeySupported && (
                  <div className="space-y-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      loading={passkeyLoading}
                      loadingText="Checking passkey..."
                      disabled={!isOnline || passkeyLoading || unlocking}
                      onClick={() => void handlePasskeySignIn()}
                      className="w-full min-h-[48px]"
                    >
                      <Icon name="key" size={16} />
                      <span>Sign in with Passkey</span>
                    </Button>
                    <p className="text-label-sm text-light-on-surface-muted text-center">
                      Passkey on your phone? Tap &lsquo;Use a phone or
                      tablet&rsquo; to scan a quick QR code.
                    </p>
                  </div>
                )}

                {passkeyError && (
                  <p role="alert" className="text-body-sm text-light-error">
                    {passkeyError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={passkeyLoading || unlocking}
                  onClick={() => setBackupCodeOpen(true)}
                  className="min-h-[44px] w-full rounded-full border border-warm-stone bg-alabaster px-4 text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <Icon name="shield" size={15} />
                  <span>Use a backup code</span>
                </button>

                {emailCodeNotice && (
                  <p role="status" className="text-body-sm text-light-on-surface">
                    {emailCodeNotice}
                  </p>
                )}

                {currentUser?.email &&
                  (emailCodeOpen ? (
                    <div className="rounded-lg border border-warm-stone bg-alabaster p-3 space-y-2">
                      <EmailCodeSession
                        email={currentUser.email}
                        purpose="sign_in"
                        finish={finishEmailCode}
                        onApproveElsewhere={async () => setEmailCodeOpen(false)}
                        onComplete={handleEmailCodeDone}
                      />
                      <button
                        type="button"
                        onClick={() => setEmailCodeOpen(false)}
                        className="min-h-[44px] px-3 rounded-md text-body-sm font-semibold text-light-on-surface-muted underline underline-offset-4 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                      >
                        Back to approval
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!isOnline || passkeyLoading || unlocking}
                      onClick={() => {
                        setEmailCodeNotice("");
                        setEmailCodeOpen(true);
                      }}
                      className="min-h-[44px] w-full rounded-full border border-warm-stone bg-alabaster px-4 text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                    >
                      <Icon name="verified_user" size={15} />
                      <span>Email me a code instead</span>
                    </button>
                  ))}
              </div>

              <div className="pt-4 border-t border-warm-stone space-y-2.5">
                <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
                  Have an invite or sign-in link?
                </h2>
                <form
                  onSubmit={handleUnlockSubmit}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <label htmlFor="recovery-link" className="sr-only">
                    Paste invite or sign-in link
                  </label>
                  <input
                    id="recovery-link"
                    name="link"
                    type="text"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="Paste invite or sign-in link"
                    className="min-h-[48px] flex-1 min-w-0 rounded-full bg-alabaster border border-warm-stone px-4 font-mono text-base md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    loading={unlocking}
                    loadingText="Opening..."
                    disabled={unlocking || passkeyLoading || !linkInput.trim()}
                    className="shrink-0"
                  >
                    Continue
                  </Button>
                </form>
                {linkError && (
                  <p role="alert" className="text-body-sm text-light-error">
                    {linkError}
                  </p>
                )}
              </div>
            </section>

            {/* Quiet Fallback */}
            {onDismiss && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-center">
                <button
                  type="button"
                  disabled={passkeyLoading || unlocking}
                  onClick={onDismiss}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-md text-label-lg font-semibold text-light-on-surface-muted hover:text-light-on-surface cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <Icon name="arrow_back" size={16} />
                  <span>{currentUser ? "Browse read-only" : "Back"}</span>
                </button>
              </div>
            )}
          </div>
        </main>

        <footer className="hidden md:block text-center text-light-on-surface-muted">
          <span className="text-body-sm">
            Private, password-free device sign-in
          </span>
        </footer>
      </div>

      <RecoveryCodeModal
        isOpen={backupCodeOpen}
        onClose={() => setBackupCodeOpen(false)}
        initialEmail={currentUser?.email ?? ""}
        onSuccess={onUnlocked}
      />
    </div>
  );
}
