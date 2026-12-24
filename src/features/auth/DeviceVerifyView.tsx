import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import type { LoginOutcome } from "@/store/types";
import { motion } from "motion/react";
import { useAppStore } from "@/store";
import { EmailCodeSession } from "@/features/auth/EmailCodeSession";
import { RecoveryCodeModal } from "@/features/auth/RecoveryCodeModal";
import { RecoveryEmailSheet } from "@/features/auth/RecoveryEmailSheet";
import { Badge } from "@/components/Badge";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { SNAPPY_SPRING, staggerDelay } from "@/components/motion";
import {
  isPasskeyCancelledError,
  isPasskeySupported,
  loginWithPasskey,
} from "@/lib/accountRecovery";

export interface DeviceVerifyViewProps {
  wsConnected?: boolean;
  onCreateGroup?: () => void;
  onSwitchAccount?: () => void;
  onUnlocked?: () => void;
  onDismiss?: () => void;
  /** This browser lost its key (not removed by anyone): say so instead. */
  unconfirmed?: boolean;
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
  onSwitchAccount,
  onUnlocked,
  onDismiss,
  unconfirmed = false,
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
  const [recoveryEmailOpen, setRecoveryEmailOpen] = useState(false);
  const [emailCodeOpen, setEmailCodeOpen] = useState(false);
  const [emailCodeNotice, setEmailCodeNotice] = useState("");
  const [lostOpen, setLostOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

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
      setPasskeyError("You're offline. Reconnect to sign in with a passkey.");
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
        "This account needs approval from one of your devices, a passkey, a backup code or a recovery email."
      );
      return;
    }
    onUnlocked?.();
  };

  const formattedCode = formatApprovalCode(pendingApprovalRequest?.code);
  const cleanedCode =
    pendingApprovalRequest?.code?.replace(/\s+/g, "").toUpperCase() ?? "";
  const hasSixDigitCode = cleanedCode.length === 6;

  const renderApprovalStatus = () => {
    const line = (text: string, tone = "text-warm-stone", dot?: ReactNode) => (
      <div
        className="flex items-center justify-center gap-2"
        role="status"
        aria-live="polite"
      >
        {dot}
        <span className={`text-body-sm ${tone}`}>{text}</span>
      </div>
    );
    if (!isOnline) return line("You're offline.");
    if (approvalStatus === "expired") return line("Code expired.");
    if (approvalStatus === "denied") {
      return line("Request denied.", "text-coral-tint");
    }
    if (approvalStatus === "no_device") {
      return line("No signed-in device found.");
    }
    return line(
      "Waiting for approval…",
      "text-warm-stone",
      <span
        className="w-2 h-2 rounded-full bg-amber shrink-0 animate-pulse motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  };

  const showLost = lostOpen || approvalStatus === "no_device";
  const ROW =
    "min-h-tap px-3 rounded-md text-body-sm font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian";

  return (
    <div className="min-h-screen bg-alabaster bg-ledger-paper text-light-on-surface">
      <div className="min-h-screen w-full max-w-[480px] md:max-w-[1280px] mx-auto px-4 md:px-6 py-6 flex flex-col justify-between gap-5">
        {/* Top Brand Header */}
        <header className="flex items-center pt-2 md:pt-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} className="md:w-10 md:h-10" />
            <span className="text-title-md font-semibold text-light-on-surface tracking-tight">
              Splitr
            </span>
          </div>
        </header>

        {/* Top-Anchored Security Verification Column */}
        <main className="flex-1 flex flex-col items-center justify-start pt-[clamp(1rem,4dvh,3rem)] pb-6">
          <div className="w-full max-w-[480px] flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:text-center">
              <h1 className="text-headline-lg font-bold text-light-on-surface">
                {unconfirmed ? "This browser needs to confirm it's you" : "Approve this device"}
              </h1>
              <p className="text-body-md text-light-on-surface-muted text-pretty">
                Enter this code on a device where you&apos;re signed in.
              </p>
              {currentUser?.email && (
                <p className="text-body-sm text-light-on-surface-muted mt-0.5">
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
                    Approval code
                  </span>
                </div>
                {(approvalStatus === "expired" || approvalStatus === "denied") && (
                  <Badge
                    variant={
                      approvalStatus === "denied" ? "coral" : "amber"
                    }
                    size="sm"
                  >
                    {approvalStatus === "expired" ? "Expired" : "Denied"}
                  </Badge>
                )}
              </header>

              <div className="bg-light-secondary rounded-lg py-6 px-4 flex items-center justify-center">
                {hasSixDigitCode ? (
                  <span
                    key={cleanedCode}
                    className="font-mono text-mono-xl font-bold text-on-obsidian tracking-widest select-all inline-flex items-center whitespace-pre"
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
                  <span className="font-mono text-mono-xl font-bold text-on-obsidian tracking-widest select-all">
                    {formattedCode}
                  </span>
                )}
              </div>

              <div className="min-h-control flex flex-col justify-center">
                {renderApprovalStatus()}
              </div>

              <footer className="flex items-center justify-center pt-3 border-t border-light-secondary">
                <button
                  type="button"
                  onClick={() => void handleResend()}
                  disabled={!isOnline || resending}
                  className="min-h-tap-lg px-2 rounded-md text-label-lg font-semibold text-on-obsidian underline decoration-warm-stone underline-offset-4 hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
                >
                  {resending ? "Sending..." : "Resend"}
                </button>
              </footer>
            </Card>

            {passkeySupported && (
              <Button
                type="button"
                variant="secondary"
                loading={passkeyLoading}
                loadingText="Checking passkey..."
                disabled={!isOnline || passkeyLoading || unlocking}
                onClick={() => void handlePasskeySignIn()}
                className="w-full min-h-tap-lg"
              >
                <Icon name="key" size={16} />
                <span>Use a passkey</span>
              </Button>
            )}
            {passkeyError && (
              <p role="alert" className="text-body-sm text-light-error">
                {passkeyError}
              </p>
            )}

            <div className="flex flex-col items-center gap-0.5 text-center">
              <button
                type="button"
                aria-expanded={showLost}
                onClick={() => setLostOpen((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 min-h-tap px-3 rounded-md text-body-sm font-semibold text-light-on-surface cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <span>I don&apos;t have my devices</span>
                <Icon name={showLost ? "expand_less" : "expand_more"} size={16} />
              </button>

              {showLost && (
                <div className="w-full flex flex-col items-center gap-0.5">
                  {currentUser?.email && (
                    <button
                      type="button"
                      disabled={passkeyLoading || unlocking}
                      onClick={() => setRecoveryEmailOpen(true)}
                      className={ROW}
                    >
                      Use your recovery email
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={passkeyLoading || unlocking}
                    onClick={() => setBackupCodeOpen(true)}
                    className={ROW}
                  >
                    Use a backup code
                  </button>

                  {emailCodeNotice && (
                    <p role="status" className="text-body-sm text-light-on-surface">
                      {emailCodeNotice}
                    </p>
                  )}
                  {currentUser?.email &&
                    (emailCodeOpen ? (
                      <div className="w-full rounded-lg border border-warm-stone bg-alabaster p-3 space-y-2 text-left">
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
                          className="min-h-tap px-3 rounded-md text-body-sm font-semibold text-light-on-surface-muted underline underline-offset-4 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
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
                        className={ROW}
                      >
                        Email me a code
                      </button>
                    ))}
                  {currentUser?.email && !emailCodeOpen && (
                    <p className="-mt-2 text-caption text-light-on-surface-muted">
                      Only works if no device, passkey or backup code is left.
                    </p>
                  )}
                </div>
              )}

              {linkOpen ? (
                <div className="w-full space-y-2 text-left">
                  <form
                    onSubmit={handleUnlockSubmit}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <label htmlFor="recovery-link" className="sr-only">
                      Paste a sign-in link
                    </label>
                    <input
                      id="recovery-link"
                      name="link"
                      type="text"
                      autoFocus
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="Paste a sign-in link"
                      className="min-h-tap-lg flex-1 min-w-0 rounded-full bg-alabaster border border-warm-stone px-4 font-mono text-base md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
              ) : (
                <button
                  type="button"
                  disabled={passkeyLoading || unlocking}
                  onClick={() => setLinkOpen(true)}
                  className={ROW}
                >
                  Paste a sign-in link
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center text-center text-body-sm text-light-on-surface-muted">
              {onDismiss && (
                <>
                  <button
                    type="button"
                    disabled={passkeyLoading || unlocking}
                    onClick={onDismiss}
                    className="min-h-tap px-3 rounded-md font-semibold hover:text-light-on-surface cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    {currentUser ? "Browse read-only" : "Back"}
                  </button>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <button
                type="button"
                disabled={passkeyLoading || unlocking}
                onClick={handleSwitchAccount}
                className="min-h-tap px-3 rounded-md font-semibold hover:text-light-on-surface cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                Switch account
              </button>
            </div>

          </div>
        </main>
      </div>

      <RecoveryCodeModal
        isOpen={backupCodeOpen}
        onClose={() => setBackupCodeOpen(false)}
        initialEmail={currentUser?.email ?? ""}
        onSuccess={onUnlocked}
      />
      <RecoveryEmailSheet
        isOpen={recoveryEmailOpen}
        onClose={() => setRecoveryEmailOpen(false)}
        email={currentUser?.email ?? ""}
        onSuccess={onUnlocked}
      />
    </div>
  );
}
