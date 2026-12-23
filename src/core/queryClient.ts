import { QueryClient, onlineManager } from "@tanstack/react-query";
import { ApiError } from "@/core/apiClient";
import { queryKeys } from "@/core/queryKeys";
import { STORAGE_KEYS } from "@/core/storageConstants";
import { APP_VERSION } from "@/core/env";
import { logger } from "@/core/logger";

/** Snapshot buster: schema version + deployed app version. */
export const QUERY_CACHE_BUSTER = `s${STORAGE_KEYS.RQ_CACHE_SCHEMA_VERSION}:${APP_VERSION}`;

interface PersistedEntry {
  queryKey: readonly unknown[];
  data: unknown;
  dataUpdatedAt: number;
}

interface PersistedSnapshot {
  savedAt: number;
  /** Absent on pre-buster snapshots, which are treated as incompatible. */
  buster?: string;
  entries: PersistedEntry[];
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(
      STORAGE_KEYS.RQ_IDB_NAME,
      STORAGE_KEYS.RQ_IDB_VERSION
    );
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORAGE_KEYS.RQ_IDB_STORE)) {
        db.createObjectStore(STORAGE_KEYS.RQ_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetSnapshot(): Promise<PersistedSnapshot | undefined> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORAGE_KEYS.RQ_IDB_STORE, "readonly");
    const req = tx
      .objectStore(STORAGE_KEYS.RQ_IDB_STORE)
      .get(STORAGE_KEYS.RQ_IDB_SNAPSHOT_KEY);
    req.onsuccess = () => resolve(req.result as PersistedSnapshot | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutSnapshot(snapshot: PersistedSnapshot): Promise<void> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORAGE_KEYS.RQ_IDB_STORE, "readwrite");
    const req = tx
      .objectStore(STORAGE_KEYS.RQ_IDB_STORE)
      .put(snapshot, STORAGE_KEYS.RQ_IDB_SNAPSHOT_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbClearSnapshot(): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORAGE_KEYS.RQ_IDB_STORE, "readwrite");
      const req = tx.objectStore(STORAGE_KEYS.RQ_IDB_STORE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IDB unavailability
  }
}

// Sync TanStack Query onlineManager with browser online/offline events
if (typeof window !== "undefined") {
  onlineManager.setOnline(navigator.onLine);
  window.addEventListener("online", () => onlineManager.setOnline(true));
  window.addEventListener("offline", () => onlineManager.setOnline(false));
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: STORAGE_KEYS.RQ_MAX_CACHE_AGE_MS,
      refetchOnReconnect: true,
      refetchOnWindowFocus: true,
      networkMode: "online",
      retry: (failureCount, error) => {
        if (error instanceof ApiError) {
          if ([400, 401, 403, 404, 409, 429].includes(error.status)) {
            return false;
          }
        }
        return failureCount < 2;
      },
    },
  },
});

function isSensitiveQueryKey(queryKey: readonly unknown[]): boolean {
  if (queryKey[0] === "group" && queryKey[2] === "invite") {
    return true;
  }
  if (
    queryKey[0] === "account" &&
    (queryKey[2] === "devices" ||
      queryKey[2] === "passkeys" ||
      queryKey[2] === "recoveryCodes" ||
      queryKey[2] === "recoveryEmail" ||
      // Pending sign-in approvals carry the 6-digit confirmation code — never persist.
      queryKey[2] === "approvals")
  ) {
    return true;
  }
  return false;
}

