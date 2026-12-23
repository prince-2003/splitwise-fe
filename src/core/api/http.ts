import {
  signAccountRequestWithKid,
  signDeviceRequestWithKid,
  type SignedWithKid,
} from "@/core/deviceAuth";
import { API_BASE_URL, SEND_CORRELATION_HEADERS } from "@/core/env";
import { EXPIRED_INVITE_MESSAGE } from "@/core/inviteExpiry";
import { logger } from "@/core/logger";
import {
  HEADER_KEY_ID,
  HEADER_NONCE,
  HEADER_PERSON_ID,
  HEADER_SIGNATURE,
  HEADER_TIMESTAMP,
} from "@/contract";

export const BASE = API_BASE_URL;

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

// Long enough for a sleeping free-plan server to wake.
const READ_TIMEOUT_MS = 60_000;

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
  // Refreshes join a read already in flight, so one stuck on a dead connection must end.
  // Writes get no limit: aborting one the server already applied would send it again.
  if (method === "GET" && !finalInit.signal) {
    finalInit = { ...finalInit, signal: AbortSignal.timeout(READ_TIMEOUT_MS) };
  }
  let res: Response;
  try {
    res = await globalThis.fetch(input, finalInit);
  } catch (raw) {
    // "signal timed out" would reach the user as is.
    const err =
      (raw as Error | undefined)?.name === "TimeoutError"
        ? new Error("The server took too long to respond. Please try again.")
        : raw;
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
export const fetch = apiFetch;

export function buildHeaders(groupSecret?: string) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  return h;
}

export async function buildSignedHeaders(
  sign: (
    method: string,
    apiPath: string,
    nonce: string,
    bodyString: string,
    timestamp: string
  ) => Promise<SignedWithKid>,
  method: string,
  apiPath: string,
  bodyString: string,
  personId: string,
  nonce: string,
  groupSecret?: string
) {
  const timestamp = String(Date.now());
  const { signature, kid } = await sign(method, apiPath, nonce, bodyString, timestamp);
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    [HEADER_PERSON_ID]: personId,
    [HEADER_NONCE]: nonce,
    [HEADER_TIMESTAMP]: timestamp,
    [HEADER_SIGNATURE]: signature,
    // Lookup hint so the server verifies one key instead of trying all; not signed.
    [HEADER_KEY_ID]: kid,
  };
  if (groupSecret) h["x-group-secret"] = groupSecret;
  return h;
}

export function buildSignedGroupHeaders(
  groupId: string,
  method: string,
  apiPath: string,
  bodyString: string,
  personId: string,
  nonce: string,
  groupSecret?: string
) {
  return buildSignedHeaders(
    (m, p, n, b, ts) => signDeviceRequestWithKid(groupId, m, p, n, b, ts),
    method,
    apiPath,
    bodyString,
    personId,
    nonce,
    groupSecret
  );
}

export function buildSignedAccountHeaders(
  method: string,
  apiPath: string,
  bodyString: string,
  personId: string,
  nonce: string
) {
  return buildSignedHeaders(
    signAccountRequestWithKid,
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

/** True only for the backend's device-auth failure (403 + code DEVICE_REVOKED); other 403s must not wipe the account. */
export function isDeviceRevokedError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && err.data?.code === "DEVICE_REVOKED";
}

/** Why the server removed this device (403 `reason`), if it said so. */
export function revokedReason(err: unknown): string | undefined {
  const reason = err instanceof ApiError && err.status === 403 ? err.data?.reason : undefined;
  return typeof reason === "string" ? reason : undefined;
}

export function sanitizeApiMessage(status: number, rawMessage?: string): string {
  const msg = rawMessage || "";
  const isTechnical =
    /x-group-secret|x-person-id|x-nonce|x-signature|x-key-id|ecdsa|jwk|publickey|device key|groupsecret|claimtoken|linktoken|objectid|cast/i.test(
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

export async function handleJson<T>(res: Response): Promise<T> {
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

