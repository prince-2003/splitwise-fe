import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/core/apiClient";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk } from "@/core/deviceAuth";
import { redact } from "@/core/logger";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { useAppStore } from "@/core/store";
import type { Group } from "@/core/types";
import { EmailVerificationBanner } from "@/features/banners/EmailVerificationBanner";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { LEGAL_VERSION } from "@/features/legal/legalVersion";
import { EmailCodeFlow } from "@/features/onboarding/EmailCodeFlow";
import { EmailVerificationSheet } from "@/features/onboarding/EmailVerificationSheet";
import { WelcomeEntryView } from "@/features/onboarding/WelcomeEntryView";
import { STORAGE_KEYS } from "@/core/storageConstants";

const PROOF = "proof-token-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const CODE = "482916";

function apiError(
  status: number,
  data: Record<string, unknown>,
  message = "Server message"
) {
  return new ApiError(status, message, { message, ...data });
}

function resetStore(overrides: Partial<ReturnType<typeof useAppStore.getState>> = {}) {
  useAppStore.setState({
    currentUser: null,
    accountKeyTrusted: false,
    accountKeyOwnerEmail: null,
    accountKeyOwnerId: null,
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
    emailSheet: null,
    ...overrides,
  });
}

/** Submits name + email on the welcome screen and returns once the code step is up. */
async function reachCodeStep(onSuccess = vi.fn()) {
  render(<WelcomeEntryView initialMode="new" onSuccess={onSuccess} />);
  fireEvent.change(screen.getByLabelText("Your name"), {
    target: { value: "Alice" },
  });
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "alice@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByLabelText("6-digit code");
  return onSuccess;
}

