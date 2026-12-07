import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import { signAccountRequest, signDeviceRequest } from "@/core/deviceAuth";
import { API_BASE_URL, SEND_CORRELATION_HEADERS } from "@/core/env";
import { EXPIRED_INVITE_MESSAGE } from "@/core/inviteExpiry";
import { logger } from "@/core/logger";
import type {
  DeleteAccountResponse,
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  ExportDataResponse,
  PasskeyMetadata,
  PushSubscriptionPayload,
  RecoveryCodesStatus,
  SplitMethod,
  TemplateCadence,
  VapidKeyResponse,
} from "@/core/types";

const BASE = API_BASE_URL;

// ---------------------------------------------------------------------------
// Central transport: every request in this module goes through `apiFetch`
// (the module-local `fetch` binding below shadows the global), which adds
// correlation headers, records request metadata for ApiError, and logs
// failures via the redacting logger.
// ---------------------------------------------------------------------------

/** One trace id per page session, so a user's request chain can be followed. */
const SESSION_TRACE_ID = newCorrelationId();

function newCorrelationId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // Insecure context: fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

interface RequestMeta {
  requestId: string;
  traceId: string;
  method: string;
  path: string;
}

const responseMeta = new WeakMap<Response, RequestMeta>();

function pathOf(input: RequestInfo | URL): string {
  const raw =
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // Drop query strings: they can carry cursors/tokens.
  const noQuery = raw.split("?")[0];
  return BASE && noQuery.startsWith(BASE) ? noQuery.slice(BASE.length) || "/" : noQuery;
}

async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const requestId = newCorrelationId();
  const method = (init.method || "GET").toUpperCase();
  const path = pathOf(input);
  let finalInit = init;
  if (SEND_CORRELATION_HEADERS) {
    const headers = new Headers(init.headers);
    if (!headers.has("x-request-id")) headers.set("x-request-id", requestId);
    if (!headers.has("x-trace-id")) headers.set("x-trace-id", SESSION_TRACE_ID);
    finalInit = { ...init, headers };
  }
  let res: Response;
  try {
    res = await globalThis.fetch(input, finalInit);
  } catch (err) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    (offline ? logger.info : logger.warn)("api network failure", {
      method,
      path,
      requestId,
      traceId: SESSION_TRACE_ID,
      offline,
      error: err,
    });
    if (err && typeof err === "object") {
      try {
        Object.assign(err, { requestId, traceId: SESSION_TRACE_ID });
      } catch {
        // Frozen error object
      }
    }
    throw err;
  }
  const meta: RequestMeta = {
    // Prefer server-echoed ids (exposed via CORS) when present.
    requestId: res?.headers?.get?.("x-request-id") || requestId,
    traceId: res?.headers?.get?.("x-trace-id") || SESSION_TRACE_ID,
    method,
    path,
  };
  if (res && typeof res === "object") responseMeta.set(res, meta);
  if (res && !res.ok) {
    (res.status >= 500 ? logger.error : logger.warn)("api request failed", {
      ...meta,
      status: res.status,
    });
  }
  return res;
}

// Module-local shadow of the global: all API calls below route through apiFetch.
const fetch = apiFetch;

function buildHeaders(groupSecret?: string) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  return h;
}

async function buildSignedHeaders(
  sign: (
    method: string,
    apiPath: string,
    nonce: string,
    bodyString: string,
    timestamp: string
  ) => Promise<string>,
  method: string,
  apiPath: string,
  bodyString: string,
  personId: string,
  nonce: string,
  groupSecret?: string
) {
  const timestamp = String(Date.now());
  const signature = await sign(method, apiPath, nonce, bodyString, timestamp);
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "x-person-id": personId,
    "x-nonce": nonce,
    "x-timestamp": timestamp,
    "x-signature": signature,
  };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  return h;
}

function buildSignedGroupHeaders(
  groupId: string,
  method: string,
  apiPath: string,
  bodyString: string,
  personId: string,
  nonce: string,
  groupSecret?: string
) {
  return buildSignedHeaders(
    (m, p, n, b, ts) => signDeviceRequest(groupId, m, p, n, b, ts),
    method,
    apiPath,
    bodyString,
    personId,
    nonce,
    groupSecret
  );
}

