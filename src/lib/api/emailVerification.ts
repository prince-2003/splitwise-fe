import { BASE, fetch, buildHeaders, buildSignedAccountHeaders, handleJson } from "@/lib/api/http";

export type EmailCodePurpose = "sign_in" | "verify_email" | "group_recovery";

/**
 * One-time email codes (see the backend's docs/EMAIL_VERIFICATION.md).
 *
 * The code and the resulting `emailProofToken` are bearer secrets: they only
 * ever travel in request bodies, are never put in a URL, and callers keep them
 * in component memory (never in the persisted store).
 */
export const emailVerificationApi = {
  async requestEmailCode(email: string, purpose: EmailCodePurpose) {
    const res = await fetch(`${BASE}/users/email-code/request`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ email, purpose }),
    });
    return handleJson<{
      sent: boolean;
      expiresInSeconds: number;
      resendAfterSeconds: number;
    }>(res);
  },

  async verifyEmailCode(
    email: string,
    code: string,
    purpose: EmailCodePurpose
  ) {
    const res = await fetch(`${BASE}/users/email-code/verify`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ email, purpose, code }),
    });
    return handleJson<{ emailProofToken: string; expiresInSeconds: number }>(
      res
    );
  },

  async getMyEmailVerification(personId: string, nonce: string) {
    const apiPath = "/users/me/email-verification";
    const headers = await buildSignedAccountHeaders(
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "GET",
      headers,
      cache: "no-store",
    });
    return handleJson<{ emailVerified: boolean; emailVerifiedAt: string | null }>(
      res
    );
  },

  async confirmMyEmailVerification(
    emailProofToken: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/me/email-verification";
    const bodyString = JSON.stringify({ emailProofToken });
    const headers = await buildSignedAccountHeaders(
      "POST",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<{ emailVerified: boolean; emailVerifiedAt: string }>(res);
  },
};
