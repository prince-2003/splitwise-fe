import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, configure, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { useSyncLifecycle } from "@/app/lifecycle/useSyncLifecycle";
import { api, ApiError } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk, getAccountKeyKid } from "@/lib/deviceAuth";
import { connectDeviceAuthWs } from "@/lib/deviceAuthWs";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/store";
import type { Group, QueuedMutation } from "@/domain/types";

vi.mock("@/lib/deviceAuthWs", () => ({ connectDeviceAuthWs: vi.fn(() => () => {}) }));

// The first screen of a file waits for its lazy chunks.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 15_000 });

// Not restored after a test: a late request must never reach a real server.
globalThis.fetch = vi.fn(async () => Response.json({}, { status: 500 }));

const queued = { id: "a", nonce: "n-a", type: "ADD_EXPENSE", tempId: "t", groupId: "g1", payload: { description: "Tea", amount: 10, paid_by: "u1", split_details: [{ id: "u1", share: 10 }] }, createdAt: "2026-01-01T00:00:00.000Z" } as unknown as QueuedMutation;
const token = { keyRegistered: true, trustedForAccount: true, personId: "u1" };
const st = () => useAppStore.getState();
const app = (
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>
);
const signedOut = /revoked from another device|signed out/i;

/** Signed in on this browser with a real key, and one change not sent yet. */
async function signedIn() {
  await exportAccountPublicKeyJwk();
  const kid = (await getAccountKeyKid())!;
  useAppStore.setState({
    currentUser: { id: "u1", name: "Asha", email: "asha@example.com" },
    accountKeyTrusted: true,
    accountKids: { u1: kid },
    unconfirmedAccountId: null,
    tokens: { g1: token },
    pendingQueue: [queued],
    conflicts: [],
    heldChanges: {},
    rememberedAccounts: {},
    pendingApprovalRequest: null,
    approvalStatus: null,
    activeNav: "dashboard",
    activeGroupId: null,
    isOnline: true,
    toasts: [],
  });
  return kid;
}

