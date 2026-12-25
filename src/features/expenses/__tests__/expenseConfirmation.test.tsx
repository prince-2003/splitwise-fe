import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeGroupBalances } from "@/domain/ledger/balances";
import {
  computeKittyRemainingPaise,
  kittyExpenseError,
} from "@/domain/ledger/kitty";
import { useAppStore } from "@/store";
import type {
  Expense,
  Group,
  PaymentNudge,
  Person,
  RecurringTemplate,
  Settlement,
} from "@/domain/types";
import { ExpenseRow } from "@/features/expenses/ExpenseRow";
import { GroupLedgerView } from "@/pages/group/GroupLedgerView";
import { ExpenseDetailModal } from "@/features/expenses/ExpenseDetailModal";
import { ExpenseFormModal } from "@/features/expenses/ExpenseFormModal";

const mockHookState = vi.hoisted(() => ({
  groups: [] as Group[],
  people: [] as Person[],
  expenses: [] as Expense[],
  settlements: [] as Settlement[],
  nudges: [] as PaymentNudge[],
  activeGroupTemplates: [] as RecurringTemplate[],
}));

vi.mock("@/lib/useSplitrData", () => ({
  useAccountKeyReady: () => true,
  useAccountDevicesQuery: () => ({
    data: [],
    isLoading: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useIncomingApprovalsQuery: () => ({ data: [], refetch: vi.fn() }),
  useSharedSplitrData: () => ({
    groups: mockHookState.groups,
    people: mockHookState.people,
    expenses: mockHookState.expenses,
    settlements: mockHookState.settlements,
    nudges: mockHookState.nudges,
    activeGroupTemplates: mockHookState.activeGroupTemplates,
    groupErrors: {},
    hasMoreExpensesByGroup: {},
    loadingOlderGroupId: null,
    loadOlderExpenses: vi.fn(async () => {}),
    hasMoreSettlementsByGroup: {},
    loadingOlderSettlementsGroupId: null,
    loadOlderSettlements: vi.fn(async () => {}),
    isLoading: false,
    isFetching: false,
    error: null,
    refreshAll: vi.fn(async () => {}),
  }),
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const alice: Person = { id: "u1", name: "Alice", email: "alice@example.com" };
const bob: Person = { id: "u2", name: "Bob", email: "bob@example.com" };
const charlie: Person = { id: "u3", name: "Charlie", email: "charlie@example.com" };

const baseExpense = (overrides: Partial<Expense>): Expense => ({
  id: "e1",
  groupId: "g1",
  title: "Hotel",
  amount: 300,
  paidBy: "u2",
  createdBy: "u1",
  createdByName: "Alice",
  date: "2026-12-01",
  category: "stay",
  splitMethod: "exact",
  version: 1,
  splits: [
    { personId: "u1", share: 100 },
    { personId: "u2", share: 100 },
    { personId: "u3", share: 100 },
  ],
  createdAt: "2026-12-01T10:00:00Z",
  ...overrides,
});

const ledgerProps = {
  people: [alice, bob, charlie],
  settlements: [] as Settlement[],
  groupErrors: {},
  hasMoreExpensesByGroup: {},
  loadingOlderGroupId: null,
  isLoading: false,
  onLoadOlderExpenses: vi.fn(async () => {}),
  onNewExpense: vi.fn(),
  onEditExpense: vi.fn(),
  onNewGroup: vi.fn(),
  onAddMemberToGroup: vi.fn(),
  onShareGroup: vi.fn(),
  onViewMembers: vi.fn(),
  onJoinGroup: vi.fn(),
  onSettleEdge: vi.fn(),
};

function setUser(user: Person) {
  useAppStore.setState({
    currentUser: user,
    accountKeyTrusted: true,
    tokens: { g1: { keyRegistered: true, trustedForAccount: true, personId: user.id } },
    activeNav: "group",
    activeGroupId: "g1",
    pendingQueue: [],
    conflicts: [],
    toasts: [],
  });
}

describe("payer-confirmed expenses (UI)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockHookState.people = [alice, bob, charlie];
    mockHookState.groups = [
      {
        id: "g1",
        name: "Goa",
        category: "trip",
        memberIds: ["u1", "u2", "u3"],
        owner: "u1",
        kittyEnabled: false,
        kittyHolder: null,
      },
    ];
    mockHookState.expenses = [];
    setUser(alice);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a pending badge, excludes pending/rejected from balances and totals, and lets the creator edit", () => {
    const pending = baseExpense({ status: "pending", pendingPayerIds: ["u2"] });
    render(
      <ExpenseRow
        memberIds={["u1", "u2", "u3"]}
        onInspect={() => {}}
        expense={pending}
        people={[alice, bob, charlie]}
        currentUserId="u1"
        isExpanded={true}
        onToggle={vi.fn()}
        isPendingSync={false}
        hasWriteAccess={true}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getAllByText(/Pending: waiting for Bob to confirm/).length).toBeGreaterThan(0);
    // Collapsed row carries a short "Pending" marker (full sentence as tooltip).
    expect(screen.getByTitle("Pending: waiting for Bob to confirm")).toHaveTextContent(/^Pending/);
    expect(screen.getByText(/Not counted until then/)).toBeInTheDocument();
    // Creator is not a named payer: no Confirm/Reject, but Edit/Delete remain.
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();

    const active = baseExpense({ id: "e2", paidBy: "u1", status: "active" });
    const rejected = baseExpense({ id: "e3", status: "rejected", rejectedBy: "u2" });
    const balances = computeGroupBalances(["u1", "u2", "u3"], [pending, active, rejected], []);
    expect(balances).toEqual({ u1: 200, u2: -100, u3: -100 });
  });

  it("lets the named payer confirm or reject a pending expense", async () => {
    setUser(bob);
    const confirmExpense = vi.fn(async () => {});
    const rejectExpense = vi.fn(async () => {});
    useAppStore.setState({ confirmExpense, rejectExpense });
    const pending = baseExpense({ status: "pending", pendingPayerIds: ["u2"], version: 3 });

    const { unmount } = render(
      <ExpenseRow
        memberIds={["u1", "u2", "u3"]}
        onInspect={() => {}}
        expense={pending}
        people={[alice, bob, charlie]}
        currentUserId="u2"
        isExpanded={true}
        onToggle={vi.fn()}
        isPendingSync={false}
        hasWriteAccess={true}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getAllByText(/waiting for you to confirm/).length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(confirmExpense).toHaveBeenCalledWith("g1", "e1", 3);
    // Bob didn't create it → no Edit.
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    unmount();

    renderWithQuery(
      <ExpenseDetailModal
        expense={pending}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onOpenInGroup={vi.fn()}
      />
    );
    // Pending expenses can't be disputed — the payer rejects instead.
    expect(screen.queryByRole("button", { name: /Flag \/ Dispute/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.change(screen.getByLabelText(/Reason \(optional\)/i), {
      target: { value: "Not me" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reject expense" }));
    });
    expect(rejectExpense).toHaveBeenCalledWith("g1", "e1", "Not me", 3);
  });

  it("shows the rejected state with the reason and creator Edit/Delete", () => {
    const rejected = baseExpense({
      status: "rejected",
      rejectedBy: "u2",
      rejectedByName: "Bob",
      rejectedReason: "I didn't pay",
    });
    render(
      <ExpenseRow
        memberIds={["u1", "u2", "u3"]}
        onInspect={() => {}}
        expense={rejected}
        people={[alice, bob, charlie]}
        currentUserId="u1"
        isExpanded={true}
        onToggle={vi.fn()}
        isPendingSync={false}
        hasWriteAccess={true}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getAllByText(/Rejected by Bob/).length).toBeGreaterThan(0);
    expect(screen.getByText(/I didn't pay/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Delete Hotel/ })).toBeInTheDocument();
  });

  it("warns in the form that another payer must confirm", () => {
    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={vi.fn()} />);
    expect(screen.queryByTestId("pending-payer-note")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Paid by:/ }));
    fireEvent.click(screen.getByRole("option", { name: "Bob" }));
    expect(screen.getByTestId("pending-payer-note")).toHaveTextContent(
      "Bob confirms it before it counts."
    );
  });
});

describe("trip kitty rules (UI)", () => {
  const kittyGroup = (holder: string | null): Group => ({
    id: "g1",
    name: "Goa",
    category: "trip",
    memberIds: ["u1", "u2", "u3"],
    owner: "u1",
    kittyEnabled: true,
    kittyHolder: holder,
  });
  const topup: Expense = baseExpense({
    id: "k1",
    title: "Kitty Contribution",
    amount: 1000,
    paidBy: "u2",
    createdBy: "u2",
    kind: "kitty_topup",
    splits: [{ personId: "u1", share: 1000 }],
  });
  const pendingTopup: Expense = { ...topup, id: "k2", status: "pending", pendingPayerIds: ["u3"] };

  beforeEach(() => {
    mockHookState.people = [alice, bob, charlie];
  });

  it("pool excludes pending/rejected expenses", () => {
    expect(
      computeKittyRemainingPaise([
        topup,
        pendingTopup,
        { ...topup, id: "k3", status: "rejected" },
        { ...topup, id: "k4", kind: "standard", source: "kitty", amount: 250 },
      ])
    ).toBe(75000);
  });

  it("only the holder sees Pay from Kitty / Refund; everyone sees Top up", () => {
    mockHookState.groups = [kittyGroup("u1")];
    setUser(bob);
    const { unmount } = render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        {...ledgerProps}
        groups={mockHookState.groups}
        expenses={[topup, pendingTopup]}
        onPrefillExpense={vi.fn()}
      />
    );
    expect(screen.getByText(/Held by Alice/)).toBeInTheDocument();
    // Pool counts only the active top-up (the pending one is excluded).
    expect(
      within(screen.getByLabelText("Trip Kitty Pool")).getByText("₹1,000")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Top up Kitty" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay from Kitty" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Refund Kitty/ })).not.toBeInTheDocument();
    unmount();

    setUser(alice);
    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        {...ledgerProps}
        groups={mockHookState.groups}
        expenses={[topup, pendingTopup]}
        onPrefillExpense={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "Pay from Kitty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Return leftover \(₹1,000\)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Top up Kitty" })).toBeInTheDocument();
  });

  it("hides kitty actions until a holder is chosen", () => {
    mockHookState.groups = [kittyGroup(null)];
    setUser(alice);
    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        {...ledgerProps}
        groups={mockHookState.groups}
        expenses={[]}
        onPrefillExpense={vi.fn()}
      />
    );
    expect(screen.getByText(/No kitty holder yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Top up Kitty" })).not.toBeInTheDocument();
  });

  it("form offers holder-appropriate kitty modes and validates before saving", async () => {
    mockHookState.groups = [kittyGroup("u1")];
    setUser(bob);
    const addExpense = vi.fn(async () => {});
    useAppStore.setState({ addExpense });
    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={vi.fn()} />);
    const modes = screen.getByRole("group", { name: "Trip Kitty mode" });
    expect(modes).toHaveTextContent("Top up Kitty");
    expect(modes).not.toHaveTextContent("Pay from Kitty");
    expect(screen.getByTestId("kitty-mode-help")).toHaveTextContent(
      "Alice holds the kitty. Only they can pay from or refund it."
    );

    fireEvent.click(screen.getByRole("button", { name: "Top up Kitty" }));
    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: "Kitty" } });
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Add expense" }).closest("form")!);
    });
    expect(addExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "kitty_topup",
        paidBy: "u2",
        splits: [expect.objectContaining({ personId: "u1", share: 500 })],
      })
    );
  });

  it("kittyExpenseError mirrors the server rules", () => {
    const base = {
      paidBy: "u2",
      requesterId: "u2",
      kittyEnabled: true,
      kittyHolderId: "u1",
      splits: [{ personId: "u1", share: 10 }],
      amount: 10,
    };
    expect(kittyExpenseError({ ...base, kind: "kitty_topup" })).toBeNull();
    expect(kittyExpenseError({ ...base, kind: "kitty_topup", kittyHolderId: "" })).toMatch(
      /isn't set up/
    );
    expect(kittyExpenseError({ ...base, kind: "kitty_topup", paidBy: "u3" })).toMatch(
      /your own money/
    );
    expect(kittyExpenseError({ ...base, source: "kitty" })).toMatch(/Only the kitty holder/);
    expect(
      kittyExpenseError({ ...base, kind: "kitty_refund", requesterId: "u1", paidBy: "u1" })
    ).toBeNull();
    expect(kittyExpenseError({ ...base, kind: "standard" })).toBeNull();
  });
});

