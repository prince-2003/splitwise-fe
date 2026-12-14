import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, sanitizeApiMessage } from "@/core/apiClient";
import { EXPIRED_INVITE_MESSAGE, formatLinkExpiry } from "@/core/inviteExpiry";
import { queryClient } from "@/core/queryClient";
import { useAppStore } from "@/core/store";
import type { Expense, Group, Person, Settlement } from "@/core/types";
import { GroupShareMembersModal } from "@/features/modals/GroupShareMembersModal";
import { InviteLandingView } from "@/features/onboarding/InviteLandingView";

const mockHookState = vi.hoisted(() => ({
  groups: [] as Group[],
  people: [] as Person[],
  expenses: [] as Expense[],
  settlements: [] as Settlement[],
}));

const clipboard = vi.hoisted(() => ({ copyToClipboard: vi.fn<(text: string) => Promise<boolean>>(async () => true) }));
vi.mock("@/core/clipboard", () => clipboard);

vi.mock("@/hooks/useSplitrData", () => ({
  useSplitrData: () => ({
    groups: mockHookState.groups,
    people: mockHookState.people,
    expenses: mockHookState.expenses,
    settlements: mockHookState.settlements,
    groupErrors: {},
    isLoading: false,
    isFetching: false,
    error: null,
    refreshAll: vi.fn(async () => {}),
  }),
}));

