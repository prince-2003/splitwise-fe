import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import {
  readDraft,
  STORAGE_KEYS,
  writeDraft,
} from "@/lib/storageConstants";
import { useAppStore } from "@/store";
import {
  _resetSwUpdateStateForTests,
  hasPendingSwUpdate,
  isSwUpdateBannerSnoozed,
  isUpdateBlocked,
  registerPendingSwUpdate,
  SW_APPLYING_EVENT,
} from "@/lib/swUpdate";
import { CreateGroupModal } from "@/features/groups/CreateGroupModal";
import { ExpenseFormModal } from "@/features/expenses/ExpenseFormModal";
import { SettleModal } from "@/features/settlements/SettleModal";
import type { ExpenseDraft } from "@/features/expenses/useExpenseForm";

const mockData = vi.hoisted(() => ({
  groups: [
    {
      id: "g1",
      name: "Goa Trip",
      category: "trip",
      memberIds: ["u1", "u2"],
    },
  ],
  people: [
    { id: "u1", name: "Alice", email: "alice@example.com" },
    { id: "u2", name: "Bob", email: "bob@example.com" },
  ],
  expenses: [
    {
      id: "e1",
      groupId: "g1",
      title: "Beach Shack",
      amount: 500,
      paidBy: "u1",
      date: "2026-01-01",
      category: "food" as const,
      splitMethod: "exact" as const,
      splits: [
        { personId: "u1", share: 250 },
        { personId: "u2", share: 250 },
      ],
      createdAt: "2026-01-01T00:00:00Z",
    },
  ],
}));