function enterCode(code = CODE) {
  fireEvent.change(screen.getByLabelText("6-digit code"), {
    target: { value: code },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  queryClient.clear();
  await clearAllDeviceKeys();
  vi.restoreAllMocks();
  resetStore();
  vi.spyOn(api, "requestEmailCode").mockResolvedValue({
    sent: true,
    expiresInSeconds: 600,
    resendAfterSeconds: 60,
  });
  vi.spyOn(api, "verifyEmailCode").mockResolvedValue({
    emailProofToken: PROOF,
    expiresInSeconds: 900,
  });
  vi.spyOn(api, "getUserGroups").mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sign-up / sign-in with an emailed code", () => {
  it("happy path: shows the code step, verifies, signs in with the proof and stores group keys", async () => {
    const createSpy = vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      _id: "p1",
      name: "Alice",
      email: "alice@example.com",
      keyRegistered: true,
      emailVerified: true,
      created: true,
      replacedDevices: false,
      groups: [{ groupId: "g1", groupSecret: "secret-1" }],
    });
    const onSuccess = await reachCodeStep();

    expect(api.requestEmailCode).toHaveBeenCalledWith(
      "alice@example.com",
      "sign_in"
    );
    expect(
      screen.getByText(/Code sent to/i)
    ).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    const input = screen.getByLabelText("6-digit code");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");
    expect(input).toHaveAttribute("inputmode", "numeric");

    // Pasting a formatted code keeps only the digits.
    fireEvent.paste(input, {
      clipboardData: { getData: () => " 482 916 " },
    });
    expect(input).toHaveValue(CODE);
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(api.verifyEmailCode).toHaveBeenCalledWith(
      "alice@example.com",
      CODE,
      "sign_in"
    );
    expect(createSpy).toHaveBeenCalledWith(
      "Alice",
      "alice@example.com",
      expect.anything(),
      expect.any(String),
      LEGAL_VERSION,
      { emailProofToken: PROOF, replaceExistingDevices: false }
    );
    const st = useAppStore.getState();
    expect(st.currentUser?.id).toBe("p1");
    expect(st.accountKeyTrusted).toBe(true);
    expect(st.tokens.g1).toMatchObject({
      keyRegistered: true,
      trustedForAccount: true,
      personId: "p1",
    });
  });

  it("wrong code shows how many attempts remain and clears the input", async () => {
    vi.spyOn(api, "verifyEmailCode").mockRejectedValue(
      apiError(400, { code: "EMAIL_CODE_INVALID", attemptsRemaining: 3 })
    );
    await reachCodeStep();
    enterCode("000000");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That code isn't right. 3 tries left."
    );
    expect(screen.getByLabelText("6-digit code")).toHaveValue("");
  });

  it("expired code asks for a new one", async () => {
    vi.spyOn(api, "verifyEmailCode").mockRejectedValue(
      apiError(400, { code: "EMAIL_CODE_EXPIRED" })
    );
    await reachCodeStep();
    enterCode();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That code has expired. Request a new one."
    );
  });

  it("requiresDeviceApproval continues into the existing approval flow", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      keyRegistered: false,
      requiresDeviceApproval: true,
    });
    const approval = vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req1",
      code: "654321",
      pollToken: "poll",
    });
    const onSuccess = await reachCodeStep();
    enterCode();
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(approval).toHaveBeenCalledWith(
      "alice@example.com",
      expect.anything(),
      expect.any(String)
    );
    const st = useAppStore.getState();
    expect(st.approvalStatus).toBe("waiting");
    expect(st.accountKeyTrusted).toBe(false);
    expect(st.pendingApprovalRequest?.requestId).toBe("req1");
  });

  it("409 other devices: explains the consequences, then retries with the SAME proof and replaceExistingDevices", async () => {
    const createSpy = vi
      .spyOn(api, "createOrFindUser")
      .mockRejectedValueOnce(
        apiError(409, {
          code: "EMAIL_ACCOUNT_HAS_OTHER_DEVICES",
          otherDeviceCount: 2,
          passkeyCount: 1,
          hasRecoveryCodes: true,
        })
      )
      .mockResolvedValueOnce({
        _id: "p1",
        name: "Alice",
        email: "alice@example.com",
        keyRegistered: true,
        emailVerified: true,
        replacedDevices: true,
        groups: [],
      });
    const onSuccess = await reachCodeStep();
    enterCode();

    const confirm = await screen.findByTestId("email-other-devices");
    expect(confirm).toHaveTextContent("is active on 2 other devices");
    // The destructive option stays hidden until explicitly chosen.
    expect(confirm).not.toHaveTextContent("UPI ID is cleared");
    expect(
      screen.queryByRole("button", { name: "Sign out others and continue" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Approve from another device/ })
    ).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "Sign out other devices instead" })
    );
    expect(screen.getByText(/UPI ID is cleared/)).toBeInTheDocument();
    expect(screen.getByText(/passkeys, backup codes and any recovery email stop working/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Sign out others and continue" })
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(createSpy.mock.calls[1][5]).toEqual({
      emailProofToken: PROOF,
      replaceExistingDevices: true,
    });
    // The proof was not re-requested: the code was verified exactly once.
    expect(api.verifyEmailCode).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().accountKeyTrusted).toBe(true);
  });

  it("409 other devices: 'Approve from another device' uses the existing approval flow without a proof", async () => {
    const createSpy = vi
      .spyOn(api, "createOrFindUser")
      .mockRejectedValueOnce(
        apiError(409, {
          code: "EMAIL_ACCOUNT_HAS_OTHER_DEVICES",
          otherDeviceCount: 1,
          passkeyCount: 0,
          hasRecoveryCodes: false,
        })
      )
      .mockResolvedValueOnce({ keyRegistered: false });
    const approval = vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "req2",
      code: "111222",
      pollToken: "poll2",
    });
    const onSuccess = await reachCodeStep();
    enterCode();
    fireEvent.click(
      await screen.findByRole("button", { name: /Approve from another device/ })
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(createSpy.mock.calls[1][5]).toBeUndefined();
    expect(approval).toHaveBeenCalled();
    expect(useAppStore.getState().pendingApprovalRequest?.requestId).toBe("req2");
  });

  it("an expired proof (EMAIL_PROOF_INVALID) returns to the code step", async () => {
    vi.spyOn(api, "createOrFindUser").mockRejectedValue(
      apiError(400, { code: "EMAIL_PROOF_INVALID" })
    );
    await reachCodeStep();
    enterCode();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That verification expired. Request a new code to continue."
    );
    expect(screen.getByLabelText("6-digit code")).toBeInTheDocument();
  });

  it("falls back to the old sign-up flow when the backend has no email codes (404)", async () => {
    vi.spyOn(api, "requestEmailCode").mockRejectedValue(
      new ApiError(404, "That item could not be found.", {})
    );
    const createSpy = vi
      .spyOn(api, "createOrFindUser")
      .mockResolvedValue({ keyRegistered: false });
    vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
      requiresApproval: true,
      hasRegisteredDevices: true,
      requestId: "legacy",
      code: "999999",
      pollToken: "p",
    });
    const onSuccess = vi.fn();
    render(<WelcomeEntryView initialMode="new" onSuccess={onSuccess} />);
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Alice" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alice@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(screen.queryByLabelText("6-digit code")).not.toBeInTheDocument();
    expect(api.verifyEmailCode).not.toHaveBeenCalled();
    expect(createSpy).toHaveBeenCalledWith(
      "Alice",
      "alice@example.com",
      expect.anything(),
      expect.any(String),
      LEGAL_VERSION,
      undefined
    );
  });

  it("a send failure stays on the form with a readable message", async () => {
    vi.spyOn(api, "requestEmailCode").mockRejectedValue(
      apiError(503, { code: "EMAIL_SEND_FAILED" })
    );
    render(<WelcomeEntryView initialMode="new" />);
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Alice" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alice@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't send the code"
    );
    expect(screen.queryByLabelText("6-digit code")).not.toBeInTheDocument();
  });

  it("a recent send (cooldown) still opens the code step with the countdown", async () => {
    vi.spyOn(api, "requestEmailCode").mockRejectedValue(
      apiError(429, { code: "EMAIL_CODE_COOLDOWN", retryAfterSeconds: 42 })
    );
    await reachCodeStep();
    expect(
      screen.getByRole("button", { name: "Resend (42s)" })
    ).toBeDisabled();
  });

  it("'Change email' returns to the details form", async () => {
    await reachCodeStep();
    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    expect(screen.getByLabelText("Email address")).toHaveValue("alice@example.com");
    expect(screen.queryByLabelText("6-digit code")).not.toBeInTheDocument();
  });
});

