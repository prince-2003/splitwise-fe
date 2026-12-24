import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { exportAccountPublicKeyJwk } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { STORAGE_KEYS } from "@/lib/storageConstants";
import { useAppStore } from "@/store";
import type { QueuedMutation, SyncConflict } from "@/domain/types";

const LIMIT = "max_devices_evicted";

const queued = (id: string, groupId: string): QueuedMutation => ({
  id,
  nonce: `nonce-${id}`,
  type: "ADD_EXPENSE",
  tempId: `temp-${id}`,
  groupId,
  payload: {
    description: `Expense ${id}`,
    amount: 100,
    paid_by: "u1",
    split_details: [{ id: "u1", share: 100 }],
  },
  createdAt: "2026-01-01T00:00:00.000Z",
});

const conflict = (id: string, groupId: string) =>
  ({ id, groupId, mutationType: "ADD_EXPENSE" }) as unknown as SyncConflict;

const token = (personId: string) => ({ keyRegistered: true, trustedForAccount: true, personId });
const ids = (list: { id: string }[]) => list.map((x) => x.id);
const signIn = (personId: string, groupIds: string[], removedDevice?: string) =>
  useAppStore.getState().hydrateRecoveredSession({
    person: { _id: personId, name: personId, email: `${personId}@example.com` },
    groups: groupIds.map((groupId) => ({ groupId, groupSecret: "s" })),
    removedDevice,
  });

describe("a device signed out by the device limit", () => {
  beforeEach(() => {
    localStorage.clear();
    queryClient.clear();
    vi.restoreAllMocks();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "u1@example.com" },
      accountKeyTrusted: true,
      rememberedAccounts: {},
      tokens: { g1: token("u1"), g2: token("u1") },
      pendingQueue: [queued("a", "g1"), queued("b", "g2")],
      conflicts: [conflict("c", "g1")],
      heldChanges: {},
      isSyncingQueue: false,
      isOnline: true,
      toasts: [],
    });
  });

  it("keeps its unsynced changes and gives them back only to the same account", async () => {
    await useAppStore.getState().handleDeviceRevoked(undefined, true, LIMIT);
    let st = useAppStore.getState();
    expect(st.currentUser).toBeNull();
    expect(st.pendingQueue).toEqual([]);
    expect(st.conflicts).toEqual([]);
    expect(st.toasts.at(-1)?.message).toMatch(/device limit.*unsynced changes/i);
    // Survives a restart of the app.
    expect(localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE)).toContain("nonce-a");

    // Someone else signs in on this device, in the same group.
    await exportAccountPublicKeyJwk();
    await signIn("u2", ["g1"]);
    expect(useAppStore.getState().pendingQueue).toEqual([]);
    expect(useAppStore.getState().conflicts).toEqual([]);

    // The same account comes back, but can only open g1 for now.
    await signIn("u1", ["g1"]);
    st = useAppStore.getState();
    expect(st.pendingQueue).toEqual([queued("a", "g1")]);
    expect(ids(st.conflicts)).toEqual(["c"]);

    st.setGroupTokens("g2", token("u1"));
    st = useAppStore.getState();
    expect(ids(st.pendingQueue)).toEqual(["a", "b"]);
    expect(st.heldChanges).toEqual({});
  });

  it("does not give them to a group-only sign-in", async () => {
    await useAppStore.getState().handleDeviceRevoked(undefined, true, LIMIT);
    useAppStore.setState({ currentUser: { id: "u1", name: "A", email: "u1@example.com" }, accountKeyTrusted: false });
    useAppStore.getState().setGroupTokens("g1", { ...token("u1"), trustedForAccount: false });
    expect(useAppStore.getState().pendingQueue).toEqual([]);
  });

  it("wipes them when the device is revoked by hand or the account is deleted", async () => {
    await useAppStore.getState().handleDeviceRevoked(undefined, true);
    expect(useAppStore.getState().heldChanges).toEqual({});
    expect(useAppStore.getState().toasts.at(-1)?.message).toMatch(/revoked from another device/i);

    const held = { u1: { pendingQueue: [queued("a", "g1")], conflicts: [] }, u2: { pendingQueue: [queued("z", "g1")], conflicts: [] } };
    useAppStore.setState({
      currentUser: { id: "u1", name: "A", email: "u1@example.com" },
      tokens: { g1: token("u1") },
      heldChanges: held,
    });
    await useAppStore.getState().handleAccountDeleted();
    expect(useAppStore.getState().heldChanges).toEqual({ u2: held.u2 });
  });

  it("finds out while syncing: stops, keeps every change", async () => {
    const add = vi
      .spyOn(api, "addExpense")
      .mockRejectedValue(new ApiError(403, "Invalid", { code: "INVALID_SIGNATURE", reason: LIMIT }));
    await useAppStore.getState().flushQueue();
    const st = useAppStore.getState();
    expect(add).toHaveBeenCalledTimes(1);
    expect(st.currentUser).toBeNull();
    expect(st.conflicts).toEqual([]);
    expect(ids(st.heldChanges.u1.pendingQueue)).toEqual(["a", "b"]);
    expect(ids(st.heldChanges.u1.conflicts)).toEqual(["c"]);
  });

  it("a sync interrupted by a sign-out leaves nothing behind for the next account", async () => {
    vi.spyOn(api, "addExpense").mockImplementation(async () => {
      await useAppStore.getState().handleDeviceRevoked(undefined, true, LIMIT);
      throw new ApiError(403, "Invalid", { code: "INVALID_SIGNATURE" });
    });
    await useAppStore.getState().flushQueue();
    const st = useAppStore.getState();
    expect(st.conflicts).toEqual([]);
    expect(ids(st.heldChanges.u1.pendingQueue)).toEqual(["a", "b"]);
  });
});

describe("telling the user which device was signed out", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "u1@example.com" },
      accountKeyTrusted: true,
      tokens: {},
      pendingQueue: [],
      conflicts: [],
      heldChanges: {},
      isOnline: true,
      toasts: [],
    });
  });

  it("after a sign-in nobody had to approve", async () => {
    await signIn("u1", [], "Old laptop");
    expect(useAppStore.getState().toasts.at(-1)).toMatchObject({ type: "info", message: expect.stringContaining("Old laptop") });
  });

  it("after approving with a device to remove", async () => {
    const respond = vi
      .spyOn(api, "respondToDeviceApproval")
      .mockResolvedValue({ status: "approved", removedDevice: "Old laptop" });
    await useAppStore.getState().respondIncomingApproval("req1", "approve", "123456", "kid-old");
    expect(respond).toHaveBeenCalledWith("req1", "approve", "u1", expect.any(String), "123456", "kid-old");
    expect(useAppStore.getState().toasts.at(-1)?.message).toBe("New device approved. Old laptop was signed out.");
  });
});
