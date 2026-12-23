import { useEffect, useRef, useState } from "react";
import { onlineManager } from "@tanstack/react-query";
import { api } from "@/core/apiClient";
import { connectDeviceAuthWs } from "@/core/deviceAuthWs";
import { invalidateUserGroups, refetchActiveQueries, queryClient, WAKE_DEDUPE_MS } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { readGuestSecret, STORAGE_KEYS } from "@/core/storageConstants";
import {
  getActiveVerifiedToken,
  hasTrustedAccountToken,
  useAppStore,
} from "@/core/store";
import type { Group } from "@/core/types";
import { isRestoredGroupUrl } from "@/app/navUrl";
import { useAccountKeyReady } from "@/hooks/useSplitrData";

const REVOCATION_AUTH_ERROR_CODES = new Set([
  "device_revoked",
  "key_not_registered",
  "unknown_key",
  "unauthorized",
  "account_mismatch",
]);

export interface ExternalInvitePromptPayload {
  groupId?: string;
  groupSecret?: string;
  claimToken?: string;
  linkToken?: string;
  accountLinkToken?: string;
}

export interface UseSyncLifecycleOptions {
  groups: Group[];
  refreshAll: (minAgeMs?: number) => Promise<void>;
  canAddExpense: boolean;
  onOpenJoinModal: (groupId: string) => void;
  onConfirmExternalInvite?: (payload: ExternalInvitePromptPayload) => void;
  onCloseAllOverlays: () => void;
  onQuickAddExpense: () => void;
}

