import { api } from "@/lib/api";
import {
  clearActiveAccountKeys,
  generateNonce,
  stashAccountKey,
} from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { GroupTokens } from "@/domain/types";
import { omitGroupSecret, purgeForeignSessionTokens } from "@/store/helpers";
import type { AppStore, RememberedAccount } from "@/store/types";

export type Get = () => AppStore;
export type Set = (partial: Partial<AppStore> | ((s: AppStore) => Partial<AppStore>)) => void;

/** Session fields reset whenever the active account leaves this browser session. */
export function signedOutState(s: AppStore): Partial<AppStore> {
  // Only anonymous guest-link secrets survive; an account's tokens go with it.
  const guestTokens: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(s.tokens)) {
    if (tok && !tok.keyRegistered && !tok.personId) guestTokens[gid] = tok;
  }
  return {
    currentUser: null,
    accountKeyTrusted: false,
    accountKeyOwnerEmail: null,
    accountKeyOwnerId: null,
    tokens: guestTokens,
    pendingQueue: [],
    pendingNudgeReads: [],
    conflicts: [],
    pendingApprovalRequest: null,
    approvalStatus: null,
    oneMoreStep: null,
    noDeviceLeft: false,
    askAboutOldDevice: false,
    accountPairingCache: null,
    sentNudgeCooldowns: {},
    activeNav: "dashboard",
    activeGroupId: null,
  };
}

/**
 * Keeps the active account signed in on this browser: its key is stashed per
 * account and its (secret-free) tokens are saved, so switching back is
 * instant. Anything that is not a real, trusted account (a half-finished
 * sign-in, an unowned leftover key) is wiped instead, so the next identity can
 * never inherit or sign with a previous identity's key.
 */
export async function rememberActiveAccount(get: Get, set: Set): Promise<void> {
  const st = get();
  const user = st.currentUser;
  const ownerId = user?.id || st.accountKeyOwnerId || null;
  const ownTokens: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(st.tokens)) {
    if (tok?.keyRegistered && ownerId && tok.personId === ownerId) {
      ownTokens[gid] = omitGroupSecret(tok);
    }
  }
  const isRealAccount =
    !!ownerId &&
    (user ? st.accountKeyTrusted || Object.keys(ownTokens).length > 0 : true);
  if (isRealAccount && ownerId) {
    if (await stashAccountKey(ownerId)) {
      const email = user?.email ?? st.accountKeyOwnerEmail ?? "";
      const record: RememberedAccount = {
        id: ownerId,
        name: user?.name || email.split("@")[0] || "Account",
        email,
        ...(user?.upiId !== undefined ? { upiId: user.upiId } : {}),
        accountKeyTrusted: user ? st.accountKeyTrusted : true,
        tokens: ownTokens,
        lastUsedAt: Date.now(),
      };
      set((s) => ({
        rememberedAccounts: { ...s.rememberedAccounts, [ownerId]: record },
      }));
      return;
    }
  }
  await clearActiveAccountKeys(Object.keys(ownTokens));
}

/** Asks the account's trusted devices to approve this device (shared by both sign-in paths). */
export async function requestApprovalFor(
  get: Get,
  set: Set,
  resolvedEmail: string,
  pubJwk: JsonWebKey,
  label: string
): Promise<void> {
  try {
    const res = await api.requestDeviceApproval(resolvedEmail, pubJwk, label);
    if (res.requiresApproval && res.requestId && res.code) {
      set({
        accountKeyTrusted: false,
        pendingApprovalRequest: {
          requestId: res.requestId,
          code: res.code,
          pollToken: res.pollToken,
        },
        approvalStatus: "waiting",
      });
    } else if (res.alreadyRegistered) {
      const knownId = res.personId || get().currentUser?.id || "";
      set((s) => ({
        accountKeyTrusted: true,
        accountKeyOwnerEmail:
          s.currentUser?.email?.trim().toLowerCase() ?? null,
        ...(s.currentUser && knownId && s.currentUser.id !== knownId
          ? {
              currentUser: { ...s.currentUser, id: knownId },
              tokens: purgeForeignSessionTokens(s.tokens, knownId),
            }
          : {}),
      }));
      if (knownId) {
        await queryClient.fetchQuery({
          queryKey: queryKeys.userGroups(knownId),
          queryFn: () => api.getUserGroups(knownId, generateNonce()),
        });
      }
    } else if (res.hasRegisteredDevices === false) {
      set({
        accountKeyTrusted: false,
        pendingApprovalRequest: null,
        approvalStatus: "no_device",
      });
    }
  } catch {
    // Non-blocking: never fail sign-in if approval request fails
  }
}
