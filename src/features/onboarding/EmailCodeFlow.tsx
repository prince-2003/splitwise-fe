import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  api,
  describeEmailError,
  emailErrorInfo,
  type EmailCodePurpose,
  type EmailErrorInfo,
} from "@/lib/api";
import type { LoginOutcome } from "@/store/types";
import { startEmailCode } from "@/features/onboarding/emailCode";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";

export interface EmailCodeFlowProps {
  email: string;
  purpose?: EmailCodePurpose;
  /** Sends the code again. Defaults to the sign-in / verify-email codes. */
  request?: () => Promise<{ resendAfterSeconds?: number }>;
  /** Checks the code and returns the token for `finish`. Same default. */
  verify?: (code: string) => Promise<string>;
  /** Replaces "Code sent to <email>". */
  sentText?: ReactNode;
  /** Shown while `finish` runs. */
  finishingText?: string;
  /** Seconds before "Resend" unlocks (from the request response). */
  initialCooldownSeconds?: number;
  /** Shown above the input, e.g. "We already sent a code a moment ago." */
  initialNotice?: string;
  /**
   * Runs once the code is verified. Receives the single-use proof token
   * (kept in memory only). May throw an ApiError; the 409
   * EMAIL_ACCOUNT_HAS_OTHER_DEVICES case opens the confirmation step.
   */
  finish: (
    emailProofToken: string,
    opts: { replaceExistingDevices: boolean }
  ) => Promise<LoginOutcome | void>;
  /** "Approve from another device" (existing approval flow). Omit when not applicable. */
  onApproveElsewhere?: () => Promise<void>;
  /** `needs_approval`: the proof was valid but this account needs approval from one of its devices. */
  onComplete: (outcome?: LoginOutcome) => void;
  /** Offer "Change email". Omit when the email is fixed (signed-in account). */
  onChangeEmail?: () => void;
}

type Phase = "code" | "finishing" | "otherDevices";

const CODE_LENGTH = 6;

const INPUT_CLASS =
  "min-h-[56px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-center font-mono text-mono-xl leading-none tracking-[0.5em] text-light-on-surface placeholder:text-light-on-surface-muted placeholder:tracking-[0.5em] focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20";

const LINK_BUTTON_CLASS =
  "inline-flex items-center justify-center min-h-tap md:min-h-control-sm px-3 rounded-md text-body-sm font-semibold cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian";

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * "Enter the 6-digit code we emailed to <email>" step, plus the follow-up
 * screens for what happens next. The code and the proof token live only in
 * this component's memory: they are never persisted, logged or put in a URL.
 */
