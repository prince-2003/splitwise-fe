import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, type RawGroupDetail, type RawUserGroup } from "@/lib/api";
import { exportAccountPublicKeyJwk } from "@/lib/deviceAuth";
import { isDirectLedger } from "@/domain/directLedger";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";
import { DashboardView } from "@/pages/dashboard/DashboardView";
import { RightInspector } from "@/app/shell/RightInspector";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { GroupShareMembersModal } from "@/features/groups/GroupShareMembersModal";
import { Sidebar } from "@/app/shell/Sidebar";

const mockHookState = vi.hoisted(() => ({
  groups: [] as Group[],
  people: [] as Person[],
  expenses: [] as Expense[],
  settlements: [] as Settlement[],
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

const alice: Person = { id: "u1", name: "Alice", email: "alice@example.com" };
const bob: Person = { id: "u2", name: "Bob", email: "bob@example.com" };
const CONFIRM_TEXT =
  "Adding someone turns your 1:1 with Bob into a group. History and balances are kept.";

const directGroup: Group = {
  id: "gd",
  name: "Alice & Bob",
  category: "default",
  memberIds: ["u1", "u2"],
  owner: "u1",
  isDirect: true,
};

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("1:1 ledger -> group conversion UI", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    queryClient.clear();
    mockHookState.people = [alice, bob];
    mockHookState.groups = [directGroup];
    mockHookState.expenses = [];
    mockHookState.settlements = [];
    useAppStore.setState({
      currentUser: alice,
      accountKeyTrusted: true,
      tokens: {
        gd: { keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
      activeNav: "friends",
      activeGroupId: null,
      pendingQueue: [],
      conflicts: [],
      toasts: [],
      isOnline: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("isDirectLedger trusts the server flag and falls back for legacy payloads", () => {
    expect(isDirectLedger(directGroup)).toBe(true);
    expect(isDirectLedger({ ...directGroup, isDirect: false })).toBe(false);
    expect(isDirectLedger({ category: "default", memberIds: ["a", "b"] })).toBe(true);
    expect(isDirectLedger({ category: "trip", memberIds: ["a", "b"] })).toBe(false);
  });

  it("members sheet of a 1:1 asks for confirmation before adding people and hides Remove", () => {
    const onAddMember = vi.fn();
    const onClose = vi.fn();
    renderWithQuery(
      <GroupShareMembersModal
        groupId="gd"
        initialTab="members"
        onClose={onClose}
        onAddMember={onAddMember}
      />
    );
    expect(screen.queryByRole("button", { name: /^Remove$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add people" }));
    expect(screen.getByText(CONFIRM_TEXT)).toBeInTheDocument();
    expect(onAddMember).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(CONFIRM_TEXT)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add people" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onClose).toHaveBeenCalled();
    expect(onAddMember).toHaveBeenCalledWith("gd");
  });

  it("normal groups keep the direct Add member action without confirmation", () => {
    mockHookState.groups = [{ ...directGroup, isDirect: false, name: "Alice, Bob & Carol" }];
    const onAddMember = vi.fn();
    renderWithQuery(
      <GroupShareMembersModal groupId="gd" initialTab="members" onClose={vi.fn()} onAddMember={onAddMember} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Add member" }));
    expect(onAddMember).toHaveBeenCalledWith("gd");
  });

  it("friend detail sheet offers Add people with the conversion confirmation", () => {
    const onAddPeople = vi.fn();
    const onClose = vi.fn();
    render(
      <FriendDetailModal
        friend={bob}
        groups={[directGroup]}
        expenses={[]}
        settlements={[]}
        onClose={onClose}
        onSettleEdge={vi.fn()}
        onOpenGroup={vi.fn()}
        onInspectExpense={vi.fn()}
        onSplitWithFriend={vi.fn()}
        onAddPeople={onAddPeople}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Add people/ }));
    expect(screen.getByText(CONFIRM_TEXT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onClose).toHaveBeenCalled();
    expect(onAddPeople).toHaveBeenCalledWith(bob);
  });

  it("desktop friend panel offers Add people with the conversion confirmation", () => {
    useAppStore.setState({ activeNav: "friends" });
    const onAddPeopleWithFriend = vi.fn();
    render(
      <RightInspector
        groups={[directGroup]}
        people={[alice, bob]}
        expenses={[]}
        settlements={[]}
        selectedFriend={bob}
        hasTrustedAccountAccess
        onSettleEdge={vi.fn()}
        onSplitWithFriend={vi.fn()}
        onAddPeopleWithFriend={onAddPeopleWithFriend}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));
    expect(screen.getByText(CONFIRM_TEXT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onAddPeopleWithFriend).toHaveBeenCalledWith(bob);
  });

  it("Sidebar and Dashboard move the ledger from 1:1 to group when isDirect flips", () => {
    const renderLists = (groups: Group[]) => (
      <>
        <Sidebar
          groups={groups}
          expenses={[]}
          settlements={[]}
          hasTrustedAccountAccess={true}
          onNewExpense={vi.fn()}
          onNewGroup={vi.fn()}
          onOpenIdentity={vi.fn()}
        />
        <DashboardView groups={groups} people={[alice, bob]} expenses={[]} settlements={[]} onNewGroup={vi.fn()} />
      </>
    );
    const { rerender } = render(renderLists([directGroup]));
    expect(screen.getByTitle("1:1 ledger")).toBeInTheDocument();
    expect(screen.getByText(/1:1 ledger ·/)).toBeInTheDocument();

    const converted: Group = {
      ...directGroup,
      name: "Alice, Bob & Carol",
      memberIds: ["u1", "u2", "u3"],
      isDirect: false,
    };
    rerender(renderLists([converted]));
    expect(screen.queryByTitle("1:1 ledger")).not.toBeInTheDocument();
    expect(screen.queryByText(/1:1 ledger ·/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Alice, Bob & Carol" })).toBeInTheDocument();
    expect(screen.getByText(/3 members/)).toBeInTheDocument();
  });
});

describe("store: direct ledger conversion", () => {
  const rawDirect: RawUserGroup = {
    _id: "gd",
    name: "Alice & Bob",
    category: "default",
    owner: "u1",
    members: [
      { _id: "u1", name: "Alice" },
      { _id: "u2", name: "Bob" },
    ],
    isDirect: true,
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    queryClient.clear();
    useAppStore.setState({
      currentUser: alice,
      accountKeyTrusted: true,
      tokens: {
        gd: { keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
      activeNav: "friends",
      activeGroupId: null,
      pendingQueue: [],
      conflicts: [],
      toasts: [],
      isOnline: true,
    });
    vi.restoreAllMocks();
  });

  it("addMemberToGroup on a 1:1 flips isDirect in caches and navigates to the converted group", async () => {
    queryClient.setQueryData<RawUserGroup[]>(queryKeys.userGroups("u1"), [rawDirect]);
    queryClient.setQueryData<RawGroupDetail>(queryKeys.groupDetail("gd"), rawDirect);
    vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
    const addSpy = vi.spyOn(api, "addMemberToGroup").mockResolvedValue({
      group: {
        _id: "gd",
        name: "Alice, Bob & Carol",
        category: "default",
        owner: "u1",
        members: [
          { _id: "u1", name: "Alice" },
          { _id: "u2", name: "Bob" },
          { _id: "u3", name: "Carol" },
        ],
        isDirect: false,
      },
      claimToken: null,
    });

    await act(async () => {
      await useAppStore.getState().addMemberToGroup("gd", "Carol", "carol@example.com");
    });

    expect(addSpy).toHaveBeenCalledTimes(1);
    const list = queryClient.getQueryData<RawUserGroup[]>(queryKeys.userGroups("u1"));
    expect(list?.[0]).toMatchObject({ isDirect: false, name: "Alice, Bob & Carol" });
    const detail = queryClient.getQueryData<RawGroupDetail>(queryKeys.groupDetail("gd"));
    expect(detail?.isDirect).toBe(false);
    const st = useAppStore.getState();
    expect(st.activeNav).toBe("group");
    expect(st.activeGroupId).toBe("gd");
    expect(st.toasts.some((t) => /1:1 is now a group/.test(t.message))).toBe(true);
  });

  it("ensureDirectGroup never reuses a converted (isDirect: false) 2-member group locally", async () => {
    await exportAccountPublicKeyJwk();
    queryClient.setQueryData<RawUserGroup[]>(queryKeys.userGroups("u1"), [
      { ...rawDirect, name: "Old crew", isDirect: false },
    ]);
    const ensureSpy = vi.spyOn(api, "ensureDirectGroup").mockResolvedValue({
      group: { ...rawDirect, _id: "gd2", isDirect: true },
      groupSecret: "sec",
      claimToken: null,
      created: true,
    });
    const id = await useAppStore.getState().ensureDirectGroup("u2", bob);
    expect(ensureSpy).toHaveBeenCalledTimes(1);
    expect(id).toBe("gd2");
  });
});
