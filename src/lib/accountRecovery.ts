import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import { api, ApiError, type NewWayInProof, type RecoveryAttempt } from "@/lib/api";
import {
  exportAccountPublicKeyJwk,
  generateNonce,
  getDeviceLabel,
  hasAccountKey,
} from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useAppStore } from "@/store";

export function isPasskeySupported(): boolean {
  if (typeof window === "undefined") return false;
  return browserSupportsWebAuthn();
}

function isCancellationSignal(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as { name?: unknown; code?: unknown };
  if (
    candidate.name === "NotAllowedError" ||
    candidate.name === "AbortError"
  ) {
    return true;
  }
  if (candidate.code === "ERROR_CEREMONY_ABORTED") {
    return true;
  }
  return false;
}

export function isPasskeyCancelledError(err: unknown): boolean {
  if (isCancellationSignal(err)) return true;
  if (err instanceof WebAuthnError) {
    if (err.code === "ERROR_CEREMONY_ABORTED") return true;
    if (isCancellationSignal(err.cause)) return true;
  }
  if (err && typeof err === "object" && "cause" in err) {
    return isCancellationSignal((err as { cause?: unknown }).cause);
  }
  return false;
}

export function isPasskeyAlreadyRegisteredError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (err instanceof WebAuthnError) {
    if (err.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return true;
  }
  const candidate = err as { name?: unknown; cause?: unknown };
  if (candidate.name === "InvalidStateError") return true;
  if (
    candidate.cause &&
    typeof candidate.cause === "object" &&
    (candidate.cause as { name?: unknown }).name === "InvalidStateError"
  ) {
    return true;
  }
  return false;
}

export function formatRecoveryCodeInput(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 12);
  const parts: string[] = [];
  for (let i = 0; i < cleaned.length; i += 4) {
    parts.push(cleaned.slice(i, i + 4));
  }
  return parts.join("-");
}

/**
 * Keeps `ACCOUNT_KEY_SLOT` stable per browser & same user across all 3 auth doors
 * (OTP approval, Passkey, and Backup Recovery Code) so the device count stays accurate,
 * while rotating keys whenever switching to a different account or clearing an unowned key.
 */
async function ensureIsolatedAccountKeySlot(targetEmail?: string): Promise<void> {
  const st = useAppStore.getState();
  const normalizedTarget = targetEmail?.trim().toLowerCase();
  const ownerEmail =
    st.currentUser?.email?.trim().toLowerCase() ??
    st.accountKeyOwnerEmail?.trim().toLowerCase() ??
    null;

  // Same user re-authenticating on this browser (e.g., OTP -> Passkey/Backup Code or post-logout):
  // Keep existing ACCOUNT_KEY_SLOT so the server updates the same kid instead of creating a 3rd device.
  if (normalizedTarget && ownerEmail && normalizedTarget === ownerEmail) {
    return;
  }

  const hasRegisteredTokens = Object.values(st.tokens).some(
    (t) => !!t.keyRegistered
  );
  const isDiscoverableWithPriorOwner = !normalizedTarget && !!ownerEmail;
  const isDifferentIdentity =
    !!ownerEmail && !!normalizedTarget && normalizedTarget !== ownerEmail;
  const isActiveTrustedSwitch = !!st.currentUser && st.accountKeyTrusted;
  const isOrphanedUnownedKey =
    !st.currentUser && !ownerEmail && !hasRegisteredTokens && (await hasAccountKey());

  if (
    isDiscoverableWithPriorOwner ||
    isDifferentIdentity ||
    isActiveTrustedSwitch ||
    isOrphanedUnownedKey
  ) {
    await st.switchAccountCleanly();
  }
}

/** The account already has one of these: the change needs a passkey or an emailed code too. */
export const needsNewWayInProof = (err: unknown) =>
  err instanceof ApiError && err.data?.code === "ACCOUNT_CHANGE_NEEDS_CODE";

export type PasskeyRegistration = Awaited<ReturnType<typeof api.getPasskeyRegisterOptions>>;

export const startPasskeyRegistration = (personId: string, proof?: NewWayInProof) =>
  api.getPasskeyRegisterOptions(personId, generateNonce(), proof);

export async function confirmWithPasskey(personId: string): Promise<NewWayInProof> {
  const { challengeId, options } = await api.getPasskeyConfirmOptions(personId, generateNonce());
  const assertion = await startAuthentication({ optionsJSON: options });
  return { passkeyProof: { challengeId, assertion } };
}

