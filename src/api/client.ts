import { signDeviceRequest } from "@/utils/deviceAuth";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:3000";

function buildHeaders(groupSecret?: string) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  return h;
}

async function buildSignedHeaders(
  groupId: string,
  method: string,
  apiPath: string,
  bodyString: string,
  groupSecret: string | undefined,
  personId: string,
  nonce: string
) {
  const signature = await signDeviceRequest(
    groupId,
    method,
    apiPath,
    nonce,
    bodyString
  );
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "x-person-id": personId,
    "x-nonce": nonce,
    "x-signature": signature,
  };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  return h;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, any>;
  constructor(status: number, message: string, data: Record<string, any> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function sanitizeApiMessage(status: number, rawMessage?: string): string {
  const msg = rawMessage || "";
  const isTechnical =
    /x-group-secret|x-person-id|x-nonce|x-signature|ecdsa|jwk|publickey|device key|groupsecret|claimtoken|linktoken|objectid|cast/i.test(
      msg
    );

  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our end. Please try again.";
  if (status === 404) return "That item could not be found.";

  if (isTechnical) {
    if (status === 401 || status === 403) {
      return "You don't have access to do that. Please open the group using a valid invite link.";
    }
    return "Invalid request. Please check your details and try again.";
  }

  return msg || "Something went wrong. Please try again.";
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, sanitizeApiMessage(res.status, err.message), err);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  // Users
  async createOrFindUser(name: string, email: string) {
    const res = await fetch(`${BASE}/users`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ name, email }),
    });
    return handleJson<{ _id: string; name: string; email: string }>(res);
  },

  async updateMyName(
    groupId: string,
    name: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/me`;
    const bodyString = JSON.stringify({ name });
    const headers = await buildSignedHeaders(
      groupId,
      "PATCH",
      apiPath,
      bodyString,
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    return handleJson<{ _id: string; name: string; email: string }>(res);
  },

  // Groups
  async getUserGroups(userId: string) {
    const res = await fetch(`${BASE}/users/${userId}/groups`, {
      headers: buildHeaders(),
    });
    const data = await handleJson<
      | {
          _id: string;
          name: string;
          category?: string;
          members: { _id: string; name: string; email?: string }[];
          createdAt?: string;
        }[]
      | null
    >(res);
    return data ?? [];
  },

  async getGroup(groupId: string, groupSecret?: string) {
    const res = await fetch(`${BASE}/groups/${groupId}`, {
      headers: buildHeaders(groupSecret),
    });
    return handleJson<{
      _id: string;
      name: string;
      category?: string;
      owner?: string;
      members: { _id: string; name: string; email?: string }[];
      createdAt?: string;
    }>(res);
  },

  async createGroup(payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) {
    const res = await fetch(`${BASE}/groups`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(payload),
    });
    return handleJson<{
      group: { _id: string; name: string; category: string; members: string[]; createdAt: string };
      groupSecret: string;
      claimTokens: Record<string, string>;
    }>(res);
  },

  async addMemberToGroup(
    groupId: string,
    member: { name: string; email: string },
    groupSecret: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/members`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ member }),
    });
    return handleJson<{
      group: { _id: string; name: string; category: string; members: { _id: string; name: string }[] };
      claimToken: string | null;
    }>(res);
  },

  async claimMemberToken(
    groupId: string,
    claimToken: string,
    groupSecret: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/claim`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ claimToken, publicKeyJwk, deviceLabel }),
    });
    return handleJson<{ personId: string }>(res);
  },

  async getInviteSecret(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/invite`;
    const headers = await buildSignedHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      undefined,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<{ groupSecret: string }>(res);
  },

  async rotateInviteSecret(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/invite/rotate`;
    const headers = await buildSignedHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      undefined,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ groupSecret: string }>(res);
  },

  async createDeviceLink(
    groupId: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/devices/link`;
    const headers = await buildSignedHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ linkToken: string; expiresAt: string }>(res);
  },

  async completeDeviceLink(
    groupId: string,
    linkToken: string,
    groupSecret: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/devices/complete`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ linkToken, publicKeyJwk, deviceLabel }),
    });
    return handleJson<{
      personId: string;
      person: { _id: string; name: string; email: string };
    }>(res);
  },

  async getMyDevices(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/devices`;
    const headers = await buildSignedHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      undefined,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<{ kid: string; label: string; addedAt: string | null }[]>(res);
  },

  async revokeDevice(
    groupId: string,
    kid: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/devices/${kid}`;
    const headers = await buildSignedHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  async recoverMemberDevice(
    groupId: string,
    targetPersonId: string,
    groupSecret: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}/recover`;
    const headers = await buildSignedHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      groupSecret,
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ linkToken: string; expiresAt: string }>(res);
  },

  async kickGroupMember(
    groupId: string,
    targetPersonId: string,
    groupSecret: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}`;
    const headers = await buildSignedHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      groupSecret,
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  // Expenses
  async getGroupExpenses(groupId: string, groupSecret?: string) {
    const res = await fetch(`${BASE}/groups/${groupId}/expenses`, {
      headers: buildHeaders(groupSecret),
    });
    return handleJson<
      {
        _id: string;
        description: string;
        amount: number;
        paid_by: { _id: string; name: string; email: string };
        split_details: { id: string; name?: string; share: number }[];
        group: string;
        version?: number;
        createdAt: string;
      }[]
    >(res);
  },

  async addExpense(
    groupId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      split_details: { id: string; share: number }[];
    },
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson(res);
  },

  async updateExpense(
    groupId: string,
    expenseId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      expectedVersion?: number;
      split_details: { id: string; share: number }[];
    },
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedHeaders(
      groupId,
      "PUT",
      apiPath,
      bodyString,
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PUT",
      headers,
      body: bodyString,
    });
    return handleJson(res);
  },

  async deleteExpense(
    groupId: string,
    expenseId: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}`;
    const headers = await buildSignedHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
    });
    return handleJson<void>(res);
  },

  // Settlements
  async getSettlementHistory(groupId: string, groupSecret?: string) {
    const res = await fetch(`${BASE}/groups/${groupId}/settlements/history`, {
      headers: buildHeaders(groupSecret),
    });
    return handleJson<
      {
        _id: string;
        from: { _id: string; name: string; email: string };
        to: { _id: string; name: string; email: string };
        amount: number;
        note?: string;
        settledAt: string;
      }[]
    >(res);
  },

  async recordSettlement(
    groupId: string,
    payload: { to: string; amount: number; note?: string },
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson(res);
  },

  async pingHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${BASE}/health`, { cache: "no-store" });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Account-wide Device Sign-In Approval & Account Link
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
    }>(res);
  },

  async listPendingDeviceApprovals(
    proofGroupId: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${proofGroupId}/device-auth/pending`;
    const headers = await buildSignedHeaders(
      proofGroupId,
      "GET",
      apiPath,
      "",
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { headers, cache: "no-store" });
    return handleJson<
      { _id: string; code: string; deviceLabel: string; createdAt: string }[]
    >(res);
  },

  async respondToDeviceApproval(
    proofGroupId: string,
    requestId: string,
    action: "approve" | "deny",
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${proofGroupId}/device-auth/${requestId}/respond`;
    const bodyString = JSON.stringify({ action });
    const headers = await buildSignedHeaders(
      proofGroupId,
      "POST",
      apiPath,
      bodyString,
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<{ status: string; groupCount?: number }>(res);
  },

  async listAccountDevices(
    proofGroupId: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${proofGroupId}/device-auth/devices`;
    const headers = await buildSignedHeaders(
      proofGroupId,
      "GET",
      apiPath,
      "",
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers, cache: "no-store" });
    return handleJson<
      { kid: string; legacyKid?: string; label: string; addedAt: string | null; groupCount?: number }[]
    >(res);
  },

  async revokeAccountDevice(
    proofGroupId: string,
    kid: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${proofGroupId}/device-auth/devices/${kid}`;
    const headers = await buildSignedHeaders(
      proofGroupId,
      "DELETE",
      apiPath,
      "",
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  async createAccountLink(
    proofGroupId: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${proofGroupId}/device-auth/account-link`;
    const bodyString = "{}";
    const headers = await buildSignedHeaders(
      proofGroupId,
      "POST",
      apiPath,
      bodyString,
      groupSecret,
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
    proofGroupId: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel: string,
    groupSecret: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${proofGroupId}/device-auth/unlock-invited`;
    const bodyString = JSON.stringify({ publicKeyJwk, deviceLabel });
    const headers = await buildSignedHeaders(
      proofGroupId,
      "POST",
      apiPath,
      bodyString,
      groupSecret,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<{ groups: { groupId: string; groupSecret: string }[] }>(res);
  },

  async completeAccountLink(
    accountLinkToken: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string
  ) {
    const res = await fetch(`${BASE}/users/device-auth/account-link/complete`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ accountLinkToken, publicKeyJwk, deviceLabel }),
    });
    return handleJson<{
      person: { _id: string; name: string; email: string };
      groups: { groupId: string; groupSecret: string }[];
    }>(res);
  },
};