const alice: Person = { id: "u1", name: "Alice", email: "alice@example.com" };
const bob: Person = { id: "u2", name: "Bob", email: "bob@example.com" };
const group: Group = {
  id: "g1",
  name: "Trip",
  category: "trip",
  memberIds: ["u1", "u2"],
  owner: "u1",
};
const DAY = 24 * 60 * 60 * 1000;

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("invite link expiry", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    queryClient.clear();
    clipboard.copyToClipboard.mockClear();
    mockHookState.people = [alice, bob];
    mockHookState.groups = [group];
    mockHookState.expenses = [];
    mockHookState.settlements = [];
    useAppStore.setState({
      currentUser: alice,
      accountKeyTrusted: true,
      tokens: {
        g1: { keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
      activeNav: "dashboard",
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

  it("formats the remaining lifetime of a link", () => {
    const now = Date.parse("2026-12-01T00:00:00.000Z");
    expect(formatLinkExpiry(null)).toBeNull();
    expect(formatLinkExpiry("garbage")).toBeNull();
    expect(formatLinkExpiry(new Date(now + 14 * DAY).toISOString(), now)).toBe(
      "Link expires in 14 days"
    );
    expect(formatLinkExpiry(new Date(now + DAY + 1000).toISOString(), now)).toBe(
      "Link expires in 2 days"
    );
    expect(formatLinkExpiry(new Date(now + 3600_000).toISOString(), now)).toBe(
      "Link expires today"
    );
    expect(formatLinkExpiry(new Date(now - 1).toISOString(), now)).toBe("Link has expired");
  });

  it("shows 'Link expires in N days' under the group invite link", async () => {
    vi.spyOn(api, "getInviteSecret").mockResolvedValue({
      groupSecret: "sec-1",
      expiresAt: new Date(Date.now() + 29.5 * DAY).toISOString(),
    });
    renderWithQuery(
      <GroupShareMembersModal groupId="g1" initialTab="share" onClose={vi.fn()} />
    );
    expect(await screen.findByText("Link expires in 30 days")).toBeInTheDocument();
  });

  it("'Send new invite link' calls the API and copies the personal claim link", async () => {
    vi.spyOn(api, "getInviteSecret").mockResolvedValue({
      groupSecret: "sec-1",
      expiresAt: new Date(Date.now() + 29 * DAY).toISOString(),
    });
    const inviteSpy = vi.spyOn(api, "inviteMember").mockResolvedValue({
      claimToken: "claim-tok",
      expiresAt: new Date(Date.now() + 14 * DAY).toISOString(),
    });
    renderWithQuery(
      <GroupShareMembersModal groupId="g1" initialTab="members" onClose={vi.fn()} />
    );

    expect(
      screen.queryByRole("button", { name: /Send new invite link to Alice/i })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Send new invite link to Bob/i }));

    await waitFor(() => expect(inviteSpy).toHaveBeenCalled());
    expect(inviteSpy.mock.calls[0].slice(0, 3)).toEqual(["g1", "u2", "u1"]);
    await waitFor(() => expect(clipboard.copyToClipboard).toHaveBeenCalled());
    const url = String(clipboard.copyToClipboard.mock.calls[0][0]);
    expect(url).toContain("?group=g1&secret=sec-1&claim=claim-tok");
    await waitFor(() =>
      expect(
        useAppStore.getState().toasts.some((t) => /New invite link for Bob copied/.test(t.message))
      ).toBe(true)
    );
  });

  it("hides 'Send new invite link' for claimed members and keeps it for unclaimed or unknown", async () => {
    mockHookState.people = [alice, { ...bob, claimed: true }];
    const { unmount } = renderWithQuery(
      <GroupShareMembersModal groupId="g1" initialTab="members" onClose={vi.fn()} />
    );
    expect(
      screen.queryByRole("button", { name: /Send new invite link to Bob/i })
    ).not.toBeInTheDocument();
    unmount();

    mockHookState.people = [alice, { ...bob, claimed: false }];
    const second = renderWithQuery(
      <GroupShareMembersModal groupId="g1" initialTab="members" onClose={vi.fn()} />
    );
    expect(
      screen.getByRole("button", { name: /Send new invite link to Bob/i })
    ).toBeInTheDocument();
    second.unmount();
  });

  it("an already-claimed member (409) surfaces a clear toast", async () => {
    vi.spyOn(api, "inviteMember").mockRejectedValue(
      new ApiError(409, "This member has already claimed their seat.")
    );
    renderWithQuery(
      <GroupShareMembersModal groupId="g1" initialTab="members" onClose={vi.fn()} />
    );
    fireEvent.click(screen.getByRole("button", { name: /Send new invite link to Bob/i }));
    await waitFor(() =>
      expect(
        useAppStore.getState().toasts.some((t) => /already joined/.test(t.message))
      ).toBe(true)
    );
    expect(clipboard.copyToClipboard).not.toHaveBeenCalled();
  });

  it("maps the server's expired-link 403 to a clear message", () => {
    expect(
      sanitizeApiMessage(
        403,
        "This invite link has expired. Ask a group member to send you a new one."
      )
    ).toBe(EXPIRED_INVITE_MESSAGE);
    expect(
      sanitizeApiMessage(403, "This invite link has expired. Ask a group member for a new link.")
    ).toBe("This invite link has expired. Ask a member for a new one.");
  });

  it("invite landing offers sign up / sign in and never a guest join form", () => {
    useAppStore.setState({ currentUser: null });
    const onChoose = vi.fn();
    const { container } = render(
      <InviteLandingView groupId="g1" groupName="Trip" onChooseSignIn={onChoose} />
    );
    expect(container.querySelector("form")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(onChoose).toHaveBeenLastCalledWith("new");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onChoose).toHaveBeenLastCalledWith("existing");
  });

  it("shows the inviter only when a real name is present", () => {
    useAppStore.setState({ currentUser: null });
    const { rerender } = render(
      <InviteLandingView groupId="g1" groupName="Trip" inviterName="Asha" />
    );
    expect(screen.getByText("Asha invited you")).toBeInTheDocument();
    rerender(
      <InviteLandingView
        groupId="g1"
        groupName="Trip"
        inviterName="64b7f0c2a1d3e4f5a6b7c8d9"
      />
    );
    expect(screen.queryByText(/invited you/)).toBeNull();
    rerender(<InviteLandingView groupId="g1" groupName="Trip" />);
    expect(screen.queryByText(/invited you/)).toBeNull();
  });

});
