export const STORAGE_KEYS = {
  /** Zustand persisted store key in localStorage */
  ZUSTAND_STORE: "splitr-backend-v1",
  /** Tab-scoped sessionStorage map holding pre-claim guest groupSecrets */
  GUEST_SECRETS: "splitr:guest-secrets:v1",
  /** Fingerprint of the email whose last device this browser removed */
  NO_DEVICE_HINT: "splitr:no-device:v1",
  /** Tab-scoped sessionStorage draft keys for zero-loss SW updates */
  DRAFT_EXPENSE: "splitr:draft:expense:v1",
  DRAFT_SETTLE: "splitr:draft:settle:v1",
  DRAFT_GROUP: "splitr:draft:group:v1",
  DRAFT_MAX_AGE_MS: 1000 * 60 * 60 * 24, // 24 hours
  /** IndexedDB database holding non-extractable ECDSA P-256 keys */
  AUTH_IDB_NAME: "splitr-device-auth",
  AUTH_IDB_VERSION: 1,
  AUTH_IDB_STORE: "keypairs",
  ACCOUNT_KEY_SLOT: "__account__",
  /** IndexedDB database holding persisted TanStack Query cache */
  RQ_IDB_NAME: "splitr-rq-cache",
  RQ_IDB_VERSION: 1,
  RQ_IDB_STORE: "snapshots",
  RQ_IDB_SNAPSHOT_KEY: "cache-v1",
  /**
   * Bump when the shape of cached server data changes incompatibly. Combined
   * with the app version into the snapshot "buster": a mismatch discards the
   * persisted QUERY CACHE only (the offline mutation queue lives in the zustand
   * snapshot under ZUSTAND_STORE and is never touched by this).
   */
  RQ_CACHE_SCHEMA_VERSION: 1,
  /** Legacy localStorage RQ key cleaned up on hydration/reset */
  LEGACY_RQ_LOCALSTORAGE: "splitr-rq-cache-v1",
  /** Cache retention and debounce timings */
  RQ_MAX_CACHE_AGE_MS: 1000 * 60 * 60 * 24 * 7, // 7 days
  RQ_PERSIST_DEBOUNCE_MS: 250,
} as const;

/** Reads a pre-claim guest groupSecret from tab-scoped sessionStorage. */
export function readGuestSecret(groupId: string): string | undefined {
  if (!groupId || typeof sessionStorage === "undefined") return undefined;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.GUEST_SECRETS);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed?.[groupId];
    return typeof val === "string" && val.length > 0 ? val : undefined;
  } catch {
    return undefined;
  }
}

/** Writes a pre-claim guest groupSecret to tab-scoped sessionStorage. */
export function writeGuestSecret(groupId: string, secret: string): void {
  if (!groupId || !secret || typeof sessionStorage === "undefined") return;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.GUEST_SECRETS);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const next =
      parsed && typeof parsed === "object"
        ? { ...parsed, [groupId]: secret }
        : { [groupId]: secret };
    sessionStorage.setItem(STORAGE_KEYS.GUEST_SECRETS, JSON.stringify(next));
  } catch {
    // Ignore sessionStorage errors in restricted contexts
  }
}

/** Removes a group's pre-claim guest secret from tab-scoped sessionStorage. */
export function clearGuestSecret(groupId: string): void {
  if (!groupId || typeof sessionStorage === "undefined") return;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.GUEST_SECRETS);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (!parsed || typeof parsed !== "object" || !(groupId in parsed)) return;
    const next = { ...parsed };
    delete next[groupId];
    if (Object.keys(next).length === 0) {
      sessionStorage.removeItem(STORAGE_KEYS.GUEST_SECRETS);
    } else {
      sessionStorage.setItem(STORAGE_KEYS.GUEST_SECRETS, JSON.stringify(next));
    }
  } catch {
    // Ignore sessionStorage errors in restricted contexts
  }
}

export interface DraftEnvelope {
  userId?: string;
  updatedAt: number;
}

/** Reads a non-expired draft for `userId` from tab-scoped sessionStorage. */
export function readDraft<T extends DraftEnvelope>(
  key: string,
  userId?: string
): T | null {
  if (!key || typeof sessionStorage === "undefined") return null;
  if (userId !== undefined && !userId) return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T | null;
    if (!parsed || typeof parsed !== "object") {
      sessionStorage.removeItem(key);
      return null;
    }
    if (
      typeof parsed.updatedAt !== "number" ||
      !Number.isFinite(parsed.updatedAt) ||
      Date.now() - parsed.updatedAt > STORAGE_KEYS.DRAFT_MAX_AGE_MS
    ) {
      sessionStorage.removeItem(key);
      return null;
    }
    if (userId !== undefined && parsed.userId !== userId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Writes a draft payload to tab-scoped sessionStorage safely. */
export function writeDraft<T extends object>(key: string, draft: T): void {
  if (!key || typeof sessionStorage === "undefined") return;
  try {
    const payload =
      "updatedAt" in draft &&
      typeof (draft as { updatedAt?: unknown }).updatedAt === "number"
        ? draft
        : { ...draft, updatedAt: Date.now() };
    sessionStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore sessionStorage errors in restricted contexts
  }
}

/** Clears a draft payload from tab-scoped sessionStorage safely. */
export function clearDraft(key: string): void {
  if (!key || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore sessionStorage errors in restricted contexts
  }
}
