import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/browser";
import type { DeviceChoice } from "@/domain/deviceLimit";
import type { PasskeyMetadata, RecoveryCodesStatus } from "@/domain/types";
import { BASE, fetch, buildHeaders, buildSignedAccountHeaders, handleJson } from "@/lib/api/http";

/** What the server wants before it adds another passkey or replaces the backup codes. */
export type NewWayInProof =
  | { emailProofToken: string }
  | { passkeyProof: { challengeId: string; assertion: AuthenticationResponseJSON } };

export const authApi = {
  // Multi-Passkey Backup & One-Time Recovery Codes
  async listPasskeys(personId: string, nonce: string) {
    const apiPath = "/users/passkeys";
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
    return handleJson<{
      count: number;
      max: number;
      passkeys: PasskeyMetadata[];
    }>(res);
  },

  async getPasskeyRegisterOptions(personId: string, nonce: string, proof?: NewWayInProof) {
    const apiPath = "/users/passkeys/register/options";
    const bodyString = JSON.stringify(proof ?? {});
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
    return handleJson<{
      challengeId: string;
      options: PublicKeyCredentialCreationOptionsJSON;
    }>(res);
  },

  /** For a signed-in user to confirm a change with one of their own passkeys. */
  async getPasskeyConfirmOptions(personId: string, nonce: string) {
    const apiPath = "/users/passkeys/confirm/options";
    const headers = await buildSignedAccountHeaders("POST", apiPath, "{}", personId, nonce);
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers, body: "{}" });
    return handleJson<{
      challengeId: string;
      options: PublicKeyCredentialRequestOptionsJSON;
    }>(res);
  },

  async verifyPasskeyRegistration(
    payload: {
      challengeId: string;
      response: RegistrationResponseJSON;
      label?: string;
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/passkeys/register/verify";
    const bodyString = JSON.stringify(payload);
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
    return handleJson<{ verified: boolean; passkey: PasskeyMetadata }>(res);
  },

  async removePasskey(credentialId: string, personId: string, nonce: string) {
    const apiPath = `/users/passkeys/${encodeURIComponent(credentialId)}`;
    const headers = await buildSignedAccountHeaders(
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
    });
    return handleJson<{ removed: boolean; credentialId: string }>(res);
  },

  async getPasskeyLoginOptions(email?: string) {
    const res = await fetch(`${BASE}/users/passkeys/login/options`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(email ? { email } : {}),
    });
    return handleJson<{
      challengeId: string;
      options: PublicKeyCredentialRequestOptionsJSON;
    }>(res);
  },

  async verifyPasskeyLogin(payload: DeviceChoice & {
    challengeId: string;
    assertion: AuthenticationResponseJSON;
    publicKeyJwk: JsonWebKey;
    deviceLabel?: string;
  }) {
    const res = await fetch(`${BASE}/users/passkeys/login/verify`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(payload),
    });
    return handleJson<{
      personId: string;
      name: string;
      email: string;
      passkeyBackedUp: boolean;
      groups: { groupId: string; groupSecret: string }[];
      /** Signed out to make room for this one (device limit). */
      removedDevice?: string | null;
    }>(res);
  },

  async getRecoveryCodesStatus(personId: string, nonce: string) {
    const apiPath = "/users/recovery-codes/status";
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
    return handleJson<RecoveryCodesStatus>(res);
  },

  async generateRecoveryCodes(personId: string, nonce: string, proof?: NewWayInProof) {
    const apiPath = "/users/recovery-codes/generate";
    const bodyString = JSON.stringify(proof ?? {});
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
    return handleJson<{
      codes: string[];
      totalCount: number;
      generatedAt: string;
    }>(res);
  },

  async recoverWithRecoveryCode(payload: DeviceChoice & {
    email: string;
    code: string;
    publicKeyJwk: JsonWebKey;
    deviceLabel?: string;
  }) {
    const res = await fetch(`${BASE}/users/recovery-codes/recover`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(payload),
    });
    return handleJson<{
      personId: string;
      name: string;
      email: string;
      remainingRecoveryCodes: number;
      groups: { groupId: string; groupSecret: string }[];
      /** Signed out to make room for this one (device limit). */
      removedDevice?: string | null;
    }>(res);
  },

};