export function useSyncLifecycle({
  groups,
  refreshAll,
  canAddExpense,
  onOpenJoinModal,
  onConfirmExternalInvite,
  onCloseAllOverlays,
  onQuickAddExpense,
}: UseSyncLifecycleOptions): { wsConnected: boolean } {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const isOnline = useAppStore((s) => s.isOnline);
  const pendingQueueLength = useAppStore((s) => s.pendingQueue.length);
  const tokens = useAppStore((s) => s.tokens);
  const pendingApprovalRequest = useAppStore((s) => s.pendingApprovalRequest);
  const setOnlineStatus = useAppStore((s) => s.setOnlineStatus);
  const flushQueue = useAppStore((s) => s.flushQueue);
  const pollOutgoingApproval = useAppStore((s) => s.pollOutgoingApproval);
  const applyApprovedGroups = useAppStore((s) => s.applyApprovedGroups);
  const handleApprovalOutcome = useAppStore((s) => s.handleApprovalOutcome);
  const setIncomingApprovals = useAppStore((s) => s.setIncomingApprovals);
  const handleDeviceRevoked = useAppStore((s) => s.handleDeviceRevoked);
  const handleAccountDeleted = useAppStore((s) => s.handleAccountDeleted);
  const handleGroupKicked = useAppStore((s) => s.handleGroupKicked);

  const accountKeyReady = useAccountKeyReady();
  const [wsConnected, setWsConnected] = useState(false);

  const lastFocusSyncRef = useRef(0);
  const bootHandledRef = useRef(false);
  const hasAuthedOnceRef = useRef(false);

  const onOpenJoinModalRef = useRef(onOpenJoinModal);
  onOpenJoinModalRef.current = onOpenJoinModal;
  const onConfirmExternalInviteRef = useRef(onConfirmExternalInvite);
  onConfirmExternalInviteRef.current = onConfirmExternalInvite;
  const onCloseAllOverlaysRef = useRef(onCloseAllOverlays);
  onCloseAllOverlaysRef.current = onCloseAllOverlays;
  const onQuickAddExpenseRef = useRef(onQuickAddExpense);
  onQuickAddExpenseRef.current = onQuickAddExpense;

  // Boot URL param parsing (?accountLink, ?group, ?secret, ?claim, ?link)
  useEffect(() => {
    if (bootHandledRef.current) return;
    bootHandledRef.current = true;

    const st = useAppStore.getState();
    const params = new URLSearchParams(window.location.search);
    const inviteGroupId = params.get("group");
    const inviteSecret = params.get("secret") || undefined;
    const inviteClaim = params.get("claim") || undefined;
    const inviteLink = params.get("link") || undefined;
    const accountLinkToken = params.get("accountLink") || undefined;

    // Unconditionally scrub sensitive link secrets from URL history regardless of outcome
    if (accountLinkToken || inviteSecret || inviteClaim || inviteLink) {
      params.delete("accountLink");
      params.delete("secret");
      params.delete("claim");
      params.delete("link");
      const cleanQuery = params.toString();
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`
      );
    }

    // Account sign-in links grant full account access, so they always need an
    // explicit confirmation — even when nobody is signed in — otherwise a
    // link sent by someone else silently signs this browser into their
    // account (login CSRF).
    if (
      // A claim link needs no guard: it only names a seat, and is accepted
      // signed by this account or proven with an email code.
      ((st.currentUser &&
        (accountLinkToken || (inviteGroupId && inviteLink))) ||
        (!st.currentUser && accountLinkToken)) &&
      onConfirmExternalInviteRef.current
    ) {
      onConfirmExternalInviteRef.current({
        groupId: inviteGroupId || undefined,
        groupSecret: inviteSecret,
        claimToken: inviteClaim,
        linkToken: inviteLink,
        accountLinkToken,
      });
    } else if (accountLinkToken) {
      void st.completeAccountLink(accountLinkToken).catch(() => {});
    } else if (inviteGroupId && !isRestoredGroupUrl(inviteGroupId)) {
      void st
        .openInviteGroup(inviteGroupId, inviteSecret, inviteClaim, inviteLink)
        .then(() => {
          const t = useAppStore.getState().tokens[inviteGroupId];
          const hasGuestSecret = !!(
            t?.groupSecret || readGuestSecret(inviteGroupId)
          );
          if (!inviteClaim && !inviteLink && hasGuestSecret && !t?.keyRegistered) {
            onOpenJoinModalRef.current(inviteGroupId);
          }
        });
    } else if (st.currentUser && navigator.onLine && st.pendingQueue.length > 0) {
      void st.flushQueue();
    }
  }, []);

  // Online/offline listeners, throttled focus/visibility refresh (>10s), and cross-tab storage rehydration
  useEffect(() => {
    const tryReconnectFlush = async () => {
      const state = useAppStore.getState();
      if (!navigator.onLine) {
        onlineManager.setOnline(false);
        if (state.isOnline) setOnlineStatus(false);
        return;
      }
      if (!state.isOnline || state.pendingQueue.length > 0) {
        const reachable = await api.pingHealth();
        if (reachable) {
          onlineManager.setOnline(true);
          setOnlineStatus(true);
        }
      }
      if (state.currentUser && Date.now() - lastFocusSyncRef.current > 10_000) {
        lastFocusSyncRef.current = Date.now();
        void refreshAll(WAKE_DEDUPE_MS);
      }
    };

    const onOnline = () => {
      const state = useAppStore.getState();
      const wasOffline = !state.isOnline;
      onlineManager.setOnline(true);
      if (wasOffline) {
        useAppStore.setState({ isOnline: true });
        state.pushToast("Back online. Syncing changes...", "info");
      }
      lastFocusSyncRef.current = Date.now();
      void flushQueue().then(() => refreshAll(WAKE_DEDUPE_MS));
    };

    const onOffline = () => {
      onlineManager.setOnline(false);
      setOnlineStatus(false);
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void tryReconnectFlush();
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.ZUSTAND_STORE) {
        void useAppStore.persist.rehydrate();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("storage", onStorage);
    };
  }, [setOnlineStatus, flushQueue, refreshAll]);

  // 4-second health poll when offline or pendingQueue has items (paused while tab is hidden)
  useEffect(() => {
    if (isOnline && pendingQueueLength === 0) return;

    let timer: number | null = null;

    const pollHealth = async () => {
      if (document.hidden || !navigator.onLine) return;
      const reachable = await api.pingHealth();
      if (reachable) {
        onlineManager.setOnline(true);
        setOnlineStatus(true);
      }
    };

    const startPolling = () => {
      if (document.hidden || timer !== null) return;
      timer = window.setInterval(() => {
        void pollHealth();
      }, 4000);
    };

    const stopPolling = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        const st = useAppStore.getState();
        if (!st.isOnline || st.pendingQueue.length > 0) {
          void pollHealth();
        }
        startPolling();
      }
    };

    if (!document.hidden) {
      startPolling();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isOnline, pendingQueueLength, setOnlineStatus]);

  // Reset auth-once tracking when active user changes
  useEffect(() => {
    hasAuthedOnceRef.current = false;
  }, [currentUser?.id]);

  // Real-time WebSocket lifecycle + 15s outgoing approval fallback poll
  const currentUserId = currentUser?.id;
  const verifiedEntry = getActiveVerifiedToken(groups, tokens, currentUser?.id);
  const verifiedGroupId = verifiedEntry?.[0] ?? null;
  const verifiedGroupSecret = verifiedEntry?.[1]?.groupSecret ?? null;
  const verifiedPersonId = verifiedEntry?.[1]?.personId || currentUser?.id || null;
  const pendingReqId = pendingApprovalRequest?.requestId ?? null;
  const pendingPollToken = pendingApprovalRequest?.pollToken;
  const hasTrustedAccountAccess = hasTrustedAccountToken(
    tokens,
    currentUser?.id,
    accountKeyReady,
    accountKeyTrusted
  );

  useEffect(() => {
    // "" is a new device still waiting for approval, so only undefined means signed out.
    if (currentUserId === undefined || !isOnline) {
      setWsConnected(false);
      return;
    }
    if (!accountKeyReady && !verifiedGroupId && !pendingReqId) {
      setWsConnected(false);
      return;
    }

    const disconnect = connectDeviceAuthWs({
      personId: verifiedPersonId || currentUserId,
      proof:
        verifiedGroupId
          ? { groupId: verifiedGroupId, groupSecret: verifiedGroupSecret ?? "" }
          : undefined,
      watchRequestId: pendingReqId ?? undefined,
      watchPollToken: pendingPollToken,
      onAuthOk: () => {
        if (hasAuthedOnceRef.current) {
          void refetchActiveQueries(WAKE_DEDUPE_MS);
        } else {
          hasAuthedOnceRef.current = true;
          // Keep fetches already running from page load; restarting them sends everything twice.
          void queryClient.invalidateQueries({ stale: true }, { cancelRefetch: false });
        }
      },
      onQueryInvalidate: (keys) => {
        const st = useAppStore.getState();
        for (const key of keys) {
          if (key[0] === "account" && typeof key[1] === "string") {
            const uid = st.currentUser?.id;
            if (!uid) continue;
            void queryClient.invalidateQueries({
              queryKey: ["account", uid, ...key.slice(1)],
              exact: true,
            });
            continue;
          }
          if (key[0] === "user" && (key[1] === "nudges" || key[2] === "nudges")) {
            const uid =
              typeof key[1] === "string" && key[2] === "nudges"
                ? key[1]
                : st.currentUser?.id;
            if (!uid) continue;
            void queryClient.invalidateQueries({
              queryKey: queryKeys.userNudges(uid),
              exact: true,
            });
            continue;
          }
          if (
            st.isSyncingQueue &&
            key[0] === "group" &&
            typeof key[1] === "string" &&
            st.syncingGroupIds.includes(key[1])
          ) {
            continue;
          }
          void queryClient.invalidateQueries({ queryKey: key, exact: true });
        }
      },
      onPendingApprovals: (requests, replay) => {
        setIncomingApprovals(requests, replay);
      },
      onResolved: (status, resolvedGroups, approvedPersonId) => {
        if (status === "approved" && resolvedGroups) {
          void applyApprovedGroups(resolvedGroups, approvedPersonId);
        } else if (status === "completed") {
          void pollOutgoingApproval();
        } else if (status === "denied" || status === "expired") {
          handleApprovalOutcome(status);
        }
      },
      onDeviceRevoked: (kid, reason) => {
        void handleDeviceRevoked(kid || undefined, !kid, reason);
      },
      onAccountDeleted: () => {
        void handleAccountDeleted();
      },
      onGroupKicked: (groupId) => {
        handleGroupKicked(groupId);
      },
      onAuthError: (_message, code) => {
        if (!code || !REVOCATION_AUTH_ERROR_CODES.has(code)) {
          return;
        }
        if (hasTrustedAccountAccess) {
          void handleDeviceRevoked(undefined, true);
        } else if (verifiedGroupId) {
          useAppStore
            .getState()
            .setGroupTokens(verifiedGroupId, { keyRegistered: false });
          void invalidateUserGroups(currentUserId);
        }
      },
      onStatusChange: (connected) => {
        setWsConnected(connected);
      },
    });

    if (pendingReqId) void pollOutgoingApproval();
    const onFocus = () => {
      if (document.visibilityState === "visible" && pendingReqId) {
        void pollOutgoingApproval();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const fallbackTimer = window.setInterval(() => {
      if (document.hidden) return;
      if (pendingReqId) void pollOutgoingApproval();
    }, 15_000);

    return () => {
      disconnect();
      setWsConnected(false);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(fallbackTimer);
    };
  }, [
    currentUserId,
    accountKeyTrusted,
    isOnline,
    accountKeyReady,
    hasTrustedAccountAccess,
    verifiedGroupId,
    verifiedGroupSecret,
    verifiedPersonId,
    pendingReqId,
    pendingPollToken,
    setIncomingApprovals,
    applyApprovedGroups,
    handleApprovalOutcome,
    pollOutgoingApproval,
    handleDeviceRevoked,
    handleAccountDeleted,
    handleGroupKicked,
  ]);

  // Global keyboard shortcuts (Escape -> close overlays, N -> quick add expense)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTyping =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        !!target?.isContentEditable;

      if (e.key === "Escape") {
        onCloseAllOverlaysRef.current();
        return;
      }

      // Never fire the quick-add shortcut while any sheet/dialog is open:
      // with focus on a button inside e.g. the edit form, "N" would reset the
      // form to a blank expense and silently discard the edits.
      const dialogOpen =
        !!target?.closest?.('[role="dialog"]') ||
        !!document.querySelector('[role="dialog"][aria-modal="true"]');

      if (
        !isTyping &&
        !dialogOpen &&
        !e.defaultPrevented &&
        (e.key === "n" || e.key === "N") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (!canAddExpense) return;
        e.preventDefault();
        onQuickAddExpenseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canAddExpense]);

  return { wsConnected };
}
