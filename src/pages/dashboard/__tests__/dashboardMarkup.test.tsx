import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { useAppStore } from "@/store";
import { DashboardView } from "@/pages/dashboard/DashboardView";
import { queryClient as client } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { Expense, Group, Person } from "@/domain/types";

// The screen's exact markup in each state, so a refactor cannot change it unnoticed.
vi.mock("@/lib/useSplitrData", () => ({ useAccountKeyReady: () => true }));
// The illustration loads lazily, so it may or may not have arrived yet.
vi.mock("@/components/EmptyArt", () => ({ EmptyArt: ({ kind }: { kind: string }) => <i data-art={kind} /> }));

const people: Person[] = ["Asha", "Bala"].map((name, i) => ({ id: `u${i + 1}`, name, email: `${name}@example.com` }));
const groups: Group[] = [
  { id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2"] },
  { id: "g2", name: "Flat", category: "rent", memberIds: ["u1", "u2"], archivedAt: "2026-01-01" },
  { id: "g3", name: "Invite", category: "food", memberIds: ["u1", "u2"], emailVerificationRequired: true },
];
const expense = (id: string, extra: Partial<Expense> = {}): Expense => ({
  id, groupId: "g1", title: id, amount: 90, paidBy: "u2", date: "2026-03-04", category: "food", splitMethod: "exact",
  createdAt: "2026-03-04T10:00:00Z", splits: [{ personId: "u1", share: 45 }, { personId: "u2", share: 45 }], ...extra,
});
const expenses = [
  expense("Dinner"),
  expense("Waiting", { status: "pending" }),
  expense("offline_x"),
  expense("Mine", { splits: [{ personId: "u2", share: 90 }] }),
];
const token = { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" };

function show(props: Partial<ComponentProps<typeof DashboardView>> = {}, trusted = true) {
  client.clear();
  client.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } });
  client.setQueryData(queryKeys.accountPasskeys("u1"), { count: 0, passkeys: [] });
  client.setQueryData(queryKeys.accountRecoveryCodes("u1"), { remainingCount: 0 });
  client.setQueryData(queryKeys.accountRecoveryEmail("u1"), { maskedEmail: null });
  return render(
    <QueryClientProvider client={client}>
      <DashboardView
        groups={groups} people={people} expenses={expenses} settlements={[]}
        hasTrustedAccountAccess={trusted} onNewGroup={() => {}} onInspectExpense={() => {}}
        {...props}
      />
    </QueryClientProvider>
  );
}

describe("dashboard markup", () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    // Dates print differently once the year changes.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T12:00:00"));
    localStorage.clear();
    useAppStore.setState({
      ...useAppStore.getInitialState(),
      currentUser: { id: "u1", name: "Asha", email: "asha@example.com" },
      accountKeyTrusted: true,
      tokens: { g1: token, g2: token },
      pendingQueue: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
    });
  });

  it("groups, archived, nudge and recent expenses", async () => {
    const { container } = show();
    await act(async () => {});
    expect(container.innerHTML).toMatchSnapshot();
    fireEvent.click(screen.getByRole("button", { name: /Archived \(1\)/ }));
    expect(container.innerHTML).toMatchSnapshot();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(container.innerHTML).toMatchSnapshot();
  });

  it.each<[string, Partial<ComponentProps<typeof DashboardView>>]>([
    ["no groups", { groups: [], expenses: [] }],
    ["failed to load", { groups: [], expenses: [], error: "boom", onRetry: () => {} }],
    ["loading", { groups: [], expenses: [], isLoading: true }],
  ])("%s", async (_name, props) => {
    const { container } = show(props);
    await act(async () => {});
    expect(container.innerHTML).toMatchSnapshot();
  });

  it("unconfirmed device, with a bad link", async () => {
    useAppStore.setState({
      tokens: {},
      accountKeyTrusted: false,
      unlockWithLinkUrl: async () => {
        throw new Error("bad link");
      },
    });
    const { container } = show({}, false);
    await act(async () => {});
    expect(container.innerHTML).toMatchSnapshot();
    fireEvent.change(screen.getByLabelText(/Paste your Splitr/), { target: { value: "x" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    });
    expect(container.innerHTML).toMatchSnapshot();
  });
});