describe("payment history on a phone", () => {
  it("lives under Balances & settle, without repeating a payment the awaiting card shows", () => {
    mockHookState.people = [alice, bob, charlie];
    mockHookState.groups = [{ id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2", "u3"] }];
    setUser(alice);
    const paid = (id: string, from: string, status: "pending" | "confirmed") => ({
      id, groupId: "g1", from, to: "u2", amount: 10, date: "2026-12-02", status,
    });
    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        {...ledgerProps}
        groups={mockHookState.groups}
        expenses={[]}
        settlements={[paid("mine", "u1", "pending"), paid("theirs", "u3", "pending"), paid("done", "u1", "confirmed")]}
        onPrefillExpense={vi.fn()}
      />
    );
    const history = screen.getByRole("region", { name: "Recorded settlements" });
    // jsdom has no media queries, so the classes are the behaviour.
    expect(history.parentElement).toHaveClass("hidden", "md:block");
    fireEvent.click(screen.getByRole("button", { name: "Balances & settle" }));
    expect(history.parentElement).not.toHaveClass("hidden");
    expect(within(history).getByText("Payment history")).toHaveClass("md:hidden");
    const hiddenOnPhone = history.querySelectorAll(".max-md\\:hidden");
    expect(hiddenOnPhone).toHaveLength(1);
    expect(hiddenOnPhone[0].textContent).toMatch(/You paid Bob/);
  });
});
