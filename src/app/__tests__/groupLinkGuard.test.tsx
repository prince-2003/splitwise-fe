import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import { useSyncLifecycle } from "@/app/lifecycle/useSyncLifecycle";
import { ExternalInviteGuardModal } from "@/features/account/IdentityModals";

vi.mock("@/lib/deviceAuthWs", () => ({ connectDeviceAuthWs: vi.fn(() => () => {}) }));

const original = useAppStore.getState();
const openInviteGroup = vi.fn(async () => true);
beforeEach(() => {
  openInviteGroup.mockClear();
  useAppStore.setState({ currentUser: null, tokens: {}, openInviteGroup } as never);
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  useAppStore.setState(original, true);
});

function openUrl(query: string) {
  window.history.replaceState(null, "", `/${query}`);
  const onConfirmExternalInvite = vi.fn();
  renderHook(() =>
    useSyncLifecycle({
      groups: [],
      refreshAll: async () => {},
      canAddExpense: false,
      onOpenJoinModal: () => {},
      onConfirmExternalInvite,
      onCloseAllOverlays: () => {},
      onQuickAddExpense: () => {},
    })
  );
  return onConfirmExternalInvite;
}

it("asks before a personal group link signs in a signed-out browser", () => {
  const ask = openUrl("?group=g1&secret=s&link=tok");
  expect(ask).toHaveBeenCalledWith(
    expect.objectContaining({ groupId: "g1", groupSecret: "s", linkToken: "tok" })
  );
  expect(openInviteGroup).not.toHaveBeenCalled();
  expect(window.location.search).toBe("?group=g1");
});

it("still opens an ordinary group invite without asking", () => {
  const ask = openUrl("?group=g1&secret=s");
  expect(ask).not.toHaveBeenCalled();
  expect(openInviteGroup).toHaveBeenCalled();
});

it("lets someone continue with a link the group owner made for them", async () => {
  const onClose = vi.fn();
  render(
    <ExternalInviteGuardModal
      pendingInvite={{ groupId: "g1", groupSecret: "s", linkToken: "tok" }}
      onClose={onClose}
    />
  );
  expect(screen.getByText(/asked the group owner for it/)).toBeTruthy();
  expect(openInviteGroup).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "This link is mine, sign in" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(openInviteGroup).toHaveBeenCalledWith("g1", "s", undefined, "tok");
});
