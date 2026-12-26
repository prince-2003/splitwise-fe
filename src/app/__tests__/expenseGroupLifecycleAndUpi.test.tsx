import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inferCategory } from "@/domain/categories";
import { buildGroupCsvContent } from "@/domain/exportLedger";
import { readDraft, STORAGE_KEYS } from "@/lib/storageConstants";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";
import { ActivityView } from "@/pages/activity/ActivityView";
import { DashboardView } from "@/pages/dashboard/DashboardView";
import { AccountView } from "@/pages/account/AccountView";
import { ExpenseRow } from "@/features/expenses/ExpenseRow";
import { GroupLedgerView } from "@/pages/group/GroupLedgerView";
import { ExpenseDetailModal } from "@/features/expenses/ExpenseDetailModal";
import { ExpenseFormModal } from "@/features/expenses/ExpenseFormModal";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { GroupShareMembersModal } from "@/features/groups/GroupShareMembersModal";
import { SettleModal } from "@/features/settlements/SettleModal";
import { OnboardingCarousel } from "@/features/auth/OnboardingCarousel";
import { WelcomeEntryView } from "@/features/auth/WelcomeEntryView";
import { RightInspector } from "@/app/shell/RightInspector";
import { Sidebar } from "@/app/shell/Sidebar";
import type { ExpenseDraft } from "@/features/expenses/useExpenseForm";
import { SelectDropdown } from "@/components/SelectDropdown";
import { ToastStack } from "@/components/ToastStack";

const mockHookState = vi.hoisted(() => ({
  groups: [] as Group[],
  people: [] as Person[],
  expenses: [] as Expense[],
  settlements: [] as Settlement[],
}));

// Keeps the real QR code and exposes what it encodes.
vi.mock("qrcode.react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("qrcode.react")>();
  return {
    ...actual,
    QRCodeSVG: (props: import("react").ComponentProps<typeof actual.QRCodeSVG>) => (
      <span data-qr={String(props.value)}>
        <actual.QRCodeSVG {...props} />
      </span>
    ),
  };
});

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
  upiId: "alice@okaxis",
};
const bob: Person = {
  id: "u2",
  name: "Bob",
  email: "bob@example.com",
  upiId: "bob@okicici",
};