export function EmailCodeFlow({
  email,
  purpose = "sign_in",
  request,
  verify = async (code) => (await api.verifyEmailCode(email, code, purpose)).emailProofToken,
  sentText,
  finishingText = "Email verified. Signing you in...",
  initialCooldownSeconds = 60,
  initialNotice = "",
  finish,
  onApproveElsewhere,
  onComplete,
  onChangeEmail,
}: EmailCodeFlowProps) {
  const inputId = useId();
  const errorId = useId();
  const [phase, setPhase] = useState<Phase>("code");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [deadline, setDeadline] = useState(
    () => Date.now() + initialCooldownSeconds * 1000
  );
  const [now, setNow] = useState(() => Date.now());
  const [finishError, setFinishError] = useState("");
  const [otherDevices, setOtherDevices] = useState<EmailErrorInfo | null>(null);
  const [showReplace, setShowReplace] = useState(false);
  const [busyAction, setBusyAction] = useState<"approve" | "replace" | null>(
    null
  );
  const proofRef = useRef<string | null>(null);
  const lastReplaceRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      proofRef.current = null;
    };
  }, []);

  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (remaining <= 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [remaining <= 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const startCooldown = useCallback((seconds: number) => {
    const t = Date.now();
    setNow(t);
    setDeadline(t + seconds * 1000);
  }, []);

  const runFinish = useCallback(
    async (replaceExistingDevices: boolean) => {
      const token = proofRef.current;
      if (!token) return;
      lastReplaceRef.current = replaceExistingDevices;
      setPhase("finishing");
      setFinishError("");
      try {
        const outcome = await finish(token, { replaceExistingDevices });
        proofRef.current = null;
        onComplete(outcome ?? undefined);
      } catch (err) {
        if (!mountedRef.current) return;
        const info = emailErrorInfo(err);
        if (info?.code === "EMAIL_ACCOUNT_HAS_OTHER_DEVICES") {
          setOtherDevices(info);
          setPhase("otherDevices");
          return;
        }
        if (info?.code === "EMAIL_PROOF_INVALID") {
          proofRef.current = null;
          setPhase("code");
          setError(describeEmailError(err));
          return;
        }
        setFinishError(describeEmailError(err));
      }
    },
    [finish, onComplete]
  );

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (verifying || code.length !== CODE_LENGTH) return;
    setError("");
    setNotice("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("You're offline. Reconnect to verify your email.");
      return;
    }
    setVerifying(true);
    let token: string;
    try {
      token = await verify(code);
    } catch (err) {
      if (!mountedRef.current) return;
      const info = emailErrorInfo(err);
      setError(describeEmailError(err));
      if (
        info?.code === "EMAIL_CODE_EXPIRED" ||
        info?.code === "EMAIL_CODE_ATTEMPTS_EXCEEDED" ||
        info?.code === "EMAIL_CODE_INVALID"
      ) {
        setCode("");
      }
      setVerifying(false);
      return;
    }
    proofRef.current = token;
    setCode("");
    setVerifying(false);
    await runFinish(false);
  };

  const handleResend = async () => {
    if (resending || remaining > 0) return;
    setError("");
    setNotice("");
    setResending(true);
    const res = await startEmailCode(email, purpose, request);
    if (!mountedRef.current) return;
    setResending(false);
    if (res.kind === "sent") {
      setCode("");
      setNotice("We sent you a new code.");
      startCooldown(res.resendAfterSeconds);
    } else if (res.kind === "cooldown") {
      startCooldown(res.retryAfterSeconds);
      setNotice("A code was just sent. Check your inbox.");
    } else if (res.kind === "unsupported") {
      setError("Email codes aren't available right now. Please try again later.");
    } else {
      setError(res.message);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = digitsOnly(e.clipboardData.getData("text"));
    if (!pasted) return;
    e.preventDefault();
    setCode(pasted);
    setError("");
  };

  const handleApproveElsewhere = async () => {
    if (!onApproveElsewhere || busyAction) return;
    setBusyAction("approve");
    setError("");
    try {
      await onApproveElsewhere();
    } catch (err) {
      if (mountedRef.current) setError(describeEmailError(err));
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  };

  const handleReplace = async () => {
    if (busyAction) return;
    setBusyAction("replace");
    await runFinish(true);
    if (mountedRef.current) setBusyAction(null);
  };

  if (phase === "finishing") {
    return (
      <div className="space-y-3" data-testid="email-code-finishing">
        {finishError ? (
          <>
            <p role="alert" className="text-body-sm text-light-error">
              {finishError}
            </p>
            <Button
              type="button"
              variant="primary"
              onClick={() => void runFinish(lastReplaceRef.current)}
              className="w-full min-h-tap-lg"
            >
              Try again
            </Button>
            {onChangeEmail && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={onChangeEmail}
                  className={`${LINK_BUTTON_CLASS} text-light-on-surface-muted underline underline-offset-4`}
                >
                  Change email
                </button>
              </div>
            )}
          </>
        ) : (
          <p
            role="status"
            className="text-body-sm text-light-on-surface-muted text-center py-4"
          >
            {finishingText}
          </p>
        )}
      </div>
    );
  }

  if (phase === "otherDevices") {
    const n = otherDevices?.otherDeviceCount ?? 0;
    const extras: string[] = [];
    if ((otherDevices?.passkeyCount ?? 0) > 0) extras.push("passkeys");
    if (otherDevices?.hasRecoveryCodes) extras.push("backup codes");
    const deviceText =
      n > 0 ? plural(n, "other device", "other devices") : "other devices";
    return (
      <div className="space-y-4" data-testid="email-other-devices">
        <div>
          <h2 className="text-headline-md font-semibold text-light-on-surface">
            Already signed in elsewhere
          </h2>
          <p className="text-body-sm text-light-on-surface-muted mt-1">
            <strong className="font-semibold text-light-on-surface break-all">
              {email}
            </strong>{" "}
            is active on {deviceText}.
          </p>
        </div>

        {error && (
          <p role="alert" className="text-body-sm text-light-error">
            {error}
          </p>
        )}

        {onApproveElsewhere && (
          <Button
            type="button"
            variant="primary"
            loading={busyAction === "approve"}
            loadingText="Requesting approval..."
            disabled={busyAction !== null}
            onClick={() => void handleApproveElsewhere()}
            className="w-full min-h-tap-lg"
          >
            <Icon name="devices" size={16} />
            <span>Approve from another device</span>
          </Button>
        )}

        {!showReplace ? (
          <div className="text-center">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setShowReplace(true)}
              className={`${LINK_BUTTON_CLASS} text-light-on-surface-muted underline underline-offset-4`}
            >
              Sign out other devices instead
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-light-error/40 bg-light-surface-subtle p-3 space-y-2.5">
            <p className="text-body-sm text-light-on-surface">
              Other devices are signed out, passkeys, backup codes and any
              recovery email stop working{extras.length === 0 ? " (if any)" : ""},
              and your UPI ID is cleared.
            </p>
            <Button
              type="button"
              variant="danger"
              loading={busyAction === "replace"}
              loadingText="Signing out other devices..."
              disabled={busyAction !== null}
              onClick={() => void handleReplace()}
              className="w-full min-h-tap-lg"
            >
              Sign out others and continue
            </Button>
            <div className="text-center">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setShowReplace(false)}
                className={`${LINK_BUTTON_CLASS} text-light-on-surface-muted underline underline-offset-4`}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {onChangeEmail && (
          <div className="text-center">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onChangeEmail}
              className={`${LINK_BUTTON_CLASS} text-light-on-surface-muted underline underline-offset-4`}
            >
              Change email
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-[clamp(0.625rem,1.6dvh,1rem)]">
      <div>
        <h2 className="text-headline-md font-semibold text-light-on-surface">
          Check your email
        </h2>
        <p className="text-body-sm text-light-on-surface-muted mt-1">
          {sentText ?? (
            <>
              Code sent to{" "}
              <strong className="font-semibold text-light-on-surface break-all">
                {email}
              </strong>
            </>
          )}
        </p>
      </div>

      <form
        onSubmit={(e) => void handleVerify(e)}
        className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor={inputId}
            className="text-label-sm font-semibold text-light-on-surface"
          >
            6-digit code
          </label>
          <input
            id={inputId}
            name="one-time-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            autoFocus
            value={code}
            onChange={(e) => {
              setCode(digitsOnly(e.target.value));
              if (error) setError("");
            }}
            onPaste={handlePaste}
            placeholder="000000"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            disabled={verifying}
            className={INPUT_CLASS}
          />
        </div>

        {notice && (
          <p role="status" className="text-body-sm text-light-on-surface-muted">
            {notice}
          </p>
        )}
        {error && (
          <p id={errorId} role="alert" className="text-body-sm text-light-error">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          loading={verifying}
          loadingText="Verifying..."
          disabled={verifying || code.length !== CODE_LENGTH}
          className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Verify
        </Button>
      </form>

      <div className="flex flex-row items-center justify-center gap-1 text-center">
        <button
          type="button"
          disabled={remaining > 0 || resending || verifying}
          onClick={() => void handleResend()}
          className={`${LINK_BUTTON_CLASS} text-light-on-surface`}
        >
          {resending
            ? "Sending..."
            : remaining > 0
              ? `Resend (${remaining}s)`
              : "Resend"}
        </button>
        {onChangeEmail && (
          <>
            <span aria-hidden="true" className="text-light-on-surface-muted">
              ·
            </span>
            <button
              type="button"
              disabled={verifying}
              onClick={onChangeEmail}
              className={`${LINK_BUTTON_CLASS} text-light-on-surface-muted`}
            >
              Change email
            </button>
          </>
        )}
      </div>
    </div>
  );
}
