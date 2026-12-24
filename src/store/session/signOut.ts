import { rememberNoDeviceLeft } from "@/lib/noDeviceHint";
import { api } from "@/lib/api";
import {
  clearActiveAccountKeys,
  forgetAccountKey,
  generateNonce,
  getAccountKeyKid,
  hasAccountKey,
} from "@/lib/deviceAuth";
import { clearPersistedQueryCache } from "@/lib/queryClient";
import { clearDraft, STORAGE_KEYS } from "@/lib/storageConstants";
import type { StateCreator } from "zustand";
import { hasTrustedAccountToken } from "@/store/helpers";
import { clearPairingInFlight } from "@/store/pairing";
import type { AppStore, SessionSlice } from "@/store/types";
import { dropPushSubscription } from "@/store/push";
import { signedOutState, rememberActiveAccount } from "@/store/session/shared";

export const createSignOutActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    SessionSlice,
    | "getSignOutOptions"
    | "signOutDevice"
    | "switchAccountCleanly"
  >
> = (set, get) => ({
  getSignOutOptions: async () => {
    const user = get().currentUser;
    if (!user) return { mode: "unavailable", reason: "error" };
    if (!navigator.onLine) return { mode: "unavailable", reason: "offline" };
    const keyReady = await hasAccountKey();
    if (
      !hasTrustedAccountToken(
        get().tokens,
        user.id,
        keyReady,
        get().accountKeyTrusted
      )
    ) {
      return { mode: "unavailable", reason: "limited" };
    }
    try {
      const [devices, passkeys, codes, recovery, myKid] = await Promise.all([
        api.listAccountDevices(user.id, generateNonce()),
        api.listPasskeys(user.id, generateNonce()),
        api.getRecoveryCodesStatus(user.id, generateNonce()),
        // Unknown counts as none: never promise a way back in that may not be there.
        api.getRecoveryEmail(user.id, generateNonce()).catch(() => null),
        getAccountKeyKid(),
      ]);
      const waysBackIn: string[] = [];
      if (devices.some((d) => d.kid !== myKid)) {
        waysBackIn.push("another signed-in device");
      }
      if ((passkeys.count ?? passkeys.passkeys?.length ?? 0) > 0) {
        waysBackIn.push("a passkey");
      }
      if (codes.hasCodes && (codes.remainingCount ?? 0) > 0) {
        waysBackIn.push("a backup code");
      }
      if (recovery?.maskedEmail) {
        waysBackIn.push("your recovery email");
      }
      return waysBackIn.length > 0
        ? { mode: "full", waysBackIn }
        : { mode: "no_recovery" };
    } catch {
      return { mode: "unavailable", reason: "error" };
    }
  },

  signOutDevice: async () => {
    const user = get().currentUser;
    if (!user) return;
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to sign out of this device.");
    }
    const kid = await getAccountKeyKid();
    if (!kid) {
      throw new Error("Could not find this device's key. Try again.");
    }
    // Kill any live pairing link while this key can still sign requests.
    await get().cancelAccountPairingLink();
    await dropPushSubscription(user.id);
    const devices = await api.listAccountDevices(user.id, generateNonce()).catch(() => []);
    // Revoke this device's key on the server, so the stored key can never
    // be used to sign back in from this browser.
    await api.revokeAccountDevice(kid, user.id, generateNonce());
    if (devices.length === 1 && devices[0].kid === kid && user.email) {
      await rememberNoDeviceLeft(user.email);
    }
    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
    clearDraft(STORAGE_KEYS.DRAFT_SETTLE);
    clearDraft(STORAGE_KEYS.DRAFT_GROUP);
    try {
      sessionStorage.removeItem(STORAGE_KEYS.GUEST_SECRETS);
    } catch {
      // Ignore storage errors
    }
    await get().switchAccountCleanly({ keyRevoked: true });
    get().pushToast("Signed out of this device", "info");
  },

  switchAccountCleanly: async (opts) => {
    clearPairingInFlight();
    const st = get();
    const ownerId =
      st.currentUser?.id ||
      st.accountKeyOwnerId ||
      Object.values(st.tokens).find((t) => t?.keyRegistered && t.personId)
        ?.personId ||
      null;
    if (opts?.keyRevoked) {
      // The server already dropped this key (revoked, deleted account, or
      // signed out on purpose): wipe ONLY this account's keys and records.
      const groupIds = Object.entries(st.tokens)
        .filter(([, t]) => t?.keyRegistered && (!ownerId || t.personId === ownerId))
        .map(([gid]) => gid);
      await clearActiveAccountKeys(groupIds);
      if (ownerId) await forgetAccountKey(ownerId);
      set((s) => {
        const rest = { ...s.rememberedAccounts };
        const heldChanges = { ...s.heldChanges };
        const accountKids = { ...s.accountKids };
        if (ownerId) {
          delete accountKids[ownerId];
          delete rest[ownerId];
          delete heldChanges[ownerId];
        }
        return { ...signedOutState(s), rememberedAccounts: rest, heldChanges, accountKids };
      });
    } else {
      // Default: keep the account signed in on this browser (key stays,
      // remembered), and stop its push notifications here.
      await dropPushSubscription(ownerId);
      await rememberActiveAccount(get, set);
      set((s) => signedOutState(s));
    }
    await clearPersistedQueryCache();
  },
});