/** `registration` is from `startPasskeyRegistration`, for when that needed a proof first. */
export async function registerDevicePasskey(personId: string, registration?: PasskeyRegistration) {
  const { challengeId, options } = registration ?? (await startPasskeyRegistration(personId));
  const response = await startRegistration({ optionsJSON: options });
  const res = await api.verifyPasskeyRegistration(
    {
      challengeId,
      response,
      label: getDeviceLabel(),
    },
    personId,
    generateNonce()
  );
  await queryClient.invalidateQueries({
    queryKey: queryKeys.accountPasskeys(personId),
    exact: true,
  });
  return res;
}

export async function removeDevicePasskey(
  personId: string,
  credentialId: string
) {
  const res = await api.removePasskey(
    credentialId,
    personId,
    generateNonce()
  );
  await queryClient.invalidateQueries({
    queryKey: queryKeys.accountPasskeys(personId),
    exact: true,
  });
  return res;
}

export async function loginWithPasskey(email?: string) {
  const trimmedEmail = email?.trim() || undefined;
  const { challengeId, options } = await api.getPasskeyLoginOptions(trimmedEmail);
  const assertion = await startAuthentication({ optionsJSON: options });
  await ensureIsolatedAccountKeySlot(trimmedEmail);
  const publicKeyJwk = await exportAccountPublicKeyJwk();
  const res = await useAppStore.getState().withDeviceChoice((choice) =>
    api.verifyPasskeyLogin({
      challengeId,
      assertion,
      publicKeyJwk,
      deviceLabel: getDeviceLabel(),
      ...choice,
    })
  );
  await useAppStore.getState().hydrateRecoveredSession({
    person: { _id: res.personId, name: res.name, email: res.email },
    groups: res.groups,
    toastMessage: `Signed in as ${res.name}`,
    removedDevice: res.removedDevice,
  });
  return res;
}

export async function generateBackupRecoveryCodes(personId: string, proof?: NewWayInProof) {
  const res = await api.generateRecoveryCodes(personId, generateNonce(), proof);
  await queryClient.invalidateQueries({
    queryKey: queryKeys.accountRecoveryCodes(personId),
    exact: true,
  });
  return res;
}

export async function recoverAccountWithBackupCode(
  email: string,
  code: string
) {
  const trimmedEmail = email.trim();
  const normalizedCode = formatRecoveryCodeInput(code);
  await ensureIsolatedAccountKeySlot(trimmedEmail);
  const publicKeyJwk = await exportAccountPublicKeyJwk();
  const res = await useAppStore.getState().withDeviceChoice((choice) =>
    api.recoverWithRecoveryCode({
      email: trimmedEmail,
      code: normalizedCode,
      publicKeyJwk,
      deviceLabel: getDeviceLabel(),
      ...choice,
    })
  );

  const left = res.remainingRecoveryCodes;
  const toastMessage = `Signed in as ${res.name}. ${left} backup ${left === 1 ? "code" : "codes"} left.${
    left <= 2 ? " Get new ones on the Devices page." : ""
  }`;

  await useAppStore.getState().hydrateRecoveredSession({
    person: { _id: res.personId, name: res.name, email: res.email },
    groups: res.groups,
    toastMessage,
    removedDevice: res.removedDevice,
    askAboutOldDevice: true,
  });

  return res;
}

export async function signInWithRecoveryEmail(
  attempt: RecoveryAttempt & { recoveryProofToken: string }
) {
  await ensureIsolatedAccountKeySlot(attempt.email);
  const publicKeyJwk = await exportAccountPublicKeyJwk();
  const res = await useAppStore.getState().withDeviceChoice((choice) =>
    api.signInWithRecoveryEmail({
      ...attempt,
      publicKeyJwk,
      deviceLabel: getDeviceLabel(),
      ...choice,
    })
  );
  await useAppStore.getState().hydrateRecoveredSession({
    person: { _id: res.personId, name: res.name, email: res.email },
    groups: res.groups,
    toastMessage: `Signed in as ${res.name}`,
    removedDevice: res.removedDevice,
    askAboutOldDevice: true,
  });
  return res;
}

export function downloadRecoveryCodesTxt(email: string, codes: string[]): void {
  const generatedIso = new Date().toISOString();
  const lines = [
    "Splitr: One-Time Backup Recovery Codes",
    "========================================",
    `Account: ${email}`,
    `Generated: ${generatedIso}`,
    "",
    "Each code can be used ONCE to recover your Splitr account on a new device.",
    "Store these codes in a password manager or safe offline location.",
    "Generating a new set invalidates any previous unused codes.",
    "",
    ...codes.map((c, idx) => `${String(idx + 1).padStart(2, " ")}. ${c}`),
    "",
  ];
  const blob = new Blob([lines.join("\n")], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "splitr-recovery-codes.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
