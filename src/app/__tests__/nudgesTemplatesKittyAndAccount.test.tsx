import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { useAppStore } from "@/store";
import type {
  Expense,
  Group,
  PaymentNudge,
  Person,
  RecurringTemplate,
  Settlement,
} from "@/domain/types";
import { ActivityView } from "@/pages/activity/ActivityView";
import { AccountView } from "@/pages/account/AccountView";
import { DevicesVaultView } from "@/pages/devices/DevicesVaultView";
import { GroupLedgerView } from "@/pages/group/GroupLedgerView";
import { DeleteAccountModal } from "@/features/auth/DeleteAccountModal";
import { ExpenseFormModal } from "@/features/expenses/ExpenseFormModal";
import { GroupShareMembersModal } from "@/features/groups/GroupShareMembersModal";
import { RightInspector } from "@/app/shell/RightInspector";
import { Sidebar } from "@/app/shell/Sidebar";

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
  useSplitrData: () => ({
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
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const alice: Person = {
  id: "u1",
  name: "Alice",
  email: "alice@example.com",
};
const bob: Person = {
  id: "u2",
  name: "Bob",
  email: "bob@example.com",
};
const charlie: Person = {
  id: "u3",
  name: "Charlie",
  email: "charlie@example.com",
};

describe("Nudges, recurring templates, trip kitty, push and account export", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockHookState.people = [alice, bob, charlie];
    mockHookState.groups = [
      {
        id: "g1",
        name: "Flat 4B",
        category: "rent",
        memberIds: ["u1", "u2", "u3"],
        owner: "u1",
        kittyEnabled: false,
        kittyHolder: null,
      },
    ];
    mockHookState.expenses = [];
    mockHookState.settlements = [];
    mockHookState.nudges = [];
    mockHookState.activeGroupTemplates = [];

    useAppStore.setState({
      currentUser: alice,
      accountKeyTrusted: true,
      tokens: {
        g1: {
          keyRegistered: true,
          trustedForAccount: true,
          personId: "u1",
        },
      },
      activeNav: "group",
      activeGroupId: "g1",
      pendingQueue: [],
      conflicts: [],
      toasts: [],
      sentNudgeCooldowns: {},
      simplifyDebts: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Remind action for >= ₹1 owed in RightInspector, unread Activity badge in Sidebar, and actionable nudges in ActivityView", async () => {
    const sendNudge = vi.fn(async () => true);
    const markNudgeRead = vi.fn(async () => {});
    const onSettleEdge = vi.fn();
    useAppStore.setState({ sendNudge, markNudgeRead });

    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "Electricity",
        amount: 600,
        paidBy: "u1",
        date: "2026-12-01",
        category: "utilities",
        splitMethod: "equal",
        splits: [
          { personId: "u1", share: 300 },
          { personId: "u2", share: 300 },
        ],
        createdAt: "2026-12-01T10:00:00Z",
      },
      {
        id: "e2",
        groupId: "g1",
        title: "Tiny Mint",
        amount: 1,
        paidBy: "u1",
        date: "2026-12-02",
        category: "food",
        splitMethod: "exact",
        splits: [
          { personId: "u1", share: 0.5 },
          { personId: "u3", share: 0.5 },
        ],
        createdAt: "2026-12-02T10:00:00Z",
      },
    ];

    render(
      <>
        <Sidebar
          groups={mockHookState.groups}
          expenses={expenses}
          settlements={[]}
          hasTrustedAccountAccess={true}
          unreadNudgesCount={2}
          onNewExpense={vi.fn()}
          onNewGroup={vi.fn()}
          onOpenIdentity={vi.fn()}
        />
        <RightInspector
          groups={mockHookState.groups}
          people={[alice, bob, charlie]}
          expenses={expenses}
          settlements={[]}
          hasTrustedAccountAccess={true}
          onSettleEdge={onSettleEdge}
        />
      </>
    );

    expect(
      screen.getByRole("button", { name: "Activity (2 unread)" })
    ).toBeInTheDocument();

    // Only Bob (₹300 >= ₹1) has Remind; Charlie (₹0.50 < ₹1) does not
    const remindBtns = screen.getAllByRole("button", { name: "Remind" });
    expect(remindBtns).toHaveLength(1);
    await act(async () => {
      fireEvent.click(remindBtns[0]);
    });
    expect(sendNudge).toHaveBeenCalledWith("g1", { to: "u2" });

    // ActivityView shows incoming nudge with Settle & Dismiss
    const nudges: PaymentNudge[] = [
      {
        id: "n1",
        groupId: "g1",
        groupName: "Flat 4B",
        from: "u2",
        fromName: "Bob",
        to: "u1",
        amount: 450,
        message: "Rent share due",
        readAt: null,
        createdAt: "2026-12-05T10:00:00Z",
      },
    ];
    render(
      <ActivityView
        groups={mockHookState.groups}
        people={[alice, bob, charlie]}
        expenses={[]}
        settlements={[]}
        nudges={nudges}
        onSettleEdge={onSettleEdge}
      />
    );

    expect(
      screen.getByText(/Bob reminded you to settle ₹450 in Flat 4B/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Rent share due/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Settle" }));
    expect(onSettleEdge).toHaveBeenCalledWith(
      { from: "u1", to: "u2", amount: 450 },
      "g1"
    );
    // Opening the settle sheet must not clear the reminder; it's cleared
    // only once a settlement is actually recorded (or on Dismiss).
    expect(markNudgeRead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(markNudgeRead).toHaveBeenCalledWith("n1");
  });

  it("supports Repeat Weekly/Monthly template creation in ExpenseFormModal and Review Queue + Pause/Delete in GroupLedgerView", async () => {
    const addExpense = vi.fn(async () => {});
    const createGroupTemplate = vi.fn(async () => {});
    const postRecurringTemplate = vi.fn(async () => {});
    const updateGroupTemplate = vi.fn(async () => {});
    const deleteGroupTemplate = vi.fn(async () => {});
    useAppStore.setState({
      addExpense,
      createGroupTemplate,
      postRecurringTemplate,
      updateGroupTemplate,
      deleteGroupTemplate,
    });

    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), {
      target: { value: "2400" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Milk & Tiffin" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Repeat monthly/i }));
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));

    await act(async () => {
      fireEvent.submit(
        screen.getByRole("button", { name: "Add expense" }).closest("form")!
      );
    });

    expect(addExpense).toHaveBeenCalledTimes(1);
    expect(createGroupTemplate).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({
        title: "Milk & Tiffin",
        amount: 2400,
        cadence: "weekly",
        splitMethod: "equal",
      })
    );

    // GroupLedgerView renders Due Recurring Review Queue and template management
    const dueTpl: RecurringTemplate = {
      id: "tpl-due",
      groupId: "g1",
      title: "House Rent",
      amount: 24000,
      paidBy: "u1",
      category: "stay",
      splitMethod: "equal",
      splits: [
        { personId: "u1", share: 8000 },
        { personId: "u2", share: 8000 },
        { personId: "u3", share: 8000 },
      ],
      cadence: "monthly",
      dayOfMonth: 1,
      nextDueDate: "2026-12-01T12:00:00.000Z",
      paused: false,
      createdBy: "u1",
    };
    const onPrefillExpense = vi.fn();

    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        groups={mockHookState.groups}
        people={[alice, bob, charlie]}
        expenses={[]}
        settlements={[]}
        groupErrors={{}}
        hasMoreExpensesByGroup={{}}
        loadingOlderGroupId={null}
        isLoading={false}
        onLoadOlderExpenses={vi.fn(async () => {})}
        onNewExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onNewGroup={vi.fn()}
        onAddMemberToGroup={vi.fn()}
        onShareGroup={vi.fn()}
        onViewMembers={vi.fn()}
        onJoinGroup={vi.fn()}
        onSettleEdge={vi.fn()}
        templates={[dueTpl]}
        onPrefillExpense={onPrefillExpense}
      />
    );

    expect(screen.getByText(/Monthly on day/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Post ₹24,000/i }));
    });
    expect(postRecurringTemplate).toHaveBeenCalledWith("g1", dueTpl);

    fireEvent.click(screen.getByRole("button", { name: "Edit & Post" }));
    expect(onPrefillExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "House Rent",
        amount: 24000,
        templateIdToAdvance: "tpl-due",
      })
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    });
    expect(updateGroupTemplate).toHaveBeenCalledWith("g1", "tpl-due", "advance");

    // Expand Recurring templates management and pause/delete
    fireEvent.click(
      screen.getByRole("button", { name: /Recurring templates \(1\)/i })
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    });
    expect(updateGroupTemplate).toHaveBeenCalledWith("g1", "tpl-due", "pause");
  });

  it("wires Trip Kitty settings in GroupShareMembersModal, pool card in GroupLedgerView, and kind/source in ExpenseFormModal", async () => {
    const updateGroup = vi.fn(async () => {});
    const addExpense = vi.fn(async () => {});
    useAppStore.setState({ updateGroup, addExpense });

    // Enable Trip Kitty in GroupShareMembersModal
    renderWithQuery(
      <GroupShareMembersModal
        groupId="g1"
        initialTab="settings"
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("switch", { name: /Enable Trip Kitty Pool/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(updateGroup).toHaveBeenCalledWith("g1", {
      name: "Flat 4B",
      category: "rent",
      kittyEnabled: true,
      kittyHolder: "u1",
    });

    // GroupLedgerView renders Trip Kitty Pool balance using integer paise
    mockHookState.groups = [
      {
        ...mockHookState.groups[0],
        kittyEnabled: true,
        kittyHolder: "u1",
      },
    ];
    const kittyExpenses: Expense[] = [
      {
        id: "kt1",
        groupId: "g1",
        title: "Kitty Contribution",
        amount: 2000,
        paidBy: "u2",
        date: "2026-12-01",
        category: "other",
        splitMethod: "exact",
        kind: "kitty_topup",
        source: "personal",
        splits: [{ personId: "u1", share: 2000 }],
        createdAt: "2026-12-01T10:00:00Z",
      },
      {
        id: "ks1",
        groupId: "g1",
        title: "Ferry Tickets",
        amount: 650,
        paidBy: "u1",
        date: "2026-12-02",
        category: "transport",
        splitMethod: "equal",
        kind: "standard",
        source: "kitty",
        splits: [
          { personId: "u1", share: 325 },
          { personId: "u2", share: 325 },
        ],
        createdAt: "2026-12-02T10:00:00Z",
      },
    ];
    const onPrefillExpense = vi.fn();
    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        groups={mockHookState.groups}
        people={[alice, bob, charlie]}
        expenses={kittyExpenses}
        settlements={[]}
        groupErrors={{}}
        hasMoreExpensesByGroup={{}}
        loadingOlderGroupId={null}
        isLoading={false}
        onLoadOlderExpenses={vi.fn(async () => {})}
        onNewExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onNewGroup={vi.fn()}
        onAddMemberToGroup={vi.fn()}
        onShareGroup={vi.fn()}
        onViewMembers={vi.fn()}
        onJoinGroup={vi.fn()}
        onSettleEdge={vi.fn()}
        onPrefillExpense={onPrefillExpense}
      />
    );

    expect(screen.getByLabelText("Trip Kitty Pool")).toBeInTheDocument();
    expect(screen.getByText("₹1,350")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pay from Kitty" }));
    expect(onPrefillExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: "g1",
        paidBy: "u1",
        source: "kitty",
      })
    );

    // ExpenseFormModal forwards kind & source
    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), {
      target: { value: "500" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Boat fuel" },
    });
    const kittyPayButtons = screen.getAllByRole("button", {
      name: "Pay from Kitty",
    });
    fireEvent.click(kittyPayButtons[kittyPayButtons.length - 1]);
    await act(async () => {
      fireEvent.submit(
        screen.getByRole("button", { name: "Add expense" }).closest("form")!
      );
    });
    expect(addExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "standard",
        source: "kitty",
      })
    );
  });

  it("handles Push opt-in subscription and iOS Add to Home Screen guidance in DevicesVaultView", async () => {
    // 1. iOS unpinned shows A2HS guidance without Enable Push button
    const uaSpy = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    const { unmount } = renderWithQuery(
      <DevicesVaultView
        hasTrustedAccountAccess={true}
        devices={[]}
        loading={false}
      />
    );
    expect(
      screen.getByText(/Add Splitr to your Home Screen/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enable push reminders" })
    ).not.toBeInTheDocument();
    unmount();
    uaSpy.mockRestore();

    // 2. Desktop/Android supported browser subscribes via VAPID + flat payload
    const mockSub = {
      endpoint: "https://push.example.com/sub/1",
      toJSON: () => ({
        endpoint: "https://push.example.com/sub/1",
        keys: {
          p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM=",
          auth: "tBHItJI5svbpez7KI4CCXg==",
        },
      }),
    };
    const pushManager = {
      getSubscription: vi.fn().mockResolvedValue(null),
      subscribe: vi.fn().mockResolvedValue(mockSub),
    };
    Object.defineProperty(window, "PushManager", {
      value: function PushManager() {},
      configurable: true,
    });
    Object.defineProperty(window, "Notification", {
      value: {
        permission: "default",
        requestPermission: vi.fn().mockResolvedValue("granted"),
      },
      configurable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        ready: Promise.resolve({ pushManager }),
      },
      configurable: true,
    });

    const vapidSpy = vi
      .spyOn(api, "getVapidKey")
      .mockResolvedValueOnce({
        enabled: true,
        publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
      });
    const subSpy = vi
      .spyOn(api, "subscribePush")
      .mockResolvedValueOnce({ subscribed: true, count: 1 });

    renderWithQuery(
      <DevicesVaultView
        hasTrustedAccountAccess={true}
        devices={[]}
        loading={false}
      />
    );

    const enableBtn = screen.getByRole("button", {
      name: "Enable push reminders",
    });
    await act(async () => {
      fireEvent.click(enableBtn);
    });

    await waitFor(() => {
      expect(vapidSpy).toHaveBeenCalledTimes(1);
      expect(subSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          endpoint: "https://push.example.com/sub/1",
          keys: expect.objectContaining({
            p256dh: expect.any(String),
            auth: expect.any(String),
          }),
        }),
        "u1",
        expect.any(String),
        expect.any(String)
      );
    });
  });

  it("handles GDPR data export on the Account page and 2-step 409 UNSETTLED_BALANCES confirmation in DeleteAccountModal", async () => {
    const exportMyData = vi.fn(async () => {});
    const onOpenDeleteAccount = vi.fn();
    const deleteMyAccount = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(409, "You have unsettled balances in one or more groups.", {
          code: "UNSETTLED_BALANCES",
          unsettledGroups: [
            { groupId: "g1", groupName: "Flat 4B", amount: -450 },
          ],
        })
      )
      .mockResolvedValueOnce(undefined);
    useAppStore.setState({ exportMyData, deleteMyAccount });

    const { unmount } = renderWithQuery(
      <AccountView onOpenDeleteAccount={onOpenDeleteAccount} />
    );

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Download my data \(JSON\)/i })
      );
    });
    expect(exportMyData).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Delete account/i }));
    expect(onOpenDeleteAccount).toHaveBeenCalledTimes(1);
    unmount();

    const onClose = vi.fn();
    render(<DeleteAccountModal isOpen={true} onClose={onClose} />);

    const submitBtn = screen.getByRole("button", { name: "Delete account" });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type your account email/i), {
      target: { value: "alice@example.com" },
    });
    expect(submitBtn).not.toBeDisabled();

    await act(async () => {
      fireEvent.submit(submitBtn.closest("form")!);
    });

    await waitFor(() => {
      expect(screen.getByText("Flat 4B")).toBeInTheDocument();
      expect(screen.getByText(/\(-₹450\)/)).toBeInTheDocument();
    });

    const confirmBtn = screen.getByRole("button", {
      name: /Understand & delete anyway/i,
    });
    expect(confirmBtn).toBeDisabled();

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /Yes, delete despite unsettled balances/i,
      })
    );
    expect(confirmBtn).not.toBeDisabled();

    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(deleteMyAccount).toHaveBeenNthCalledWith(2, {
      confirmEmail: "alice@example.com",
      confirmUnsettled: true,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("deletes the account only after the emailed code when the server asks for one", async () => {
    const deleteMyAccount = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(403, "This now needs a code.", { code: "ACCOUNT_CHANGE_NEEDS_CODE" })
      )
      // Deleting signs this device out before the sheet closes.
      .mockImplementation(async () => {
        useAppStore.setState({ currentUser: null });
        await new Promise((r) => setTimeout(r, 20));
      });
    useAppStore.setState({ deleteMyAccount });
    vi.spyOn(api, "getRecoveryEmail").mockResolvedValue({ maskedEmail: null, addedAt: null });
    const request = vi
      .spyOn(api, "requestChangeCode")
      .mockResolvedValue({ sent: true, expiresInSeconds: 600, resendAfterSeconds: 60 });
    vi.spyOn(api, "verifyChangeCode").mockResolvedValue({
      emailProofToken: "proof",
      expiresInSeconds: 900,
    });
    const onClose = vi.fn();
    render(<DeleteAccountModal isOpen={true} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/Type your account email/i), {
      target: { value: "alice@example.com" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    });

    expect(request).toHaveBeenCalledWith(
      { action: "delete_account", inbox: "main" },
      "u1",
      expect.any(String)
    );
    // No recovery email, so there is no other inbox to offer.
    expect(screen.queryByRole("button", { name: /instead/ })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "123456" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    });
    expect(deleteMyAccount).toHaveBeenLastCalledWith({
      confirmEmail: "alice@example.com",
      confirmUnsettled: false,
      emailProofToken: "proof",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(request).toHaveBeenCalledTimes(1);
  });
});
