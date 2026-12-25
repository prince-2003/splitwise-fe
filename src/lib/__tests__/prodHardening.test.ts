import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { resolveApiBaseUrl, resolveWsUrl } from "@/lib/env";
import {
  clearRecentLogs,
  exportDiagnosticLogs,
  getRecentLogs,
  LOG_BUFFER_SIZE,
  logger,
  redact,
} from "@/lib/logger";
import { migratePersistedStore, STORE_PERSIST_VERSION } from "@/lib/persistMigrations";
import {
  hydratePersistedQueryCache,
  QUERY_CACHE_BUSTER,
  queryClient,
} from "@/lib/queryClient";
import { STORAGE_KEYS } from "@/lib/storageConstants";
import { useAppStore } from "@/store";

const QUEUE = [
  {
    id: "q1",
    type: "addExpense",
    groupId: "g1",
    payload: { description: "Chai", amount: 12000 },
    createdAt: 1_700_000_000_000,
    retryCount: 2,
  },
  { id: "q2", type: "settle", groupId: "g1", payload: { amount: 500 }, createdAt: 1 },
];
const CONFLICTS = [{ id: "c1", mutationId: "q0", reason: "version_mismatch" }];

describe("env resolution", () => {
  it("normalises absolute, same-origin and missing API URLs", () => {
    expect(resolveApiBaseUrl("https://api.example.com/")).toBe("https://api.example.com");
    expect(resolveApiBaseUrl("https://example.com/api/")).toBe("https://example.com/api");
    expect(resolveApiBaseUrl("/api/")).toBe("/api");
    expect(resolveApiBaseUrl(undefined)).toBe("http://localhost:3000");
    expect(resolveApiBaseUrl("javascript:alert(1)")).toBe("http://localhost:3000");
  });

  it("derives or honours the WebSocket URL", () => {
    expect(resolveWsUrl(undefined, "https://api.example.com")).toBe("wss://api.example.com/ws");
    expect(resolveWsUrl(undefined, "http://localhost:3000")).toBe("ws://localhost:3000/ws");
    expect(resolveWsUrl("https://rt.example.com/socket/", "/api")).toBe(
      "wss://rt.example.com/socket"
    );
    const host = window.location.host;
    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    expect(resolveWsUrl(undefined, "/api")).toBe(`${scheme}//${host}/api/ws`);
    expect(resolveWsUrl("/rt", "https://api.example.com")).toBe(`${scheme}//${host}/rt`);
  });
});