function buildSignedAccountHeaders(
  method: string,
  apiPath: string,
  bodyString: string,
  personId: string,
  nonce: string
) {
  return buildSignedHeaders(
    signAccountRequest,
    method,
    apiPath,
    bodyString,
    personId,
    nonce
  );
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  /** Correlation ids for support/diagnostics (match backend logs). */
  requestId?: string;
  traceId?: string;
  constructor(
    status: number,
    message: string,
    data: Record<string, unknown> = {},
    correlation: { requestId?: string; traceId?: string } = {}
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
    this.requestId = correlation.requestId;
    this.traceId = correlation.traceId;
  }
}

export function sanitizeApiMessage(status: number, rawMessage?: string): string {
  const msg = rawMessage || "";
  const isTechnical =
    /x-group-secret|x-person-id|x-nonce|x-signature|ecdsa|jwk|publickey|device key|groupsecret|claimtoken|linktoken|objectid|cast/i.test(
      msg
    );

  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our end. Please try again.";
  if (status === 404) return "That item could not be found.";
  if (status === 403 && /invite link has expired/i.test(msg)) {
    return EXPIRED_INVITE_MESSAGE;
  }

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
    const err = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const rawMsg = typeof err.message === "string" ? err.message : undefined;
    const meta = responseMeta.get(res);
    throw new ApiError(res.status, sanitizeApiMessage(res.status, rawMsg), err, {
      requestId: meta?.requestId,
      traceId: meta?.traceId,
    });
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** Normalizes both paginated envelopes and legacy plain arrays into `{ items, nextCursor, hasMore }`. */
export function unwrapPaginated<T>(
  raw: T[] | PaginatedResponse<T> | undefined | null
): PaginatedResponse<T> {
  if (!raw) return { items: [], nextCursor: null, hasMore: false };
  if (Array.isArray(raw)) return { items: raw, nextCursor: null, hasMore: false };
  return {
    items: Array.isArray(raw.items) ? raw.items : [],
    nextCursor: raw.nextCursor ?? null,
    hasMore: Boolean(raw.hasMore),
  };
}

export interface RawMember {
  _id: string;
  name: string;
  email?: string;
  upiId?: string | null;
}

export interface RawUserGroup {
  _id: string;
  name: string;
  category?: string;
  owner?: string;
  members: RawMember[];
  createdAt?: string;
  archivedAt?: string | null;
  isDirect?: boolean;
  kittyEnabled?: boolean;
  kittyHolder?: string | null;
}

export interface RawGroupDetail {
  _id: string;
  name: string;
  category?: string;
  owner?: string;
  members: RawMember[];
  createdAt?: string;
  archivedAt?: string | null;
  isDirect?: boolean;
  kittyEnabled?: boolean;
  kittyHolder?: string | null;
}

export interface RawExpenseDispute {
  by?: string | { _id: string; name?: string };
  person?: string | { _id: string; name?: string };
  byName?: string;
  reason: string;
  createdAt: string;
}

export interface RawExpense {
  _id: string;
  description: string;
  amount: number;
  paid_by: { _id: string; name: string; email?: string; upiId?: string | null };
  created_by?: string | { _id: string; name?: string };
  createdBy?: string | { _id: string; name?: string };
  createdByName?: string;
  last_edited_by?: string | { _id: string; name?: string };
  lastEditedBy?: string | { _id: string; name?: string };
  category?: ExpenseCategory;
  expenseDate?: string;
  notes?: string;
  disputes?: RawExpenseDispute[];
  kind?: ExpenseKind;
  source?: ExpenseSource;
  split_details: { id: string; name?: string; share: number }[];
  group: string;
  version?: number;
  createdAt: string;
  status?: "active" | "pending" | "rejected";
  pendingPayerIds?: string[];
  rejectedBy?: string | { _id: string; name?: string } | null;
  rejectedReason?: string | null;
}

export interface RawPaymentNudge {
  _id: string;
  group: string | { _id: string; name?: string };
  groupName?: string;
  from: string | { _id: string; name?: string };
  fromName?: string;
  to: string | { _id: string; name?: string };
  toName?: string;
  amount: number;
  message?: string;
  readAt?: string | null;
  createdAt: string;
}

export interface RawRecurringTemplate {
  _id: string;
  group: string;
  title?: string;
  description?: string;
  amount: number;
  amountPaise?: number;
  paid_by?: string | { _id: string; name?: string };
  category?: ExpenseCategory;
  splitMethod?: SplitMethod;
  split_details: { id: string | { _id: string; name?: string }; share: number; sharePaise?: number }[];
  notes?: string;
  cadence?: TemplateCadence;
  dayOfMonth: number;
  nextDueDate: string;
  paused?: boolean;
  createdBy?: string;
  createdAt?: string;
}

export interface RawSettlementHistoryItem {
  _id: string;
  from: { _id: string; name: string; email?: string };
  to: { _id: string; name: string; email?: string };
  amount: number;
  note?: string;
  settledAt: string;
  /** Absent on legacy rows (= confirmed). */
  status?: "pending" | "confirmed" | "rejected" | "cancelled" | "voided";
  recordedBy?: string | null;
  confirmedAt?: string | null;
  respondedBy?: string | null;
  respondedAt?: string | null;
  rejectionReason?: string | null;
}

/** POST /settlements, /confirm and /reject responses. */
export interface RawSettlementRecord {
  _id: string;
  status?: RawSettlementHistoryItem["status"];
  amount: number;
  from: string;
  to: string;
}

export interface RawPendingApproval {
  _id: string;
  code?: string;
  deviceLabel: string;
  createdAt: string;
}

export interface RawAccountDevice {
  kid: string;
  legacyKid?: string;
  label: string;
  addedAt: string | null;
  groupCount?: number;
}

export const api = {
  // Users
  async createOrFindUser(
    name: string,
    email: string,
    publicKeyJwk?: JsonWebKey,
    deviceLabel?: string
  ) {
    const res = await fetch(`${BASE}/users`, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({
        name,
        email,
        ...(publicKeyJwk ? { publicKeyJwk } : {}),
        ...(deviceLabel ? { deviceLabel } : {}),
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
        }
      | {
          _id?: undefined;
          name?: undefined;
          email?: undefined;
          upiId?: undefined;
          keyRegistered: false;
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

  // Groups
  async getUserGroups(personId: string, nonce: string) {
    const apiPath = "/users/me/groups";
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
    const data = await handleJson<RawUserGroup[] | null>(res);
    return data ?? [];
  },

  async getGroup(
    groupId: string,
    opts?: { personId?: string; nonce?: string; groupSecret?: string }
  ) {
    const apiPath = `/groups/${groupId}`;
    const headers =
      opts?.personId && opts?.nonce
        ? await buildSignedGroupHeaders(
            groupId,
            "GET",
            apiPath,
            "",
            opts.personId,
            opts.nonce,
            opts.groupSecret
          )
        : buildHeaders(opts?.groupSecret);
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "GET",
      headers,
    });
    return handleJson<RawGroupDetail>(res);
  },

  async createGroup(
    payload: {
      name: string;
      category: string;
      members: { name: string; email: string }[];
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = "/groups";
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
    return handleJson<{
      group: {
        _id: string;
        name: string;
        category: string;
        members: string[];
        createdAt: string;
      };
      groupSecret: string;
      groupSecretExpiresAt?: string | null;
      claimTokens?: Record<string, string>;
      claimTokenExpiresAt?: string | null;
    }>(res);
  },

  async ensureDirectGroup(
    friendId: string,
    personId: string,
    nonce: string,
    friendEmail?: string
  ) {
    const apiPath = "/groups/direct";
    const bodyString = JSON.stringify({
      friendId,
      ...(friendEmail ? { friendEmail } : {}),
    });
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
      group: RawUserGroup;
      groupSecret: string;
      claimToken?: string | null;
      claimTokenExpiresAt?: string | null;
      created: boolean;
    }>(res);
  },

  async joinGroup(
    groupId: string,
    payload: {
      name: string;
      email: string;
      publicKeyJwk: JsonWebKey;
      deviceLabel?: string;
    },
    groupSecret: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/join`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify(payload),
    });
    return handleJson<{
      personId: string;
      person: { _id: string; name: string; email: string };
      trustedForAccount?: boolean;
      group?: RawGroupDetail | null;
    }>(res);
  },

  async addMemberToGroup(
    groupId: string,
    member: { name: string; email: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members`;
    const bodyString = JSON.stringify({ member });
    const headers = await buildSignedGroupHeaders(
      groupId,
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
      group: {
        _id: string;
        name: string;
        category: string;
        owner?: string;
        members: { _id: string; name: string; upiId?: string | null }[];
        /** false once a 1:1 ledger was converted into a group by this add. */
        isDirect?: boolean;
      };
      claimToken: string | null;
      claimTokenExpiresAt?: string | null;
    }>(res);
  },

  /** Issues a fresh one-time claim link token for a teammate who has not claimed their seat yet. */
  async inviteMember(
    groupId: string,
    targetPersonId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}/invite`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{
      claimToken: string | null;
      expiresAt: string | null;
      message?: string;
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
    return handleJson<{
      personId: string;
      person?: { _id: string; name: string; email: string };
      trustedForAccount?: boolean;
    }>(res);
  },

  async getInviteSecret(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/invite`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<{ groupSecret: string; expiresAt?: string | null }>(res);
  },

  async rotateInviteSecret(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/invite/rotate`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ groupSecret: string; expiresAt?: string | null }>(res);
  },

  async createDeviceLink(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/devices/link`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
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
      trustedForAccount?: boolean;
    }>(res);
  },

  async getMyDevices(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/devices`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<{ kid: string; label: string; addedAt: string | null }[]>(res);
  },

  async revokeDevice(
    groupId: string,
    kid: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/devices/${kid}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  async recoverMemberDevice(
    groupId: string,
    targetPersonId: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}/recover`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ linkToken: string; expiresAt: string }>(res);
  },

  async kickGroupMember(
    groupId: string,
    targetPersonId: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  async transferGroupOwnership(
    groupId: string,
    newOwnerId: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/owner`;
    const bodyString = JSON.stringify({ newOwnerId });
    const headers = await buildSignedGroupHeaders(
      groupId,
      "PATCH",
      apiPath,
      bodyString,
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    return handleJson<RawGroupDetail>(res);
  },

  async updateGroup(
    groupId: string,
    payload: {
      name?: string;
      category?: string;
      kittyEnabled?: boolean;
      kittyHolder?: string | null;
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}`;
    const bodyString = JSON.stringify(payload);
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
    return handleJson<RawGroupDetail>(res);
  },

  async archiveGroup(
    groupId: string,
    archived: boolean,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/archive`;
    const bodyString = JSON.stringify({ archived });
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
    return handleJson<RawGroupDetail>(res);
  },

  async leaveGroup(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/leave`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
    });
    return handleJson<void>(res);
  },

  // Expenses & Balances
  async getGroupExpenses(
    groupId: string,
    personId: string,
    nonce: string,
    opts?: { limit?: number; before?: string }
  ) {
    const params = new URLSearchParams({
      paginated: "1",
      limit: String(opts?.limit ?? 50),
    });
    if (opts?.before) params.set("before", opts.before);
    const apiPath = `/groups/${groupId}/expenses?${params.toString()}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<PaginatedResponse<RawExpense>>(res);
  },

  async getGroupBalances(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/balances`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<
      { person: { _id: string; name: string } | null; balance: number }[]
    >(res);
  },

  async getGroupSettlements(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/settlements`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<unknown[]>(res);
  },

  async addExpense(
    groupId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      category?: ExpenseCategory;
      expenseDate?: string;
      notes?: string;
      kind?: ExpenseKind;
      source?: ExpenseSource;
      split_details: { id: string; share: number }[];
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<{ _id?: string }>(res);
  },

  async updateExpense(
    groupId: string,
    expenseId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      category?: ExpenseCategory;
      expenseDate?: string;
      notes?: string;
      kind?: ExpenseKind;
      source?: ExpenseSource;
      expectedVersion?: number;
      split_details: { id: string; share: number }[];
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
      "PUT",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PUT",
      headers,
      body: bodyString,
    });
    return handleJson<unknown>(res);
  },

  async disputeExpense(
    groupId: string,
    expenseId: string,
    reason: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/dispute`;
    const bodyString = JSON.stringify({ reason });
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<unknown>(res);
  },

  /** A named payer confirms a pending expense (the last confirmation applies balances). */
  async confirmExpense(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string,
    expectedVersion?: number
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/confirm`;
    const bodyString = JSON.stringify(expectedVersion !== undefined ? { expectedVersion } : {});
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<unknown>(res);
  },

  /** A named payer rejects a pending expense; it never affects balances. */
  async rejectExpense(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string,
    reason?: string,
    expectedVersion?: number
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/reject`;
    const payload: Record<string, unknown> = {};
    if (reason && reason.trim()) payload.reason = reason.trim();
    if (expectedVersion !== undefined) payload.expectedVersion = expectedVersion;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<unknown>(res);
  },

  async clearExpenseDispute(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/dispute`;
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<void>(res);
  },

  async deleteExpense(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string,
    expectedVersion?: number
  ) {
    const qs =
      expectedVersion !== undefined
        ? `?expectedVersion=${encodeURIComponent(String(expectedVersion))}`
        : "";
    const apiPath = `/groups/${groupId}/expenses/${expenseId}${qs}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<void>(res);
  },

  // Settlements
  async getSettlementHistory(
    groupId: string,
    personId: string,
    nonce: string,
    opts?: { limit?: number; before?: string }
  ) {
    const params = new URLSearchParams({
      paginated: "1",
      limit: String(opts?.limit ?? 50),
    });
    if (opts?.before) params.set("before", opts.before);
    const apiPath = `/groups/${groupId}/settlements/history?${params.toString()}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<PaginatedResponse<RawSettlementHistoryItem>>(res);
  },

  async voidSettlement(
    groupId: string,
    settlementId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements/${settlementId}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<void>(res);
  },

  /**
   * Debtor shape `{to, amount}` → pending until `to` confirms.
   * Creditor shape `{from, to: <self>, amount}` → confirmed immediately.
   */
  async recordSettlement(
    groupId: string,
    payload: { to: string; amount: number; note?: string; from?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawSettlementRecord>(res);
  },

  /** Receiver confirms a pending settlement (balances applied server-side). */
  async confirmSettlement(
    groupId: string,
    settlementId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements/${settlementId}/confirm`;
    const bodyString = "{}";
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawSettlementRecord>(res);
  },

  /** Receiver rejects a pending settlement (no balance change). */
  async rejectSettlement(
    groupId: string,
    settlementId: string,
    payload: { reason?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements/${settlementId}/reject`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawSettlementRecord>(res);
  },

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
    code?: string
  ) {
    const apiPath = `/users/device-auth/${requestId}/respond`;
    // Approve requires the 6-digit code shown on the requesting device (server-verified)
    const bodyString = JSON.stringify(
      action === "approve" ? { action, code } : { action }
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
    return handleJson<{ status: string; groupCount?: number }>(res);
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

  async getPasskeyRegisterOptions(personId: string, nonce: string) {
    const apiPath = "/users/passkeys/register/options";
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
    return handleJson<{
      challengeId: string;
      options: PublicKeyCredentialCreationOptionsJSON;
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

  async verifyPasskeyLogin(payload: {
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

  async generateRecoveryCodes(personId: string, nonce: string) {
    const apiPath = "/users/recovery-codes/generate";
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
    return handleJson<{
      codes: string[];
      totalCount: number;
      generatedAt: string;
    }>(res);
  },

  async recoverWithRecoveryCode(payload: {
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
    }>(res);
  },

  // Payment Nudges & Web Push Subscriptions
  async sendNudge(
    groupId: string,
    payload: { to: string; message?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/nudges`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawPaymentNudge | { nudge?: RawPaymentNudge; message?: string }>(res);
  },

  async listMyNudges(personId: string, nonce: string) {
    const apiPath = "/users/me/nudges";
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
    const data = await handleJson<
      RawPaymentNudge[] | { items?: RawPaymentNudge[]; nudges?: RawPaymentNudge[] } | null
    >(res);
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.nudges)) return data.nudges;
    return [];
  },

  async getNudges(personId: string, nonce: string) {
    return api.listMyNudges(personId, nonce);
  },

  async markNudgeRead(nudgeId: string, personId: string, nonce: string) {
    const apiPath = `/users/me/nudges/${nudgeId}/read`;
    const bodyString = "{}";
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
    return handleJson<{ readAt?: string } | RawPaymentNudge | void>(res);
  },

  async getVapidKey() {
    const res = await fetch(`${BASE}/users/push/vapid-key`, {
      method: "GET",
      cache: "no-store",
    });
    return handleJson<VapidKeyResponse>(res);
  },

  async subscribePush(
    subscription: PushSubscriptionPayload | PushSubscriptionJSON,
    personId: string,
    nonce: string,
    deviceLabel?: string
  ) {
    const apiPath = "/users/me/push-subscribe";
    const endpoint = subscription.endpoint ?? "";
    const keys = subscription.keys ?? {};
    const resolvedLabel =
      "deviceLabel" in subscription && subscription.deviceLabel
        ? subscription.deviceLabel
        : deviceLabel;
    const bodyString = JSON.stringify({
      endpoint,
      keys: {
        p256dh: keys.p256dh ?? "",
        auth: keys.auth ?? "",
      },
      ...(resolvedLabel ? { deviceLabel: resolvedLabel } : {}),
    });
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
    return handleJson<{ subscribed?: boolean; count?: number }>(res);
  },

  async unsubscribePush(endpoint: string, personId: string, nonce: string) {
    const apiPath = "/users/me/push-subscribe";
    const bodyString = JSON.stringify({ endpoint });
    const headers = await buildSignedAccountHeaders(
      "DELETE",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
      body: bodyString,
    });
    return handleJson<{ unsubscribed?: boolean } | void>(res);
  },

  // Recurring Group Templates
  async getGroupTemplates(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/templates`;
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    const data = await handleJson<
      RawRecurringTemplate[] | { items?: RawRecurringTemplate[]; templates?: RawRecurringTemplate[] } | null
    >(res);
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.templates)) return data.templates;
    return [];
  },

  async createGroupTemplate(
    groupId: string,
    payload: {
      title: string;
      amount: number;
      category?: ExpenseCategory;
      notes?: string;
      splitMethod: SplitMethod;
      split_details: { id: string; share: number }[];
      cadence: TemplateCadence;
      dayOfMonth?: number;
      nextDueDate?: string;
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/templates`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawRecurringTemplate>(res);
  },

  async updateGroupTemplate(
    groupId: string,
    templateId: string,
    action: "advance" | "pause" | "resume",
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/templates/${templateId}`;
    const bodyString = JSON.stringify({ action });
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
    return handleJson<RawRecurringTemplate>(res);
  },

  async deleteGroupTemplate(
    groupId: string,
    templateId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/templates/${templateId}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<void>(res);
  },

  // GDPR Data Export & Account Erasure
  async exportMyData(personId: string, nonce: string) {
    const apiPath = "/users/me/export";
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
    return handleJson<ExportDataResponse>(res);
  },

  async deleteMyAccount(
    payload: { confirmEmail: string; confirmUnsettled?: boolean },
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/me";
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedAccountHeaders(
      "DELETE",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
      body: bodyString,
    });
    return handleJson<DeleteAccountResponse>(res);
  },
};
