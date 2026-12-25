import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import {
  computeDirectDebts,
  computeGroupBalances,
  pendingSettlementAmount,
} from "@/domain/ledger/balances";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";
import { ActivityView } from "@/pages/activity/ActivityView";
import { SettleModal } from "@/features/settlements/SettleModal";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";

const mockHookState = vi.hoisted(() => ({
  groups: [] as Group[],
  people: [] as Person[],
}));

vi.mock("@/lib/useSplitrData", () => ({
  useSplitrData: () => ({
    groups: mockHookState.groups,
    people: mockHookState.people,
    expenses: [],
    settlements: [],
  }),
}));

const group: Group = {
  id: "g1",
  name: "Flat 4B",
  category: "home",
  memberIds: ["u1", "u2"],
} as Group;
const people: Person[] = [
  { id: "u1", name: "Ananya" },
  { id: "u2", name: "Bob" },
] as Person[];

// Bob paid 400 split evenly → Ananya (u1) owes Bob (u2) 200.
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

const pendingStl = (overrides: Partial<Settlement> = {}): Settlement => ({
  id: "s1",
  groupId: "g1",
  from: "u1",
  to: "u2",
  amount: 200,
  date: "2026-12-06",
  settledAt: "2026-12-06T10:00:00Z",
  status: "pending",
  ...overrides,
});

const realRecordSettlement = useAppStore.getState().recordSettlement;

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function loginAs(userId: "u1" | "u2") {
  useAppStore.setState({
    currentUser: {
      id: userId,
      name: userId === "u1" ? "Ananya" : "Bob",
      email: `${userId}@example.com`,
    },
    tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: userId } },
    activeNav: "group",
    activeGroupId: "g1",
    simplifyDebts: true,
    pendingQueue: [],
    toasts: [],
  });
}

