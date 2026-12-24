import type { OneMoreStep } from "@/contract";
import { ApiError } from "@/lib/api/http";

/** Stable `code` strings the backend attaches to email-verification errors. */
export type EmailErrorCode =
  | "EMAIL_CODE_INVALID"
  | "EMAIL_CODE_EXPIRED"
  | "EMAIL_CODE_ATTEMPTS_EXCEEDED"
  | "EMAIL_CODE_COOLDOWN"
  | "EMAIL_CODE_RATE_LIMITED"
  | "EMAIL_UNAVAILABLE"
  | "EMAIL_SEND_FAILED"
  | "EMAIL_PROOF_INVALID"
  | "EMAIL_ACCOUNT_HAS_OTHER_DEVICES"
  | "EMAIL_IN_USE"
  | "JOIN_ACCOUNT_MISMATCH"
  | "CLAIM_REQUIRES_DEVICE_APPROVAL"
  | "CLAIM_REQUIRES_EMAIL_VERIFICATION"
  | "CLAIM_ACCOUNT_MISMATCH"
  | "LINK_REQUIRES_EMAIL_VERIFICATION"
  | "INVITE_REISSUE_RATE_LIMITED";

const KNOWN_CODES: ReadonlySet<string> = new Set<EmailErrorCode>([
  "EMAIL_CODE_INVALID",
  "EMAIL_CODE_EXPIRED",
  "EMAIL_CODE_ATTEMPTS_EXCEEDED",
  "EMAIL_CODE_COOLDOWN",
  "EMAIL_CODE_RATE_LIMITED",
  "EMAIL_UNAVAILABLE",
  "EMAIL_SEND_FAILED",
  "EMAIL_PROOF_INVALID",
  "EMAIL_ACCOUNT_HAS_OTHER_DEVICES",
  "EMAIL_IN_USE",
  "JOIN_ACCOUNT_MISMATCH",
  "CLAIM_REQUIRES_DEVICE_APPROVAL",
  "CLAIM_REQUIRES_EMAIL_VERIFICATION",
  "CLAIM_ACCOUNT_MISMATCH",
  "LINK_REQUIRES_EMAIL_VERIFICATION",
  "INVITE_REISSUE_RATE_LIMITED",
]);

export interface EmailErrorInfo {
  status: number;
  code?: EmailErrorCode;
  attemptsRemaining?: number;
  retryAfterSeconds?: number;
  otherDeviceCount?: number;
  passkeyCount?: number;
  hasRecoveryCodes?: boolean;
  /** Claim and recovery link 409s: the member's masked email, e.g. "as***@gmail.com". */
  maskedEmail?: string;
  /** Claim 409 for a protected account: what it can still use. */
  oneMoreStep?: OneMoreStep;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Typed view of an ApiError's backend `code` and details; null for non-API errors. */
export function emailErrorInfo(err: unknown): EmailErrorInfo | null {
  if (!(err instanceof ApiError)) return null;
  const d = err.data ?? {};
  const rawCode = typeof d.code === "string" ? d.code : undefined;
  return {
    status: err.status,
    ...(rawCode && KNOWN_CODES.has(rawCode)
      ? { code: rawCode as EmailErrorCode }
      : {}),
    attemptsRemaining: num(d.attemptsRemaining),
    retryAfterSeconds: num(d.retryAfterSeconds),
    otherDeviceCount: num(d.otherDeviceCount),
    passkeyCount: num(d.passkeyCount),
    hasRecoveryCodes:
      typeof d.hasRecoveryCodes === "boolean" ? d.hasRecoveryCodes : undefined,
    maskedEmail: typeof d.maskedEmail === "string" ? d.maskedEmail : undefined,
    oneMoreStep:
      d.oneMoreStep && typeof d.oneMoreStep === "object" ? (d.oneMoreStep as OneMoreStep) : undefined,
  };
}

export function getEmailErrorCode(err: unknown): EmailErrorCode | undefined {
  return emailErrorInfo(err)?.code;
}

/** True when the server predates email codes (route not found). */
export function isEmailCodeUnsupported(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

function waitText(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return "a little while";
  if (seconds < 90) return `${Math.ceil(seconds)} seconds`;
  const mins = Math.ceil(seconds / 60);
  if (mins < 90) return `${mins} minutes`;
  return `${Math.ceil(mins / 60)} hours`;
}

/** User-facing copy for an email-code related failure. */
export function describeEmailError(err: unknown): string {
  const info = emailErrorInfo(err);
  switch (info?.code) {
    case "EMAIL_CODE_INVALID": {
      const n = info.attemptsRemaining;
      return n === undefined
        ? "That code isn't right. Check it and try again."
        : `That code isn't right. ${n} ${n === 1 ? "try" : "tries"} left.`;
    }
    case "EMAIL_CODE_EXPIRED":
      return "That code has expired. Request a new one.";
    case "EMAIL_CODE_ATTEMPTS_EXCEEDED":
      return "Too many wrong tries. Request a new code.";
    case "EMAIL_CODE_COOLDOWN":
      return `Please wait ${waitText(info.retryAfterSeconds)} before asking for another code.`;
    case "EMAIL_CODE_RATE_LIMITED":
      return `Too many attempts. Try again in ${waitText(info.retryAfterSeconds)}.`;
    case "EMAIL_UNAVAILABLE":
      return "Email codes are temporarily unavailable. Please try again later.";
    case "EMAIL_SEND_FAILED":
      return "We couldn't send the code. Please try again in a moment.";
    case "EMAIL_PROOF_INVALID":
      return "That verification expired. Request a new code to continue.";
    case "EMAIL_IN_USE":
      return "This email has a Splitr account. Sign in to join.";
    case "JOIN_ACCOUNT_MISMATCH":
      return "This email has a Splitr account. Sign in to join.";
    case "CLAIM_REQUIRES_DEVICE_APPROVAL":
      return "This invite is for an existing Splitr account. Sign in to it first, then open the invite again.";
    case "CLAIM_REQUIRES_EMAIL_VERIFICATION":
      return "Confirm the invited email with a code to accept this invite.";
    case "CLAIM_ACCOUNT_MISMATCH":
      return `This invite is for ${info.maskedEmail ?? "another account"}. Switch to that account to accept it.`;
    case "INVITE_REISSUE_RATE_LIMITED":
      return `You've resent this invite too many times. Try again in ${waitText(info.retryAfterSeconds)}.`;
    default:
      return err instanceof Error && err.message
        ? err.message
        : "Something went wrong. Please try again.";
  }
}
