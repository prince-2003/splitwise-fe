import { BASE, fetch, buildHeaders, buildSignedAccountHeaders, handleJson } from "@/core/api/http";
import type { DeviceChoice } from "@/core/deviceLimit";
import type { RawPendingApproval, RawAccountDevice } from "@/core/api/types";

export const devicesApi = {
  async pingHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${BASE}/health`, { cache: "no-store" });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Account-wide Device Sign-In Approval & Account Link (no proofGroupId or groupSecret)
  async requestDeviceApproval(
    email: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string
  ) {
    const res = await fetch(`${BASE}/users/device-auth/request`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ email, publicKeyJwk, deviceLabel }),
    });
    return handleJson<{
      requiresApproval: boolean;
      hasRegisteredDevices?: boolean;
      alreadyRegistered?: boolean;
      /** Only present with `alreadyRegistered` (caller holds a registered key). */
      personId?: string;
      requestId?: string;
      code?: string;
      pollToken?: string;
    }>(res);
  },

  async getDeviceApprovalStatus(requestId: string, pollToken?: string) {
    const headers: Record<string, string> = {};
    if (pollToken) headers["x-poll-token"] = pollToken;
    const res = await fetch(`${BASE}/users/device-auth/${requestId}/status`, {
      cache: "no-store",
      headers,
    });
    return handleJson<{
      status: "pending" | "approved" | "denied" | "expired" | "completed";
      groups?: { groupId: string; groupSecret: string }[];
      /** Sent with `approved`: the account id this device was just admitted to. */
      personId?: string;
    }>(res);
  },

  async listPendingDeviceApprovals(personId: string, nonce: string) {
    const apiPath = "/users/device-auth/pending";
    const headers = await buildSignedAccountHeaders(
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { headers, cache: "no-store" });
    return handleJson<RawPendingApproval[]>(res);
  },

  async respondToDeviceApproval(
    requestId: string,
    action: "approve" | "deny",
    personId: string,
    nonce: string,
    code?: string,
    /** The device to remove when the account is full (409 DEVICE_LIMIT_REACHED lists them). */
    removeKid?: string
  ) {
    const apiPath = `/users/device-auth/${requestId}/respond`;
    // Approve requires the 6-digit code shown on the requesting device (server-verified)
    const bodyString = JSON.stringify(
      action === "approve" ? { action, code, removeKid } : { action }
    );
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
      status: string;
      groupCount?: number;
      removedDevice?: string | null;
    }>(res);
  },

  async listAccountDevices(personId: string, nonce: string) {
    const apiPath = "/users/device-auth/devices";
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
    return handleJson<RawAccountDevice[]>(res);
  },

  async revokeAccountDevice(kid: string, personId: string, nonce: string) {
    const apiPath = `/users/device-auth/devices/${kid}`;
    const headers = await buildSignedAccountHeaders(
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  /** Cancels every still-usable account pairing link for this account. */
  async cancelAccountLinks(personId: string, nonce: string) {
    const apiPath = "/users/device-auth/account-link";
    const headers = await buildSignedAccountHeaders(
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<{ cancelled: number }>(res);
  },

  async createAccountLink(personId: string, nonce: string) {
    const apiPath = "/users/device-auth/account-link";
    const bodyString = "{}";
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
    return handleJson<{ accountLinkToken: string }>(res);
  },

  async unlockInvitedGroups(
    publicKeyJwk: JsonWebKey,
    deviceLabel: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/device-auth/unlock-invited";
    const bodyString = JSON.stringify({ publicKeyJwk, deviceLabel });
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
      groups: { groupId: string; groupSecret: string }[];
      removedDevice?: string | null;
    }>(res);
  },

  async completeAccountLink(
    accountLinkToken: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string,
    choice?: DeviceChoice
  ) {
    const res = await fetch(`${BASE}/users/device-auth/account-link/complete`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ accountLinkToken, publicKeyJwk, deviceLabel, ...choice }),
    });
    return handleJson<{
      person: { _id: string; name: string; email: string };
      groups: { groupId: string; groupSecret: string }[];
      /** Signed out to make room for this one (device limit). */
      removedDevice?: string | null;
    }>(res);
  },

};
