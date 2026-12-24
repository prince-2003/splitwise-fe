import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import * as deviceAuth from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useSplitrData } from "@/lib/useSplitrData";
import { useAppStore } from "@/store";

// Records what the screens are given for one signed-in account, offline changes included.
const members = [
  { _id: "u1", name: "Asha", email: "asha@example.com", upiId: "asha@upi" },
  { _id: "u2", name: "Bala" },
  { _id: "u3", name: "Deleted user" },
];
const goa = { _id: "g1", name: "Goa", category: "trip", owner: "u1", members, kittyEnabled: true, kittyHolder: "u2" };
const flat = { _id: "g2", name: "Flat", members: members.slice(0, 2), isDirect: true };
const locked = { _id: "g3", name: "Locked", members: members.slice(0, 2), emailVerificationRequired: true };
const expense = (id: string, extra = {}) => ({
  _id: id,
  description: "Dinner",
  amount: 90,
  paid_by: { _id: "u9", name: "Former", upiId: "f@upi" },
  created_by: { _id: "u2", name: "Bala" },
  expenseDate: "2026-03-04",
  createdAt: "2026-03-04T10:00:00Z",
  split_details: [{ id: "u1", name: "Asha", share: 90 }],
  disputes: [{ person: { _id: "u2", name: "Bala" }, reason: "why", createdAt: "2026-03-05" }],
  ...extra,
});
const at = "2026-04-01T00:00:00Z";
const queued = { description: "Cab", amount: 10, paid_by: "u2", split_details: [{ id: "u2", share: 10 }] };

describe("useSplitrData", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(deviceAuth, "hasAccountKey").mockResolvedValue(true);
    const never = () => new Promise<never>(() => {});
    for (const name of ["getUserGroups", "getGroup", "getGroupBalances", "getGroupSettlements", "getGroupTemplates", "getNudges", "getSettlementHistory"] as const) {
      vi.spyOn(api, name).mockImplementation(never);
    }
    vi.spyOn(api, "getGroupExpenses").mockRejectedValue(new ApiError(403, "no"));
    vi.spyOn(api, "unlockInvitedGroups").mockImplementation(never);
    const token = { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" };
    useAppStore.setState({
      currentUser: { id: "u1", name: "Asha", email: "asha@example.com" },
      accountKeyTrusted: true,
      tokens: { g1: token, g2: token },
      activeNav: "group",
      activeGroupId: "g1",
      isOnline: false,
      pendingNudgeReads: ["n1"],
      pendingQueue: [
        { type: "ADD_EXPENSE", tempId: "offline_1", groupId: "g1", payload: queued, createdAt: at },
        { type: "UPDATE_EXPENSE", expenseId: "e1", groupId: "g1", payload: { ...queued, notes: "edited" }, createdAt: at },
        { type: "DELETE_EXPENSE", expenseId: "e2", groupId: "g1", createdAt: at },
        { type: "RECORD_SETTLEMENT", tempId: "offline_2", groupId: "g1", payload: { to: "u2", amount: 5 }, createdAt: at },
      ] as never,
    });
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } });
    queryClient.setQueryData(queryKeys.userGroups("u1"), [goa, flat, locked]);
    queryClient.setQueryData(queryKeys.groupDetail("g1"), goa);
    queryClient.setQueryData(queryKeys.groupExpenses("g1"), {
      items: [expense("e1"), expense("e2"), expense("e3", { status: "rejected", rejectedBy: { _id: "u1", name: "Asha" }, rejectedReason: "no" })],
      nextCursor: "c",
      hasMore: true,
    });
    queryClient.setQueryData(queryKeys.groupSettlementsHistory("g1"), [
      { _id: "s1", from: { _id: "u2" }, to: { _id: "u1" }, amount: 3, settledAt: at },
    ]);
    queryClient.setQueryData(queryKeys.groupSettlementsHistory("g2"), []);
    queryClient.setQueryData(queryKeys.groupTemplates("g1"), [
      { _id: "t1", group: "g1", description: "Rent", amount: 50, createdBy: "u1", nextDueDate: at },
    ]);
    queryClient.setQueryData(queryKeys.userNudges("u1"), [
      { _id: "n1", group: { _id: "g1", name: "Goa" }, from: "u2", to: "u1", amount: 4, createdAt: at },
    ]);
  });
  afterEach(() => vi.restoreAllMocks());

  it("merges server data with queued offline changes", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useSplitrData(), { wrapper });
    await waitFor(() => expect(result.current.groupErrors.g2).toBeDefined());
    const data = Object.fromEntries(
      Object.entries(result.current).filter(([, v]) => typeof v !== "function")
    );
    expect(data).toMatchSnapshot();
    // The signed-in user picks up the UPI ID held on their member record.
    expect(useAppStore.getState().currentUser?.upiId).toBe("asha@upi");
  });
});
