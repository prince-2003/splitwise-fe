import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebAuthnError } from "@simplewebauthn/browser";
import * as simpleWebAuthn from "@simplewebauthn/browser";
import { api } from "@/core/apiClient";
import {
  clearAllDeviceKeys,
  exportAccountPublicKeyJwk,
  getAccountKeyKid,
} from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { useAppStore } from "@/core/store";
import {
  formatRecoveryCodeInput,
  isPasskeyCancelledError,
  loginWithPasskey,
  recoverAccountWithBackupCode,
  registerDevicePasskey,
} from "@/utils/accountRecovery";

vi.mock("@simplewebauthn/browser", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@simplewebauthn/browser")>();
  return {
    ...actual,
    startRegistration: vi.fn(),
    startAuthentication: vi.fn(),
    browserSupportsWebAuthn: vi.fn(() => true),
  };
});

describe("accountRecovery utilities & cross-user isolation", () => {
  beforeEach(async () => {
    localStorage.clear();
    queryClient.clear();
    await clearAllDeviceKeys();
    useAppStore.setState({
      currentUser: null,
      accountKeyTrusted: false,
      accountKeyOwnerEmail: null,
      tokens: {},
      pendingQueue: [],
      conflicts: [],
      simplifyDebts: true,
      activeNav: "dashboard",
      activeGroupId: null,
      isSyncingQueue: false,
      syncingGroupIds: [],
      isOnline: true,
      toasts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
    });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("formats recovery codes as uppercase XXXX-XXXX-XXXX", () => {
    expect(formatRecoveryCodeInput("ab12 cd34 ef56")).toBe("AB12-CD34-EF56");
    expect(formatRecoveryCodeInput("ab12-cd34-ef56-extra")).toBe(
      "AB12-CD34-EF56"
    );
    expect(formatRecoveryCodeInput("a1b2c")).toBe("A1B2-C");
  });

  it("identifies WebAuthn user cancellation errors calmly including wrapped causes", () => {
    const domNotAllowed = new Error("User cancelled");
    domNotAllowed.name = "NotAllowedError";
    expect(isPasskeyCancelledError(domNotAllowed)).toBe(true);

    const wrappedNotAllowed = new WebAuthnError({
      message: "The operation either timed out or was not allowed.",
      code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
      cause: domNotAllowed,
    });
    expect(isPasskeyCancelledError(wrappedNotAllowed)).toBe(true);

    const aborted = new WebAuthnError({
      message: "Aborted",
      code: "ERROR_CEREMONY_ABORTED",
      cause: new Error("aborted"),
    });
    expect(isPasskeyCancelledError(aborted)).toBe(true);

    expect(isPasskeyCancelledError(new Error("Network error"))).toBe(false);
  });

  it("isolates ACCOUNT_KEY_SLOT before loginWithPasskey when another user has trusted tokens", async () => {
    await exportAccountPublicKeyJwk();
    const oldKid = await getAccountKeyKid();

    useAppStore.setState({
      currentUser: { id: "u_old", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
      tokens: {
        g_old: {
          groupSecret: "sec-old",
          keyRegistered: true,
          trustedForAccount: true,
          personId: "u_old",
        },
      },
    });

    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValueOnce({
      challengeId: "chg_1",
      options: { challenge: "abc" },
    });
    vi.mocked(simpleWebAuthn.startAuthentication).mockResolvedValueOnce({
      id: "cred_1",
      rawId: "cred_1",
      response: {
        clientDataJSON: "cd",
        authenticatorData: "ad",
        signature: "sig",
      },
      clientExtensionResults: {},
      type: "public-key",
    });
    const verifySpy = vi
      .spyOn(api, "verifyPasskeyLogin")
      .mockResolvedValueOnce({
        personId: "u_new",
        name: "Bob",
        email: "bob@example.com",
        passkeyBackedUp: true,
        groups: [{ groupId: "g_bob", groupSecret: "sec-bob" }],
      });

    await loginWithPasskey("bob@example.com");

    const newKid = await getAccountKeyKid();
    expect(oldKid).toBeTruthy();
    expect(newKid).toBeTruthy();
    expect(newKid).not.toBe(oldKid);

    expect(verifySpy).toHaveBeenCalledTimes(1);
    const st = useAppStore.getState();
    expect(st.currentUser).toEqual({
      id: "u_new",
      name: "Bob",
      email: "bob@example.com",
    });
    expect(st.accountKeyTrusted).toBe(true);
    expect(st.tokens.g_old).toBeUndefined();
    expect(st.tokens.g_bob).toMatchObject({
      keyRegistered: true,
      trustedForAccount: true,
      personId: "u_new",
    });
    expect(st.tokens.g_bob.groupSecret).toBeUndefined();
  });

  it("isolates ACCOUNT_KEY_SLOT when switching to a different email during backup code recovery", async () => {
    await exportAccountPublicKeyJwk();
    const oldKid = await getAccountKeyKid();

    useAppStore.setState({
      currentUser: { id: "u_alice", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: false,
      tokens: {},
      pendingApprovalRequest: { requestId: "req_1", code: "123456" },
      approvalStatus: "waiting",
    });

    const recoverSpy = vi
      .spyOn(api, "recoverWithRecoveryCode")
      .mockResolvedValueOnce({
        personId: "u_bob",
        name: "Bob",
        email: "bob@example.com",
        remainingRecoveryCodes: 2,
        groups: [{ groupId: "g_bob", groupSecret: "sec-bob" }],
      });

    await recoverAccountWithBackupCode("bob@example.com", "ab12 cd34 ef56");

    const newKid = await getAccountKeyKid();
    expect(newKid).not.toBe(oldKid);
    expect(recoverSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "bob@example.com",
        code: "AB12-CD34-EF56",
      })
    );
    const st = useAppStore.getState();
    expect(st.currentUser?.id).toBe("u_bob");
    expect(st.pendingApprovalRequest).toBeNull();
    expect(
      st.toasts.some((t) => t.message.includes("2 codes left"))
    ).toBe(true);
  });

  it("keeps pending user on DeviceVerifyView when passkey login is cancelled for same email", async () => {
    useAppStore.setState({
      currentUser: { id: "u_alice", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: false,
      tokens: {},
      pendingApprovalRequest: { requestId: "req_1", code: "654321" },
      approvalStatus: "waiting",
    });

    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValueOnce({
      challengeId: "chg_cancel",
      options: { challenge: "abc" },
    });
    const cancelErr = new Error("User aborted");
    cancelErr.name = "NotAllowedError";
    vi.mocked(simpleWebAuthn.startAuthentication).mockRejectedValueOnce(
      cancelErr
    );

    await expect(loginWithPasskey("alice@example.com")).rejects.toThrow();

    const st = useAppStore.getState();
    expect(st.currentUser?.id).toBe("u_alice");
    expect(st.pendingApprovalRequest?.requestId).toBe("req_1");
  });

  it("registers a device passkey and invalidates accountPasskeys query", async () => {
    vi.spyOn(api, "getPasskeyRegisterOptions").mockResolvedValueOnce({
      challengeId: "reg_1",
      options: {
        rp: { name: "Splitr", id: "localhost" },
        user: { id: "dTE", name: "alice@example.com", displayName: "Alice" },
        challenge: "xyz",
        pubKeyCredParams: [{ alg: -7, type: "public-key" }],
      },
    });
    vi.mocked(simpleWebAuthn.startRegistration).mockResolvedValueOnce({
      id: "cred_new",
      rawId: "cred_new",
      response: {
        clientDataJSON: "cd",
        attestationObject: "ao",
      },
      clientExtensionResults: {},
      type: "public-key",
    });
    const verifyRegSpy = vi
      .spyOn(api, "verifyPasskeyRegistration")
      .mockResolvedValueOnce({
        verified: true,
        passkey: {
          credentialId: "cred_new",
          label: "Chrome · Windows",
          backedUp: true,
          createdAt: "2026-12-05T00:00:00.000Z",
        },
      });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const res = await registerDevicePasskey("u1");
    expect(res.verified).toBe(true);
    expect(verifyRegSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        challengeId: "reg_1",
        response: expect.objectContaining({ id: "cred_new" }),
      }),
      "u1",
      expect.any(String)
    );
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["account", "u1", "passkeys"],
      exact: true,
    });
  });

  it("rotates orphaned key slot on signed-out loginWithPasskey when another key exists in IndexedDB", async () => {
    await exportAccountPublicKeyJwk();
    const orphanedKid = await getAccountKeyKid();

    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValueOnce({
      challengeId: "chg_orphan",
      options: { challenge: "abc" },
    });
    vi.mocked(simpleWebAuthn.startAuthentication).mockResolvedValueOnce({
      id: "cred_bob",
      rawId: "cred_bob",
      response: {
        clientDataJSON: "cd",
        authenticatorData: "ad",
        signature: "sig",
      },
      clientExtensionResults: {},
      type: "public-key",
    });
    vi.spyOn(api, "verifyPasskeyLogin").mockResolvedValueOnce({
      personId: "u_bob",
      name: "Bob",
      email: "bob@example.com",
      passkeyBackedUp: true,
      groups: [],
    });

    await loginWithPasskey();
    const freshKid = await getAccountKeyKid();
    expect(freshKid).not.toBeNull();
    expect(freshKid).not.toBe(orphanedKid);
  });

  it("keeps the same ACCOUNT_KEY_SLOT kid when a pending user authenticates with their own passkey (prevents 3rd ghost device)", async () => {
    await exportAccountPublicKeyJwk();
    const sameDeviceKid = await getAccountKeyKid();

    useAppStore.setState({
      currentUser: { id: "u_alice", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: false,
      accountKeyOwnerEmail: "alice@example.com",
      tokens: {},
      pendingApprovalRequest: { requestId: "req_1", code: "123456" },
      approvalStatus: "waiting",
    });

    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValueOnce({
      challengeId: "chg_same",
      options: { challenge: "abc" },
    });
    vi.mocked(simpleWebAuthn.startAuthentication).mockResolvedValueOnce({
      id: "cred_alice",
      rawId: "cred_alice",
      response: {
        clientDataJSON: "cd",
        authenticatorData: "ad",
        signature: "sig",
      },
      clientExtensionResults: {},
      type: "public-key",
    });
    vi.spyOn(api, "verifyPasskeyLogin").mockResolvedValueOnce({
      personId: "u_alice",
      name: "Alice",
      email: "alice@example.com",
      passkeyBackedUp: true,
      groups: [],
    });

    await loginWithPasskey("alice@example.com");

    const kidAfterPasskey = await getAccountKeyKid();
    expect(kidAfterPasskey).toBe(sameDeviceKid);
    const st = useAppStore.getState();
    expect(st.accountKeyTrusted).toBe(true);
    expect(st.pendingApprovalRequest).toBeNull();
    expect(st.accountKeyOwnerEmail).toBe("alice@example.com");
  });

  it("rotates ACCOUNT_KEY_SLOT to a brand-new ECDSA P-256 kid on discoverable loginWithPasskey(undefined) when prior accountKeyOwnerEmail is set", async () => {
    await exportAccountPublicKeyJwk();
    const aliceKid = await getAccountKeyKid();

    // Simulate Alice having signed out via logoutUser() (retained key + accountKeyOwnerEmail)
    useAppStore.setState({
      currentUser: null,
      accountKeyTrusted: false,
      accountKeyOwnerEmail: "alice@example.com",
      tokens: {
        g_alice: {
          groupSecret: "sec-alice",
          keyRegistered: true,
          trustedForAccount: true,
          personId: "u_alice",
        },
      },
    });

    vi.spyOn(api, "getPasskeyLoginOptions").mockResolvedValueOnce({
      challengeId: "chg_discoverable",
      options: { challenge: "abc" },
    });
    vi.mocked(simpleWebAuthn.startAuthentication).mockResolvedValueOnce({
      id: "cred_bob",
      rawId: "cred_bob",
      response: {
        clientDataJSON: "cd",
        authenticatorData: "ad",
        signature: "sig",
      },
      clientExtensionResults: {},
      type: "public-key",
    });
    const verifySpy = vi
      .spyOn(api, "verifyPasskeyLogin")
      .mockResolvedValueOnce({
        personId: "u_bob",
        name: "Bob",
        email: "bob@example.com",
        passkeyBackedUp: true,
        groups: [{ groupId: "g_bob", groupSecret: "sec-bob" }],
      });

    await loginWithPasskey(undefined);

    const bobKid = await getAccountKeyKid();
    expect(aliceKid).toBeTruthy();
    expect(bobKid).toBeTruthy();
    expect(bobKid).not.toBe(aliceKid);
    expect(verifySpy).toHaveBeenCalledTimes(1);

    const st = useAppStore.getState();
    expect(st.currentUser?.id).toBe("u_bob");
    expect(st.accountKeyOwnerEmail).toBe("bob@example.com");
    expect(st.tokens.g_alice).toBeUndefined();
    expect(st.tokens.g_bob).toMatchObject({
      keyRegistered: true,
      personId: "u_bob",
    });
    expect(st.tokens.g_bob.groupSecret).toBeUndefined();
  });
});
