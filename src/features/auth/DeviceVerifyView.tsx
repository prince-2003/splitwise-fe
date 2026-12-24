import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { LoginOutcome } from "@/store/types";
import { useAppStore } from "@/store";
import { ApprovalCard } from "@/features/auth/ApprovalCard";
import { BackupCodeForm } from "@/features/auth/BackupCodeForm";
import { EmailCodeSession } from "@/features/auth/EmailCodeSession";
import { PasskeySignInButton } from "@/features/auth/PasskeySignInButton";
import { RecoveryEmailForm } from "@/features/auth/RecoveryEmailForm";
import { QUIET_LINK } from "@/features/auth/welcome/shared";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { api } from "@/lib/api";
import { isPasskeySupported, signInWithRecoveryEmail } from "@/lib/accountRecovery";
import { SUPPORT_EMAIL } from "@/lib/env";

export interface DeviceVerifyViewProps {
  onSwitchAccount?: () => void;
  onUnlocked?: () => void;
  onDismiss?: () => void;
  /** This browser lost its key (not removed by anyone): say so instead. */
  unconfirmed?: boolean;
}

type Step = "passkey" | "approve" | "code" | "backup" | "recovery" | "support" | "more";

/** The same order for everyone: until something is proven, nothing here says what the account has. */
const ORDER: Step[] = ["passkey", "approve", "code", "backup", "recovery", "support"];

const COPY: Record<Step, { title: string; text: string }> = {
  passkey: { title: "Use your passkey", text: "Your fingerprint, face or screen lock." },
  approve: {
    title: "Approve on another device",
    text: "Have a signed-in device? Enter this code on it.",
  },
  code: { title: "Use your email", text: "We send a code to your account's email address." },
  backup: { title: "Use a backup code", text: "One of the codes you saved from the Devices page." },
  recovery: {
    title: "Use your recovery email",
    text: "You don't need access to your main email for this.",
  },
  support: { title: "Contact support", text: "" },
  more: {
    title: "One more step",
    text: "Your email is confirmed. This account has extra protection, so use one of these too.",
  },
};

