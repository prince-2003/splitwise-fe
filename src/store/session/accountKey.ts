import { api, ApiError, revokedReason } from "@/lib/api";
import { generateNonce, readAccountKid, syncGroupKeyToAccount } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { StateCreator } from "zustand";
import { hasTrustedAccountToken, holdChanges, isTokenForUser } from "@/store/helpers";
import { clearPairingInFlight } from "@/store/pairing";
import type { AppStore, SessionSlice } from "@/store/types";

/** What this browser knows about its own key: which account it belongs to, and whether it is still there. */
export const createAccountKeyActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    SessionSlice,
    | "accountKids"
    | "unconfirmedAccountId"
    | "checkAccountKey"
    | "handleKeyLost"
    | "handleKeyRejected"
  >
> = (set, get) => ({
  accountKids: {},
  unconfirmedAccountId: null,

  checkAccountKey: async () => {
    const personId = get().currentUser?.id;
    if (!personId) return;
    const ownGroupIds = Object.entries(get().tokens)
      .filter(([, t]) => isTokenForUser(t, personId, true))
      .map(([gid]) => gid);
    if (!get().accountKeyTrusted && ownGroupIds.length === 0) return;

    let kid: string | null;
    try {
      kid = await readAccountKid();
      for (const gid of kid ? [] : ownGroupIds) {
        if (await syncGroupKeyToAccount(gid)) break;
      }
      kid ??= await readAccountKid();
    } catch {
      return; // Storage could not be read: that says nothing about the key.
    }
    // Signed out or switched meanwhile.
    if (get().currentUser?.id !== personId) return;
    if (!kid) return get().handleKeyLost();
    if (!hasTrustedAccountToken(get().tokens, personId, true, get().accountKeyTrusted)) return;

    const lostKid = get().accountKids[personId];
    if (get().unconfirmedAccountId === personId) set({ unconfirmedAccountId: null });
    if (lostKid === kid) return;
    if (lostKid) {
      try {
        await api.revokeAccountDevice(lostKid, personId, generateNonce());
      } catch (err) {
        // Already gone is fine. Anything else: keep the old id and try again next time.
        if (!(err instanceof ApiError && err.status === 404)) return;
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.accountDevices(personId), exact: true });
    }
    set((s) => ({ accountKids: { ...s.accountKids, [personId]: kid } }));
  },

  handleKeyLost: async () => {
    const personId = get().currentUser?.id;
    if (!personId) return;
    clearPairingInFlight();
    set((s) => ({
      ...holdChanges(s, personId),
      unconfirmedAccountId: personId,
      accountKeyTrusted: false,
      tokens: Object.fromEntries(
        Object.entries(s.tokens).filter(([, t]) => !isTokenForUser(t, personId, true))
      ),
      pendingQueue: [],
      conflicts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
      oneMoreStep: null,
      accountPairingCache: null,
    }));
  },

  handleKeyRejected: async (err) => {
    const reason = revokedReason(err);
    await (reason ? get().handleDeviceRevoked(undefined, true, reason) : get().handleKeyLost());
  },
});