describe("resend countdown", () => {
  it("disables Resend until resendAfterSeconds elapses, then requests a fresh code", async () => {
    vi.useFakeTimers();
    render(
      <EmailCodeFlow
        email="alice@example.com"
        purpose="sign_in"
        initialCooldownSeconds={60}
        finish={async () => {}}
        onComplete={() => {}}
        onChangeEmail={() => {}}
      />
    );
    expect(
      screen.getByRole("button", { name: "Resend (60s)" })
    ).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(
      screen.getByRole("button", { name: "Resend (30s)" })
    ).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    const resend = screen.getByRole("button", { name: "Resend" });
    expect(resend).toBeEnabled();

    vi.mocked(api.requestEmailCode).mockResolvedValueOnce({
      sent: true,
      expiresInSeconds: 600,
      resendAfterSeconds: 45,
    });
    await act(async () => {
      fireEvent.click(resend);
    });
    expect(api.requestEmailCode).toHaveBeenCalledWith(
      "alice@example.com",
      "sign_in"
    );
    expect(screen.getByText("We sent you a new code.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Resend (45s)" })
    ).toBeDisabled();
  });
});

describe("verify-email banner for signed-in accounts", () => {
  beforeEach(async () => {
    await exportAccountPublicKeyJwk();
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
      tokens: {
        g1: { keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
    });
  });

  it("offers verification, runs the verify_email code flow and then hides the banner", async () => {
    vi.spyOn(api, "getMyEmailVerification").mockResolvedValue({
      emailVerified: false,
      emailVerifiedAt: null,
    });
    const confirm = vi
      .spyOn(api, "confirmMyEmailVerification")
      .mockResolvedValue({
        emailVerified: true,
        emailVerifiedAt: "2026-12-14T10:00:00.000Z",
      });
    const unlock = vi
      .spyOn(api, "unlockInvitedGroups")
      .mockResolvedValue({ groups: [{ groupId: "g2", groupSecret: "s2" }] });

    render(
      <>
        <EmailVerificationBanner />
        <EmailVerificationSheet />
      </>
    );
    expect(
      await screen.findByText("Verify your email to unlock groups you're invited to.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Verify email" }));
    await screen.findByLabelText("6-digit code");
    expect(api.requestEmailCode).toHaveBeenCalledWith(
      "alice@example.com",
      "verify_email"
    );
    // The email belongs to the account: no "different email" escape hatch.
    expect(
      screen.queryByRole("button", { name: "Change email" })
    ).not.toBeInTheDocument();

    enterCode();
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(api.verifyEmailCode).toHaveBeenCalledWith(
      "alice@example.com",
      CODE,
      "verify_email"
    );
    expect(confirm.mock.calls[0][0]).toBe(PROOF);
    await waitFor(() => expect(unlock).toHaveBeenCalled());
    await waitFor(() =>
      expect(useAppStore.getState().tokens.g2).toMatchObject({
        keyRegistered: true,
        trustedForAccount: true,
      })
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId("email-verification-banner")
      ).not.toBeInTheDocument()
    );
    expect(useAppStore.getState().emailSheet).toBeNull();
  });

  it("shows no banner when the account is already verified", async () => {
    vi.spyOn(api, "getMyEmailVerification").mockResolvedValue({
      emailVerified: true,
      emailVerifiedAt: "2026-12-01T00:00:00.000Z",
    });
    render(<EmailVerificationBanner />);
    await waitFor(() =>
      expect(api.getMyEmailVerification).toHaveBeenCalled()
    );
    expect(
      screen.queryByTestId("email-verification-banner")
    ).not.toBeInTheDocument();
  });

  it("treats 404 (old backend) as 'feature not available': no banner", async () => {
    vi.spyOn(api, "getMyEmailVerification").mockRejectedValue(
      new ApiError(404, "That item could not be found.", {})
    );
    render(<EmailVerificationBanner />);
    await waitFor(() =>
      expect(api.getMyEmailVerification).toHaveBeenCalled()
    );
    await waitFor(() =>
      expect(
        queryClient.getQueryData(queryKeys.accountEmailVerification("u1"))
      ).toMatchObject({ available: false })
    );
    expect(
      screen.queryByTestId("email-verification-banner")
    ).not.toBeInTheDocument();
  });
});