describe("creditor-confirmed settlements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockHookState.groups = [group];
    mockHookState.people = people;
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    useAppStore.setState({ recordSettlement: realRecordSettlement });
    loginAs("u1");
  });

  it("ledger ignores pending/rejected/voided settlements; legacy status-less rows still apply", () => {
    const base = computeGroupBalances(["u1", "u2"], [expense], []);
    expect(base.u1).toBe(-200);
    for (const status of ["pending", "rejected", "cancelled", "voided"] as const) {
      const bal = computeGroupBalances(["u1", "u2"], [expense], [pendingStl({ status })]);
      expect(bal.u1).toBe(-200);
      expect(computeDirectDebts([expense], [pendingStl({ status })])).toHaveLength(1);
    }
    const legacy = pendingStl({ status: undefined });
    expect(computeGroupBalances(["u1", "u2"], [expense], [legacy]).u1).toBe(0);
    expect(pendingSettlementAmount([pendingStl(), pendingStl({ id: "s2", amount: 50 })], "g1", "u1", "u2")).toBe(250);
  });

  it("SettleModal tells the payer the receiver must confirm", async () => {
    const recordSettlement = vi.fn(async () => "pending" as const);
    useAppStore.setState({ recordSettlement });
    renderWithQuery(
      <SettleModal
        target={{ groupId: "g1", edge: { from: "u1", to: "u2", amount: 200 } }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText(/Bob will be asked to confirm/i)).toBeInTheDocument();
    await act(async () => {
      fireEvent.submit(
        screen.getByRole("button", { name: /I've paid/i }).closest("form")!
      );
    });
    expect(recordSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ from: "u1", to: "u2", amount: 200, counterpartyName: "Bob" })
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Payment recorded. Waiting for Bob to confirm."
    );
    expect(screen.getByRole("button", { name: /Sent for confirmation/i })).toBeInTheDocument();
  });

  it("SettleModal offers 'Record payment received' to the receiver", async () => {
    loginAs("u2");
    const recordSettlement = vi.fn(async () => "confirmed" as const);
    useAppStore.setState({ recordSettlement });
    renderWithQuery(
      <SettleModal
        target={{ groupId: "g1", edge: { from: "u1", to: "u2", amount: 200 } }}
        onClose={vi.fn()}
      />
    );
    const submit = screen.getByRole("button", { name: /Record payment received/i });
    await act(async () => {
      fireEvent.submit(submit.closest("form")!);
    });
    expect(recordSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ from: "u1", to: "u2", counterpartyName: "Ananya" })
    );
    expect(screen.getByRole("button", { name: /Settled!/i })).toBeInTheDocument();
  });

  it("store sends `from` only for receiver-recorded payments and toasts the pending copy", async () => {
    const spy = vi
      .spyOn(api, "recordSettlement")
      .mockResolvedValue({ _id: "x", status: "pending", amount: 200, from: "u1", to: "u2" });
    const status = await useAppStore.getState().recordSettlement({
      groupId: "g1",
      from: "u1",
      to: "u2",
      amount: 200,
      counterpartyName: "Bob",
    });
    expect(status).toBe("pending");
    expect(spy.mock.calls[0][1]).toEqual({ to: "u2", amount: 200, note: undefined });
    expect(useAppStore.getState().toasts.map((t) => t.message)).toContain(
      "Payment recorded. Waiting for Bob to confirm"
    );

    loginAs("u2");
    spy.mockResolvedValue({ _id: "y", status: "confirmed", amount: 50, from: "u1", to: "u2" });
    const status2 = await useAppStore
      .getState()
      .recordSettlement({ groupId: "g1", from: "u1", to: "u2", amount: 50 });
    expect(status2).toBe("confirmed");
    expect(spy.mock.calls[1][1]).toEqual({ to: "u2", amount: 50, note: undefined, from: "u1" });
  });

  it("receiver sees Confirm / Reject on a pending settlement and Confirm calls the API", async () => {
    loginAs("u2");
    const confirmSpy = vi
      .spyOn(api, "confirmSettlement")
      .mockResolvedValue({ _id: "s1", status: "confirmed", amount: 200, from: "u1", to: "u2" });
    const rejectSpy = vi
      .spyOn(api, "rejectSettlement")
      .mockResolvedValue({ _id: "s1", status: "rejected", amount: 200, from: "u1", to: "u2" });

    render(
      <ActivityView
        groups={[group]}
        people={people}
        expenses={[expense]}
        settlements={[pendingStl()]}
        onSettleEdge={vi.fn()}
      />
    );
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Undo payment/i })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Confirm payment from Ananya/i }));
    });
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(confirmSpy.mock.calls[0].slice(0, 3)).toEqual(["g1", "s1", "u2"]);

    // Reject is two-step (ConfirmAction).
    fireEvent.click(screen.getByRole("button", { name: /Reject payment from Ananya/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Yes, reject/i }));
    });
    await waitFor(() => expect(rejectSpy).toHaveBeenCalledTimes(1));
  });

  it("payer sees Cancel (not Confirm) on their pending settlement", async () => {
    const voidSpy = vi.spyOn(api, "voidSettlement").mockResolvedValue(undefined);
    render(
      <ActivityView
        groups={[group]}
        people={people}
        expenses={[expense]}
        settlements={[pendingStl()]}
        onSettleEdge={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: /Confirm payment/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cancel pending payment to Bob/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Cancel payment$/i }));
    });
    await waitFor(() => expect(voidSpy).toHaveBeenCalledWith("g1", "s1", "u1", expect.any(String)));
  });

  it("confirm while offline shows an error toast and never calls the API", async () => {
    loginAs("u2");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const confirmSpy = vi.spyOn(api, "confirmSettlement");
    const ok = await useAppStore.getState().confirmSettlement("g1", "s1");
    expect(ok).toBe(false);
    expect(confirmSpy).not.toHaveBeenCalled();
    const toast = useAppStore.getState().toasts.at(-1);
    expect(toast?.type).toBe("error");
    expect(toast?.message).toMatch(/offline/i);
  });

  it("inspector does not re-prompt to settle an amount that is already pending", () => {
    const onSettleEdge = vi.fn();
    render(
      <NetPositionAndSettlementsPanel
        groups={[group]}
        people={people}
        expenses={[expense]}
        settlements={[pendingStl({ amount: 150 })]}
        onSettleEdge={onSettleEdge}
      />
    );
    // 200 owed, 150 pending → only 50 left to settle.
    fireEvent.click(screen.getByRole("button", { name: "Settle up" }));
    expect(onSettleEdge).toHaveBeenCalledWith({ from: "u1", to: "u2", amount: 50 }, "g1");
    expect(screen.getAllByText(/pending confirmation/i).length).toBeGreaterThan(0);
  });

  it("inspector hides Settle up entirely when the full debt is pending", () => {
    render(
      <NetPositionAndSettlementsPanel
        groups={[group]}
        people={people}
        expenses={[expense]}
        settlements={[pendingStl()]}
        onSettleEdge={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: /Settle up/i })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /awaiting confirmation/i })).toBeInTheDocument();
  });
});