vi.mock("@/lib/useSplitrData", () => ({
  useAccountKeyReady: () => true,
  useAccountDevicesQuery: () => ({ data: [], isLoading: false, isFetching: false, refetch: vi.fn() }),
  useIncomingApprovalsQuery: () => ({ data: [], refetch: vi.fn() }),
  useSplitrData: () => ({
    groups: mockData.groups,
    people: mockData.people,
    expenses: mockData.expenses,
    settlements: [],
    groupErrors: {},
    hasMoreExpensesByGroup: {},
    loadingOlderGroupId: null,
    loadOlderExpenses: vi.fn(),
    isLoading: false,
    isFetching: false,
    refreshAll: vi.fn(async () => {}),
  }),
  SplitrDataProvider: ({ children }: { children: unknown }) => children,
  useSharedSplitrData: () => ({
    groups: mockData.groups,
    people: mockData.people,
    expenses: mockData.expenses,
    settlements: [],
    groupErrors: {},
    hasMoreExpensesByGroup: {},
    loadingOlderGroupId: null,
    loadOlderExpenses: vi.fn(),
    isLoading: false,
    isFetching: false,
    refreshAll: vi.fn(async () => {}),
  }),
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("Zero-loss draft persistence & SW update enforcement", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    _resetSwUpdateStateForTests();
    vi.useFakeTimers();
    localStorage.setItem("splitr_onboarded", "1");
    useAppStore.setState({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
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
    vi.useRealTimers();
    _resetSwUpdateStateForTests();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("flushes ExpenseFormModal draft on SW_APPLYING_EVENT, preserves on unmount, and clears on explicit Cancel or Save", async () => {
    const onClose = vi.fn();
    const addExpense = vi.fn(async () => {});
    useAppStore.setState({ addExpense });

    const { unmount } = renderWithQuery(
      <ExpenseFormModal isOpen={true} onClose={onClose} />
    );

    const amountInput = screen.getByLabelText(/Amount \(INR\)/i);
    const descInput = screen.getByLabelText(/Description/i);
    fireEvent.change(amountInput, { target: { value: "420" } });
    fireEvent.change(descInput, { target: { value: "Late night cab" } });

    // Synchronous flush before debounce fires
    act(() => {
      window.dispatchEvent(new CustomEvent(SW_APPLYING_EVENT));
    });

    const flushed = readDraft<ExpenseDraft>(STORAGE_KEYS.DRAFT_EXPENSE, "u1");
    expect(flushed).not.toBeNull();
    expect(flushed?.amountStr).toBe("420");
    expect(flushed?.title).toBe("Late night cab");
    expect(flushed?.mode).toBe("new");

    // Unmount without calling onClose (simulates page reload) -> draft MUST remain
    unmount();
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u1")).not.toBeNull();

    // Remount -> hydrates from draft, then Cancel clears draft
    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={onClose} />);
    expect((screen.getByLabelText(/Amount \(INR\)/i) as HTMLInputElement).value).toBe("420");
    expect((screen.getByLabelText(/Description/i) as HTMLInputElement).value).toBe("Late night cab");

    // Cancel on a form with input asks before discarding — nothing is lost yet
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Discard this expense\? What you've entered will be lost/i)
    ).toBeInTheDocument();
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u1")).not.toBeNull();

    // "Keep editing" returns to the form with input intact
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/Description/i) as HTMLInputElement).value).toBe("Late night cab");

    // Explicit Discard closes and clears the draft
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u1")).toBeNull();
  });

  it("clears ExpenseFormModal draft on successful save", async () => {
    const onClose = vi.fn();
    const addExpense = vi.fn(async () => {});
    useAppStore.setState({ addExpense });

    renderWithQuery(<ExpenseFormModal isOpen={true} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), {
      target: { value: "100" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Coffee" },
    });

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u1")).not.toBeNull();

    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Add expense" }).closest("form")!);
    });

    expect(addExpense).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u1")).toBeNull();
  });

  it("persists SettleModal draft on pagehide, restores on reopen, and clears on save", async () => {
    const onClose = vi.fn();
    const recordSettlement = vi.fn(async () => {});
    useAppStore.setState({ recordSettlement });
    const target = {
      groupId: "g1",
      edge: { from: "u1", to: "u2", amount: 250 },
    };

    const { unmount } = renderWithQuery(
      <SettleModal target={target} onClose={onClose} />
    );

    fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), {
      target: { value: "125" },
    });
    fireEvent.change(screen.getByLabelText(/Payment note/i), {
      target: { value: "UPI partial" },
    });

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    unmount();
    expect(readDraft(STORAGE_KEYS.DRAFT_SETTLE, "u1")).not.toBeNull();

    renderWithQuery(<SettleModal target={target} onClose={onClose} />);
    expect((screen.getByLabelText(/Amount \(INR\)/i) as HTMLInputElement).value).toBe("125");
    expect((screen.getByLabelText(/Payment note/i) as HTMLInputElement).value).toBe("UPI partial");

    await act(async () => {
      fireEvent.submit(
        screen.getByRole("button", { name: /I've paid/i }).closest("form")!
      );
    });

    expect(recordSettlement).toHaveBeenCalledTimes(1);
    expect(readDraft(STORAGE_KEYS.DRAFT_SETTLE, "u1")).toBeNull();
  });

  it("persists CreateGroupModal draft, preserves across unmount, and clears on Cancel", () => {
    const onClose = vi.fn();
    const { unmount } = renderWithQuery(
      <CreateGroupModal isOpen={true} onClose={onClose} />
    );

    fireEvent.change(screen.getByLabelText(/Group Name/i), {
      target: { value: "Coorg Weekend" },
    });

    act(() => {
      vi.advanceTimersByTime(200);
    });
    unmount();
    expect(readDraft(STORAGE_KEYS.DRAFT_GROUP, "u1")).not.toBeNull();

    renderWithQuery(<CreateGroupModal isOpen={true} onClose={onClose} />);
    expect((screen.getByLabelText(/Group Name/i) as HTMLInputElement).value).toBe(
      "Coorg Weekend"
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readDraft(STORAGE_KEYS.DRAFT_GROUP, "u1")).toBeNull();
  });

  it("restores an active edit expense draft in App on mount, gates SW updates while open, and auto-applies when closed", async () => {
    vi.useRealTimers();

    writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, {
      userId: "u1",
      mode: "edit",
      editingExpenseId: "e1",
      groupId: "g1",
      title: "Beach Shack Dinner",
      amountStr: "650",
      paidBy: "u1",
      splitMethod: "equal",
      included: { u1: true, u2: true },
      exactValues: {},
      pctValues: { u1: "50.00", u2: "50.00" },
      shareValues: { u1: "1", u2: "1" },
      updatedAt: Date.now(),
    } satisfies ExpenseDraft);

    const trigger = vi.fn(async () => {});

    renderWithQuery(<App />);

    // The form sheet is lazy-loaded; allow for a slow module load
    const descInput = (await screen.findByLabelText(
      /Description/i,
      {},
      { timeout: 15_000 }
    )) as HTMLInputElement;

    expect(
      useAppStore
        .getState()
        .toasts.some((t) => t.message === "App updated. Unsaved draft restored")
    ).toBe(true);
    expect(isUpdateBlocked()).toBe(true);
    expect(descInput.value).toBe("Beach Shack Dinner");

    vi.useFakeTimers();

    // Register SW update while modal is open -> blocked; banner stays hidden so
    // it never covers the sheet's actions
    act(() => {
      registerPendingSwUpdate(trigger);
    });
    expect(trigger).not.toHaveBeenCalled();
    expect(screen.queryByText("Update ready")).not.toBeInTheDocument();

    // Close the modal (restored draft differs from the saved expense -> confirm)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(isUpdateBlocked()).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(isUpdateBlocked()).toBe(false);

    // No surprise reload in the user's face: the banner offers it instead
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(trigger).not.toHaveBeenCalled();
    expect(screen.getByText("Update ready")).toBeInTheDocument();

    // "Later" is honoured for the session (no reload after 2 minutes)
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(hasPendingSwUpdate()).toBe(true);
    expect(isSwUpdateBannerSnoozed()).toBe(true);
    expect(screen.queryByText("Update ready")).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(trigger).not.toHaveBeenCalled();
    expect(screen.queryByText("Update ready")).not.toBeInTheDocument();

    // Leaving the app installs it in the background
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    visibility.mockRestore();
    expect(trigger).toHaveBeenCalledWith(true);
  }, 20_000);
});