describe("group-only devices (claim / invite link) upgrade by verifying the email", () => {
  it("offers 'verify to use Splitr fully' and upgrades with the same device key", async () => {
    const jwk = await exportAccountPublicKeyJwk();
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: false,
      tokens: {
        g1: { keyRegistered: true, trustedForAccount: false, personId: "u1" },
      },
    });
    const getSpy = vi.spyOn(api, "getMyEmailVerification");
    const createSpy = vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      _id: "u1",
      name: "Alice",
      email: "alice@example.com",
      keyRegistered: true,
      emailVerified: true,
      groups: [
        { groupId: "g1", groupSecret: "s1" },
        { groupId: "g9", groupSecret: "s9" },
      ],
    });

    render(
      <>
        <EmailVerificationBanner />
        <EmailVerificationSheet />
      </>
    );
    expect(
      await screen.findByText("Verify your email to use Splitr fully")
    ).toBeInTheDocument();
    // A group-only key can't sign account requests: never call the signed endpoint.
    expect(getSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Verify email" }));
    await screen.findByLabelText("6-digit code");
    expect(api.requestEmailCode).toHaveBeenCalledWith(
      "alice@example.com",
      "sign_in"
    );
    enterCode();
    await waitFor(() => expect(createSpy).toHaveBeenCalled());
    expect(createSpy.mock.calls[0][2]).toEqual(jwk);
    expect(createSpy.mock.calls[0][5]).toEqual({
      emailProofToken: PROOF,
      replaceExistingDevices: false,
    });
    await waitFor(() =>
      expect(useAppStore.getState().tokens.g9?.trustedForAccount).toBe(true)
    );
    const st = useAppStore.getState();
    expect(st.accountKeyTrusted).toBe(true);
    expect(st.tokens.g1.trustedForAccount).toBe(true);
  });
});

describe("locked groups", () => {
  it("renders a group the email can't open yet as locked with a verify affordance", () => {
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
      tokens: {
        g1: { keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
    });
    const groups: Group[] = [
      { id: "g1", name: "Flat", category: "rent", memberIds: ["u1"] },
      {
        id: "g2",
        name: "Goa trip",
        category: "trip",
        memberIds: ["u1", "u2"],
        emailVerificationRequired: true,
      },
    ];
    render(
      <DashboardView
        groups={groups}
        people={[{ id: "u1", name: "Alice", email: "alice@example.com" }]}
        expenses={[]}
        settlements={[]}
        hasTrustedAccountAccess={true}
        onNewGroup={() => {}}
      />
    );
    expect(screen.getByText("Verify email to open")).toBeInTheDocument();
    expect(screen.getByText(/Verify your email to open/)).toBeInTheDocument();

    fireEvent.click(screen.getByText("Goa trip"));
    expect(useAppStore.getState().emailSheet).toBe("verify");
    // It did not try to open the locked group.
    expect(useAppStore.getState().activeGroupId).toBeNull();
  });
});

