import { QueryClient, onlineManager } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { queryKeys } from "@/queries/queryKeys";

const CACHE_STORAGE_KEY = "splitr-rq-cache-v1";
const MAX_CACHE_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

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
      gcTime: MAX_CACHE_AGE_MS,
      refetchOnReconnect: true,
      refetchOnWindowFocus: true,
      networkMode: "online",
      retry: (failureCount, error) => {
        if (error instanceof ApiError) {
          if ([400, 401, 403, 404, 409].includes(error.status)) {
            return false;
          }
        }
        return failureCount < 2;
      },
    },
  },
});

interface PersistedEntry {
  queryKey: readonly unknown[];
  data: unknown;
  dataUpdatedAt: number;
}

interface PersistedSnapshot {
  savedAt: number;
  entries: PersistedEntry[];
}

function hydrateQueryCache(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as PersistedSnapshot;
    if (!parsed || !Array.isArray(parsed.entries)) return;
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
      if (now - entry.dataUpdatedAt > MAX_CACHE_AGE_MS) continue;
      queryClient.setQueryData(entry.queryKey, entry.data, {
        updatedAt: entry.dataUpdatedAt,
      });
    }
  } catch {
    // Ignore corrupted cache snapshot
  }
}

hydrateQueryCache();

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
        if (q.state.status === "success" && q.state.data !== undefined) {
          entries.push({
            queryKey: q.queryKey,
            data: q.state.data,
            dataUpdatedAt: q.state.dataUpdatedAt,
          });
        }
      }
      const snapshot: PersistedSnapshot = {
        savedAt: Date.now(),
        entries,
      };
      window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore quota or serialization failures
    }
  }, 250);
}

queryClient.getQueryCache().subscribe(() => {
  schedulePersist();
});

export function clearPersistedQueryCache(): void {
  if (typeof window !== "undefined") {
    if (persistTimer !== null) {
      window.clearTimeout(persistTimer);
      persistTimer = null;
    }
    try {
      window.localStorage.removeItem(CACHE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  queryClient.clear();
}

export async function invalidateUserGroups(userId?: string | null): Promise<void> {
  if (!userId) return;
  await queryClient.invalidateQueries({
    queryKey: queryKeys.userGroups(userId),
    exact: true,
  });
}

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
  ]);
}
