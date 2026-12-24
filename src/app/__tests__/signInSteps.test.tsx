import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as webAuthn from "@simplewebauthn/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { api, ApiError } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk, getAccountKeyKid } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useAppStore } from "@/store";

vi.mock("@/lib/deviceAuthWs", () => ({ connectDeviceAuthWs: vi.fn(() => () => {}) }));
const support = vi.hoisted(() => ({ email: "" }));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  get SUPPORT_EMAIL() {
    return support.email;
  },
}));
vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/browser")>()),
  startAuthentication: vi.fn(),
  browserSupportsWebAuthn: vi.fn(() => true),
}));

// The first screen of a file waits for its lazy chunks.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 15_000 });

// Not restored after a test: a late request must never reach a real server.
globalThis.fetch = vi.fn(async () => Response.json({}, { status: 500 }));

const EMAIL = "asha@example.com";
const RECOVERY = "ravi@example.com";
const SENT = { sent: true, expiresInSeconds: 600, resendAfterSeconds: 60 };
const SESSION = { personId: "u1", name: "Asha", email: EMAIL, groups: [] };
const st = () => useAppStore.getState();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

let approval: ReturnType<typeof vi.spyOn>;
let sendCode: ReturnType<typeof vi.spyOn>;
let signInWithCode: ReturnType<typeof vi.spyOn>;
let devices: { kid: string; label: string; addedAt: string | null }[];

/** What the server says once the emailed code is right: in, or one more step. */
const codeSignsIn = () =>
  signInWithCode.mockResolvedValue({ _id: "u1", name: "Asha", email: EMAIL, keyRegistered: true, emailVerified: true, created: false, groups: [] });
const codeNeedsMore = (has: Partial<Record<"passkey" | "backupCode" | "recoveryEmail" | "otherDevice", boolean>>) =>
  signInWithCode.mockResolvedValue({
    keyRegistered: false,
    requiresDeviceApproval: true,
    oneMoreStep: { passkey: false, backupCode: false, recoveryEmail: false, otherDevice: false, ...has },
  });

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  localStorage.setItem("splitr_onboarded", "1");
  queryClient.clear();
  await clearAllDeviceKeys();
  devices = [];
  vi.mocked(webAuthn.browserSupportsWebAuthn).mockReturnValue(true);
  useAppStore.setState({
    currentUser: null, accountKeyTrusted: false, accountKeyOwnerEmail: null, accountKeyOwnerId: null,
    accountKids: {}, unconfirmedAccountId: null, oneMoreStep: null, askAboutOldDevice: false,
    rememberedAccounts: {}, tokens: {}, pendingQueue: [], conflicts: [], heldChanges: {},
    activeNav: "dashboard", activeGroupId: null, isOnline: true, toasts: [],
    pendingApprovalRequest: null, approvalStatus: null, pendingClaim: null, pendingJoinGroupId: null, devicePicker: null,
  });
  vi.spyOn(api, "getUserGroups").mockResolvedValue([]);
  vi.spyOn(api, "listAccountDevices").mockImplementation(async () => devices);
  sendCode = vi.spyOn(api, "requestEmailCode").mockResolvedValue(SENT);
  vi.spyOn(api, "verifyEmailCode").mockResolvedValue({ emailProofToken: "proof", expiresInSeconds: 900 });
  signInWithCode = vi.spyOn(api, "createOrFindUser");
  approval = vi.spyOn(api, "requestDeviceApproval").mockResolvedValue({
    requiresApproval: true, hasRegisteredDevices: true, requestId: "req1", code: "123456", pollToken: "poll",
  });
  vi.spyOn(api, "getDeviceApprovalStatus").mockResolvedValue({ status: "pending" } as never);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const openApp = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  );

/** Sign in screen -> "Try another way" -> email -> step 1, approve on another device. */
async function toApproval() {
  openApp();
  fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
  fireEvent.click(await screen.findByRole("button", { name: "Try another way" }));
  type("Email address", EMAIL);
  await click("Continue");
  await heading("Approve on another device");
}
async function enterEmailedCode() {
  await click("Email me a code instead");
  fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "482916" } });
  await click("Verify");
}
const signedIn = () => waitFor(() => expect(st()).toMatchObject({ accountKeyTrusted: true, currentUser: { id: "u1" } }));

