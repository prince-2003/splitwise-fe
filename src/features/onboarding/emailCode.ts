import {
  api,
  describeEmailError,
  emailErrorInfo,
  isEmailCodeUnsupported,
  type EmailCodePurpose,
} from "@/core/apiClient";

export type StartEmailCodeResult =
  | { kind: "sent"; resendAfterSeconds: number }
  /** A code was sent moments ago (60s cooldown): go to the code step anyway. */
  | { kind: "cooldown"; retryAfterSeconds: number }
  /** Old backend without email codes (404): use the previous sign-up flow. */
  | { kind: "unsupported" }
  | { kind: "error"; message: string };

export const DEFAULT_RESEND_SECONDS = 60;

/** Asks the backend to email a one-time code and classifies the outcome. `request` is the call to make. */
export async function startEmailCode(
  email: string,
  purpose: EmailCodePurpose,
  request: () => Promise<{ resendAfterSeconds?: number }> = () =>
    api.requestEmailCode(email, purpose)
): Promise<StartEmailCodeResult> {
  try {
    const res = await request();
    return {
      kind: "sent",
      resendAfterSeconds: res.resendAfterSeconds ?? DEFAULT_RESEND_SECONDS,
    };
  } catch (err) {
    if (isEmailCodeUnsupported(err)) return { kind: "unsupported" };
    const info = emailErrorInfo(err);
    if (info?.code === "EMAIL_CODE_COOLDOWN") {
      return {
        kind: "cooldown",
        retryAfterSeconds: info.retryAfterSeconds ?? DEFAULT_RESEND_SECONDS,
      };
    }
    return { kind: "error", message: describeEmailError(err) };
  }
}