describe("join / re-issue errors", () => {
  it("join while signed out says to sign in first and never calls the API", async () => {
    resetStore();
    useAppStore.getState().setGroupTokens("g1", { groupSecret: "sec" });
    const join = vi.spyOn(api, "joinGroup");
    await expect(
      useAppStore.getState().joinGroupViaInvite("g1", "Bob", "bob@example.com")
    ).rejects.toThrow(/Sign in to Splitr first/);
    expect(join).not.toHaveBeenCalled();
  });

  it("signed join sends the signed-in account identity and the invite secret", async () => {
    await exportAccountPublicKeyJwk();
    resetStore({
      currentUser: { id: "u1", name: "Bob", email: "bob@example.com" },
      accountKeyTrusted: true,
    });
    useAppStore.getState().setGroupTokens("g1", { groupSecret: "sec" });
    const join = vi.spyOn(api, "joinGroup").mockResolvedValue({
      personId: "u1",
      person: { _id: "u1", name: "Bob", email: "bob@example.com" },
      trustedForAccount: true,
    } as never);
    await useAppStore.getState().joinGroupViaInvite("g1", "Bob", "bob@example.com");
    expect(join).toHaveBeenCalledWith(
      "g1",
      expect.objectContaining({ email: "bob@example.com" }),
      "sec",
      expect.objectContaining({ personId: "u1" })
    );
  });

  it("JOIN_ACCOUNT_MISMATCH tells the user to sign in to the account that owns the email", async () => {
    await exportAccountPublicKeyJwk();
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
    });
    useAppStore.getState().setGroupTokens("g1", { groupSecret: "sec" });
    vi.spyOn(api, "joinGroup").mockRejectedValue(
      apiError(409, { code: "JOIN_ACCOUNT_MISMATCH" }, "mismatch")
    );
    await expect(
      useAppStore.getState().joinGroupViaInvite("g1", "Bob", "bob@example.com")
    ).rejects.toMatchObject({
      code: "JOIN_NEEDS_SIGN_IN",
      message: expect.stringMatching(/Sign in to join/),
    });
  });

  it("re-issuing is open to any member; a 429 shows the retry time", async () => {
    resetStore({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      tokens: {
        g1: { keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
    });
    vi.spyOn(api, "inviteMember").mockRejectedValue(
      apiError(
        429,
        { code: "INVITE_REISSUE_RATE_LIMITED", retryAfterSeconds: 600 },
        "Too many"
      )
    );
    await expect(
      useAppStore.getState().sendMemberInvite("g1", "p2", "Bob")
    ).rejects.toThrow(/minute|try again/i);
  });
});

describe("secrets never persist", () => {
  it("keeps the code and proof token out of every storage and out of the persisted store shape", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      _id: "p1",
      name: "Alice",
      email: "alice@example.com",
      keyRegistered: true,
      emailVerified: true,
      groups: [],
    });
    const onSuccess = await reachCodeStep();
    enterCode();
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());

    const dump = (s: Storage) =>
      Object.keys(s)
        .map((k) => `${k}=${s.getItem(k)}`)
        .join("\n");
    for (const blob of [dump(localStorage), dump(sessionStorage)]) {
      expect(blob).not.toContain(PROOF);
      expect(blob).not.toContain(CODE);
    }
    const persisted = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE) ?? "{}"
    ) as { state?: Record<string, unknown> };
    expect(Object.keys(persisted.state ?? {})).not.toContain("emailSheet");
    expect(JSON.stringify(persisted)).not.toMatch(/proof|emailProofToken/i);
    // And the in-memory store never holds them either.
    expect(JSON.stringify(useAppStore.getState().tokens)).not.toContain(PROOF);
  });

  it("scrubs code / emailProofToken fields from anything that reaches logs or Sentry", () => {
    const out = JSON.stringify(
      redact({
        code: CODE,
        emailProofToken: PROOF,
        body: { emailProofToken: PROOF, code: CODE, email: "a@b.com" },
        message: `verify failed code=${CODE} emailProofToken=${PROOF}`,
      })
    );
    expect(out).not.toContain(PROOF);
    expect(out).not.toContain(CODE);
    expect(out).not.toContain("a@b.com");
  });
});
