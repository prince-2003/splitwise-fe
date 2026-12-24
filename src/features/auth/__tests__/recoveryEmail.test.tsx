import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as simpleWebAuthn from "@simplewebauthn/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { STORAGE_KEYS } from "@/lib/storageConstants";
import { useAppStore } from "@/store";
import { SignInDevicePicker } from "@/features/devices/RemoveDeviceSheet";
import { DashboardView } from "@/pages/dashboard/DashboardView";
import { SecurityRecoverySections } from "@/pages/devices/SecurityRecoverySections";
import { DeviceVerifyView } from "@/features/auth/DeviceVerifyView";
import { WelcomeEntryView } from "@/features/auth/WelcomeEntryView";
import {
  loginWithPasskey,
  recoverAccountWithBackupCode,
  signInWithRecoveryEmail,
} from "@/lib/accountRecovery";

vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/browser")>()),
  startAuthentication: vi.fn(),
  browserSupportsWebAuthn: vi.fn(() => true),
}));

const MAIN = "alice@example.com";
const BACKUP = "ravi@example.com";
const SENT = { sent: true, expiresInSeconds: 600, resendAfterSeconds: 60 };
const SESSION = { personId: "u1", name: "Alice", email: MAIN, groups: [] };
const attempt = { email: MAIN, recoveryEmail: BACKUP };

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
  vi.mocked(simpleWebAuthn.browserSupportsWebAuthn).mockReturnValue(true);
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
          run: () => signInWithRecoveryEmail({ ...attempt, recoveryProofToken: "recovery-proof" }),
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
  const openStep = async () => {
    vi.spyOn(api, "requestEmailCode").mockResolvedValue(SENT);
    const onUnlocked = vi.fn();
    render(<DeviceVerifyView onUnlocked={onUnlocked} />);
    await click("Email me a code instead");
    await click("Try another way");
    await click("Try another way");
    return onUnlocked;
  };
  const mockRecoveryApi = () => ({
    request: vi.spyOn(api, "requestRecoverySignIn").mockResolvedValue(SENT),
    verify: vi
      .spyOn(api, "verifyRecoverySignIn")
      .mockResolvedValue({ recoveryProofToken: "recovery-proof", expiresInSeconds: 900 }),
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

  it("needs only the recovery inbox, from typing the main email to signed in", async () => {
    useAppStore.setState({
      currentUser: null,
      accountKeyOwnerEmail: null,
      pendingApprovalRequest: null,
      approvalStatus: null,
    });
    const verifyMain = vi.spyOn(api, "verifyEmailCode");
    vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req1",
      code: "123456",
      pollToken: "poll",
    });
    const { request, verify, signIn } = mockRecoveryApi();

    const welcome = render(<WelcomeEntryView initialMode="existing" />);
    await click("Try another way");
    type("Email address", MAIN);
    await click("Continue");
    await waitFor(() => expect(useAppStore.getState().pendingApprovalRequest).not.toBeNull());
    welcome.unmount();

    const onUnlocked = await openStep();
    await sendCodeToRecovery();
    expect(request).toHaveBeenCalledWith(attempt);
    await enterCode("222222");
    await waitFor(() => expect(onUnlocked).toHaveBeenCalled());
    expect(verify).toHaveBeenCalledWith({ ...attempt, code: "222222" });
    expect(signIn).toHaveBeenCalledWith(
      expect.objectContaining({ ...attempt, recoveryProofToken: "recovery-proof", canChooseDevice: true })
    );
    expect(useAppStore.getState().accountKeyTrusted).toBe(true);
    expect(verifyMain).not.toHaveBeenCalled();
    // Memory only.
    expect(localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE) ?? "").not.toContain("recovery-proof");
  });

  it("goes back to the code step when the proof has expired", async () => {
    const { signIn } = mockRecoveryApi();
    signIn.mockRejectedValue(apiError("EMAIL_PROOF_INVALID"));
    const onUnlocked = await openStep();
    await sendCodeToRecovery();
    await enterCode("222222");
    expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/verification expired/i);
    expect(onUnlocked).not.toHaveBeenCalled();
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
    await screen.findByRole("button", { name: "Add email for account recovery" });
    await click("Add email for account recovery");
    expect(screen.getByText(/a code sent to this address signs you in/)).toBeInTheDocument();
    type("Recovery email", BACKUP);
    await click("Send code");
    expect(request).toHaveBeenCalledWith({ email: BACKUP }, "u1", expect.any(String));
    type("6-digit code", "111111");
    await click("Verify");
    expect(screen.getByRole("alert")).toHaveTextContent(/code isn't right/i);
    type("6-digit code", "222222");
    await click("Verify");
    expect(save).toHaveBeenLastCalledWith({ email: BACKUP, code: "222222" }, "u1", expect.any(String));
    expect(await screen.findByText("r•••i@example.com")).toBeInTheDocument();
  });

  describe("once there is one", () => {
    const MASKED = "r•••i@example.com";
    let request: ReturnType<typeof vi.fn>;
    let verify: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      vi.spyOn(api, "getRecoveryEmail")
        .mockResolvedValueOnce({ maskedEmail: MASKED, addedAt: null })
        .mockResolvedValue({ maskedEmail: null, addedAt: null });
      request = vi.spyOn(api, "requestChangeCode").mockResolvedValue(SENT) as never;
      verify = vi
        .spyOn(api, "verifyChangeCode")
        .mockResolvedValue({ emailProofToken: "proof", expiresInSeconds: 900 }) as never;
    });
    const open = async (name: string) => {
      render(<SecurityRecoverySections hasTrustedAccountAccess />);
      await screen.findByRole("button", { name });
      await click(name);
    };

    it("removes it only with a code from the main email", async () => {
      const remove = vi
        .spyOn(api, "removeRecoveryEmail")
        .mockResolvedValue({ maskedEmail: null, addedAt: null });
      await open("Remove recovery email");
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith(
        { action: "change_recovery", inbox: "main" },
        "u1",
        expect.any(String)
      );
      expect(screen.getByText(MAIN)).toBeInTheDocument();
      expect(remove).not.toHaveBeenCalled();
      type("6-digit code", "123456");
      await click("Verify");
      expect(verify).toHaveBeenCalledWith(
        { action: "change_recovery", inbox: "main", code: "123456" },
        "u1",
        expect.any(String)
      );
      expect(remove).toHaveBeenCalledWith("proof", "u1", expect.any(String));
      expect(await screen.findByRole("button", { name: "Add email for account recovery" })).toBeInTheDocument();
    });

    it("can send the code to the recovery email instead, and says why when it is too new", async () => {
      await open("Remove recovery email");
      request.mockRejectedValueOnce(
        new ApiError(403, "This recovery email is new.", { code: "RECOVERY_EMAIL_TOO_NEW" })
      );
      await click("Use my recovery email instead");
      expect(request).toHaveBeenLastCalledWith(
        { action: "change_recovery", inbox: "recovery" },
        "u1",
        expect.any(String)
      );
      expect(screen.getByRole("alert")).toHaveTextContent("This recovery email is new.");
      await click("Use my main email instead");
      expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
    });

    it("changes it with a code first, and asks again when that approval ran out", async () => {
      const send = vi
        .spyOn(api, "requestRecoveryEmailCode")
        .mockRejectedValueOnce(apiError("EMAIL_PROOF_INVALID"))
        .mockResolvedValue(SENT);
      const save = vi
        .spyOn(api, "setRecoveryEmail")
        .mockResolvedValue({ maskedEmail: "n•••w@example.com", addedAt: null });
      await open("Change recovery email");
      expect(screen.queryByRole("textbox", { name: "Recovery email" })).toBeNull();
      const approve = async () => {
        type("6-digit code", "123456");
        await click("Verify");
        type("Recovery email", "new@example.com");
        await click("Send code");
      };
      await approve();
      expect(request).toHaveBeenCalledTimes(2);
      await approve();
      expect(send).toHaveBeenLastCalledWith(
        { email: "new@example.com", emailProofToken: "proof" },
        "u1",
        expect.any(String)
      );
      type("6-digit code", "654321");
      await click("Verify");
      expect(save).toHaveBeenCalledWith(
        { email: "new@example.com", code: "654321", emailProofToken: "proof" },
        "u1",
        expect.any(String)
      );
      expect(await screen.findByText("n•••w@example.com")).toBeInTheDocument();
    });
  });

  it("says so when the status cannot be loaded, and offers a retry", async () => {
    const get = vi
      .spyOn(api, "getRecoveryEmail")
      .mockRejectedValueOnce(new ApiError(400, "Nope"))
      .mockResolvedValue({ maskedEmail: null, addedAt: null });
    render(<SecurityRecoverySections hasTrustedAccountAccess />);
    await screen.findByRole("button", { name: "Check recovery email again" });
    await click("Check recovery email again");
    expect(await screen.findByRole("button", { name: "Add email for account recovery" })).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  describe("dashboard banner", () => {
    const BANNER = "Your email is the only way back into your account.";
    const DAY = 24 * 60 * 60 * 1000;
    // With passkeys, `PasskeyPrompt` covers this case.
    beforeEach(() => void vi.mocked(simpleWebAuthn.browserSupportsWebAuthn).mockReturnValue(false));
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
