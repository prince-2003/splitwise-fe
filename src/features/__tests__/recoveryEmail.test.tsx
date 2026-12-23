import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as simpleWebAuthn from "@simplewebauthn/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/core/apiClient";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { STORAGE_KEYS } from "@/core/storageConstants";
import { useAppStore } from "@/core/store";
import { SignInDevicePicker } from "@/features/banners/RemoveDeviceSheet";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { SecurityRecoverySections } from "@/features/devices/SecurityRecoverySections";
import { DeviceVerifyView } from "@/features/onboarding/DeviceVerifyView";
import {
  loginWithPasskey,
  recoverAccountWithBackupCode,
  signInWithRecoveryEmail,
} from "@/utils/accountRecovery";

vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/browser")>()),
  startAuthentication: vi.fn(),
  browserSupportsWebAuthn: vi.fn(() => true),
}));

const MAIN = "alice@example.com";
const BACKUP = "ravi@example.com";
const SENT = { sent: true, expiresInSeconds: 600, resendAfterSeconds: 60 };
const SESSION = { personId: "u1", name: "Alice", email: MAIN, groups: [] };
const attempt = { email: MAIN, emailProofToken: "main-proof", recoveryEmail: BACKUP };

const limitError = () =>
  new ApiError(409, "You already have 5 devices.", {
    code: "DEVICE_LIMIT_REACHED",
    devices: [
      { kid: "kid-old", label: "Old laptop", lastUsedAt: "2026-01-05T10:00:00.000Z" },
      { kid: "kid-tab", label: "Tablet", lastUsedAt: null },
    ],
  });
const apiError = (code: string, status = 400) => new ApiError(status, "Server message", { code });
const click = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

beforeEach(async () => {
  localStorage.clear();
  queryClient.clear();
  await clearAllDeviceKeys();
  vi.restoreAllMocks();
  useAppStore.setState({
    currentUser: { id: "", name: "alice", email: MAIN },
    accountKeyTrusted: false,
    accountKeyOwnerEmail: MAIN,
    accountKeyOwnerId: null,
    rememberedAccounts: {},
    tokens: {},
    pendingQueue: [],
    conflicts: [],
    heldChanges: {},
    activeNav: "dashboard",
    activeGroupId: null,
    isOnline: true,
    toasts: [],
    pendingApprovalRequest: { requestId: "req1", code: "123456" },
    approvalStatus: "waiting",
    signInProof: null,
    devicePicker: null,
  });
  vi.spyOn(api, "getUserGroups").mockResolvedValue([]);
});

