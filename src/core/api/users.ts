import { BASE, fetch, buildHeaders, buildSignedGroupHeaders, buildSignedAccountHeaders, handleJson } from "@/core/api/http";

export const usersApi = {
  // Users
  async createOrFindUser(
    name: string,
    email: string,
    publicKeyJwk?: JsonWebKey,
    deviceLabel?: string,
    acceptedTermsVersion?: string,
    /**
     * Proof of inbox ownership from POST /users/email-code/verify. Only a
     * valid proof can create an account or bind this key to an existing one.
     */
    proof?: { emailProofToken: string; replaceExistingDevices?: boolean }
  ) {
    const res = await fetch(`${BASE}/users`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({
        name,
        email,
        ...(publicKeyJwk ? { publicKeyJwk } : {}),
        ...(deviceLabel ? { deviceLabel } : {}),
        ...(acceptedTermsVersion ? { acceptedTermsVersion } : {}),
        ...(proof
          ? {
              emailProofToken: proof.emailProofToken,
              ...(proof.replaceExistingDevices
                ? { replaceExistingDevices: true }
                : {}),
            }
          : {}),
      }),
    });
    // For an EXISTING account (key not attached) the server returns only
    // `{ keyRegistered: false }` — never the stored _id/name/email — so callers
    // must continue with the device-approval flow to learn their personId.
    return handleJson<
      | {
          _id: string;
          name: string;
          email: string;
          upiId?: string | null;
          keyRegistered: true;
          /** Present when signing in with an email proof. */
          emailVerified?: boolean;
          created?: boolean;
          replacedDevices?: boolean;
          groups?: { groupId: string; groupSecret: string }[];
        }
      | {
          _id?: undefined;
          name?: undefined;
          email?: undefined;
          upiId?: undefined;
          keyRegistered: false;
          /** Verified account with devices: continue with device approval. */
          requiresDeviceApproval?: boolean;
          emailVerified?: undefined;
          created?: undefined;
          replacedDevices?: undefined;
          groups?: undefined;
        }
    >(res);
  },

  /**
   * Authenticated email -> personId lookup for "Add friend" (find-or-create a
   * placeholder). Echoes only the name/email we sent, never stored PII.
   */
  async resolveContact(
    name: string,
    email: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/me/contacts";
    const bodyString = JSON.stringify({ name, email });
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
    return handleJson<{ _id: string; name: string; email: string }>(res);
  },

  async updateMyUpiId(
    upiId: string | null,
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/me/upi";
    const bodyString = JSON.stringify({ upiId: upiId ?? "" });
    const headers = await buildSignedAccountHeaders(
      "PATCH",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    return handleJson<{ upiId: string | null }>(res);
  },

  async updateMyName(
    groupId: string,
    name: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/me`;
    const bodyString = JSON.stringify({ name });
    const headers = await buildSignedGroupHeaders(
      groupId,
      "PATCH",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    // Minimal projection: the server never returns account fields from this group-scoped route.
    return handleJson<{ _id: string; name: string }>(res);
  },

};