describe("signing in, one step at a time", () => {
  const removeThisBrowser = async (others: typeof devices) => {
    vi.spyOn(api, "cancelAccountLinks").mockResolvedValue({ cancelled: 0 });
    vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined as never);
    useAppStore.setState({ currentUser: { id: "u1", name: "Asha", email: EMAIL }, accountKeyTrusted: true });
    await exportAccountPublicKeyJwk();
    devices = [{ kid: (await getAccountKeyKid())!, label: "This laptop", addedAt: null }, ...others];
    await st().signOutDevice();
  };
  const startSignIn = async () => {
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try another way" }));
    type("Email address", EMAIL);
    await click("Continue");
  };

  it("goes straight to the email code after this browser removed the last device", async () => {
    await removeThisBrowser([]);
    // Signed out of a shared computer: the address itself must not stay behind.
    expect(JSON.stringify(localStorage)).not.toContain(EMAIL);
    await startSignIn();
    await heading("Use your email");
    expect(approval).not.toHaveBeenCalled();
  });

  it("still offers approval first when another device remains", async () => {
    await removeThisBrowser([{ kid: "kid-phone", label: "Phone", addedAt: null }]);
    await startSignIn();
    await heading("Approve on another device");
  });

  it("scenario 2: a new phone with the synced passkey needs only the passkey", async () => {
    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValue({ challengeId: "c1", options: { challenge: "abc" } });
    vi.mocked(webAuthn.startAuthentication).mockResolvedValue({ id: "cred" } as never);
    vi.spyOn(api, "verifyPasskeyLogin").mockResolvedValue({ ...SESSION, passkeyBackedUp: true });
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with passkey" }));
    await signedIn();
    expect(approval).not.toHaveBeenCalled();
    expect(sendCode).not.toHaveBeenCalled();
    expect(st().askAboutOldDevice).toBe(false);
  });

  it("says so when no passkey was used, instead of doing nothing", async () => {
    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValue({ challengeId: "c1", options: { challenge: "abc" } });
    vi.mocked(webAuthn.startAuthentication).mockRejectedValue(Object.assign(new Error("x"), { name: "NotAllowedError" }));
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with passkey" }));
    expect(await screen.findByText(/No passkey was used/)).toBeInTheDocument();
  });

  it("scenario 3: a new laptop is approved from the phone, and no email is sent", async () => {
    await toApproval();
    expect(approval).toHaveBeenCalledTimes(1);
    expect(sendCode).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/123\s*456/);
    await act(() => st().applyApprovedGroups([], "u1"));
    await signedIn();
  });

  it("scenario 5: lost the only phone, nothing set up: an emailed code, then remove the old phone", async () => {
    codeSignsIn();
    const revoke = vi.spyOn(api, "revokeAccountDevice").mockResolvedValue(undefined as never);
    await toApproval();
    await enterEmailedCode();
    await signedIn();
    expect(sendCode).toHaveBeenCalledTimes(1);
    devices = [
      { kid: (await getAccountKeyKid())!, label: "This laptop", addedAt: null },
      { kid: "kid-phone", label: "Old phone", addedAt: "2026-01-01" },
    ];
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.accountDevices("u1") }));

    const sheet = await screen.findByRole("dialog", { name: "Still have your old device?" });
    expect(within(sheet).queryByText("This laptop")).not.toBeInTheDocument();
    devices = devices.slice(0, 1);
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Remove Old phone" })));
    expect(revoke).toHaveBeenCalledWith("kid-phone", "u1", expect.any(String));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Still have your old device?" })).not.toBeInTheDocument());
    expect(st().askAboutOldDevice).toBe(false);
  });

  it("scenario 6: with backup codes, the emailed code asks for one more step and offers only that", async () => {
    codeNeedsMore({ backupCode: true });
    const recover = vi.spyOn(api, "recoverWithRecoveryCode").mockResolvedValue({ ...SESSION, remainingRecoveryCodes: 7 });
    await toApproval();
    await enterEmailedCode();
    await heading("One more step");
    expect(st().toasts.some((t) => /signed in/i.test(t.message))).toBe(false);
    expect(approval).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /passkey|recovery email|other device/i })).not.toBeInTheDocument();
    await click("Use a backup code");
    type("Backup code", "ab12cd34ef56");
    await click("Sign in");
    await signedIn();
    expect(recover).toHaveBeenCalledWith(expect.objectContaining({ email: EMAIL, code: "AB12-CD34-EF56" }));
  });

  const useRecoveryEmail = async () => {
    vi.spyOn(api, "requestRecoverySignIn").mockResolvedValue(SENT);
    vi.spyOn(api, "verifyRecoverySignIn").mockResolvedValue({ recoveryProofToken: "rp", expiresInSeconds: 900 });
    const signIn = vi.spyOn(api, "signInWithRecoveryEmail").mockResolvedValue(SESSION);
    type("Recovery email", RECOVERY);
    await click("Send code");
    fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "222222" } });
    await click("Verify");
    await signedIn();
    expect(signIn).toHaveBeenCalledWith(expect.objectContaining({ email: EMAIL, recoveryEmail: RECOVERY, recoveryProofToken: "rp" }));
  };

  it("scenario 7: with a recovery email, one more step is the code sent there", async () => {
    codeNeedsMore({ recoveryEmail: true });
    await toApproval();
    await enterEmailedCode();
    await heading("One more step");
    await click("Use your recovery email");
    await useRecoveryEmail();
  });

  it("scenario 8: without the main inbox, the main address and the recovery email are enough", async () => {
    await toApproval();
    await click("Email me a code instead");
    await screen.findByLabelText("6-digit code");
    await click("Try another way");
    await heading("Use a backup code");
    await click("Try another way");
    await heading("Use your recovery email");
    await useRecoveryEmail();
    expect(signInWithCode).not.toHaveBeenCalled();
  });

  it.each(["", "help@splitr.example"])("scenarios 9 to 11: the last step is support, and nothing signs in (address %j)", async (address) => {
    support.email = address;
    codeNeedsMore({ passkey: true });
    await toApproval();
    await enterEmailedCode();
    await heading("One more step");
    await click("I can't use any of these");
    await heading("Contact support");
    if (address) expect(screen.getByRole("link", { name: address })).toHaveAttribute("href", `mailto:${address}`);
    else expect(screen.queryByRole("link", { name: /@/ })).not.toBeInTheDocument();
    expect(st().accountKeyTrusted).toBe(false);
  });

  it("scenario 13: without passkeys (in-app browser) sign-in starts with the email and the other steps work", async () => {
    vi.mocked(webAuthn.browserSupportsWebAuthn).mockReturnValue(false);
    codeSignsIn();
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.queryByRole("button", { name: /passkey/i })).not.toBeInTheDocument();
    type("Email address", EMAIL);
    await click("Continue");
    await heading("Approve on another device");
    await enterEmailedCode();
    await signedIn();
  });

  it("scenario 4: after a lost key nothing is sent until a step is chosen", async () => {
    codeSignsIn();
    useAppStore.setState({ currentUser: { id: "u1", name: "Asha", email: EMAIL }, unconfirmedAccountId: "u1" });
    openApp();
    await heading("This browser needs to confirm it's you");
    expect(approval).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /read-only/i })).not.toBeInTheDocument();
    await click("Try another way");
    await heading("Approve on another device");
    expect(approval).toHaveBeenCalledTimes(1);
    expect(sendCode).not.toHaveBeenCalled();
    await enterEmailedCode();
    await signedIn();
  });

  it("signing up with the email of a protected account ends in one more step", async () => {
    codeNeedsMore({ otherDevice: true, passkey: true });
    openApp();
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    type("Your name", "Asha");
    type("Email address", EMAIL);
    await click("Continue");
    fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "482916" } });
    await click("Verify");
    await heading("One more step");
    expect(approval).not.toHaveBeenCalled();
    await click("Approve on another device");
    await heading("Approve on another device");
    expect(approval).toHaveBeenCalledTimes(1);
  });

  it("scenario 14: an invited person with no account sees the invite, then an emailed code lets them in", async () => {
    vi.spyOn(api, "previewClaim").mockResolvedValue({
      personId: "u1", name: "Asha", maskedEmail: "as***@example.com", expiresAt: new Date(Date.now() + 1e6).toISOString(),
    });
    const goa = { _id: "g1", name: "Goa", category: "trip", members: [{ _id: "u1", name: "Asha", email: EMAIL }] };
    vi.spyOn(api, "getGroup").mockResolvedValue(goa as never);
    vi.spyOn(api, "getUserGroups").mockResolvedValue([goa] as never);
    const claim = vi.spyOn(api, "claimMemberToken").mockResolvedValue({
      personId: "u1", person: { _id: "u1", name: "Asha", email: EMAIL }, groups: [{ groupId: "g1", groupSecret: "s" }],
    } as never);
    openApp();
    await act(async () => void (await st().openInviteGroup("g1", "s", "claim-token")));
    expect(await screen.findByText("as***@example.com")).toBeInTheDocument();
    expect(claim).not.toHaveBeenCalled();
    type("Type the full email address", EMAIL);
    await click("Email me a code");
    fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "482916" } });
    await click("Verify");
    await signedIn();
    await waitFor(() => expect(st().tokens.g1).toMatchObject({ keyRegistered: true, personId: "u1" }));
  });

  it("a protected account is offered its own ways in when it accepts an invite by email code", async () => {
    vi.spyOn(api, "claimMemberToken").mockRejectedValue(
      new ApiError(409, "needs more", {
        code: "CLAIM_REQUIRES_DEVICE_APPROVAL",
        oneMoreStep: { passkey: false, backupCode: true, recoveryEmail: false, otherDevice: false },
      })
    );
    useAppStore.setState({
      pendingClaim: { groupId: "g1", claimToken: "t", maskedEmail: "as***@example.com" },
      tokens: { g1: { keyRegistered: false, groupSecret: "s" } },
    });
    openApp();
    await screen.findByLabelText("Type the full email address");
    type("Type the full email address", EMAIL);
    await click("Email me a code");
    fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "482916" } });
    await click("Verify");
    await heading("One more step");
    expect(button("Use a backup code")).toBeInTheDocument();
    expect(approval).not.toHaveBeenCalled();
    expect(st().pendingClaim?.resumeSigned).toBe(true);
  });
});
