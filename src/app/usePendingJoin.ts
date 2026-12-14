import { useEffect, useRef } from "react";
import { useAppStore } from "@/core/store";

/**
 * Joining by group link needs an account: signed-out visitors sign up / sign
 * in first, and once this device is a trusted account device the app performs
 * the (signed) join with the remembered group link, then forgets it.
 */
export function usePendingJoin(hasTrustedAccountAccess: boolean) {
  const pendingJoinGroupId = useAppStore((s) => s.pendingJoinGroupId);
  const currentUser = useAppStore((s) => s.currentUser);
  const isOnline = useAppStore((s) => s.isOnline);
  const runningRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      !pendingJoinGroupId ||
      !currentUser?.id ||
      !hasTrustedAccountAccess ||
      !isOnline ||
      runningRef.current === pendingJoinGroupId
    ) {
      return;
    }
    const groupId = pendingJoinGroupId;
    runningRef.current = groupId;
    const st = useAppStore.getState();
    const clear = () => {
      useAppStore.getState().setPendingJoinGroupId(null);
      runningRef.current = null;
    };
    const existing = st.tokens[groupId];
    if (existing?.keyRegistered && existing.personId === currentUser.id) {
      // Already a member on this device: just open it.
      st.setActiveNav("group", groupId);
      clear();
      return;
    }
    void st
      .joinGroupViaInvite(groupId, currentUser.name, currentUser.email)
      .catch((err) => {
        useAppStore
          .getState()
          .pushToast(
            err instanceof Error ? err.message : "Could not join the group.",
            "error"
          );
      })
      .finally(clear);
  }, [pendingJoinGroupId, currentUser, hasTrustedAccountAccess, isOnline]);
}