describe("choosing the device to remove, on every sign-in route", () => {
  const routes: [string, () => { calls: () => unknown; run: () => Promise<unknown> }][] = [
    [
      "passkey",
      () => {
        vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValue({
          challengeId: "c1",
          options: { challenge: "abc" },
        });
        vi.mocked(simpleWebAuthn.startAuthentication).mockResolvedValue({ id: "cred" } as never);
        const spy = vi
          .spyOn(api, "verifyPasskeyLogin")
          .mockRejectedValueOnce(limitError())
          .mockResolvedValue({ ...SESSION, passkeyBackedUp: true });
        return { calls: () => spy.mock.calls.map((c) => c[0]), run: () => loginWithPasskey(MAIN) };
      },
    ],
    [
      "backup code",
      () => {
        const spy = vi
          .spyOn(api, "recoverWithRecoveryCode")
          .mockRejectedValueOnce(limitError())
          .mockResolvedValue({ ...SESSION, remainingRecoveryCodes: 7 });
        return {
          calls: () => spy.mock.calls.map((c) => c[0]),
          run: () => recoverAccountWithBackupCode(MAIN, "AB12CD34EF56"),
        };
      },
    ],
    [
      "recovery email",
      () => {
        const spy = vi
          .spyOn(api, "signInWithRecoveryEmail")
          .mockRejectedValueOnce(limitError())
          .mockResolvedValue(SESSION);
        return {
          calls: () => spy.mock.calls.map((c) => c[0]),
          run: () => signInWithRecoveryEmail({ ...attempt, recoveryProofToken: "second-proof" }),
        };
      },
    ],
    [
      "account link",
      () => {
        const spy = vi
          .spyOn(api, "completeAccountLink")
          .mockRejectedValueOnce(limitError())
          .mockResolvedValue({ person: { _id: "u1", name: "Alice", email: MAIN }, groups: [] });
        return {
          calls: () => spy.mock.calls.map((c) => c[3]),
          run: () => useAppStore.getState().completeAccountLink("link-token"),
        };
      },
    ],
    [
      "device link",
      () => {
        const spy = vi
          .spyOn(api, "completeDeviceLink")
          .mockRejectedValueOnce(limitError())
          .mockResolvedValue({
            personId: "u1",
            person: { _id: "u1", name: "Alice", email: MAIN },
            trustedForAccount: true,
          });
        vi.spyOn(api, "getGroup").mockResolvedValue({ _id: "g1", name: "Trip", members: [] } as never);
        return {
          calls: () => spy.mock.calls.map((c) => c[5]),
          run: async () => {
            const ok = await useAppStore.getState().openInviteGroup("g1", "secret", undefined, "link");
            if (!ok) throw new Error("not opened");
          },
        };
      },
    ],
  ];

  it.each(routes)("%s: preselects the oldest, sends the choice with the same proof", async (_name, setup) => {
    const { calls, run } = setup();
    render(<SignInDevicePicker />);
    let done!: Promise<unknown>;
    act(() => {
      done = run();
    });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: /Old laptop/ })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Tablet/ }));
    await click("Remove and sign in");
    await act(async () => {
      await done;
    });

    const [first, second] = calls() as Record<string, unknown>[];
    expect(first).toMatchObject({ canChooseDevice: true });
    expect(first).not.toHaveProperty("removeKid");
    expect(second).toEqual({ ...first, removeKid: "kid-tab" });
    expect(useAppStore.getState().currentUser?.id).toBe("u1");
    expect(useAppStore.getState().devicePicker).toBeNull();
  });

  it.each(routes)("%s: cancel sends nothing more and signs nothing in", async (_name, setup) => {
    const { calls, run } = setup();
    render(<SignInDevicePicker />);
    let done!: Promise<unknown>;
    act(() => {
      done = run().catch((err: unknown) => err);
    });
    await screen.findByRole("dialog");
    await click("Cancel");
    expect(await done).toBeInstanceOf(Error);
    expect(calls()).toHaveLength(1);
    expect(useAppStore.getState().accountKeyTrusted).toBe(false);
    expect(useAppStore.getState().devicePicker).toBeNull();
    expect(useAppStore.getState().toasts.some((t) => t.type === "error")).toBe(false);
  });
});

