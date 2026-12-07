import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/core/apiClient";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { useAppStore } from "@/core/store";
import type { Expense, Group, PaymentNudge, Person } from "@/core/types";
import { ActivityView } from "@/features/activity/ActivityView";

const group: Group = {
  id: "g1",
  name: "Flat 4B",
  category: "home",
  memberIds: ["u1", "u2"],
};
const people: Person[] = [
  { id: "u1", name: "Ananya" },
  { id: "u2", name: "Bob" },
] as Person[];

// Bob paid 400, split evenly -> Ananya owes Bob 200 now.
const expense: Expense = {
  id: "e1",
  groupId: "g1",
  title: "Groceries",
  amount: 400,
  paidBy: "u2",
  date: "2026-12-01",
  category: "groceries",
  splitMethod: "equal",
  splits: [
    { personId: "u1", share: 200 },
    { personId: "u2", share: 200 },
  ],
  createdAt: "2026-12-01T10:00:00Z",
} as Expense;

const nudge: PaymentNudge = {
  id: "n1",
  groupId: "g1",
  groupName: "Flat 4B",
  from: "u2",
  fromName: "Bob",
  to: "u1",
  amount: 450,
  readAt: null,
  createdAt: "2026-12-05T10:00:00Z",
};

const realMarkNudgeRead = useAppStore.getState().markNudgeRead;

describe("payment reminders", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "ananya@example.com" },
      tokens: {
        g1: { groupSecret: "s", keyRegistered: true, personId: "u1" },
      },
      simplifyDebts: true,
      pendingQueue: [],
      toasts: [],
      isOnline: true,
      pendingNudgeReads: [],
      markNudgeRead: realMarkNudgeRead,
    });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("settles the amount owed now, not the stale reminder amount, and keeps the reminder until paid", () => {
    const onSettleEdge = vi.fn();
    const markNudgeRead = vi.fn(async () => {});
    useAppStore.setState({ markNudgeRead });

    render(
      <ActivityView
        groups={[group]}
        people={people}
        expenses={[expense]}
        settlements={[]}
        nudges={[nudge]}
        onSettleEdge={onSettleEdge}
      />
    );

    expect(screen.getByText(/You owe ₹200 now/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Settle" }));
    expect(onSettleEdge).toHaveBeenCalledWith(
      { from: "u1", to: "u2", amount: 200 },
      "g1"
    );
    expect(markNudgeRead).not.toHaveBeenCalled();
  });

  it("offers only Dismiss when nothing is owed any more", () => {
    render(
      <ActivityView
        groups={[group]}
        people={people}
        expenses={[expense]}
        settlements={[
          {
            id: "s1",
            groupId: "g1",
            from: "u1",
            to: "u2",
            amount: 200,
            settledAt: "2026-12-06T10:00:00Z",
          } as never,
        ]}
        nudges={[nudge]}
        onSettleEdge={vi.fn()}
      />
    );

    expect(screen.getByText(/don.t owe Bob anything now/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settle" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  });

  it("marks the creditor's reminders read once the settlement is recorded", async () => {
    queryClient.setQueryData(queryKeys.userNudges("u1"), [
      { _id: "n1", group: "g1", from: "u2", to: "u1", amount: 450, readAt: null, createdAt: "x" },
      { _id: "n2", group: { _id: "g1" }, from: { _id: "u2" }, to: "u1", amount: 100, readAt: null, createdAt: "x" },
      // Different creditor and different group: untouched
      { _id: "n3", group: "g1", from: "u3", to: "u1", amount: 50, readAt: null, createdAt: "x" },
      { _id: "n4", group: "g2", from: "u2", to: "u1", amount: 50, readAt: null, createdAt: "x" },
    ]);
    vi.spyOn(api, "recordSettlement").mockResolvedValue({} as never);
    const markSpy = vi.spyOn(api, "markNudgeRead").mockResolvedValue({} as never);

    await act(async () => {
      await useAppStore
        .getState()
        .recordSettlement({ groupId: "g1", from: "u1", to: "u2", amount: 200 });
    });

    await waitFor(() => expect(markSpy).toHaveBeenCalledTimes(2));
    const ids = markSpy.mock.calls.map((c) => c[0]).sort();
    expect(ids).toEqual(["n1", "n2"]);
  });

  it("keeps a reminder read through an offline period and syncs it on reconnect", async () => {
    queryClient.setQueryData(queryKeys.userNudges("u1"), [
      { _id: "n1", group: "g1", from: "u2", to: "u1", amount: 450, readAt: null, createdAt: "x" },
    ]);
    const markSpy = vi.spyOn(api, "markNudgeRead");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });

    await act(async () => {
      await useAppStore.getState().markNudgeRead("n1");
    });
    expect(markSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().pendingNudgeReads).toEqual(["n1"]);

    // First reconnect attempt hits a network failure: stays queued.
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    markSpy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => {
      await useAppStore.getState().flushNudgeReads();
    });
    expect(useAppStore.getState().pendingNudgeReads).toEqual(["n1"]);

    // Next reconnect succeeds: sent once, then forgotten.
    markSpy.mockResolvedValueOnce({} as never);
    vi.spyOn(api, "getNudges").mockResolvedValue([] as never);
    await act(async () => {
      await useAppStore.getState().flushNudgeReads();
    });
    expect(markSpy).toHaveBeenLastCalledWith("n1", "u1", expect.any(String));
    expect(useAppStore.getState().pendingNudgeReads).toEqual([]);
  });

  it("drops a queued read the server rejects for good", async () => {
    useAppStore.setState({ pendingNudgeReads: ["gone"] });
    vi.spyOn(api, "markNudgeRead").mockRejectedValue(new Error("Not found"));
    await act(async () => {
      await useAppStore.getState().flushNudgeReads();
    });
    expect(useAppStore.getState().pendingNudgeReads).toEqual([]);
  });
});
