import { queryKeys } from "@/lib/queryKeys";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import {
  clearAllDeviceKeys,
  exportAccountPublicKeyJwk,
  getAccountKeyKid,
  hasAccountKey,
  hasStashedAccountKey,
} from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/store";
import { usePendingJoin } from "@/app/lifecycle/usePendingJoin";
import { DevicesVaultView } from "@/pages/devices/DevicesVaultView";
import { ClaimInviteSheet } from "@/features/auth/ClaimInviteSheet";
import { DeviceVerifyView } from "@/features/auth/DeviceVerifyView";
import { WelcomeEntryView } from "@/features/auth/WelcomeEntryView";
import { RecoverMemberModal } from "@/features/groups/RecoverMemberModal";
import { SwitchAccountControl } from "@/features/account/SwitchAccountControl";

const PROOF = "proof-token-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";

function apiError(status: number, data: Record<string, unknown>, message = "Server message") {
  return new ApiError(status, message, { message, ...data });
}

function resetStore(overrides: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  useAppStore.setState({
    currentUser: null,
    accountKeyTrusted: false,
    accountKeyOwnerEmail: null,
    accountKeyOwnerId: null,
    tokens: {},
    rememberedAccounts: {},
    pendingQueue: [],
    conflicts: [],
    activeNav: "dashboard",
    activeGroupId: null,
    isOnline: true,
    toasts: [],
    pendingApprovalRequest: null,
    approvalStatus: null,
    accountPairingCache: null,
    pendingClaim: null,
    pendingJoinGroupId: null,
    ...overrides,
  });
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  queryClient.clear();
  await clearAllDeviceKeys();
  vi.restoreAllMocks();
  resetStore();
  vi.spyOn(api, "getUserGroups").mockResolvedValue([]);
  vi.spyOn(api, "requestEmailCode").mockResolvedValue({
    sent: true,
    expiresInSeconds: 600,
    resendAfterSeconds: 60,
  });
  vi.spyOn(api, "verifyEmailCode").mockResolvedValue({
    emailProofToken: PROOF,
    expiresInSeconds: 900,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("welcome: two buttons", () => {
  it("offers 'I'm new' and 'I already use Splitr' first", () => {
    render(<WelcomeEntryView />);
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
  });

  it("'I'm new' asks for name + email", () => {
    render(<WelcomeEntryView />);
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByLabelText("Your name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
  });

  it("'I already use Splitr' asks for the email only and goes straight to approval (no email code)", async () => {
    const approval = vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req1",
      code: "123456",
      pollToken: "poll",
    });
    const onSuccess = vi.fn();
    render(<WelcomeEntryView onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alice@example.com" },
    });
    fireEvent.submit(screen.getByLabelText("Email address").closest("form")!);
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(approval).toHaveBeenCalledWith("alice@example.com", expect.anything(), expect.any(String));
    expect(api.requestEmailCode).not.toHaveBeenCalled();
    const st = useAppStore.getState();
    expect(st.approvalStatus).toBe("waiting");
    expect(st.pendingApprovalRequest?.code).toBe("123456");
  });
});

describe("approval waiting screen and fallbacks", () => {
  beforeEach(() => {
    resetStore({
      currentUser: { id: "", name: "alice", email: "alice@example.com" },
      pendingApprovalRequest: { requestId: "req1", code: "123456" },
      approvalStatus: "waiting",
    });
  });

  it("keeps the ways in for a lost device together: recovery email, backup code, then email code", () => {
    render(<DeviceVerifyView />);
    expect(document.body.textContent).toMatch(/1\s*2\s*3\s*4\s*5\s*6/);
    expect(screen.getByText("Waiting for approval…")).toBeInTheDocument();
    expect(screen.queryByText("New device")).not.toBeInTheDocument();
    expect(screen.queryByText(/Live|Polling/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Use a backup code/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /have my devices/i }));
    expect(screen.getByRole("button", { name: /Use a backup code/i })).toBeInTheDocument();
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    const at = (name: string) => names.indexOf(name);
    expect(at("Use your recovery email")).toBeGreaterThan(at("I don't have my devicesexpand_less"));
    expect(at("Use a backup code")).toBeGreaterThan(at("Use your recovery email"));
    expect(at("Email me a code")).toBeGreaterThan(at("Use a backup code"));
    expect(screen.getByText("Only works if no device, passkey or backup code is left.")).toBeInTheDocument();
  });

  it("a verified account answers 'needs approval' to the email code and says so", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      keyRegistered: false,
      requiresDeviceApproval: true,
    });
    vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req2",
      code: "654321",
      pollToken: "poll",
    });
    render(<DeviceVerifyView />);
    fireEvent.click(screen.getByRole("button", { name: /have my devices/i }));
    fireEvent.click(screen.getByRole("button", { name: /Email me a code/i }));
    const input = await screen.findByLabelText("6-digit code");
    fireEvent.change(input, { target: { value: "482916" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(
      await screen.findByText(/needs approval from one of your devices, a passkey, a backup code or a recovery email/i)
    ).toBeInTheDocument();
  });
});

