/**
 * Versioned migrations for the zustand `persist` snapshot (localStorage key
 * STORAGE_KEYS.ZUSTAND_STORE). This snapshot holds the user's OFFLINE QUEUE
 * (`pendingQueue`) and unresolved `conflicts`, so migrations must be strictly
 * lossless for those fields: never drop, never truncate.
 *
 * History:
 *   0 / undefined – implicit (no `version` option set before this change)
 *   1             – same shape as 0, formalised + normalised
 */
import { logger } from "@/core/logger";
import { STORAGE_KEYS } from "@/core/storageConstants";

export const STORE_PERSIST_VERSION = 1;

type Snapshot = Record<string, unknown>;

/** Copies the raw persisted JSON aside so a newer build's data is never lost. */
function backupRawSnapshot(fromVersion: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE);
    if (raw) {
      localStorage.setItem(
        `${STORAGE_KEYS.ZUSTAND_STORE}:backup-v${fromVersion}`,
        raw
      );
    }
  } catch {
    // Quota / blocked storage: best effort only
  }
}

function normalizeList(
  state: Snapshot,
  key: "pendingQueue" | "conflicts",
  fromVersion: number
): void {
  const value = state[key];
  if (Array.isArray(value)) return;
  if (value === undefined || value === null) {
    state[key] = [];
    return;
  }
  // Unexpected shape: keep the original aside rather than silently dropping it.
  backupRawSnapshot(fromVersion);
  logger.warn("persisted list had unexpected shape; backed up and reset", {
    key,
    fromVersion,
    type: typeof value,
  });
  state[key] =
    typeof value === "object" ? Object.values(value as Record<string, unknown>) : [];
}

/**
 * zustand `persist.migrate`: returns the state to merge into the store.
 * Pass-through + normalisation; future versions are kept as-is (and the raw
 * snapshot backed up) instead of being discarded.
 */
export function migratePersistedStore(
  persistedState: unknown,
  version: number | undefined
): Snapshot {
  const fromVersion = typeof version === "number" ? version : 0;
  if (!persistedState || typeof persistedState !== "object") {
    if (persistedState !== undefined && persistedState !== null) {
      logger.warn("persisted store snapshot was not an object; ignoring", {
        fromVersion,
      });
    }
    return {};
  }
  const state: Snapshot = { ...(persistedState as Snapshot) };

  if (fromVersion > STORE_PERSIST_VERSION) {
    backupRawSnapshot(fromVersion);
    logger.warn("persisted store is from a newer app version; keeping data", {
      fromVersion,
      currentVersion: STORE_PERSIST_VERSION,
    });
  }

  // v0 -> v1: same shape; normalise collections and scalar flags.
  normalizeList(state, "pendingQueue", fromVersion);
  normalizeList(state, "conflicts", fromVersion);
  if (state.tokens !== undefined && (typeof state.tokens !== "object" || state.tokens === null)) {
    state.tokens = {};
  }
  if ("accountKeyTrusted" in state) {
    state.accountKeyTrusted = state.accountKeyTrusted === true;
  }
  if ("simplifyDebts" in state && typeof state.simplifyDebts !== "boolean") {
    delete state.simplifyDebts; // fall back to the store default
  }
  if ("accountKeyOwnerId" in state && typeof state.accountKeyOwnerId !== "string") {
    state.accountKeyOwnerId = null;
  }
  if ("pendingNudgeReads" in state) {
    const list = state.pendingNudgeReads;
    state.pendingNudgeReads = Array.isArray(list)
      ? list.filter((x): x is string => typeof x === "string").slice(-500)
      : [];
  }
  return state;
}