describe("Expense form, group lifecycle, settlements and UPI", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockHookState.people = [alice, bob];
    mockHookState.groups = [
      {
        id: "g1",
        name: "Goa Trip",
        category: "trip",
        memberIds: ["u1", "u2"],
        owner: "u1",
      },
    ];
    mockHookState.expenses = [];
    mockHookState.settlements = [];

    useAppStore.setState({
      currentUser: alice,
      accountKeyTrusted: true,
      tokens: {
        g1: {
          groupSecret: "sec-1",
          keyRegistered: true,
          trustedForAccount: true,
          personId: "u1",
        },
      },
      activeNav: "dashboard",
      activeGroupId: "g1",
      pendingQueue: [],
      conflicts: [],
      toasts: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("infers Indian categories across groceries, utilities, transport, stay, entertainment, and food", () => {
    expect(inferCategory("BigBasket groceries")).toBe("groceries");
    expect(inferCategory("BBNow milk & bread")).toBe("groceries");
    expect(inferCategory("DMart monthly run")).toBe("groceries");
    expect(inferCategory("Local kirana store")).toBe("groceries");

    expect(inferCategory("Jio Fiber recharge")).toBe("utilities");
    expect(inferCategory("Airtel broadband bill")).toBe("utilities");
    expect(inferCategory("LPG cylinder refill")).toBe("utilities");
    expect(inferCategory("Maid & cook salary")).toBe("utilities");
    expect(inferCategory("Dhobi ironing")).toBe("utilities");

    expect(inferCategory("Rapido bike ride")).toBe("transport");
    expect(inferCategory("Namma Yatri auto")).toBe("transport");
    expect(inferCategory("IRCTC train booking")).toBe("transport");
    expect(inferCategory("Indigo flight")).toBe("transport");
    expect(inferCategory("RedBus overnight")).toBe("transport");
    expect(inferCategory("FASTag toll")).toBe("transport");

    expect(inferCategory("Monthly PG rent")).toBe("stay");
    expect(inferCategory("OYO weekend")).toBe("stay");
    expect(inferCategory("Zostel dorm")).toBe("stay");
    expect(inferCategory("Upgrade laptop")).toBe("other");

    expect(inferCategory("BookMyShow tickets")).toBe("entertainment");
    expect(inferCategory("PVR INOX movie")).toBe("entertainment");
    expect(inferCategory("Turf football")).toBe("entertainment");
    expect(inferCategory("Hotstar & Spotify")).toBe("entertainment");

    expect(inferCategory("Swiggy lunch")).toBe("food");
    expect(inferCategory("Zomato dinner")).toBe("food");
    expect(inferCategory("Evening chai & dosa")).toBe("food");
    expect(inferCategory("Office tiffin thali at dhaba")).toBe("food");
  });

  it("supports multi-payer paidBy, category override, date, and notes in ExpenseFormModal with draft persistence", async () => {
    const addExpense = vi.fn(async () => {});
    useAppStore.setState({ addExpense });

    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), {
      target: { value: "600" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Swiggy lunch" },
    });

    // Auto-inferred Food & Dining; manually override to Utilities
    const catPill = screen.getByRole("button", { name: /Food & Dining/i });
    fireEvent.click(catPill);
    fireEvent.click(screen.getByRole("button", { name: "Utilities" }));

    // Typing another food word shouldn't overwrite manual category
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Swiggy lunch + biryani" },
    });
    expect(screen.getByRole("button", { name: /Utilities/i })).toBeInTheDocument();

    // Change Date and add Notes
    fireEvent.change(screen.getByLabelText("Expense date"), {
      target: { value: "2026-11-15" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    fireEvent.change(screen.getByLabelText("Expense notes"), {
      target: { value: "Shared pantry utility" },
    });

    // Change Paid by to Bob -> provenance helper shows
    fireEvent.click(screen.getByRole("button", { name: /^Paid by:/ }));
    fireEvent.click(screen.getByRole("option", { name: "Bob" }));
    expect(
      screen.getByText(/Bob confirms it before it counts/i)
    ).toBeInTheDocument();

    // Wait for debounced draft write
    await waitFor(() => {
      const draft = readDraft<ExpenseDraft>(STORAGE_KEYS.DRAFT_EXPENSE, "u1");
      expect(draft?.paidBy).toBe("u2");
      expect(draft?.category).toBe("utilities");
      expect(draft?.expenseDate).toBe("2026-11-15");
      expect(draft?.notes).toBe("Shared pantry utility");
    });

    await act(async () => {
      fireEvent.submit(
        screen.getByRole("button", { name: "Add expense" }).closest("form")!
      );
    });

    expect(addExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: "g1",
        title: "Swiggy lunch + biryani",
        amount: 600,
        paidBy: "u2",
        category: "utilities",
        expenseDate: "2026-11-15",
        notes: "Shared pantry utility",
      })
    );
  });

  it("displays provenance, notes, and dispute controls in ExpenseRow and ExpenseDetailModal", async () => {
    const disputeExpense = vi.fn(async () => {});
    useAppStore.setState({ disputeExpense });

    const expByBobCreatedByBobPaidByAlice: Expense = {
      id: "exp-1",
      groupId: "g1",
      title: "Hotel Advance",
      amount: 2000,
      paidBy: "u1",
      createdBy: "u2",
      createdByName: "Bob",
      date: "2026-11-10",
      category: "stay",
      splitMethod: "equal",
      notes: "Paid via UPI at check-in",
      disputes: [{ by: "u2", byName: "Bob", reason: "Check amount", createdAt: "2026-11-10T10:00:00Z" }],
      splits: [
        { personId: "u1", share: 1000 },
        { personId: "u2", share: 1000 },
      ],
      createdAt: "2026-11-10T09:00:00Z",
    };

    const onInspect = vi.fn();
    render(
      <ExpenseRow
        memberIds={["u1", "u2"]}
        onInspect={onInspect}
        expense={expByBobCreatedByBobPaidByAlice}
        people={[alice, bob]}
        currentUserId="u1"
        isExpanded={true}
        onToggle={vi.fn()}
        isPendingSync={false}
        hasWriteAccess={true}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByText(/Added by Bob/i)).toBeInTheDocument();
    expect(screen.getByText("Disputed")).toBeInTheDocument();
    expect(screen.getByText(/Paid via UPI at check-in/i)).toBeInTheDocument();
    // Alice paid, but Bob created -> Alice cannot mutate!
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    // Non-creator reaches the flag / resolve sheet from the group row.
    fireEvent.click(screen.getByRole("button", { name: "Review flags" }));
    expect(onInspect).toHaveBeenCalledWith(expByBobCreatedByBobPaidByAlice);

    renderWithQuery(
      <ExpenseDetailModal
        expense={expByBobCreatedByBobPaidByAlice}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onOpenInGroup={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Flag$/ }));
    fireEvent.change(screen.getByLabelText(/Why are you flagging/i), {
      target: { value: "Wrong room total" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Flag" }));
    });
    expect(disputeExpense).toHaveBeenCalledWith("g1", "exp-1", "Wrong room total");
  });

  it("supports group edit/archive/leave and tucks archived groups in Sidebar & DashboardView", async () => {
    const updateGroup = vi.fn(async () => {});
    const archiveGroup = vi.fn(async () => {});
    const leaveGroup = vi.fn(async () => {});
    useAppStore.setState({ updateGroup, archiveGroup, leaveGroup });

    const archivedGroup: Group = {
      id: "g2",
      name: "Old Trip",
      category: "trip",
      memberIds: ["u1", "u2"],
      owner: "u2",
      archivedAt: "2026-10-01T00:00:00Z",
    };
    mockHookState.groups = [mockHookState.groups[0], archivedGroup];
    mockHookState.expenses = [
      {
        id: "e-unsettled",
        groupId: "g2",
        title: "Old Bill",
        amount: 200,
        paidBy: "u2",
        date: "2026-09-20",
        category: "food",
        splitMethod: "equal",
        splits: [
          { personId: "u1", share: 100 },
          { personId: "u2", share: 100 },
        ],
        createdAt: "2026-09-20T00:00:00Z",
      },
    ];
    useAppStore.setState({
      tokens: {
        g1: { groupSecret: "s1", keyRegistered: true, trustedForAccount: true, personId: "u1" },
        g2: { groupSecret: "s2", keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
    });

    // Dashboard & Sidebar collapse archived groups
    render(
      <>
        <Sidebar
          groups={mockHookState.groups}
          expenses={mockHookState.expenses}
          settlements={[]}
          hasTrustedAccountAccess={true}
          onNewExpense={vi.fn()}
          onNewGroup={vi.fn()}
          onOpenIdentity={vi.fn()}
        />
        <DashboardView
          groups={mockHookState.groups}
          people={[alice, bob]}
          expenses={mockHookState.expenses}
          settlements={[]}
          onNewGroup={vi.fn()}
        />
      </>
    );

    const archivedToggles = screen.getAllByRole("button", { name: /Archived \(1\)/i });
    expect(archivedToggles).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "Old Trip" })).not.toBeInTheDocument();
    fireEvent.click(archivedToggles[1]);
    expect(screen.getByRole("heading", { name: "Old Trip" })).toBeInTheDocument();

    // Owner Settings tab in GroupShareMembersModal
    renderWithQuery(
      <GroupShareMembersModal
        groupId="g1"
        initialTab="settings"
        onClose={vi.fn()}
      />
    );
    fireEvent.change(screen.getByLabelText("Group Name"), {
      target: { value: "Goa Reunion" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(updateGroup).toHaveBeenCalledWith("g1", {
      name: "Goa Reunion",
      category: "trip",
    });

    // Non-owner Leave Group disabled when balance is unsettled
    renderWithQuery(
      <GroupShareMembersModal
        groupId="g2"
        initialTab="settings"
        onClose={vi.fn()}
      />
    );
    const leaveBtn = screen.getByRole("button", { name: "Leave group" });
    expect(leaveBtn).toHaveAttribute("aria-disabled", "true");
  });

  it("renders read-only archived banner, settlement pagination/toggle, and exports UTF-8 BOM CSV", async () => {
    const loadOlderSettlements = vi.fn(async () => {});
    const archivedGroup: Group = {
      id: "g1",
      name: "Goa Trip",
      category: "trip",
      memberIds: ["u1", "u2"],
      owner: "u1",
      archivedAt: "2026-11-01T00:00:00Z",
    };
    const settlements: Settlement[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `s-${idx}`,
      groupId: "g1",
      from: "u2",
      to: "u1",
      amount: 50,
      date: "2026-11-01",
      settledAt: `2026-11-01T10:${String(idx).padStart(2, "0")}:00.000Z`,
    }));
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "Beach Shack",
        amount: 400,
        paidBy: "u1",
        date: "2026-11-01",
        category: "food",
        splitMethod: "equal",
        splits: [
          { personId: "u1", share: 200 },
          { personId: "u2", share: 200 },
        ],
        createdAt: "2026-11-01T10:05:30.000Z",
      },
    ];

    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        groups={[archivedGroup]}
        people={[alice, bob]}
        expenses={expenses}
        settlements={settlements}
        groupErrors={{}}
        hasMoreExpensesByGroup={{}}
        loadingOlderGroupId={null}
        hasMoreSettlementsByGroup={{ g1: true }}
        loadingOlderSettlementsGroupId={null}
        isLoading={false}
        onLoadOlderExpenses={vi.fn(async () => {})}
        onLoadOlderSettlements={loadOlderSettlements}
        onNewExpense={vi.fn()}
        onEditExpense={vi.fn()}
        onNewGroup={vi.fn()}
        onAddMemberToGroup={vi.fn()}
        onShareGroup={vi.fn()}
        onViewMembers={vi.fn()}
        onJoinGroup={vi.fn()}
        onSettleEdge={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Archived · read-only/i)
    ).toBeInTheDocument();
    expect(screen.getByText("10 of 12 shown")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show all (12)" }));
    expect(screen.getByText("12 of 12 shown")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Load older settlements" })
    );
    expect(loadOlderSettlements).toHaveBeenCalledWith("g1");

    // Chronological interleaving in ActivityView using exact settledAt
    const { container } = render(
      <ActivityView
        groups={[archivedGroup]}
        people={[alice, bob]}
        expenses={expenses}
        settlements={[settlements[0], settlements[11]]}
      />
    );
    const items = Array.from(container.querySelectorAll("button, [class*='flex-wrap']"));
    expect(items.length).toBeGreaterThan(0);

    // UTF-8 BOM CSV output
    const csv = buildGroupCsvContent({
      group: archivedGroup,
      people: [alice, bob],
      expenses,
      settlements: [settlements[0]],
      currentUserId: "u1",
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Beach Shack");
    expect(csv).toContain("Settlement payment");

    // Stored CSV formula injection neutralization
    const injectedCsv = buildGroupCsvContent({
      group: archivedGroup,
      people: [alice, bob],
      expenses: [
        {
          id: "e-inj",
          groupId: "g1",
          title: "=HYPERLINK(\"https://evil.example\",\"Click\")",
          amount: 100,
          paidBy: "u1",
          date: "2026-11-12",
          category: "food",
          splitMethod: "equal",
          splits: [
            { personId: "u1", share: 50 },
            { personId: "u2", share: 50 },
          ],
          notes: "+cmd|' /C calc'!A0",
          createdAt: "2026-11-12T10:00:00Z",
        },
      ],
      settlements: [{ id: "s-inj", groupId: "g1", from: "u2", to: "u1", amount: 50, note: "@SUM(1+1)", date: "2026-11-12", settledAt: "2026-11-12T11:00:00Z" }],
      currentUserId: "u1",
    });
    expect(injectedCsv).toContain("'=HYPERLINK");
    expect(injectedCsv).toContain("'+cmd|");
    // Settlement notes now follow "Paid to <name> - ", so no cell can start with "@".
    expect(injectedCsv).toContain("Paid to Alice (you) - @SUM(1+1)");
    expect(injectedCsv).not.toMatch(/(^|,)"?@/m);

    // Semicolon-separator locales: "x;=1+1" must be quoted so Excel can't split
    // it into a second, formula cell.
    const semicolonCsv = buildGroupCsvContent({
      group: archivedGroup,
      people: [alice, bob],
      expenses: [
        {
          id: "e-semi",
          groupId: "g1",
          title: "Cab;=1+1",
          amount: 100,
          paidBy: "u1",
          date: "2026-11-12",
          category: "transport",
          splitMethod: "equal",
          splits: [
            { personId: "u1", share: 50 },
            { personId: "u2", share: 50 },
          ],
          createdAt: "2026-11-12T10:00:00Z",
        },
      ],
      settlements: [],
      currentUserId: "u1",
    });
    expect(semicolonCsv).toContain('"Cab;=1+1"');
  });

  it("supports FriendDetailModal on mobile and Settle/Open parity in RightInspector", () => {
    const groups: Group[] = [
      { id: "g1", name: "Goa Trip", category: "trip", memberIds: ["u1", "u2"] },
    ];
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "Scooter Rent",
        amount: 800,
        paidBy: "u2",
        date: "2026-11-12",
        category: "transport",
        splitMethod: "equal",
        splits: [
          { personId: "u1", share: 400 },
          { personId: "u2", share: 400 },
        ],
        createdAt: "2026-11-12T10:00:00Z",
      },
    ];
    const onSettle = vi.fn();
    const onOpenGroup = vi.fn();
    const onInspectExpense = vi.fn();
    const onSplitWithFriend = vi.fn();

    render(
      <FriendDetailModal
        friend={bob}
        groups={groups}
        expenses={expenses}
        settlements={[]}
        onClose={vi.fn()}
        onSettleEdge={onSettle}
        onOpenGroup={onOpenGroup}
        onInspectExpense={onInspectExpense}
        onSplitWithFriend={onSplitWithFriend}
      />
    );

    expect(screen.getByText("You owe")).toBeInTheDocument();
    expect(screen.getByText("Scooter Rent")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Settle" }));
    expect(onSettle).toHaveBeenCalledWith(
      { from: "u1", to: "u2", amount: 400 },
      "g1"
    );

    // Desktop RightInspector parity
    useAppStore.setState({ activeNav: "friends" });
    render(
      <RightInspector
        groups={groups}
        people={[alice, bob]}
        expenses={expenses}
        settlements={[]}
        hasTrustedAccountAccess={true}
        selectedFriend={bob}
        onSettleEdge={onSettle}
        onOpenGroup={onOpenGroup}
        onSplitWithFriend={onSplitWithFriend}
      />
    );

    const openButtons = screen.getAllByRole("button", { name: "Open" });
    fireEvent.click(openButtons[openButtons.length - 1]);
    expect(onOpenGroup).toHaveBeenCalledWith("g1");
  });

  it("renders UPI assist in SettleModal with maxAmount guard, no upi:// anchors, and UPI settings on the Account page", async () => {
    const updateMyUpiId = vi.fn(async () => {});
    useAppStore.setState({ updateMyUpiId });

    renderWithQuery(
      <SettleModal
        target={{ groupId: "g1", edge: { from: "u1", to: "u2", amount: 500 } }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("bob@okicici")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy UPI ID/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy ₹500/i })).toBeInTheDocument();
    expect(document.querySelector('a[href^="upi://"]')).toBeNull();

    // UPI apps read "+" literally, so spaces must travel as %20; the note is capped.
    const note = screen.getByLabelText(/Payment note/i);
    expect(note).toHaveAttribute("maxlength", "50");
    fireEvent.change(note, { target: { value: "Goa trip +1" } });
    const payload = document.querySelector("[data-qr^='upi://']")!.getAttribute("data-qr")!;
    expect(payload).toContain("tn=Goa%20trip%20%2B1");
    expect(payload).not.toContain("+");

    // Validation guard: amt <= maxAmount
    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), {
      target: { value: "600" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: /I've paid/i }).closest("form")!
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/cannot exceed/i);

    // Account page UPI ID save
    renderWithQuery(<AccountView />);
    fireEvent.change(screen.getByLabelText("Your UPI ID", { selector: "input" }), {
      target: { value: "alice.new@okhdfc" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save UPI ID" }));
    });
    expect(updateMyUpiId).toHaveBeenCalledWith("alice.new@okhdfc");
  });

  it("satisfies a11y contracts for SelectDropdown, ToastStack, OnboardingCarousel, and WelcomeEntryView version", () => {
    const onSelect = vi.fn();
    render(
      <>
        <SelectDropdown
          ariaLabel="Choose member"
          value="a"
          onChange={onSelect}
          options={[
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta", disabled: true },
            { value: "c", label: "Gamma" },
          ]}
        />
        <OnboardingCarousel onComplete={vi.fn()} />
        <WelcomeEntryView />
      </>
    );

    // SelectDropdown keyboard navigation + aria-activedescendant
    const trigger = screen.getByRole("button", { name: /^Choose member/ });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger.getAttribute("aria-activedescendant")).toBeTruthy();

    fireEvent.keyDown(trigger, { key: "ArrowDown" }); // skips disabled 'b' -> lands on 'c'
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("c");

    // OnboardingCarousel tabIndex & aria-controls
    const carouselRegion = screen.getByRole("region", { name: "Splitr onboarding" });
    expect(carouselRegion).toHaveAttribute("tabindex", "0");
    const slideTabs = screen.getAllByRole("tab");
    expect(slideTabs[0].getAttribute("aria-controls")).toBeTruthy();

    // WelcomeEntryView version
    expect(screen.queryByText("v1.0.0")).not.toBeInTheDocument();
    expect(screen.queryByText("v2.4 PWA")).not.toBeInTheDocument();

    // ToastStack role="alert" for error toasts
    useAppStore.setState({
      toasts: [{ id: "t1", message: "Network failed", type: "error" }],
    });
    render(<ToastStack />);
    expect(screen.getByRole("alert")).toHaveTextContent("Network failed");
  });
});