describe("signing in with a recovery email", () => {
  const openSheet = async () => {
    const onUnlocked = vi.fn();
    render(<DeviceVerifyView onUnlocked={onUnlocked} />);
    await click("I don't have my devices");
    return onUnlocked;
  };
  const mockSecondCode = () => ({
    request: vi.spyOn(api, "requestRecoverySignIn").mockResolvedValue(SENT),
    verify: vi
      .spyOn(api, "verifyRecoverySignIn")
      .mockResolvedValue({ recoveryProofToken: "second-proof", expiresInSeconds: 900 }),
    signIn: vi.spyOn(api, "signInWithRecoveryEmail").mockResolvedValue(SESSION),
  });
  const sendCodeToRecovery = async () => {
    await act(async () => type("Recovery email", BACKUP));
    await click("Send code");
    await screen.findByText(/If that's the recovery email for this account/);
  };
  const enterCode = async (code: string) => {
    type("6-digit code", code);
    await click("Verify");
  };

  it("asks for a code from the main inbox first, then one from the recovery email", async () => {
    vi.spyOn(api, "requestEmailCode").mockResolvedValue(SENT);
    vi.spyOn(api, "verifyEmailCode").mockResolvedValue({ emailProofToken: "main-proof", expiresInSeconds: 900 });
    const { request, verify, signIn } = mockSecondCode();
    const onUnlocked = await openSheet();

    await screen.findByLabelText("6-digit code");
    await enterCode("111111");
    await screen.findByLabelText("Recovery email");
    // Memory only.
    expect(localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE) ?? "").not.toContain("main-proof");

    await sendCodeToRecovery();
    expect(request).toHaveBeenCalledWith(attempt);
    await enterCode("222222");
    await waitFor(() => expect(onUnlocked).toHaveBeenCalled());
    expect(verify).toHaveBeenCalledWith({ ...attempt, code: "222222" });
    expect(signIn).toHaveBeenCalledWith(
      expect.objectContaining({ ...attempt, recoveryProofToken: "second-proof", canChooseDevice: true })
    );
    expect(useAppStore.getState()).toMatchObject({ accountKeyTrusted: true, signInProof: null });
  });

  it("reuses the code already entered on the way to the approval screen", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      keyRegistered: false,
      requiresDeviceApproval: true,
    } as never);
    const requestMain = vi.spyOn(api, "requestEmailCode");
    await useAppStore.getState().loginUser("Alice", MAIN, { emailProofToken: "main-proof" });
    const { request } = mockSecondCode();
    await openSheet();
    await sendCodeToRecovery();
    expect(requestMain).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith(attempt);
  });

  it("starts again from the main inbox when a proof has expired", async () => {
    useAppStore.setState({ signInProof: { email: MAIN, token: "main-proof" } });
    vi.spyOn(api, "requestEmailCode").mockResolvedValue(SENT);
    vi.spyOn(api, "requestRecoverySignIn").mockRejectedValue(apiError("EMAIL_PROOF_INVALID"));
    await openSheet();
    await act(async () => type("Recovery email", BACKUP));
    await click("Send code");
    expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/verification expired/i);
    expect(useAppStore.getState().signInProof).toBeNull();
  });

  it("does not use a proof of another address", async () => {
    useAppStore.setState({ signInProof: { email: "bob@example.com", token: "bobs" } });
    const requestMain = vi.spyOn(api, "requestEmailCode").mockResolvedValue(SENT);
    await openSheet();
    await waitFor(() => expect(requestMain).toHaveBeenCalledWith(MAIN, "sign_in"));
  });
});