describe("Devices page", () => {
  it("has no separate pending sign-in list (requests show as the global banner)", async () => {
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
    });
    await exportAccountPublicKeyJwk();
    vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({ remaining: 0 } as never);
    render(<DevicesVaultView hasTrustedAccountAccess devices={[]} loading={false} />);
    await waitFor(() => expect(api.getRecoveryCodesStatus).toHaveBeenCalled());
    expect(screen.queryByText("Pending sign-in requests")).not.toBeInTheDocument();
  });
});

describe("claim links", () => {
  const claimPerson = { _id: "p9", name: "Asha", email: "asha@gmail.com" };

  function claimState(overrides = {}) {
    return {
      pendingClaim: {
        groupId: "g1",
        claimToken: "tok",
        maskedEmail: "as***@gmail.com",
        inviteeName: "Asha",
      },
      tokens: { g1: { groupSecret: "sec" } },
      ...overrides,
    };
  }

  it("previews first and opens the claim sheet without claiming", async () => {
    vi.spyOn(api, "previewClaim").mockResolvedValue({
      personId: "p9",
      name: "Asha",
      maskedEmail: "as***@gmail.com",
      expiresAt: new Date(Date.now() + 1e6).toISOString(),
    });
    const claimSpy = vi.spyOn(api, "claimMemberToken");
    const ok = await useAppStore.getState().openInviteGroup("g1", "sec", "tok");
    expect(ok).toBe(true);
    expect(claimSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().pendingClaim).toMatchObject({
      groupId: "g1",
      maskedEmail: "as***@gmail.com",
    });
    render(<ClaimInviteSheet />);
    expect(await screen.findByText("as***@gmail.com")).toBeInTheDocument();
    expect(screen.getByText(/This invite is for/)).toBeInTheDocument();
  });

  it("a trusted signed-in account claims with a signed request and no email proof", async () => {
    await exportAccountPublicKeyJwk();
    resetStore({
      ...claimState(),
      currentUser: { id: "p9", name: "Asha", email: "asha@gmail.com" },
      accountKeyTrusted: true,
    });
    const claim = vi.spyOn(api, "claimMemberToken").mockResolvedValue({
      status: "claimed",
      personId: "p9",
      person: claimPerson,
      trustedForAccount: true,
      groups: [{ groupId: "g1", groupSecret: "sec" }],
    } as never);
    vi.spyOn(api, "getGroup").mockResolvedValue({ members: [], _id: "g1" } as never);
    render(<ClaimInviteSheet />);
    fireEvent.click(await screen.findByRole("button", { name: "Accept invite" }));
    await waitFor(() => expect(claim).toHaveBeenCalled());
    const opts = claim.mock.calls[0][5] as Record<string, unknown>;
    expect(opts.signedAs).toMatchObject({ personId: "p9" });
    expect(opts.emailProofToken).toBeUndefined();
    await waitFor(() => expect(useAppStore.getState().pendingClaim).toBeNull());
    expect(useAppStore.getState().tokens.g1).toMatchObject({ keyRegistered: true, personId: "p9" });
  });

  it("a signed-out device types the full email, verifies a code and claims with the email proof", async () => {
    resetStore(claimState());
    const claim = vi.spyOn(api, "claimMemberToken").mockResolvedValue({
      status: "claimed",
      personId: "p9",
      person: claimPerson,
      trustedForAccount: true,
      groups: [{ groupId: "g1", groupSecret: "sec" }],
    } as never);
    vi.spyOn(api, "getGroup").mockResolvedValue({ members: [], _id: "g1" } as never);
    render(<ClaimInviteSheet />);
    fireEvent.change(await screen.findByLabelText("Type the full email address"), {
      target: { value: "asha@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    fireEvent.change(await screen.findByLabelText("6-digit code"), {
      target: { value: "482916" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    await waitFor(() => expect(claim).toHaveBeenCalled());
    const opts = claim.mock.calls[0][5] as Record<string, unknown>;
    expect(opts.emailProofToken).toBe(PROOF);
    expect(opts.signedAs).toBeUndefined();
  });

  it("rejects an email that does not fit the masked hint without sending a code", async () => {
    resetStore(claimState());
    render(<ClaimInviteSheet />);
    fireEvent.change(await screen.findByLabelText("Type the full email address"), {
      target: { value: "someone@else.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/doesn't match/);
    expect(api.requestEmailCode).not.toHaveBeenCalled();
  });

  async function signedInClaimError(code: string) {
    await exportAccountPublicKeyJwk();
    resetStore({
      ...claimState(),
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
    });
    vi.spyOn(api, "claimMemberToken").mockRejectedValue(apiError(409, { code }, "nope"));
    render(<ClaimInviteSheet />);
    fireEvent.click(await screen.findByRole("button", { name: "Accept invite" }));
  }

  it("CLAIM_ACCOUNT_MISMATCH offers to switch account, which keeps the old account remembered", async () => {
    await signedInClaimError("CLAIM_ACCOUNT_MISMATCH");
    fireEvent.click(await screen.findByRole("button", { name: "Switch account" }));
    await waitFor(() => expect(useAppStore.getState().currentUser).toBeNull());
    expect(useAppStore.getState().rememberedAccounts.u1).toBeDefined();
  });

  it("CLAIM_REQUIRES_EMAIL_VERIFICATION routes to the verify-email code flow", async () => {
    await signedInClaimError("CLAIM_REQUIRES_EMAIL_VERIFICATION");
    expect(await screen.findByText(/Verify your email first/)).toBeInTheDocument();
    await waitFor(() =>
      expect(api.requestEmailCode).toHaveBeenCalledWith("alice@example.com", "verify_email")
    );
  });

  it("CLAIM_REQUIRES_DEVICE_APPROVAL on the proof path starts approval sign-in and retries signed", async () => {
    resetStore(claimState());
    vi.spyOn(api, "claimMemberToken").mockRejectedValue(
      apiError(409, { code: "CLAIM_REQUIRES_DEVICE_APPROVAL" }, "needs approval")
    );
    const approval = vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req1",
      code: "111222",
      pollToken: "poll",
    });
    render(<ClaimInviteSheet />);
    fireEvent.change(await screen.findByLabelText("Type the full email address"), {
      target: { value: "asha@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    fireEvent.change(await screen.findByLabelText("6-digit code"), {
      target: { value: "482916" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    await waitFor(() => expect(approval).toHaveBeenCalled());
    expect(useAppStore.getState().pendingClaim?.resumeSigned).toBe(true);
    expect(useAppStore.getState().approvalStatus).toBe("waiting");
  });

  it("EMAIL_ACCOUNT_HAS_OTHER_DEVICES asks to confirm, then retries with replaceExistingDevices", async () => {
    resetStore(claimState());
    const claim = vi
      .spyOn(api, "claimMemberToken")
      .mockRejectedValueOnce(
        apiError(409, { code: "EMAIL_ACCOUNT_HAS_OTHER_DEVICES" }, "other devices")
      )
      .mockResolvedValue({
        status: "claimed",
        personId: "p9",
        person: claimPerson,
        trustedForAccount: true,
        groups: [{ groupId: "g1", groupSecret: "sec" }],
      } as never);
    vi.spyOn(api, "getGroup").mockResolvedValue({ members: [], _id: "g1" } as never);
    render(<ClaimInviteSheet />);
    fireEvent.change(await screen.findByLabelText("Type the full email address"), {
      target: { value: "asha@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    fireEvent.change(await screen.findByLabelText("6-digit code"), {
      target: { value: "482916" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Sign out other devices instead" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Sign out others and continue" })
    );
    await waitFor(() => expect(claim).toHaveBeenCalledTimes(2));
    const opts = claim.mock.calls[1][5] as Record<string, unknown>;
    expect(opts.replaceExistingDevices).toBe(true);
    expect(opts.emailProofToken).toBe(PROOF);
  });
});

describe("recovery links from the group owner", () => {
  const linked = {
    personId: "p9",
    person: { _id: "p9", name: "Asha", email: "asha@gmail.com" },
    trustedForAccount: false,
  };

  it("asks for a code from the member's inbox, then opens the group with the proof", async () => {
    const complete = vi
      .spyOn(api, "completeDeviceLink")
      .mockRejectedValueOnce(
        apiError(409, { code: "LINK_REQUIRES_EMAIL_VERIFICATION", maskedEmail: "as***@gmail.com" })
      )
      .mockRejectedValueOnce(apiError(400, { code: "EMAIL_PROOF_INVALID" }))
      .mockResolvedValue(linked);
    vi.spyOn(api, "getGroup").mockResolvedValue({ members: [], _id: "g1" } as never);

    expect(await useAppStore.getState().openInviteGroup("g1", "sec", undefined, "link")).toBe(true);
    expect(useAppStore.getState().toasts).toEqual([]);
    expect(useAppStore.getState().currentUser).toBeNull();

    render(<ClaimInviteSheet />);
    expect(await screen.findByRole("dialog", { name: "Restore your access" })).toBeInTheDocument();
    expect(screen.getByText("as***@gmail.com")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Type the full email address"), {
      target: { value: "asha@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    const enterCode = async () => {
      fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "482916" } });
      fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    };
    await enterCode();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Request a new code/);
    expect(useAppStore.getState().pendingClaim).not.toBeNull();
    await enterCode();

    await waitFor(() => expect(useAppStore.getState().pendingClaim).toBeNull());
    expect(api.requestEmailCode).toHaveBeenCalledWith("asha@gmail.com", "group_recovery");
    expect(api.verifyEmailCode).toHaveBeenCalledWith("asha@gmail.com", "482916", "group_recovery");
    expect(complete.mock.calls.map((c) => c[6])).toEqual([undefined, PROOF, PROOF]);
    const st = useAppStore.getState();
    expect(st.currentUser?.id).toBe("p9");
    expect(st.accountKeyTrusted).toBe(false);
    expect(st.tokens.g1).toMatchObject({ keyRegistered: true, trustedForAccount: false, personId: "p9" });
    await waitFor(() => expect(useAppStore.getState().activeGroupId).toBe("g1"));
  });

  it("a link the member made needs no code", async () => {
    vi.spyOn(api, "completeDeviceLink").mockResolvedValue({ ...linked, trustedForAccount: true });
    vi.spyOn(api, "getGroup").mockResolvedValue({ members: [], _id: "g1" } as never);
    expect(await useAppStore.getState().openInviteGroup("g1", "sec", undefined, "link")).toBe(true);
    expect(useAppStore.getState().pendingClaim).toBeNull();
    expect(useAppStore.getState().currentUser?.id).toBe("p9");
    expect(api.requestEmailCode).not.toHaveBeenCalled();
  });

  it("tells the owner that the member needs their email", () => {
    render(<RecoverMemberModal isOpen onClose={() => {}} memberName="Asha" url="https://x.test/?link=l" />);
    expect(screen.getByText(/code we send to their email/)).toBeInTheDocument();
  });
});

describe("join needs an account", () => {
  // A guest's view of the group has no emails, so your own seat must not look like a namesake.
  it("does not call a member with a hidden email a duplicate name", async () => {
    useAppStore.getState().setGroupTokens("g1", { groupSecret: "sec" });
    queryClient.setQueryData(queryKeys.groupDetail("g1"), {
      members: [{ _id: "u2", name: "Bob" }],
    });
    await expect(
      useAppStore.getState().joinGroupViaInvite("g1", "Bob", "bob@example.com")
    ).rejects.toThrow(/Sign in to Splitr first/);
  });

  it("signed-out join never reaches the API", async () => {
    useAppStore.getState().setGroupTokens("g1", { groupSecret: "sec" });
    const join = vi.spyOn(api, "joinGroup");
    await expect(
      useAppStore.getState().joinGroupViaInvite("g1", "Bob", "bob@example.com")
    ).rejects.toThrow(/Sign in to Splitr first/);
    expect(join).not.toHaveBeenCalled();
  });

  it("JOIN_ACCOUNT_MISMATCH -> switch account -> sign in -> pending join completes with a signed join and is cleared", async () => {
    await exportAccountPublicKeyJwk();
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
    });
    useAppStore.getState().setGroupTokens("g1", { groupSecret: "sec" });
    vi.spyOn(api, "joinGroup").mockRejectedValueOnce(
      apiError(409, { code: "JOIN_ACCOUNT_MISMATCH" }, "mismatch")
    );
    await expect(
      useAppStore.getState().joinGroupViaInvite("g1", "Bob", "bob@example.com")
    ).rejects.toMatchObject({ code: "JOIN_NEEDS_SIGN_IN" });

    // The link is remembered (group id only), the user switches account.
    useAppStore.getState().setPendingJoinGroupId("g1");
    expect(sessionStorage.getItem("splitr:pending-join:v1")).toBe("g1");
    await useAppStore.getState().switchAccountCleanly();
    expect(useAppStore.getState().currentUser).toBeNull();

    // Signing in as the invited account auto-joins with a signed request.
    const join = vi.spyOn(api, "joinGroup").mockResolvedValue({
      personId: "u2",
      person: { _id: "u2", name: "Bob", email: "bob@example.com" },
      trustedForAccount: true,
    } as never);
    await exportAccountPublicKeyJwk();
    await act(async () => {
      useAppStore.setState({
        currentUser: { id: "u2", name: "Bob", email: "bob@example.com" },
        accountKeyTrusted: true,
      });
    });
    renderHook(() => usePendingJoin(true));
    await waitFor(() => expect(join).toHaveBeenCalledTimes(2));
    expect(join.mock.calls.at(-1)![3]).toMatchObject({ personId: "u2" });
    await waitFor(() => expect(useAppStore.getState().pendingJoinGroupId).toBeNull());
    expect(sessionStorage.getItem("splitr:pending-join:v1")).toBeNull();
  });
});

describe("switch account / shared device", () => {
  async function signedInAlice() {
    await exportAccountPublicKeyJwk();
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
      tokens: {
        g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
    });
  }

  it("by default the old account's key stays trusted so switching back is instant", async () => {
    await signedInAlice();
    const revoke = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);
    render(<SwitchAccountControl variant="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Switch account" }));
    const box = screen.getByRole("checkbox") as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(useAppStore.getState().currentUser).toBeNull());
    expect(revoke).not.toHaveBeenCalled();
    expect(await hasStashedAccountKey("u1")).toBe(true);
    expect(useAppStore.getState().rememberedAccounts.u1.accountKeyTrusted).toBe(true);
  });

  it("tries to sync unsynced items first and needs a second tap to discard what remains", async () => {
    await signedInAlice();
    useAppStore.setState({
      pendingQueue: [
        {
          id: "q1",
          nonce: "n1",
          type: "RECORD_SETTLEMENT",
          tempId: "t1",
          groupId: "g1",
          payload: { to: "u2", amount: 5 },
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    const flush = vi.spyOn(useAppStore.getState(), "flushQueue").mockResolvedValue(undefined);
    useAppStore.setState({ flushQueue: flush });
    render(<SwitchAccountControl variant="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Switch account" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(flush).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Tap again to discard it/)).toBeInTheDocument();
    expect(useAppStore.getState().currentUser).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(useAppStore.getState().currentUser).toBeNull());
  });

  it("'shared device' DELETEs this device's own key id, then clears the account locally", async () => {
    await signedInAlice();
    const kid = await getAccountKeyKid();
    const revoke = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined);
    vi.spyOn(api, "listAccountDevices").mockResolvedValue([
      { kid: "other", label: "Phone", addedAt: "2026-12-01" },
      { kid, label: "This", addedAt: "2026-12-01" },
    ] as never);
    vi.spyOn(api, "listPasskeys").mockResolvedValue({ count: 0, max: 10, passkeys: [] });
    vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({
      hasCodes: true,
      remainingCount: 5,
      totalCount: 8,
      generatedAt: null,
    });
    vi.spyOn(api, "cancelAccountLinks").mockResolvedValue({ cancelled: 0 });
    render(<SwitchAccountControl variant="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Switch account" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(await screen.findByRole("button", { name: "Remove and sign out" }));
    await waitFor(() => expect(useAppStore.getState().currentUser).toBeNull());
    expect(revoke).toHaveBeenCalled();
    expect(revoke.mock.calls[0]).toContain(kid);
    expect(useAppStore.getState().tokens).toEqual({});
    expect(useAppStore.getState().rememberedAccounts.u1).toBeUndefined();
    expect(await hasAccountKey()).toBe(false);
    expect(await hasStashedAccountKey("u1")).toBe(false);
  });

  it("lists other remembered accounts for one-tap switching and never reuses the key across accounts", async () => {
    await signedInAlice();
    const aliceKid = await getAccountKeyKid();
    await useAppStore.getState().switchAccountCleanly();
    // A different identity on the same browser gets a fresh key.
    await exportAccountPublicKeyJwk();
    const bobKid = await getAccountKeyKid();
    expect(bobKid).not.toBe(aliceKid);
    useAppStore.setState({
      currentUser: { id: "u2", name: "Bob", email: "bob@example.com" },
      accountKeyTrusted: true,
    });
    render(<SwitchAccountControl variant="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Switch account" }));
    expect(screen.getByRole("button", { name: /Switch to Alice/ })).toBeInTheDocument();
  });
});

describe("re-issue invite rate limit", () => {
  it("shows a retry hint for INVITE_REISSUE_RATE_LIMITED and is not gated on who invited", async () => {
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      tokens: { g1: { keyRegistered: true, trustedForAccount: true, personId: "u1" } },
    });
    vi.spyOn(api, "inviteMember").mockRejectedValue(
      apiError(429, { code: "INVITE_REISSUE_RATE_LIMITED", retryAfterSeconds: 1800 }, "Too many")
    );
    await expect(
      useAppStore.getState().sendMemberInvite("g1", "p2", "Bob")
    ).rejects.toThrow(/30 minutes|try again/i);
  });
});