export async function hydratePersistedQueryCache(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    // Clean up legacy 5 MB localStorage cache key if present
    window.localStorage.removeItem(STORAGE_KEYS.LEGACY_RQ_LOCALSTORAGE);
  } catch {
    // Ignore
  }
  try {
    const parsed = await idbGetSnapshot();
    if (!parsed || !Array.isArray(parsed.entries)) return;
    if (parsed.buster !== QUERY_CACHE_BUSTER) {
      // Cached server data from an incompatible build: drop it and refetch.
      logger.info("discarding persisted query cache from another build", {
        found: parsed.buster ?? null,
        expected: QUERY_CACHE_BUSTER,
      });
      await idbClearSnapshot();
      return;
    }
    const now = Date.now();
    for (const entry of parsed.entries) {
      if (
        !entry ||
        !Array.isArray(entry.queryKey) ||
        entry.data === undefined ||
        typeof entry.dataUpdatedAt !== "number"
      ) {
        continue;
      }
      if (isSensitiveQueryKey(entry.queryKey)) continue;
      if (now - entry.dataUpdatedAt > STORAGE_KEYS.RQ_MAX_CACHE_AGE_MS) continue;
      // Never overwrite fresher live data already fetched during boot
      if (queryClient.getQueryData(entry.queryKey) !== undefined) continue;
      queryClient.setQueryData(entry.queryKey, entry.data, {
        updatedAt: entry.dataUpdatedAt,
      });
    }
  } catch {
    // Ignore corrupted IDB snapshot
  }
}

void hydratePersistedQueryCache();

let persistTimer: number | null = null;

function schedulePersist(): void {
  if (typeof window === "undefined") return;
  if (persistTimer !== null) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const queries = queryClient.getQueryCache().getAll();
      const entries: PersistedEntry[] = [];
      for (const q of queries) {
        if (
          q.state.status === "success" &&
          q.state.data !== undefined &&
          !isSensitiveQueryKey(q.queryKey)
        ) {
          entries.push({
            queryKey: q.queryKey,
            data: q.state.data,
            dataUpdatedAt: q.state.dataUpdatedAt,
          });
        }
      }
      const snapshot: PersistedSnapshot = {
        savedAt: Date.now(),
        buster: QUERY_CACHE_BUSTER,
        entries,
      };
      void idbPutSnapshot(snapshot).catch(() => {});
    } catch {
      // Ignore serialization errors
    }
  }, STORAGE_KEYS.RQ_PERSIST_DEBOUNCE_MS);
}

queryClient.getQueryCache().subscribe(() => {
  schedulePersist();
});

export async function clearPersistedQueryCache(): Promise<void> {
  queryClient.clear();
  if (typeof window !== "undefined") {
    if (persistTimer !== null) {
      window.clearTimeout(persistTimer);
      persistTimer = null;
    }
    try {
      window.localStorage.removeItem(STORAGE_KEYS.LEGACY_RQ_LOCALSTORAGE);
    } catch {
      // Ignore
    }
    await idbClearSnapshot();
  }
}

export async function invalidateUserGroups(userId?: string | null): Promise<void> {
  if (!userId) return;
  await queryClient.invalidateQueries({
    queryKey: queryKeys.userGroups(userId),
    exact: true,
  });
}

/**
 * Refresh everything on screen (focus, reconnect), joining fetches already in flight instead of
 * cancelling and resending them. After a write use the targeted helpers, which do restart.
 * Automatic triggers pass `minAgeMs` so a second one arriving late skips data just loaded.
 */
export async function refetchActiveQueries(minAgeMs = 0): Promise<void> {
  const before = Date.now() - minAgeMs;
  await queryClient.invalidateQueries(
    {
      refetchType: "active",
      predicate: (q) =>
        !minAgeMs || q.state.isInvalidated || q.state.dataUpdatedAt <= before,
    },
    { cancelRefetch: false }
  );
}

/** Window in which focus, "online" and socket reconnect count as the same wake-up. */
export const WAKE_DEDUPE_MS = 5_000;

export async function invalidateGroupQueries(groupId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: queryKeys.groupDetail(groupId),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.groupExpenses(groupId),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.groupBalances(groupId),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.groupSettlements(groupId),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.groupSettlementsHistory(groupId),
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.groupTemplates(groupId),
      exact: true,
    }),
  ]);
}