describe("recovery email on the Devices page", () => {
  beforeEach(async () => {
    await exportAccountPublicKeyJwk();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Alice", email: MAIN },
      accountKeyTrusted: true,
      tokens: { g1: { keyRegistered: true, trustedForAccount: true, personId: "u1" } },
      pendingApprovalRequest: null,
      approvalStatus: null,
    });
    vi.spyOn(api, "listPasskeys").mockResolvedValue({ count: 0, max: 10, passkeys: [] });
    vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({
      hasCodes: true,
      remainingCount: 0,
      totalCount: 8,
      generatedAt: null,
    });
  });

  it("adds an address once its code is entered", async () => {
    vi.spyOn(api, "getRecoveryEmail")
      .mockResolvedValueOnce({ maskedEmail: null, addedAt: null })
      .mockResolvedValue({ maskedEmail: "r•••i@example.com", addedAt: "2026-12-23T00:00:00.000Z" });
    const request = vi.spyOn(api, "requestRecoveryEmailCode").mockResolvedValue(SENT);
    const save = vi
      .spyOn(api, "setRecoveryEmail")
      .mockRejectedValueOnce(apiError("EMAIL_CODE_INVALID"))
      .mockResolvedValue({ maskedEmail: "r•••i@example.com", addedAt: "2026-12-23T00:00:00.000Z" });
    render(<SecurityRecoverySections hasTrustedAccountAccess />);
    await screen.findByRole("button", { name: "Add recovery email" });
    await click("Add recovery email");
    type("Recovery email", BACKUP);
    await click("Send code");
    expect(request).toHaveBeenCalledWith(BACKUP, "u1", expect.any(String));
    type("6-digit code", "111111");
    await click("Verify");
    expect(screen.getByRole("alert")).toHaveTextContent(/code isn't right/i);
    type("6-digit code", "222222");
    await click("Verify");
    expect(save).toHaveBeenLastCalledWith({ email: BACKUP, code: "222222" }, "u1", expect.any(String));
    expect(await screen.findByText("r•••i@example.com")).toBeInTheDocument();
  });

  it("removes it after a confirmation", async () => {
    vi.spyOn(api, "getRecoveryEmail")
      .mockResolvedValueOnce({ maskedEmail: "r•••i@example.com", addedAt: null })
      .mockResolvedValue({ maskedEmail: null, addedAt: null });
    const remove = vi
      .spyOn(api, "removeRecoveryEmail")
      .mockResolvedValue({ maskedEmail: null, addedAt: null });
    render(<SecurityRecoverySections hasTrustedAccountAccess />);
    await screen.findByRole("button", { name: "Remove recovery email" });
    await click("Remove recovery email");
    expect(remove).not.toHaveBeenCalled();
    await click("Confirm");
    expect(remove).toHaveBeenCalledWith("u1", expect.any(String));
    expect(await screen.findByRole("button", { name: "Add recovery email" })).toBeInTheDocument();
  });

  it("says so when the status cannot be loaded, and offers a retry", async () => {
    const get = vi
      .spyOn(api, "getRecoveryEmail")
      .mockRejectedValueOnce(new ApiError(400, "Nope"))
      .mockResolvedValue({ maskedEmail: null, addedAt: null });
    render(<SecurityRecoverySections hasTrustedAccountAccess />);
    await screen.findByRole("button", { name: "Check recovery email again" });
    await click("Check recovery email again");
    expect(await screen.findByRole("button", { name: "Add recovery email" })).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  describe("dashboard banner", () => {
    const BANNER = "You have no way back in if you lose this device.";
    const DAY = 24 * 60 * 60 * 1000;
    const show = () =>
      render(
        <DashboardView
          groups={[]}
          people={[]}
          expenses={[]}
          settlements={[]}
          hasTrustedAccountAccess
          onNewGroup={() => {}}
        />
      );

    it("shows when the codes are used up and there is no recovery email", async () => {
      vi.spyOn(api, "getRecoveryEmail").mockResolvedValue({ maskedEmail: null, addedAt: null });
      show();
      expect(await screen.findByText(BANNER)).toBeInTheDocument();
      await click("Set up");
      expect(useAppStore.getState().activeNav).toBe("devices");
    });

    it("stays away when there is a recovery email", async () => {
      const get = vi
        .spyOn(api, "getRecoveryEmail")
        .mockResolvedValue({ maskedEmail: "r•••i@example.com", addedAt: null });
      show();
      await waitFor(() => expect(get).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    });

    it.each([
      [6, false],
      [8, true],
    ])("snoozed %i days ago: shown = %s", async (days, shown) => {
      localStorage.setItem("splitr_recovery_nudge_dismissed_u1", String(Date.now() - days * DAY));
      vi.spyOn(api, "getRecoveryEmail").mockResolvedValue({ maskedEmail: null, addedAt: null });
      show();
      if (shown) expect(await screen.findByText(BANNER)).toBeInTheDocument();
      else {
        await act(async () => {});
        expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
      }
    });
  });

  it("counts as a way back in when signing out", async () => {
    vi.spyOn(api, "listAccountDevices").mockResolvedValue([]);
    vi.spyOn(api, "getRecoveryEmail").mockResolvedValue({ maskedEmail: "r•••i@example.com", addedAt: null });
    expect(await useAppStore.getState().getSignOutOptions()).toEqual({
      mode: "full",
      waysBackIn: ["your recovery email"],
    });
  });
});
