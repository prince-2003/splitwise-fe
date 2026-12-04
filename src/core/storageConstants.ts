export const STORAGE_KEYS = {
  /** Zustand persisted store key in localStorage */
  ZUSTAND_STORE: "splitr-backend-v1",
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
  /** Legacy localStorage RQ key cleaned up on hydration/reset */
  LEGACY_RQ_LOCALSTORAGE: "splitr-rq-cache-v1",
  /** Cache retention and debounce timings */
  RQ_MAX_CACHE_AGE_MS: 1000 * 60 * 60 * 24 * 7, // 7 days
  RQ_PERSIST_DEBOUNCE_MS: 250,
} as const;
