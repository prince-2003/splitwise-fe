import { useEffect, useRef } from "react";
import { api, isDeviceRevokedError, revokedReason, type RawUserGroup } from "@/core/apiClient";
import {
  bindAccountKeyToGroup,
  exportAccountPublicKeyJwk,
  generateNonce,
  getDeviceLabel,
} from "@/core/deviceAuth";
import { invalidateGroupQueries } from "@/core/queryClient";
import { isTokenForUser, removedDeviceMessage, useAppStore } from "@/core/store";

export function useUnlockInvitedGroups(
  userId: string,
  enabled: boolean,
  rawUserGroups: RawUserGroup[]
): void {
  const tokens = useAppStore((s) => s.tokens);
  const setGroupTokens = useAppStore((s) => s.setGroupTokens);

  // Auto-unlock newly invited/created groups whenever this device holds a trusted account key
  // (works even when starting from 0 prior groups where `tokens` is empty).
  // Locked groups already asked about. One answer covers them all, so the list shrinking
  // as each gets its token must not ask again.
  const attemptedRef = useRef(new Set<string>());
  useEffect(() => {
    if (!userId || !enabled) return;
    const lockedIds = rawUserGroups
      .filter((g) => !isTokenForUser(tokens[g._id], userId, true))
      .map((g) => g._id);
    if (lockedIds.length === 0) {
      attemptedRef.current = new Set();
      return;
    }

    const keys = lockedIds.map((id) => `${userId}:${id}`);
    const hasNewGroup = keys.some((key) => !attemptedRef.current.has(key));
    attemptedRef.current = new Set(keys);
    if (!hasNewGroup) return;
    const forgetAttempt = () => keys.forEach((key) => attemptedRef.current.delete(key));

    let cancelled = false;
    let settled = false;
    (async () => {
      try {
        const pubJwk = await exportAccountPublicKeyJwk();
        const unlocked = await api.unlockInvitedGroups(
          pubJwk,
          getDeviceLabel(),
          userId,
          generateNonce()
        );
        settled = true;
        if (cancelled) return;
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
        settled = true;
        // `cancelled`: the account changed meanwhile, so this answer is not about the current one.
        if (!cancelled && isDeviceRevokedError(err)) {
          void useAppStore
            .getState()
            .handleDeviceRevoked(undefined, true, revokedReason(err));
          return;
        }
        forgetAttempt();
      }
    })();

    return () => {
      cancelled = true;
      if (!settled) forgetAttempt();
    };
  }, [userId, enabled, rawUserGroups, tokens, setGroupTokens]);
}