let revoke: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  localStorage.clear();
  queryClient.clear();
  await clearAllDeviceKeys();
  vi.spyOn(api, "getUserGroups").mockResolvedValue([{ _id: "g1", name: "Goa", category: "trip", members: [] }] as never);
  revoke = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a browser that lost its key", () => {
  it("scenario 1: with its key, the same browser is already in", async () => {
    const kid = await signedIn();
    render(app);
    await act(() => st().checkAccountKey());
    expect(screen.queryByText(/needs to confirm it's you/i)).not.toBeInTheDocument();
    expect(st()).toMatchObject({ unconfirmedAccountId: null, accountKids: { u1: kid }, pendingQueue: [queued] });
  });

  it("scenario 4: keeps the account and unsynced changes, and asks to confirm it's you", async () => {
    const oldKid = await signedIn();
    await clearAllDeviceKeys();
    render(app);

    expect(await screen.findByRole("heading", { name: /this browser needs to confirm it's you/i })).toBeInTheDocument();
    expect(st().currentUser?.id).toBe("u1");
    expect(st().heldChanges.u1.pendingQueue).toEqual([queued]);
    expect(st().toasts.some((t) => signedOut.test(t.message))).toBe(false);
    // Nothing made a new key behind the user's back.
    expect(await getAccountKeyKid()).toBeNull();

    // Signing back in brings the changes back and removes the dead device.
    await exportAccountPublicKeyJwk();
    const newKid = (await getAccountKeyKid())!;
    await act(async () => {
      await st().hydrateRecoveredSession({
        person: { _id: "u1", name: "Asha", email: "asha@example.com" },
        groups: [{ groupId: "g1", groupSecret: "s" }],
      });
    });
    await waitFor(() => expect(revoke).toHaveBeenCalledWith(oldKid, "u1", expect.any(String)));
    await waitFor(() => expect(st().accountKids.u1).toBe(newKid));
    expect(st()).toMatchObject({ unconfirmedAccountId: null, pendingQueue: [queued], heldChanges: {} });
    await waitFor(() =>
      expect(screen.queryByText(/needs to confirm it's you/i)).not.toBeInTheDocument()
    );
  });

  it("syncing without a key keeps every change instead of turning it into a conflict", async () => {
    await signedIn();
    await clearAllDeviceKeys();
    await st().flushQueue();
    expect(st().conflicts).toEqual([]);
    expect(st().heldChanges.u1.pendingQueue).toEqual([queued]);
    expect(st().unconfirmedAccountId).toBe("u1");
  });

  it("a storage read error is not a lost key", async () => {
    await signedIn();
    const open = vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(() => {
      throw new Error("storage is busy");
    });
    await st().checkAccountKey();
    open.mockRestore();
    expect(st()).toMatchObject({ unconfirmedAccountId: null, accountKeyTrusted: true, pendingQueue: [queued] });
  });

  it("says revoked only when the server gives a reason", async () => {
    await signedIn();
    await st().handleKeyRejected(new ApiError(403, "No", { code: "DEVICE_REVOKED" }));
    expect(st().unconfirmedAccountId).toBe("u1");
    expect(st().currentUser?.id).toBe("u1");
    expect(st().heldChanges.u1.pendingQueue).toEqual([queued]);

    await signedIn();
    await st().handleKeyRejected(new ApiError(403, "No", { code: "DEVICE_REVOKED", reason: "account_device_revoked" }));
    expect(st().currentUser).toBeNull();
    expect(st().heldChanges).toEqual({});
    expect(st().accountKids).toEqual({});
    expect(st().toasts.at(-1)?.message).toMatch(signedOut);
  });

  it("offers the lost device's place first when the account is full", async () => {
    await signedIn();
    await st().handleKeyLost();
    const run = vi.fn(async () => "ok");
    await st().withDeviceChoice(run);
    expect(run).toHaveBeenCalledWith({ canChooseDevice: true, removeKid: st().accountKids.u1 });
  });

  it("asks the browser to keep its storage", async () => {
    const persist = vi.fn(async () => true);
    Object.defineProperty(navigator, "storage", { configurable: true, value: { persisted: async () => false, persist } });
    await signedIn();
    render(app);
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    Reflect.deleteProperty(navigator, "storage");
  });
});

describe("live updates sign with what the server accepts", () => {
  const connect = vi.mocked(connectDeviceAuthWs);
  const groups = [{ id: "g1", name: "Goa", category: "trip", memberIds: ["u1"] }] as Group[];
  const run = async () => {
    connect.mockClear();
    const { unmount } = renderHook(() =>
      useSyncLifecycle({
        groups,
        refreshAll: async () => {},
        canAddExpense: false,
        onOpenJoinModal: () => {},
        onCloseAllOverlays: () => {},
        onQuickAddExpense: () => {},
      })
    );
    await waitFor(() => expect(connect).toHaveBeenCalled());
    const last = connect.mock.calls.at(-1)![0];
    unmount();
    return last;
  };

  it("a device trusted for one group only signs for that group", async () => {
    await signedIn();
    useAppStore.setState({ pendingQueue: [], accountKeyTrusted: false, tokens: { g1: { ...token, trustedForAccount: false } } });
    expect(await run()).toMatchObject({ proof: { groupId: "g1" } });
  });

  it("an account device signs for the account", async () => {
    await signedIn();
    useAppStore.setState({ pendingQueue: [] });
    const cb = await run();
    expect(cb.proof).toBeUndefined();
    expect(cb.watchOnly).toBeFalsy();
  });

  it("a device waiting for approval only watches its request", async () => {
    await signedIn();
    useAppStore.setState({
      pendingQueue: [],
      currentUser: { id: "", name: "asha", email: "asha@example.com" },
      accountKeyTrusted: false,
      tokens: {},
      pendingApprovalRequest: { requestId: "r1", code: "123456", pollToken: "p" },
    });
    expect(await run()).toMatchObject({ watchOnly: true, watchRequestId: "r1" });
  });
});
