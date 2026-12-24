import { SECURITY_ALERT_EVENTS } from "@/contract";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { clearAllDeviceKeys } from "@/lib/deviceAuth";
import { connectDeviceAuthWs } from "@/lib/deviceAuthWs";
import { queryClient } from "@/lib/queryClient";
import {
  securityAlertMessage,
  useSecurityAlertsStore,
} from "@/lib/securityAlerts";
import { useAppStore } from "@/store";
import { LEGAL_VERSION } from "@/domain/legalVersion";
import { SecurityAlertBanner } from "@/features/devices/SecurityAlertBanner";

function resetStore(overrides: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  useAppStore.setState({
    currentUser: null,
    accountKeyTrusted: false,
    accountKeyOwnerEmail: null,
    tokens: {},
    pendingQueue: [],
    conflicts: [],
    activeNav: "dashboard",
    activeGroupId: null,
    isOnline: true,
    toasts: [],
    pendingApprovalRequest: null,
    approvalStatus: null,
    accountPairingCache: null,
    ...overrides,
  });
}

describe("sign-in without server-revealed personId", () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    queryClient.clear();
    await clearAllDeviceKeys();
    vi.restoreAllMocks();
    resetStore();
    useSecurityAlertsStore.setState({ alerts: [] });
  });

  it("existing account (keyRegistered:false, no _id) still reaches device approval, then learns personId on approval", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({ keyRegistered: false });
    const approvalSpy = vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req1",
      code: "123456",
      pollToken: "poll-1",
    });

    await useAppStore.getState().loginUser("Alice", "  Alice@Example.com ");

    expect(approvalSpy).toHaveBeenCalledWith(
      "alice@example.com",
      expect.anything(),
      expect.any(String)
    );
    let st = useAppStore.getState();
    expect(st.currentUser).toEqual({ id: "", name: "Alice", email: "alice@example.com" });
    expect(st.accountKeyTrusted).toBe(false);
    expect(st.approvalStatus).toBe("waiting");
    expect(st.pendingApprovalRequest).toEqual({
      requestId: "req1",
      code: "123456",
      pollToken: "poll-1",
    });

    // Approval (HTTP poll) carries the personId -> store adopts it
    vi.spyOn(api, "getDeviceApprovalStatus").mockResolvedValue({
      status: "approved",
      groups: [],
      personId: "real-person-id",
    });
    await useAppStore.getState().pollOutgoingApproval();
    st = useAppStore.getState();
    expect(st.currentUser?.id).toBe("real-person-id");
    expect(st.accountKeyTrusted).toBe(true);
    expect(st.pendingApprovalRequest).toBeNull();
  });

  it("re-sign-in with the same email keeps the locally known id; a different email never inherits it", async () => {
    resetStore({
      currentUser: { id: "u-alice", name: "Alice", email: "alice@example.com" },
      accountKeyOwnerEmail: "alice@example.com",
    });
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({ keyRegistered: false });
    vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req2",
      code: "654321",
      pollToken: "poll-2",
    });

    await useAppStore.getState().loginUser("Alice", "alice@example.com");
    expect(useAppStore.getState().currentUser?.id).toBe("u-alice");
  });

  it("sends the accepted Terms version with POST /users", async () => {
    const spy = vi
      .spyOn(api, "createOrFindUser")
      .mockResolvedValue({ keyRegistered: false });
    vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "r",
      code: "123456",
      pollToken: "p",
    });

    await useAppStore.getState().loginUser("Alice", "alice@example.com");
    expect(spy).toHaveBeenCalledWith(
      "Alice",
      "alice@example.com",
      expect.anything(),
      expect.any(String),
      LEGAL_VERSION,
      undefined // no email proof on the legacy (pre-email-code) path
    );
  });

  it("new account (keyRegistered:true) keeps using the returned _id without approval", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      _id: "new-id",
      name: "Neo",
      email: "neo@example.com",
      keyRegistered: true,
    });
    vi.spyOn(api, "getUserGroups").mockResolvedValue([] as never);
    const approvalSpy = vi.spyOn(api, "requestDeviceApproval");

    await useAppStore.getState().loginUser("Neo", "neo@example.com");
    expect(useAppStore.getState().currentUser?.id).toBe("new-id");
    expect(useAppStore.getState().accountKeyTrusted).toBe(true);
    expect(approvalSpy).not.toHaveBeenCalled();
  });

  it("addFriend resolves the friend id via the authenticated contacts endpoint, not POST /users", async () => {
    resetStore({
      currentUser: { id: "me", name: "Me", email: "me@example.com" },
      accountKeyTrusted: true,
    });
    const legacy = vi.spyOn(api, "createOrFindUser");
    const resolve = vi
      .spyOn(api, "resolveContact")
      .mockResolvedValue({ _id: "me", name: "Me", email: "me@example.com" });

    await expect(useAppStore.getState().addFriend("Me", "me@example.com")).rejects.toThrow(
      /yourself/
    );
    expect(resolve).toHaveBeenCalledWith("Me", "me@example.com", "me", expect.any(String));
    expect(legacy).not.toHaveBeenCalled();
  });
});

