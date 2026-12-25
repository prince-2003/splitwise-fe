import { useEffect } from "react";
import { api, isDeviceRevokedError, type RawUserGroup } from "@/lib/api";
import {
  bindAccountKeyToGroup,
  exportAccountPublicKeyJwk,
  generateNonce,
  getDeviceLabel,
} from "@/lib/deviceAuth";
import { invalidateGroupQueries } from "@/lib/queryClient";
import { isTokenForUser, removedDeviceMessage, useAppStore } from "@/store";

// Locked groups already asked about. Shared by every caller: the app and several modals mount this,
// and one answer covers them all.
let attempted = new Set<string>();

export function useUnlockInvitedGroups(
  userId: string,
  enabled: boolean,
  rawUserGroups: RawUserGroup[]
): void {
  const tokens = useAppStore((s) => s.tokens);
  const setGroupTokens = useAppStore((s) => s.setGroupTokens);

  // Auto-unlock newly invited/created groups whenever this device holds a trusted account key
  // (works even when starting from 0 prior groups where `tokens` is empty).
  useEffect(() => {
    if (!userId) attempted = new Set();
    if (!userId || !enabled) return;
    const lockedIds = rawUserGroups
      .filter((g) => !isTokenForUser(tokens[g._id], userId, true))
      .map((g) => g._id);
    if (lockedIds.length === 0) {
      attempted = new Set();
      return;
    }

    const keys = lockedIds.map((id) => `${userId}:${id}`);
    // The list shrinking as each group gets its token must not ask again.
    const hasNewGroup = keys.some((key) => !attempted.has(key));
    attempted = new Set(keys);
    if (!hasNewGroup) return;

    // The answer is only good for the account that asked.
    const stale = () => useAppStore.getState().currentUser?.id !== userId;
    (async () => {
      try {
        const pubJwk = await exportAccountPublicKeyJwk();
        const unlocked = await api.unlockInvitedGroups(
          pubJwk,
          getDeviceLabel(),
          userId,
          generateNonce()
        );
        if (stale()) return;
        for (const g of unlocked.groups) {
          const existingTok = useAppStore.getState().tokens[g.groupId];
          if (!isTokenForUser(existingTok, userId, true)) {
            await bindAccountKeyToGroup(g.groupId);
            setGroupTokens(g.groupId, {
              keyRegistered: true,
              trustedForAccount: true,
              personId: userId,
            });
            void invalidateGroupQueries(g.groupId);
          }
        }
        if (unlocked.removedDevice) {
          useAppStore.getState().pushToast(removedDeviceMessage(unlocked.removedDevice), "info");
        }
      } catch (err) {
        if (!stale() && isDeviceRevokedError(err)) {
          void useAppStore
            .getState()
            .handleKeyRejected(err);
          return;
        }
        keys.forEach((key) => attempted.delete(key));
      }
    })();
  }, [userId, enabled, rawUserGroups, tokens, setGroupTokens]);
}
