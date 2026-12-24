import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { OneMoreStep } from "@/contract";
import { describeEmailError, emailErrorInfo } from "@/lib/api";
import { useAppStore } from "@/store";
import { EmailCodeSession } from "@/features/auth/EmailCodeSession";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";

type Phase = "intro" | "claiming" | "code" | "verify" | "mismatch";

const INPUT_CLASS =
  "min-h-tap-lg w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-base md:text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian";

/** "as***@gmail.com" -> does a full address plausibly match the hint? (The server decides for real.) */
function matchesMaskedEmail(email: string, masked: string): boolean {
  const m = /^(.*)\*\*\*@(.+)$/.exec(masked.trim().toLowerCase());
  if (!m) return true;
  const e = email.trim().toLowerCase();
  return e.startsWith(m[1]) && e.endsWith(`@${m[2]}`) && e.length > masked.length - 3;
}

/**
 * Accepting a claim (personal invite) link. A link only says WHICH seat, so
 * identity comes from either:
 * - this device already being signed in (the claim is signed by the account), or
 * - an email code for the invitee's inbox.
 * A recovery link made by the group owner always takes the email code.
 */
export function ClaimInviteSheet() {
  const claim = useAppStore((s) => s.pendingClaim);
  const setPendingClaim = useAppStore((s) => s.setPendingClaim);
  const completeClaim = useAppStore((s) => s.completeClaim);
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const switchAccountCleanly = useAppStore((s) => s.switchAccountCleanly);
  const startApprovalSignIn = useAppStore((s) => s.startApprovalSignIn);
  const confirmEmailVerification = useAppStore((s) => s.confirmEmailVerification);

  const [phase, setPhase] = useState<Phase>("intro");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [codeEmail, setCodeEmail] = useState("");
  const retryingRef = useRef(false);

  const isRecovery = claim?.linkToken !== undefined;
  const signedIn = !isRecovery && !!currentUser?.id && accountKeyTrusted;
  const claimKey = claim ? `${claim.groupId}:${claim.claimToken ?? claim.linkToken}` : "";

  useEffect(() => {
    setPhase("intro");
    setEmail("");
    setError("");
    setCodeEmail("");
  }, [claimKey]);

  // Signed claim for the account this device is signed in to.
  const claimSigned = useCallback(async () => {
    setError("");
    setPhase("claiming");
    try {
      await completeClaim();
    } catch (err) {
      const info = emailErrorInfo(err);
      if (info?.code === "CLAIM_REQUIRES_EMAIL_VERIFICATION") {
        setPhase("verify");
      } else if (
        info?.code === "CLAIM_ACCOUNT_MISMATCH" ||
        info?.code === "CLAIM_REQUIRES_DEVICE_APPROVAL"
      ) {
        setError(describeEmailError(err));
        setPhase("mismatch");
      } else {
        setError(describeEmailError(err));
        setPhase("intro");
      }
    }
  }, [completeClaim]);

  // After that sign-in finishes, retry the claim signed.
  useEffect(() => {
    if (!claim?.resumeSigned || !signedIn || retryingRef.current) return;
    retryingRef.current = true;
    setPendingClaim({ ...claim, resumeSigned: false });
    void claimSigned().finally(() => {
      retryingRef.current = false;
    });
  }, [claim, signedIn, setPendingClaim, claimSigned]);

  const routeToApproval = useCallback(
    async (inviteeEmail: string, oneMoreStep?: OneMoreStep) => {
      if (!claim) return;
      setPendingClaim({ ...claim, resumeSigned: true });
      await startApprovalSignIn(inviteeEmail, oneMoreStep);
    },
    [claim, setPendingClaim, startApprovalSignIn]
  );

  const finishWithProof = useCallback(
    async (
      emailProofToken: string,
      opts: { replaceExistingDevices: boolean }
    ) => {
      try {
        await completeClaim({
          emailProofToken,
          replaceExistingDevices: opts.replaceExistingDevices,
        });
      } catch (err) {
        const info = emailErrorInfo(err);
        if (info?.code === "CLAIM_REQUIRES_DEVICE_APPROVAL") {
          // The invitee has a protected account: finish signing in to it,
          // then the claim is retried signed.
          await routeToApproval(codeEmail, info.oneMoreStep);
          return;
        }
        throw err;
      }
    },
    [completeClaim, routeToApproval, codeEmail]
  );

  const finishVerify = useCallback(
    async (emailProofToken: string) => {
      await confirmEmailVerification(emailProofToken);
    },
    [confirmEmailVerification]
  );

  const handleSendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!claim) return;
    const typed = email.trim();
    if (!typed) {
      setError(
        isRecovery
          ? "Enter the email address you use in this group."
          : "Enter the email address this invite was sent to."
      );
      return;
    }
    if (!matchesMaskedEmail(typed, claim.maskedEmail)) {
      setError(`That doesn't match ${claim.maskedEmail}. Check the address.`);
      return;
    }
    setError("");
    setCodeEmail(typed);
    setPhase("code");
  };

  const handleSwitchAccount = async () => {
    setError("");
    try {
      await switchAccountCleanly();
      setPhase("intro");
    } catch (err) {
      setError(describeEmailError(err));
    }
  };

  // While the user signs in on the sign-in screens the sheet steps aside.
  const hidden = !claim || (!!claim.resumeSigned && !signedIn);

  return (
    <BottomSheet
      isOpen={!hidden}
      onClose={() => setPendingClaim(null)}
      title={isRecovery ? "Restore your access" : "Accept your invite"}
      maxWidthClass="md:max-w-[440px]"
    >
      {claim && (
        <div className="p-4 sm:p-5 space-y-4" data-testid="claim-invite-sheet">
          <p className="text-body-md text-light-on-surface">
            This {isRecovery ? "link" : "invite"} is for{" "}
            <strong className="font-semibold">{claim.maskedEmail}</strong>
            {claim.inviteeName ? ` (${claim.inviteeName})` : ""}.
          </p>

          {phase === "intro" && signedIn && (
            <div className="space-y-3">
              <p className="text-body-sm text-light-on-surface-muted">
                You&apos;re signed in as{" "}
                <strong className="font-semibold text-light-on-surface">
                  {currentUser?.email}
                </strong>
                . If that&apos;s the invited address, accept to join.
              </p>
              {error && (
                <p role="alert" className="text-body-sm text-light-error">
                  {error}
                </p>
              )}
              <Button
                type="button"
                variant="primary"
                onClick={() => void claimSigned()}
                className="w-full min-h-tap-lg"
              >
                Accept invite
              </Button>
            </div>
          )}

          {phase === "intro" && !signedIn && (
            <form onSubmit={handleSendCode} className="space-y-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="claim-email"
                  className="text-label-sm font-semibold text-light-on-surface"
                >
                  Type the full email address
                </label>
                <input
                  id="claim-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={claim.maskedEmail}
                  required
                  className={INPUT_CLASS}
                />
                <span className="text-body-sm text-light-on-surface-muted">
                  We&apos;ll email a 6-digit code to confirm it&apos;s yours.
                </span>
              </div>
              {error && (
                <p role="alert" className="text-body-sm text-light-error">
                  {error}
                </p>
              )}
              <Button type="submit" variant="primary" className="w-full min-h-tap-lg">
                Email me a code
              </Button>
            </form>
          )}

          {phase === "claiming" && (
            <p role="status" className="text-body-sm text-light-on-surface-muted">
              Accepting your invite...
            </p>
          )}

          {phase === "code" && codeEmail && (
            <EmailCodeSession
              key={codeEmail}
              email={codeEmail}
              purpose={isRecovery ? "group_recovery" : "sign_in"}
              finish={finishWithProof}
              onApproveElsewhere={isRecovery ? undefined : () => routeToApproval(codeEmail)}
              onComplete={() => {}}
              onChangeEmail={() => setPhase("intro")}
            />
          )}

          {phase === "verify" && currentUser?.email && (
            <div className="space-y-2">
              <p className="text-body-sm text-light-on-surface-muted">
                Verify your email first, then your invite is accepted.
              </p>
              <EmailCodeSession
                email={currentUser.email}
                purpose="verify_email"
                finish={finishVerify}
                onComplete={() => void claimSigned()}
              />
            </div>
          )}

          {phase === "mismatch" && (
            <div className="space-y-3">
              {error && (
                <p role="alert" className="text-body-sm text-light-error">
                  {error}
                </p>
              )}
              <p className="text-body-sm text-light-on-surface-muted">
                You&apos;re signed in as {currentUser?.email}. Switch account to
                accept this invite as the invited person; your current account
                stays signed in on this device.
              </p>
              <Button
                type="button"
                variant="primary"
                onClick={() => void handleSwitchAccount()}
                className="w-full min-h-tap-lg"
              >
                Switch account
              </Button>
            </div>
          )}

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => setPendingClaim(null)}
              className="min-h-tap px-3 rounded-md text-body-sm font-semibold text-light-on-surface-muted underline underline-offset-4 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Not now
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