describe("logger", () => {
  beforeEach(() => {
    clearRecentLogs();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("redacts secrets, codes, JWKs and emails", () => {
    const out = redact({
      headers: { "x-signature": "abc", "x-nonce": "n", "x-request-id": "rid-1" },
      groupSecret: "s3cr3t",
      code: "123456",
      publicKeyJwk: { kty: "EC", x: "1", y: "2" },
      email: "a@b.co",
      note: "contact priya@example.com token=abcdef",
      opaque: "A".repeat(64),
      status: 401,
    }) as Record<string, unknown>;
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/s3cr3t|123456|priya@example\.com|abcdef|"kty"|AAAAAAAAAA/);
    expect((out.headers as Record<string, unknown>)["x-request-id"]).toBe("rid-1");
    expect(out.status).toBe(401);
  });

  it("keeps a bounded ring buffer and exports redacted diagnostics", () => {
    for (let i = 0; i < LOG_BUFFER_SIZE + 25; i++) logger.info(`entry ${i}`);
    logger.error("boom", { nonce: "zzz-nonce", requestId: "r-1" });
    const logs = getRecentLogs();
    expect(logs).toHaveLength(LOG_BUFFER_SIZE);
    expect(logs[0].message).toBe("entry 26");
    const exported = exportDiagnosticLogs();
    expect(exported).toContain('"requestId":"r-1"');
    expect(exported).not.toContain("zzz-nonce");
  });
});

describe("persisted store migration (offline queue safety)", () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ pendingQueue: [], conflicts: [] });
  });

  it("migrates a legacy (v0) snapshot with its queue intact", async () => {
    localStorage.setItem(
      STORAGE_KEYS.ZUSTAND_STORE,
      JSON.stringify({
        version: 0,
        state: { pendingQueue: QUEUE, conflicts: CONFLICTS, simplifyDebts: false, tokens: {} },
      })
    );
    await useAppStore.persist.rehydrate();
    const s = useAppStore.getState();
    expect(s.pendingQueue).toEqual(QUEUE);
    expect(s.conflicts).toEqual(CONFLICTS);
    expect("simplifyDebts" in s).toBe(false); // a saved choice for the removed switch is dropped
    const rewritten = JSON.parse(localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE)!);
    expect(rewritten.version).toBe(STORE_PERSIST_VERSION);
    expect(rewritten.state.pendingQueue).toEqual(QUEUE);
  });

  it("keeps data from an unknown future version and backs up the raw snapshot", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const raw = JSON.stringify({
      version: 99,
      state: { pendingQueue: QUEUE, conflicts: [], futureField: { x: 1 } },
    });
    localStorage.setItem(STORAGE_KEYS.ZUSTAND_STORE, raw);
    await useAppStore.persist.rehydrate();
    expect(useAppStore.getState().pendingQueue).toEqual(QUEUE);
    expect(localStorage.getItem(`${STORAGE_KEYS.ZUSTAND_STORE}:backup-v99`)).toBe(raw);
    vi.restoreAllMocks();
  });

  it("normalises missing collections without inventing data", () => {
    expect(migratePersistedStore({ simplifyDebts: true }, undefined)).toEqual({
      pendingQueue: [],
      conflicts: [],
    });
    expect(migratePersistedStore(null, 0)).toEqual({});
  });
});

async function putSnapshot(snapshot: unknown): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(STORAGE_KEYS.RQ_IDB_NAME, STORAGE_KEYS.RQ_IDB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORAGE_KEYS.RQ_IDB_STORE)) {
        req.result.createObjectStore(STORAGE_KEYS.RQ_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORAGE_KEYS.RQ_IDB_STORE, "readwrite");
    tx.objectStore(STORAGE_KEYS.RQ_IDB_STORE).put(snapshot, STORAGE_KEYS.RQ_IDB_SNAPSHOT_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

describe("persisted query cache buster", () => {
  const key = ["user", "u1", "groups"] as const;
  beforeEach(() => queryClient.clear());

  it("ignores a snapshot written by an incompatible build", async () => {
    await putSnapshot({
      savedAt: Date.now(),
      buster: "s0:0.0.1",
      entries: [{ queryKey: key, data: ["stale"], dataUpdatedAt: Date.now() }],
    });
    await hydratePersistedQueryCache();
    expect(queryClient.getQueryData(key)).toBeUndefined();
  });

  it("ignores legacy snapshots without a buster", async () => {
    await putSnapshot({
      savedAt: Date.now(),
      entries: [{ queryKey: key, data: ["legacy"], dataUpdatedAt: Date.now() }],
    });
    await hydratePersistedQueryCache();
    expect(queryClient.getQueryData(key)).toBeUndefined();
  });

  it("hydrates a snapshot with the current buster", async () => {
    await putSnapshot({
      savedAt: Date.now(),
      buster: QUERY_CACHE_BUSTER,
      entries: [{ queryKey: key, data: ["fresh"], dataUpdatedAt: Date.now() }],
    });
    await hydratePersistedQueryCache();
    expect(queryClient.getQueryData(key)).toEqual(["fresh"]);
  });
});

describe("api correlation ids", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends x-request-id/x-trace-id and attaches them to ApiError", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "nope" }), {
        status: 409,
        headers: { "x-request-id": "srv-req-1", "x-trace-id": "srv-trace-1" },
      })
    );
    const err = await api.createOrFindUser("A", "a@example.com").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.requestId).toBe("srv-req-1");
    expect(err.traceId).toBe("srv-trace-1");
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers.get("x-trace-id")).toBeTruthy();
    expect(headers.get("content-type")).toBe("application/json");
  });
});
