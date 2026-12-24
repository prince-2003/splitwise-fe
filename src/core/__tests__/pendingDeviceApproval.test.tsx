import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectDeviceAuthWs } from "@/lib/deviceAuthWs";
import { useAppStore } from "@/store";
import { useSyncLifecycle } from "@/app/lifecycle/useSyncLifecycle";

vi.mock("@/lib/deviceAuthWs", () => ({ connectDeviceAuthWs: vi.fn(() => () => {}) }));

describe("a new device waiting for approval", () => {
  afterEach(() => vi.restoreAllMocks());

  it("watches and polls its request although it has no user id yet", () => {
    const pollOutgoingApproval = vi.fn(async () => {});
    useAppStore.setState({
      currentUser: { id: "", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: false,
      tokens: {},
      isOnline: true,
      pendingApprovalRequest: { requestId: "req1", code: "123456", pollToken: "poll-1" },
      approvalStatus: "waiting",
      pollOutgoingApproval,
    });

    const { unmount } = renderHook(() =>
      useSyncLifecycle({
        groups: [],
        refreshAll: async () => {},
        canAddExpense: false,
        onOpenJoinModal: () => {},
        onCloseAllOverlays: () => {},
        onQuickAddExpense: () => {},
      })
    );

    expect(connectDeviceAuthWs).toHaveBeenCalledWith(
      expect.objectContaining({ watchRequestId: "req1", watchPollToken: "poll-1" })
    );
    expect(pollOutgoingApproval).toHaveBeenCalled();
    unmount();
  });
});