describe("group:member_recovery_issued security alert", () => {
  class FakeWebSocket {
    static OPEN = 1;
    static instances: FakeWebSocket[] = [];
    readyState = 0;
    onopen: (() => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    url: string;
    constructor(url: string) {
      this.url = url;
      FakeWebSocket.instances.push(this);
    }
    send() {}
    close() {}
  }

  beforeEach(() => {
    localStorage.clear();
    FakeWebSocket.instances = [];
    useSecurityAlertsStore.setState({ alerts: [] });
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
    });
    vi.stubGlobal("WebSocket", FakeWebSocket as unknown as typeof WebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("records a persistent alert from the WS event and shows the warning banner with a devices link", () => {
    const onMemberRecoveryIssued = vi.fn();
    const disconnect = connectDeviceAuthWs({
      personId: "u1",
      onPendingApprovals: () => {},
      onResolved: () => {},
      onMemberRecoveryIssued,
    });
    const sock = FakeWebSocket.instances[0];
    expect(sock).toBeDefined();

    act(() => {
      sock.onmessage?.({
        data: JSON.stringify({
          type: "group:member_recovery_issued",
          groupId: "g1",
          groupName: "Goa Trip",
          issuedByName: "Olivia",
        }),
      });
    });
    disconnect();

    expect(onMemberRecoveryIssued).toHaveBeenCalledWith({
      groupId: "g1",
      groupName: "Goa Trip",
      issuedByName: "Olivia",
    });
    const alerts = useSecurityAlertsStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(securityAlertMessage(alerts[0])).toBe(
      "Olivia created a recovery link for your account in Goa Trip. If this wasn't requested by you, review your devices."
    );

    render(<SecurityAlertBanner />);
    expect(screen.getByRole("alert").textContent).toContain(
      "Olivia created a recovery link for your account in Goa Trip"
    );

    fireEvent.click(screen.getByRole("button", { name: /review devices/i }));
    expect(useAppStore.getState().activeNav).toBe("devices");
    // Persistent: navigating does not dismiss it
    expect(useSecurityAlertsStore.getState().alerts).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    expect(useSecurityAlertsStore.getState().alerts).toHaveLength(0);
  });

  it("warns the other devices about a sign-in with the recovery email", () => {
    const disconnect = connectDeviceAuthWs({
      personId: "u1",
      onPendingApprovals: () => {},
      onResolved: () => {},
    });
    act(() => {
      FakeWebSocket.instances[0].onmessage?.({
        data: JSON.stringify({ type: "account:recovery_sign_in", deviceLabel: "Chrome on Android" }),
      });
    });
    disconnect();
    render(<SecurityAlertBanner />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Chrome on Android signed in with your recovery email. If this wasn't you, review your devices."
    );
  });

  it("warns about every other new way into the account, and ignores ones it does not know", () => {
    const disconnect = connectDeviceAuthWs({
      personId: "u1",
      onPendingApprovals: () => {},
      onResolved: () => {},
    });
    const send = (event: unknown) =>
      act(() => {
        FakeWebSocket.instances[0].onmessage?.({
          data: JSON.stringify({ type: "account:security_alert", event, deviceLabel: "Chrome on Android" }),
        });
      });
    [...SECURITY_ALERT_EVENTS, "from_a_newer_server", undefined].forEach(send);
    disconnect();

    const messages = useSecurityAlertsStore.getState().alerts.map(securityAlertMessage);
    expect(messages).toHaveLength(SECURITY_ALERT_EVENTS.length);
    expect(messages[0]).toBe(
      "Chrome on Android signed in with a passkey. If this wasn't you, review your devices, passkeys and backup codes."
    );
    expect(messages.join()).not.toContain("undefined");
    render(<SecurityAlertBanner />);
    expect(screen.getAllByRole("alert")).toHaveLength(SECURITY_ALERT_EVENTS.length);
  });

  it("does not show another account's alert", () => {
    useSecurityAlertsStore
      .getState()
      .addMemberRecoveryAlert("someone-else", { groupId: "g9", issuedByName: "Eve" });
    render(<SecurityAlertBanner />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