/** Signing in to a known address, one way per screen. After a right code from the main inbox: only what the account has. */
export function DeviceVerifyView({
  onSwitchAccount,
  onUnlocked,
  onDismiss,
  unconfirmed = false,
}: DeviceVerifyViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const pendingApprovalRequest = useAppStore((s) => s.pendingApprovalRequest);
  const approvalStatus = useAppStore((s) => s.approvalStatus);
  const oneMoreStep = useAppStore((s) => s.oneMoreStep);
  const noDeviceLeft = useAppStore((s) => s.noDeviceLeft);
  const resendOutgoingApproval = useAppStore((s) => s.resendOutgoingApproval);
  const switchAccountCleanly = useAppStore((s) => s.switchAccountCleanly);
  const loginUser = useAppStore((s) => s.loginUser);
  const heldCount = useAppStore(
    (s) => s.heldChanges[s.currentUser?.id ?? ""]?.pendingQueue.length ?? 0
  );
  const email = currentUser?.email ?? "";
  const name = currentUser?.name ?? "";

  const passkeySupported = isPasskeySupported();
  const steps = passkeySupported ? ORDER : ORDER.slice(1);
  const [step, setStep] = useState<Step>(() =>
    oneMoreStep
      ? "more"
      : noDeviceLeft
        ? "code"
        : // "" comes from the sign-in screen, where the passkey was already offered.
        pendingApprovalRequest || approvalStatus || currentUser?.id === ""
        ? "approve"
        : steps[0]
  );
  useEffect(() => {
    if (oneMoreStep) setStep("more");
  }, [oneMoreStep]);

  const [asking, setAsking] = useState(false);
  const goTo = (next: Step) => {
    setStep(next);
    // Reaching this step is what alerts the user's devices, never just opening the app.
    if (next === "approve" && !pendingApprovalRequest && !asking) {
      setAsking(true);
      void resendOutgoingApproval().finally(() => setAsking(false));
    }
  };

  // The button that led here is gone: hand focus to the new screen, unless it has a field of its own.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) headingRef.current?.focus();
  }, [step]);
  const at = steps.indexOf(step);

  const finishEmailCode = useCallback(
    async (emailProofToken: string, opts: { replaceExistingDevices: boolean }) =>
      loginUser(name, email, {
        emailProofToken,
        replaceExistingDevices: opts.replaceExistingDevices,
      }),
    [loginUser, name, email]
  );
  // After "needs_approval" the store has `oneMoreStep`, which moves this screen on.
  const handleEmailCodeDone = (outcome?: LoginOutcome) => {
    if (outcome !== "needs_approval") onUnlocked?.();
  };

  const option = (icon: Parameters<typeof Icon>[0]["name"], label: string, to: Step) => (
    <Button
      type="button"
      variant="secondary"
      onClick={() => goTo(to)}
      className="w-full min-h-tap-lg"
    >
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </Button>
  );

  const renderStep = (): ReactNode => {
    switch (step) {
      case "passkey":
        return <PasskeySignInButton email={email || undefined} onSuccess={onUnlocked} />;
      case "approve":
        return <ApprovalCard asking={asking} />;
      case "code":
        return (
          <EmailCodeSession
            email={email}
            purpose="sign_in"
            finish={finishEmailCode}
            onApproveElsewhere={async () => goTo("approve")}
            onComplete={handleEmailCodeDone}
          />
        );
      case "backup":
        return <BackupCodeForm email={email} onSuccess={onUnlocked} />;
      case "recovery":
        return (
          <RecoveryEmailForm
            intro="Enter the recovery email you added to this account."
            sentText="If that's the recovery email for this account, we sent a code to it."
            finishingText="Code accepted. Signing you in..."
            request={(recoveryEmail) => api.requestRecoverySignIn({ email, recoveryEmail })}
            verify={async (recoveryEmail, code) =>
              (await api.verifyRecoverySignIn({ email, recoveryEmail, code })).recoveryProofToken
            }
            finish={async (recoveryEmail, recoveryProofToken) => {
              await signInWithRecoveryEmail({ email, recoveryEmail, recoveryProofToken });
            }}
            onDone={() => onUnlocked?.()}
          />
        );
      case "support":
        return (
          <div className="space-y-3 text-body-md text-light-on-surface">
            {SUPPORT_EMAIL ? (
              <p>
                Write to{" "}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-semibold underline underline-offset-4 break-all"
                >
                  {SUPPORT_EMAIL}
                </a>{" "}
                from your account&apos;s email address if you can, and say what you have lost. Never
                send a code or a password.
              </p>
            ) : (
              <p>
                Without one of the other steps we can&apos;t confirm that this account is yours, so
                we can&apos;t sign you in.
              </p>
            )}
            <p className="text-light-on-surface-muted">
              Your groups keep their records. Anyone in them can invite you again with another email
              address.
            </p>
          </div>
        );
      case "more":
        return (
          <div className="flex flex-col gap-2">
            {oneMoreStep?.passkey &&
              (passkeySupported ? (
                option("key", "Use your passkey", "passkey")
              ) : (
                <p className="text-body-sm text-light-on-surface-muted">
                  Your passkey doesn&apos;t work in this browser. Open Splitr in Chrome or Safari to
                  use it.
                </p>
              ))}
            {oneMoreStep?.otherDevice && option("devices", "Approve on another device", "approve")}
            {oneMoreStep?.backupCode && option("lock_open", "Use a backup code", "backup")}
            {oneMoreStep?.recoveryEmail && option("shield", "Use your recovery email", "recovery")}
          </div>
        );
    }
  };

  const next: { label: string; to: Step } | null = oneMoreStep
    ? step === "more"
      ? { label: "I can't use any of these", to: "support" }
      : { label: "Try another way", to: "more" }
    : step === "approve"
      ? null // the button under the code takes its place
      : step === "support"
        ? { label: "Start again", to: steps[0] }
        : { label: "Try another way", to: steps[at + 1] };

  const firstScreen = unconfirmed && !oneMoreStep && at === 0;

  return (
    <div className="min-h-screen bg-alabaster bg-ledger-paper text-light-on-surface">
      <div className="min-h-screen w-full max-w-[480px] md:max-w-[1280px] mx-auto px-4 md:px-6 py-6 flex flex-col justify-between gap-5">
        <header className="flex items-center pt-2 md:pt-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} className="md:w-10 md:h-10" />
            <span className="text-title-md font-semibold text-light-on-surface tracking-tight">
              Splitr
            </span>
          </div>
        </header>

        <main className="flex-1 flex flex-col items-center justify-start pt-[clamp(1rem,4dvh,3rem)] pb-6">
          <div className="w-full max-w-[480px] flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:text-center">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="text-headline-lg font-bold text-light-on-surface text-balance focus:outline-none"
              >
                {firstScreen ? "This browser needs to confirm it's you" : COPY[step].title}
              </h1>
              {(firstScreen || COPY[step].text) && (
                <p className="text-body-md text-light-on-surface-muted text-pretty">
                  {firstScreen
                    ? "Its saved sign-in is gone. Your account and groups are safe."
                    : COPY[step].text}
                </p>
              )}
              {email && (
                <p className="text-body-sm text-light-on-surface-muted mt-0.5 break-all">{email}</p>
              )}
              {unconfirmed && heldCount > 0 && (
                <p className="text-body-sm text-light-on-surface mt-0.5">
                  {heldCount === 1
                    ? "1 change that isn't synced yet is kept here and sent once you're back in."
                    : `${heldCount} changes that aren't synced yet are kept here and sent once you're back in.`}
                </p>
              )}
            </div>

            {renderStep()}

            {step === "approve" && !oneMoreStep && option("shield", "Email me a code instead", "code")}

            <div className="flex flex-col items-center gap-0.5 text-center">
              {next && (
                <button type="button" onClick={() => goTo(next.to)} className={QUIET_LINK}>
                  {next.label}
                </button>
              )}
              {!oneMoreStep && at > 0 && step !== "support" && (
                <button
                  type="button"
                  onClick={() => goTo(steps[at - 1])}
                  className={`${QUIET_LINK} no-underline text-light-on-surface-muted hover:text-light-on-surface`}
                >
                  Back
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center text-center text-body-sm text-light-on-surface-muted">
              {onDismiss && currentUser?.id !== "" && (
                <>
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="min-h-tap px-3 rounded-md font-semibold hover:text-light-on-surface cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    {currentUser ? "Browse read-only" : "Back"}
                  </button>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <button
                type="button"
                onClick={() => void switchAccountCleanly().then(() => onSwitchAccount?.())}
                className="min-h-tap px-3 rounded-md font-semibold hover:text-light-on-surface cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                Use another account
              </button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
