import type { DeviceChoice } from "@/domain/deviceLimit";
import { BASE, fetch, buildHeaders, buildSignedAccountHeaders, handleJson } from "@/lib/api/http";

export interface RecoveryEmailStatus {
  /** "r•••i@gmail.com"; the server never returns the full address. */
  maskedEmail: string | null;
  addedAt: string | null;
}

interface CodeSent {
  sent: boolean;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

/** Both addresses as typed. `email` is the main one and only names the account. */
export interface RecoveryAttempt {
  email: string;
  recoveryEmail: string;
}

/** A change that needs a code from one of the account's own inboxes, and which inbox gets it. */
export interface AccountChange {
  action: "change_recovery" | "delete_account" | "add_passkey" | "new_backup_codes";
  inbox: "main" | "recovery";
}

async function signed<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  apiPath: string,
  body: object | null,
  personId: string,
  nonce: string
): Promise<T> {
  const bodyString = body ? JSON.stringify(body) : "";
  const headers = await buildSignedAccountHeaders(method, apiPath, bodyString, personId, nonce);
  const res = await fetch(`${BASE}${apiPath}`, {
    method,
    headers,
    cache: "no-store",
    ...(body ? { body: bodyString } : {}),
  });
  return handleJson<T>(res);
}

async function post<T>(apiPath: string, body: object): Promise<T> {
  const res = await fetch(`${BASE}${apiPath}`, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify(body),
  });
  return handleJson<T>(res);
}

/** See "Recovery email" in the backend's docs/EMAIL_VERIFICATION.md. Codes and proofs stay in memory. */
export const recoveryEmailApi = {
  getRecoveryEmail: (personId: string, nonce: string) =>
    signed<RecoveryEmailStatus>("GET", "/users/me/recovery-email", null, personId, nonce),

  /** `emailProofToken` (from `verifyChangeCode`) is needed when it replaces an earlier address. */
  requestRecoveryEmailCode: (
    payload: { email: string; emailProofToken?: string },
    personId: string,
    nonce: string
  ) => signed<CodeSent>("POST", "/users/me/recovery-email/code", payload, personId, nonce),

  setRecoveryEmail: (
    payload: { email: string; code: string; emailProofToken?: string },
    personId: string,
    nonce: string
  ) => signed<RecoveryEmailStatus>("PUT", "/users/me/recovery-email", payload, personId, nonce),

  removeRecoveryEmail: (emailProofToken: string, personId: string, nonce: string) =>
    signed<RecoveryEmailStatus>(
      "DELETE",
      "/users/me/recovery-email",
      { emailProofToken },
      personId,
      nonce
    ),

  requestChangeCode: (change: AccountChange, personId: string, nonce: string) =>
    signed<CodeSent>("POST", "/users/me/change-code", change, personId, nonce),

  verifyChangeCode: (change: AccountChange & { code: string }, personId: string, nonce: string) =>
    signed<{ emailProofToken: string; expiresInSeconds: number }>(
      "POST",
      "/users/me/change-code/verify",
      change,
      personId,
      nonce
    ),

  /** Answers the same whether or not the address matches. */
  requestRecoverySignIn: (attempt: RecoveryAttempt) =>
    post<CodeSent>("/users/recovery-email/request", attempt),

  verifyRecoverySignIn: (payload: RecoveryAttempt & { code: string }) =>
    post<{ recoveryProofToken: string; expiresInSeconds: number }>(
      "/users/recovery-email/verify",
      payload
    ),

  signInWithRecoveryEmail: (
    payload: RecoveryAttempt &
      DeviceChoice & {
        recoveryProofToken: string;
        publicKeyJwk: JsonWebKey;
        deviceLabel?: string;
      }
  ) =>
    post<{
      personId: string;
      name: string;
      email: string;
      groups: { groupId: string; groupSecret: string }[];
      /** Signed out to make room for this one (device limit). */
      removedDevice?: string | null;
    }>("/users/recovery-email/sign-in", payload),
};
