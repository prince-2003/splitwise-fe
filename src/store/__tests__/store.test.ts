import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, isDeviceRevokedError } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk, getAccountKeyKid, hasAccountKey, hasStashedAccountKey } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { readGuestSecret, STORAGE_KEYS } from "@/lib/storageConstants";
import { PAIRING_LINK_TTL_MS, purgeForeignSessionTokens, useAppStore } from "@/store";

describe("useAppStore critical contracts", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    queryClient.clear();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "ananya@example.com" },
      accountKeyTrusted: true,
      rememberedAccounts: {},
      tokens: {
        g1: {
          groupSecret: "sec-1",
          keyRegistered: true,
          trustedForAccount: true,
          personId: "u1",
        },
      },
      pendingQueue: [],
      conflicts: [],
      simplifyDebts: true,
      activeNav: "dashboard",
      activeGroupId: null,
      isSyncingQueue: false,
      syncingGroupIds: [],
      isOnline: true,
      toasts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
      accountPairingCache: null,
    });
    vi.restoreAllMocks();
  });

  it("chains tempId -> server _id across FIFO flushQueue (ADD_EXPENSE then UPDATE_EXPENSE)", async () => {
    const addSpy = vi
      .spyOn(api, "addExpense")
      .mockResolvedValueOnce({ _id: "srv_exp_101" });
    const updateSpy = vi
      .spyOn(api, "updateExpense")
      .mockResolvedValueOnce({});

    useAppStore.setState({
      pendingQueue: [
        {
          id: "q1",
          nonce: "n1",
          type: "ADD_EXPENSE",
          tempId: "offline_exp_1",
          groupId: "g1",
          payload: {
            description: "Groceries",
            amount: 450,
            paid_by: "u1",
            split_details: [{ id: "u1", share: 450 }],
          },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "q2",
          nonce: "n2",
          type: "UPDATE_EXPENSE",
          groupId: "g1",
          expenseId: "offline_exp_1",
          payload: {
            description: "Groceries Updated",
            amount: 500,
            paid_by: "u1",
            split_details: [{ id: "u1", share: 500 }],
          },
          createdAt: "2026-01-01T00:01:00.000Z",
        },
      ],
    });

    await useAppStore.getState().flushQueue();

    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(
      "g1",
      "srv_exp_101",
      expect.objectContaining({ description: "Groceries Updated", amount: 500 }),
      "u1",
      "n2"
    );
    expect(useAppStore.getState().pendingQueue).toHaveLength(0);
    expect(useAppStore.getState().syncingGroupIds).toHaveLength(0);
    expect(useAppStore.getState().isSyncingQueue).toBe(false);
  });

  it("rewrites persisted pendingQueue expenseId after ADD_EXPENSE succeeds when follow-up UPDATE_EXPENSE fails with network error", async () => {
    const addSpy = vi
      .spyOn(api, "addExpense")
      .mockResolvedValueOnce({ _id: "srv_exp_202" });
    const updateSpy = vi
      .spyOn(api, "updateExpense")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({});

    useAppStore.setState({
      pendingQueue: [
        {
          id: "q_add",
          nonce: "n_add",
          type: "ADD_EXPENSE",
          tempId: "offline_exp_202",
          groupId: "g1",
          payload: {
            description: "Train Tickets",
            amount: 1200,
            paid_by: "u1",
            split_details: [{ id: "u1", share: 1200 }],
          },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "q_upd",
          nonce: "n_upd",
          type: "UPDATE_EXPENSE",
          groupId: "g1",
          expenseId: "offline_exp_202",
          payload: {
            description: "Train Tickets (AC)",
            amount: 1450,
            paid_by: "u1",
            split_details: [{ id: "u1", share: 1450 }],
          },
          createdAt: "2026-01-01T00:01:00.000Z",
        },
      ],
    });

    // First flush: ADD_EXPENSE succeeds, UPDATE_EXPENSE hits transient network error
    await useAppStore.getState().flushQueue();

    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    const midState = useAppStore.getState();
    expect(midState.conflicts).toHaveLength(0);
    expect(midState.pendingQueue).toHaveLength(1);
    expect(midState.pendingQueue[0]).toMatchObject({
      id: "q_upd",
      type: "UPDATE_EXPENSE",
      expenseId: "srv_exp_202",
    });

    // Second flush: UPDATE_EXPENSE runs directly against server ID with zero conflicts
    await useAppStore.getState().flushQueue();

    expect(updateSpy).toHaveBeenNthCalledWith(
      2,
      "g1",
      "srv_exp_202",
      expect.objectContaining({
        description: "Train Tickets (AC)",
        amount: 1450,
      }),
      "u1",
      "n_upd"
    );
    expect(useAppStore.getState().pendingQueue).toHaveLength(0);
    expect(useAppStore.getState().conflicts).toHaveLength(0);
  });

  it("moves unverified queued mutations to conflicts[] instead of silently dropping them", async () => {
    useAppStore.setState({
      tokens: {
        g1: {
          groupSecret: "sec-1",
          keyRegistered: false,
          personId: "u1",
        },
      },
      pendingQueue: [
        {
          id: "q_unverified",
          nonce: "n_unverified",
          type: "ADD_EXPENSE",
          tempId: "offline_exp_unverified",
          groupId: "g1",
          payload: {
            description: "Coffee",
            amount: 180,
            paid_by: "u1",
            split_details: [{ id: "u1", share: 180 }],
          },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await useAppStore.getState().flushQueue();

    const st = useAppStore.getState();
    expect(st.pendingQueue).toHaveLength(0);
    expect(st.conflicts).toHaveLength(1);
    expect(st.conflicts[0]).toMatchObject({
      mutationType: "ADD_EXPENSE",
      groupId: "g1",
      reason: "validation_rejected",
      message: "Device permission could not be verified before syncing this change.",
      localPayload: {
        description: "Coffee",
        amount: 180,
        paid_by: "u1",
      },
    });
    expect(
      st.toasts.some((t) =>
        t.message.includes("Device permission could not be verified")
      )
    ).toBe(true);
  });

  it("rethrows errors from completeAccountLink after surfacing toast", async () => {
    await exportAccountPublicKeyJwk();
    vi.spyOn(api, "completeAccountLink").mockRejectedValueOnce(
      new ApiError(400, "Account link expired")
    );

    await expect(
      useAppStore.getState().completeAccountLink("expired_tok")
    ).rejects.toThrow("Account link expired");
    expect(
      useAppStore
        .getState()
        .toasts.some((t) => t.message === "Account link expired")
    ).toBe(true);
  });

  it("routes 409 version_mismatch errors into conflicts[] without dropping data", async () => {
    vi.spyOn(api, "updateExpense").mockRejectedValueOnce(
      new ApiError(409, "Version conflict", {
        reason: "version_mismatch",
        currentVersion: 4,
      })
    );

    useAppStore.setState({
      pendingQueue: [
        {
          id: "q_conflict",
          nonce: "n_conflict",
          type: "UPDATE_EXPENSE",
          groupId: "g1",
          expenseId: "exp_42",
          payload: {
            description: "Wifi Bill",
            amount: 1199,
            paid_by: "u1",
            expectedVersion: 2,
            split_details: [{ id: "u1", share: 1199 }],
          },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await useAppStore.getState().flushQueue();

    const st = useAppStore.getState();
    expect(st.pendingQueue).toHaveLength(0);
    expect(st.conflicts).toHaveLength(1);
    expect(st.conflicts[0].reason).toBe("version_mismatch");
    expect(st.conflicts[0].currentVersion).toBe(4);
    expect(st.conflicts[0].expenseId).toBe("exp_42");
  });

  it.each([
    ["429 rate limit", new ApiError(429, "Too many requests")],
    ["401 timestamp skew", new ApiError(401, "Request timestamp expired or outside replay window.")],
    [
      "409 idempotency in progress",
      new ApiError(409, "Please retry shortly", {
        message: "A request with this x-nonce is already in progress. Please retry shortly.",
      }),
    ],
  ])("keeps queued money records (FIFO, same nonce) on transient %s instead of dropping them", async (_label, error) => {
    const settleSpy = vi
      .spyOn(api, "recordSettlement")
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({} as never);

    useAppStore.setState({
      pendingQueue: [
        {
          id: "q_stl",
          nonce: "n_stl",
          type: "RECORD_SETTLEMENT",
          tempId: "offline_stl_1",
          groupId: "g1",
          from: "u1",
          payload: { to: "u2", amount: 500 },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await useAppStore.getState().flushQueue();
    let st = useAppStore.getState();
    expect(st.pendingQueue).toHaveLength(1);
    expect(st.conflicts).toHaveLength(0);

    // Next flush retries with the SAME nonce so the server can dedupe
    await useAppStore.getState().flushQueue();
    st = useAppStore.getState();
    expect(st.pendingQueue).toHaveLength(0);
    expect(settleSpy).toHaveBeenCalledTimes(2);
    expect(settleSpy.mock.calls[0]?.[3]).toBe("n_stl");
    expect(settleSpy.mock.calls[1]?.[3]).toBe("n_stl");
  });

  const settleItem = (extra: Record<string, unknown> = {}) =>
    ({
      id: "q_stl",
      nonce: "n_stl",
      type: "RECORD_SETTLEMENT" as const,
      tempId: "offline_stl_1",
      groupId: "g1",
      from: "u1",
      payload: { to: "u2", amount: 500 },
      createdAt: "2026-01-01T00:00:00.000Z",
      ...extra,
    });

  it.each([
    ["403 without a code", new ApiError(403, "Not a member", {})],
    ["413 payload too large", new ApiError(413, "Too large", {})],
    ["422 unprocessable", new ApiError(422, "Nope", {})],
  ])("moves a queued item to conflicts (payload kept) on %s", async (_l, error) => {
    vi.spyOn(api, "recordSettlement").mockRejectedValueOnce(error);
    useAppStore.setState({ pendingQueue: [settleItem()] });
    await useAppStore.getState().flushQueue();
    const st = useAppStore.getState();
    expect(st.pendingQueue).toHaveLength(0);
    expect(st.conflicts).toHaveLength(1);
    expect(st.conflicts[0].reason).toBe("validation_rejected");
    expect(st.tokens.g1.keyRegistered).toBe(true);
  });

  it("marks the group key unregistered only for 403 DEVICE_REVOKED", async () => {
    vi.spyOn(api, "recordSettlement").mockRejectedValueOnce(
      new ApiError(403, "Device revoked", { code: "DEVICE_REVOKED" })
    );
    useAppStore.setState({ pendingQueue: [settleItem()] });
    await useAppStore.getState().flushQueue();
    expect(useAppStore.getState().tokens.g1.keyRegistered).toBe(false);
    expect(useAppStore.getState().conflicts).toHaveLength(1);
  });

  it("keeps the item and stops on a non-API error (e.g. IndexedDB DOMException)", async () => {
    vi.spyOn(api, "recordSettlement").mockRejectedValueOnce(new Error("QuotaExceeded"));
    useAppStore.setState({ pendingQueue: [settleItem()] });
    await useAppStore.getState().flushQueue();
    expect(useAppStore.getState().pendingQueue).toHaveLength(1);
    expect(useAppStore.getState().conflicts).toHaveLength(0);
  });

  it("moves an item to conflicts after 3 consecutive 401s and unblocks the queue", async () => {
    const spy = vi
      .spyOn(api, "recordSettlement")
      .mockRejectedValueOnce(new ApiError(401, "skew"))
      .mockRejectedValueOnce(new ApiError(401, "skew"))
      .mockRejectedValueOnce(new ApiError(401, "skew"))
      .mockResolvedValue({} as never);
    useAppStore.setState({
      pendingQueue: [settleItem(), settleItem({ id: "q2", nonce: "n2" })],
    });
    await useAppStore.getState().flushQueue();
    await useAppStore.getState().flushQueue();
    expect(useAppStore.getState().pendingQueue).toHaveLength(2);
    expect(useAppStore.getState().pendingQueue[0].authFailures).toBe(2);
    await useAppStore.getState().flushQueue();
    const st = useAppStore.getState();
    expect(st.conflicts).toHaveLength(1);
    expect(st.pendingQueue).toHaveLength(0);
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("isDeviceRevokedError requires status 403 and code DEVICE_REVOKED", () => {
    expect(isDeviceRevokedError(new ApiError(403, "x", { code: "DEVICE_REVOKED" }))).toBe(true);
    expect(isDeviceRevokedError(new ApiError(403, "x", { code: "INVALID_SIGNATURE" }))).toBe(false);
    expect(isDeviceRevokedError(new ApiError(403, "x", {}))).toBe(false);
    expect(isDeviceRevokedError(new ApiError(401, "x", { code: "DEVICE_REVOKED" }))).toBe(false);
    expect(isDeviceRevokedError(new Error("x"))).toBe(false);
  });

  it("reuses the original nonce when retrying a rejected offline ADD_EXPENSE conflict", async () => {
    const addSpy = vi
      .spyOn(api, "addExpense")
      .mockRejectedValueOnce(new ApiError(400, "Validation failed"))
      .mockResolvedValueOnce({ _id: "srv_1" });

    useAppStore.setState({
      pendingQueue: [
        {
          id: "q_add",
          nonce: "n_add_original",
          type: "ADD_EXPENSE",
          tempId: "offline_exp_9",
          groupId: "g1",
          payload: {
            description: "Snacks",
            amount: 120,
            paid_by: "u1",
            split_details: [{ id: "u1", share: 120 }],
          },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await useAppStore.getState().flushQueue();
    const [conflict] = useAppStore.getState().conflicts;
    expect(conflict?.originalNonce).toBe("n_add_original");

    await useAppStore.getState().resolveConflict(conflict!.id, "overwrite");
    expect(addSpy).toHaveBeenCalledTimes(2);
    expect(addSpy.mock.calls[1]?.[3]).toBe("n_add_original");
  });

  it("preserves expenseId on 400 validation_rejected for UPDATE_EXPENSE and overwrites via updateExpense", async () => {
    const updateSpy = vi
      .spyOn(api, "updateExpense")
      .mockRejectedValueOnce(new ApiError(400, "Validation failed"))
      .mockResolvedValueOnce({});
    const addSpy = vi
      .spyOn(api, "addExpense")
      .mockResolvedValue({ _id: "new_exp" });

    useAppStore.setState({
      pendingQueue: [
        {
          id: "q_val",
          nonce: "n_val",
          type: "UPDATE_EXPENSE",
          groupId: "g1",
          expenseId: "exp_99",
          payload: {
            description: "Edited Dinner",
            amount: 800,
            paid_by: "u1",
            expectedVersion: 1,
            split_details: [{ id: "u1", share: 800 }],
          },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await useAppStore.getState().flushQueue();

    const conflicts = useAppStore.getState().conflicts;
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].reason).toBe("validation_rejected");
    expect(conflicts[0].mutationType).toBe("UPDATE_EXPENSE");
    expect(conflicts[0].expenseId).toBe("exp_99");

    await useAppStore.getState().resolveConflict(conflicts[0].id, "overwrite");

    expect(addSpy).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(updateSpy).toHaveBeenNthCalledWith(
      2,
      "g1",
      "exp_99",
      expect.objectContaining({
        description: "Edited Dinner",
        amount: 800,
        paid_by: "u1",
      }),
      "u1",
      expect.any(String)
    );
    expect(useAppStore.getState().conflicts).toHaveLength(0);
  });

  it("prunes removed group tokens and exits deleted group view", () => {
    useAppStore.setState({
      activeNav: "group",
      activeGroupId: "g_removed",
      tokens: {
        g1: { groupSecret: "s1", keyRegistered: true, personId: "u1" },
        g_removed: { groupSecret: "s2", keyRegistered: true, personId: "u1" },
      },
    });

    useAppStore.getState().pruneRemovedGroupTokens(["g1"]);

    const st = useAppStore.getState();
    expect(st.tokens.g_removed).toBeUndefined();
    expect(st.tokens.g1).toBeDefined();
    expect(st.activeNav).toBe("dashboard");
    expect(st.activeGroupId).toBeNull();
  });

  it("wipes local auth state on forced handleDeviceRevoked", async () => {
    await useAppStore.getState().handleDeviceRevoked(undefined, true);
    const st = useAppStore.getState();
    expect(st.currentUser).toBeNull();
    expect(st.accountKeyTrusted).toBe(false);
    expect(st.tokens).toEqual({});
    expect(st.pendingQueue).toEqual([]);
    expect(st.conflicts).toEqual([]);
  });

  it("isolates queryKeys, drops unowned/foreign tokens, and clears keys on switchAccountCleanly", async () => {
    vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);
    expect(queryKeys.accountDevices("u1")).toEqual(["account", "u1", "devices"]);
    expect(queryKeys.accountDevices("u2")).toEqual(["account", "u2", "devices"]);
    expect(queryKeys.accountApprovals("u1")).toEqual(["account", "u1", "approvals"]);

    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();
    expect(await hasAccountKey()).toBe(true);

    const pruned = purgeForeignSessionTokens(
      {
        g1: { groupSecret: "sec-1", keyRegistered: true, personId: "u1" },
        g_guest: { groupSecret: "sec-guest", keyRegistered: false },
        g_other: { groupSecret: "sec-other", keyRegistered: true, personId: "u2" },
      },
      "u1"
    );
    expect(Object.keys(pruned)).toEqual(["g1"]);

    useAppStore.setState({
      tokens: {
        g1: { groupSecret: "sec-1", keyRegistered: true, personId: "u1" },
        g_guest: { groupSecret: "sec-guest", keyRegistered: false },
      },
    });
    await useAppStore.getState().logoutUser();
    // The account stays on this browser (key stashed, secret-free tokens kept);
    // only anonymous guest secrets remain in the active session.
    const afterLogout = useAppStore.getState();
    expect(afterLogout.tokens).toEqual({
      g_guest: { groupSecret: "sec-guest", keyRegistered: false },
    });
    expect(afterLogout.rememberedAccounts.u1.tokens).toEqual({
      g1: { keyRegistered: true, personId: "u1" },
    });
    expect(await hasAccountKey()).toBe(false);
    expect(await hasStashedAccountKey("u1")).toBe(true);
    expect(api.revokeAccountDevice).not.toHaveBeenCalled();

    // Nothing active: switching again is a no-op and keeps the remembered key.
    await useAppStore.getState().switchAccountCleanly();
    const afterSwitch = useAppStore.getState();
    expect(afterSwitch.currentUser).toBeNull();
    expect(afterSwitch.pendingQueue).toEqual([]);
    expect(afterSwitch.conflicts).toEqual([]);
    expect(await hasStashedAccountKey("u1")).toBe(true);
  });

  it("deduplicates concurrent ensureDirectGroup calls with single-flight lock", async () => {
    await exportAccountPublicKeyJwk();
    const ensureSpy = vi
      .spyOn(api, "ensureDirectGroup")
      .mockResolvedValueOnce({
        group: {
          _id: "g_direct_1",
          name: "Ananya & Rohan",
          category: "default",
          owner: "u1",
          members: [
            { _id: "u1", name: "Ananya" },
            { _id: "u2", name: "Rohan" },
          ],
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        groupSecret: "sec-direct",
        claimToken: "claim-rohan",
        created: true,
      });

    const [id1, id2] = await Promise.all([
      useAppStore.getState().ensureDirectGroup("u2"),
      useAppStore.getState().ensureDirectGroup("u2"),
    ]);

    expect(id1).toBe("g_direct_1");
    expect(id2).toBe("g_direct_1");
    expect(ensureSpy).toHaveBeenCalledTimes(1);
    const st = useAppStore.getState();
    expect(st.activeNav).toBe("group");
    expect(st.activeGroupId).toBe("g_direct_1");
    expect(st.tokens.g_direct_1).toMatchObject({
      keyRegistered: true,
      personId: "u1",
    });
    expect(st.tokens.g_direct_1.groupSecret).toBeUndefined();
  });

  it("scrubs groupSecret for keyRegistered tokens in setGroupTokens, partialize, and onRehydrateStorage while storing guest secrets in sessionStorage", async () => {
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();

    // 1. Pre-claim guest preview writes secret to sessionStorage, not localStorage
    useAppStore.getState().setGroupTokens("g_guest", {
      groupSecret: "guest-sec-123",
      keyRegistered: false,
    });
    expect(readGuestSecret("g_guest")).toBe("guest-sec-123");
    const afterGuestPersist = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE) || "{}"
    );
    expect(afterGuestPersist.state?.tokens?.g_guest?.groupSecret).toBeUndefined();

    // 2. Claiming/registering strips groupSecret and clears guest sessionStorage
    useAppStore.getState().setGroupTokens("g_guest", {
      groupSecret: "guest-sec-123",
      keyRegistered: true,
      trustedForAccount: true,
      personId: "u1",
    });
    expect(useAppStore.getState().tokens.g_guest.groupSecret).toBeUndefined();
    expect(readGuestSecret("g_guest")).toBeUndefined();

    // 3. Rehydrating legacy localStorage with groupSecret on keyRegistered:true scrubs disk + memory without logging out or wiping IDB keys
    localStorage.setItem(
      STORAGE_KEYS.ZUSTAND_STORE,
      JSON.stringify({
        state: {
          currentUser: { id: "u1", name: "Ananya", email: "ananya@example.com" },
          accountKeyTrusted: true,
          tokens: {
            g_legacy: {
              groupSecret: "legacy-disk-secret",
              keyRegistered: true,
              trustedForAccount: true,
              personId: "u1",
            },
            g_preview: {
              keyRegistered: false,
            },
          },
          pendingQueue: [],
          conflicts: [],
          simplifyDebts: true,
        },
        version: 0,
      })
    );
    sessionStorage.setItem(
      STORAGE_KEYS.GUEST_SECRETS,
      JSON.stringify({ g_preview: "tab-guest-sec" })
    );

    await useAppStore.persist.rehydrate();

    const rehydrated = useAppStore.getState();
    expect(rehydrated.currentUser?.id).toBe("u1");
    expect(rehydrated.tokens.g_legacy).toEqual({
      keyRegistered: true,
      trustedForAccount: true,
      personId: "u1",
    });
    expect(rehydrated.tokens.g_legacy.groupSecret).toBeUndefined();
    expect(rehydrated.tokens.g_preview.groupSecret).toBe("tab-guest-sec");
    expect(await hasAccountKey()).toBe(true);

    const scrubbedStorage = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE) || "{}"
    );
    expect(scrubbedStorage.state.tokens.g_legacy.groupSecret).toBeUndefined();
    expect(scrubbedStorage.state.tokens.g_preview.groupSecret).toBeUndefined();
  });

  it("fetchInviteLink throws offline friendly error and fetches via query without storing groupSecret", async () => {
    const onlineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(
      useAppStore.getState().fetchInviteLink("g1")
    ).rejects.toThrow("Reconnect to copy the invite link");

    onlineSpy.mockReturnValue(true);
    const inviteSpy = vi
      .spyOn(api, "getInviteSecret")
      .mockResolvedValueOnce({ groupSecret: "fresh-inv-sec" });

    const link = await useAppStore.getState().fetchInviteLink("g1");
    expect(inviteSpy).toHaveBeenCalledWith("g1", "u1", expect.any(String));
    expect(link).toContain("?group=g1&secret=fresh-inv-sec");
    expect(useAppStore.getState().tokens.g1.groupSecret).toBe("sec-1");
  });

  it("createGroup requires trusted account and signs POST /groups with account key", async () => {
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();

    const createSpy = vi.spyOn(api, "createGroup").mockResolvedValueOnce({
      group: {
        _id: "g_new",
        name: "Goa Trip",
        category: "trip",
        members: ["u1"],
        createdAt: "2026-12-06T00:00:00.000Z",
      },
      groupSecret: "sec-new",
    });

    const gid = await useAppStore.getState().createGroup({
      name: "Goa Trip",
      category: "trip",
      members: [{ name: "Ananya", email: "ananya@example.com" }],
    });

    expect(gid).toBe("g_new");
    expect(createSpy).toHaveBeenCalledWith(
      {
        name: "Goa Trip",
        category: "trip",
        members: [{ name: "Ananya", email: "ananya@example.com" }],
      },
      "u1",
      expect.any(String)
    );
    const tok = useAppStore.getState().tokens.g_new;
    expect(tok).toEqual({
      keyRegistered: true,
      trustedForAccount: true,
      personId: "u1",
    });

    // Rejects untrusted device
    useAppStore.setState({ accountKeyTrusted: false, tokens: {} });
    await expect(
      useAppStore.getState().createGroup({
        name: "Blocked Trip",
        category: "trip",
        members: [{ name: "Ananya", email: "ananya@example.com" }],
      })
    ).rejects.toThrow("Please verify this device before creating a group.");
  });

  it("ensureDirectGroup forwards friendEmail from friendHint or cached groupDetail", async () => {
    const ensureSpy = vi
      .spyOn(api, "ensureDirectGroup")
      .mockResolvedValue({
        group: {
          _id: "g_dm_1",
          name: "Ananya & Kabir",
          category: "default",
          owner: "u1",
          members: [
            { _id: "u1", name: "Ananya", email: "ananya@example.com" },
            { _id: "u3", name: "Kabir", email: "kabir@example.com" },
          ],
        },
        groupSecret: "sec-dm",
        claimToken: null,
        created: true,
      });

    // From friendHint
    await useAppStore.getState().ensureDirectGroup("u3", {
      id: "u3",
      name: "Kabir",
      email: "kabir@example.com",
    });
    expect(ensureSpy).toHaveBeenNthCalledWith(
      1,
      "u3",
      "u1",
      expect.any(String),
      "kabir@example.com"
    );

    // From cached groupDetail when no friendHint is passed (3-member shared group)
    queryClient.setQueryData(queryKeys.groupDetail("g1"), {
      _id: "g1",
      name: "Shared",
      members: [
        { _id: "u1", name: "Ananya", email: "ananya@example.com" },
        { _id: "u4", name: "Meera", email: "meera@example.com" },
        { _id: "u5", name: "Rohan", email: "rohan@example.com" },
      ],
    });
    await useAppStore.getState().ensureDirectGroup("u4");
    expect(ensureSpy).toHaveBeenNthCalledWith(
      2,
      "u4",
      "u1",
      expect.any(String),
      "meera@example.com"
    );
  });

  it("caches account pairing link for 5 minutes, supports forceRefresh, and rotates on expiry", async () => {
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const linkSpy = vi
      .spyOn(api, "createAccountLink")
      .mockResolvedValueOnce({ accountLinkToken: "tok_1" })
      .mockResolvedValueOnce({ accountLinkToken: "tok_2" })
      .mockResolvedValueOnce({ accountLinkToken: "tok_3" });

    // Concurrent non-forced calls share one request
    const [first, concurrent] = await Promise.all([
      useAppStore.getState().fetchAccountPairingLink(),
      useAppStore.getState().fetchAccountPairingLink(),
    ]);
    expect(linkSpy).toHaveBeenCalledTimes(1);
    expect(first.url).toContain("accountLink=tok_1");
    expect(concurrent).toEqual(first);
    expect(first.expiresAt).toBe(1_000_000 + PAIRING_LINK_TTL_MS);

    // Within 5-minute window: reuses cached link without backend call
    nowSpy.mockReturnValue(1_000_000 + PAIRING_LINK_TTL_MS - 10_000);
    const cached = await useAppStore.getState().fetchAccountPairingLink();
    expect(linkSpy).toHaveBeenCalledTimes(1);
    expect(cached).toEqual(first);

    // Manual forceRefresh fetches a fresh link
    const forced = await useAppStore.getState().fetchAccountPairingLink(true);
    expect(linkSpy).toHaveBeenCalledTimes(2);
    expect(forced.url).toContain("accountLink=tok_2");

    // Once expired (<= 1s remaining): rotates automatically
    nowSpy.mockReturnValue(forced.expiresAt);
    const rotated = await useAppStore.getState().fetchAccountPairingLink();
    expect(linkSpy).toHaveBeenCalledTimes(3);
    expect(rotated.url).toContain("accountLink=tok_3");

    // Cleared on logoutUser
    await useAppStore.getState().logoutUser();
    expect(useAppStore.getState().accountPairingCache).toBeNull();
  });

  it("handles sendNudge success & 429 cooldown, recurring templates, and handleAccountDeleted", async () => {
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();

    const nudgeSpy = vi
      .spyOn(api, "sendNudge")
      .mockResolvedValueOnce({ message: "Sent" })
      .mockRejectedValueOnce(
        new ApiError(429, "Too many requests", {
          message: "You already nudged this member within the last 24 hours.",
        })
      );

    const ok = await useAppStore
      .getState()
      .sendNudge("g1", { to: "u2", message: "Please settle" });
    expect(ok).toBe(true);
    expect(nudgeSpy).toHaveBeenCalledWith(
      "g1",
      { to: "u2", message: "Please settle" },
      "u1",
      expect.any(String)
    );
    expect(useAppStore.getState().sentNudgeCooldowns["g1:u2"]).toBeTypeOf("number");

    const rateLimited = await useAppStore
      .getState()
      .sendNudge("g1", { to: "u3" });
    expect(rateLimited).toBe(false);
    expect(useAppStore.getState().sentNudgeCooldowns["g1:u3"]).toBeTypeOf("number");
    expect(
      useAppStore
        .getState()
        .toasts.some((t) => /24 hours/i.test(t.message))
    ).toBe(true);

    // Offline guard on createGroupTemplate
    const onlineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(
      useAppStore.getState().createGroupTemplate("g1", {
        title: "Rent",
        amount: 24000,
        splitMethod: "equal",
        splits: [{ personId: "u1", share: 24000 }],
        cadence: "monthly",
        dayOfMonth: 5,
      })
    ).rejects.toThrow(/offline/i);
    onlineSpy.mockReturnValue(true);

    // Online createGroupTemplate + postRecurringTemplate
    const tplCreateSpy = vi
      .spyOn(api, "createGroupTemplate")
      .mockResolvedValueOnce({
        _id: "tpl_1",
        group: "g1",
        title: "Rent",
        amount: 24000,
        splitMethod: "percentage",
        split_details: [
          { id: "u1", share: 50 },
          { id: "u2", share: 50 },
        ],
        cadence: "monthly",
        dayOfMonth: 5,
        nextDueDate: "2026-12-05T12:00:00.000Z",
      });
    await useAppStore.getState().createGroupTemplate("g1", {
      title: "Rent",
      amount: 24000,
      splitMethod: "percentage",
      splits: [
        { personId: "u1", share: 50 },
        { personId: "u2", share: 50 },
      ],
      cadence: "monthly",
      dayOfMonth: 5,
    });
    expect(tplCreateSpy).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({
        title: "Rent",
        amount: 24000,
        splitMethod: "percentage",
        cadence: "monthly",
        dayOfMonth: 5,
      }),
      "u1",
      expect.any(String)
    );

    const addExpSpy = vi
      .spyOn(api, "addExpense")
      .mockResolvedValueOnce({ _id: "exp_tpl_1" });
    const tplPatchSpy = vi
      .spyOn(api, "updateGroupTemplate")
      .mockResolvedValueOnce({
        _id: "tpl_1",
        group: "g1",
        title: "Rent",
        amount: 24000,
        splitMethod: "percentage",
        split_details: [
          { id: "u1", share: 50 },
          { id: "u2", share: 50 },
        ],
        cadence: "monthly",
        dayOfMonth: 5,
        nextDueDate: "2027-01-05T12:00:00.000Z",
      });

    await useAppStore.getState().postRecurringTemplate("g1", {
      id: "tpl_1",
      groupId: "g1",
      title: "Rent",
      amount: 24000,
      category: "stay",
      splitMethod: "percentage",
      splits: [
        { personId: "u1", share: 50 },
        { personId: "u2", share: 50 },
      ],
      cadence: "monthly",
      dayOfMonth: 5,
      nextDueDate: "2026-12-05T12:00:00.000Z",
      paused: false,
    });
    expect(addExpSpy).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({
        description: "Rent",
        amount: 24000,
        split_details: [
          { id: "u1", share: 12000 },
          { id: "u2", share: 12000 },
        ],
      }),
      "u1",
      expect.any(String)
    );
    expect(tplPatchSpy).toHaveBeenCalledWith(
      "g1",
      "tpl_1",
      "advance",
      "u1",
      expect.any(String)
    );

    // handleAccountDeleted clears session and device keys cleanly
    await useAppStore.getState().handleAccountDeleted();
    const afterDelete = useAppStore.getState();
    expect(afterDelete.currentUser).toBeNull();
    expect(afterDelete.tokens).toEqual({});
    expect(await hasAccountKey()).toBe(false);
  });
  it("only offers a full sign-out when there is another way back in", async () => {
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();
    const myKid = await getAccountKeyKid();

    const devicesSpy = vi
      .spyOn(api, "listAccountDevices")
      .mockResolvedValue([{ kid: myKid!, label: "This laptop", addedAt: null }] as never);
    const passkeysSpy = vi
      .spyOn(api, "listPasskeys")
      .mockResolvedValue({ count: 0, max: 10, passkeys: [] });
    const codesSpy = vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({
      hasCodes: false,
      remainingCount: 0,
      totalCount: 8,
      generatedAt: null,
    });

    // Only this device -> must not fully sign out
    expect(await useAppStore.getState().getSignOutOptions()).toEqual({
      mode: "no_recovery",
    });

    // A passkey or another device makes a full sign-out safe
    passkeysSpy.mockResolvedValue({ count: 1, max: 10, passkeys: [] as never });
    devicesSpy.mockResolvedValue([
      { kid: myKid!, label: "This laptop", addedAt: null },
      { kid: "other", label: "Phone", addedAt: null },
    ] as never);
    expect(await useAppStore.getState().getSignOutOptions()).toEqual({
      mode: "full",
      waysBackIn: ["another signed-in device", "a passkey"],
    });

    // Offline -> can't verify, so no full sign-out
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(await useAppStore.getState().getSignOutOptions()).toEqual({
      mode: "unavailable",
      reason: "offline",
    });
    onLine.mockRestore();
    expect(codesSpy).toHaveBeenCalled();
  });

  it("signOutDevice revokes this device's key on the server, cancels pairing links and wipes it locally", async () => {
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();
    const myKid = await getAccountKeyKid();
    const revokeSpy = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);
    const cancelSpy = vi
      .spyOn(api, "cancelAccountLinks")
      .mockResolvedValue({ cancelled: 0 });

    await useAppStore.getState().signOutDevice();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith(myKid, "u1", expect.any(String));
    const st = useAppStore.getState();
    expect(st.currentUser).toBeNull();
    expect(st.tokens).toEqual({});
    expect(st.accountKeyOwnerEmail).toBeNull();
    expect(await hasAccountKey()).toBe(false);
  });

  it("signOutDevice keeps the device signed in if the server revoke fails", async () => {
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();
    vi.spyOn(api, "cancelAccountLinks").mockResolvedValue({ cancelled: 0 });
    vi.spyOn(api, "revokeAccountDevice").mockRejectedValue(
      new ApiError(500, "Server error")
    );

    await expect(useAppStore.getState().signOutDevice()).rejects.toThrow();
    expect(useAppStore.getState().currentUser?.id).toBe("u1");
    expect(await hasAccountKey()).toBe(true);
  });

  describe("push subscription and stale keys", () => {
    const endpoint = "https://push.example/sub-1";
    let unsubscribe: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      unsubscribe = vi.fn(async () => true);
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          getRegistration: async () => ({
            pushManager: { getSubscription: async () => ({ endpoint, unsubscribe }) },
          }),
        },
      });
    });

    afterEach(() => {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    });

    it("remembered sign-out keeps the key (stashed) but stops push notifications", async () => {
      await clearAllDeviceKeys();
      await exportAccountPublicKeyJwk();
      const unsubSpy = vi.spyOn(api, "unsubscribePush").mockResolvedValue({});
      const revokeSpy = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);

      await useAppStore.getState().logoutUser();

      expect(unsubscribe).toHaveBeenCalledTimes(1);
      expect(unsubSpy).toHaveBeenCalledWith(endpoint, "u1", expect.any(String));
      expect(revokeSpy).not.toHaveBeenCalled();
      const st = useAppStore.getState();
      expect(st.currentUser).toBeNull();
      expect(st.rememberedAccounts.u1?.email).toBe("ananya@example.com");
      expect(await hasStashedAccountKey("u1")).toBe(true);
      // The active slot is empty: no other identity can sign with u1's key.
      expect(await hasAccountKey()).toBe(false);
    });

    it("another account never gets the remembered account's key, and switching back restores it", async () => {
      await clearAllDeviceKeys();
      const u1Jwk = await exportAccountPublicKeyJwk();
      vi.spyOn(api, "unsubscribePush").mockResolvedValue({});
      const revokeSpy = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);

      await useAppStore.getState().logoutUser();
      const freshJwk = await exportAccountPublicKeyJwk();
      expect(freshJwk).not.toEqual(u1Jwk);
      expect(revokeSpy).not.toHaveBeenCalled();

      // u2 takes over, then the user hops back to u1 in one tap.
      useAppStore.setState({
        currentUser: { id: "u2", name: "Rohan", email: "rohan@example.com" },
        accountKeyTrusted: true,
        tokens: { g2: { keyRegistered: true, trustedForAccount: true, personId: "u2" } },
      });
      await useAppStore.getState().switchToRememberedAccount("u1");
      const st = useAppStore.getState();
      expect(st.currentUser?.id).toBe("u1");
      expect(st.accountKeyTrusted).toBe(true);
      expect(st.tokens.g1).toMatchObject({ keyRegistered: true, personId: "u1" });
      expect(st.rememberedAccounts.u2).toBeDefined();
      expect(await exportAccountPublicKeyJwk()).toEqual(u1Jwk);
      expect(revokeSpy).not.toHaveBeenCalled();
    });

    it("keyRevoked wipes only the active account's keys and leaves remembered accounts alone", async () => {
      await clearAllDeviceKeys();
      await exportAccountPublicKeyJwk();
      vi.spyOn(api, "unsubscribePush").mockResolvedValue({});
      const revokeSpy = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);
      await useAppStore.getState().logoutUser();

      useAppStore.setState({
        currentUser: { id: "u2", name: "Rohan", email: "rohan@example.com" },
        accountKeyTrusted: true,
        tokens: { g2: { keyRegistered: true, trustedForAccount: true, personId: "u2" } },
      });
      await exportAccountPublicKeyJwk();
      await useAppStore.getState().switchAccountCleanly({ keyRevoked: true });

      expect(revokeSpy).not.toHaveBeenCalled();
      expect(await hasAccountKey()).toBe(false);
      expect(await hasStashedAccountKey("u1")).toBe(true);
      expect(useAppStore.getState().rememberedAccounts.u1).toBeDefined();
    });
  });
});
