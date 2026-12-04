import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Menu, Plus, ShieldCheck, Smartphone, X } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { BrandLogo } from "@/components/BrandLogo";
import { MainFeed } from "@/components/MainFeed";
import { RightPanel } from "@/components/RightPanel";
import { ExpenseFormModal } from "@/components/ExpenseFormModal";
import {
  AccountDeviceLinkModal,
  FriendFormModal,
  GroupFormModal,
  GroupMembersModal,
  IdentityModal,
  JoinGroupModal,
  SettleConfirmModal,
  ShareGroupModal,
  ToastStack,
} from "@/components/QuickModals";
import {
  getActiveVerifiedToken,
  hasTrustedAccountToken,
  isTokenForUser,
  useAppStore,
} from "@/utils/store";
import { formatINR } from "@/utils/ledger";
import { api } from "@/api/client";
import { connectDeviceAuthWs } from "@/utils/deviceAuthWs";
import { invalidateUserGroups, queryClient } from "@/queries/queryClient";
import {
  useAccountKeyReady,
  useIncomingApprovalsQuery,
  useSplitrData,
} from "@/queries/useSplitrQueries";
import type { DebtEdge, Expense } from "@/types";

export default function App() {
  const {
    currentUser,
    accountKeyTrusted,
    isOnline,
    isSyncingQueue,
    pendingQueue,
    conflicts,
    tokens,
    pendingApprovalRequest,
    approvalStatus,
    activeNav,
    activeGroupId,
    setActiveNav,
    flushQueue,
    resolveConflict,
    openInviteGroup,
    completeAccountLink,
    dismissOutgoingApproval,
    resendOutgoingApproval,
    logoutUser,
    pollOutgoingApproval,
    applyApprovedGroups,
    handleApprovalOutcome,
    setIncomingApprovals,
    respondIncomingApproval,
    handleDeviceRevoked,
    handleGroupKicked,
    setOnlineStatus,
    ensureDirectGroup,
    pushToast,
  } = useAppStore();

  const { groups, refreshAll } = useSplitrData();
  const accountKeyReady = useAccountKeyReady();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [accountLinkOpen, setAccountLinkOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [targetGroupForMember, setTargetGroupForMember] = useState<string | null>(null);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [joinGroupId, setJoinGroupId] = useState<string | null>(null);
  const [shareGroupId, setShareGroupId] = useState<string | null>(null);
  const [membersGroupId, setMembersGroupId] = useState<string | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    edge: DebtEdge;
    groupId: string;
  } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [mobileViewTab, setMobileViewTab] = useState<"feed" | "balances">("feed");

  const lastFocusSyncRef = useRef(0);

  // Listen to browser online/offline events, foreground resume, and cross-tab storage sync
  useEffect(() => {
    const tryReconnectFlush = async () => {
      const state = useAppStore.getState();
      if (!navigator.onLine) {
        if (state.isOnline) setOnlineStatus(false);
        return;
      }
      if (!state.isOnline || state.pendingQueue.length > 0) {
        const reachable = await api.pingHealth();
        if (reachable) {
          setOnlineStatus(true);
        }
      }
      if (state.currentUser && Date.now() - lastFocusSyncRef.current > 10000) {
        lastFocusSyncRef.current = Date.now();
        void refreshAll();
      }
    };

    const onOnline = () => setOnlineStatus(true);
    const onOffline = () => setOnlineStatus(false);
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void tryReconnectFlush();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "splitr-backend-v1") {
        useAppStore.persist.rehydrate();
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
  }, [setOnlineStatus, refreshAll]);

  // Lightweight reconnect probe ONLY when offline or items are queued (handles mobile browsers where 'online' event doesn't fire)
  useEffect(() => {
    if (isOnline && pendingQueue.length === 0) return;
    const timer = window.setInterval(async () => {
      if (!navigator.onLine) return;
      const reachable = await api.pingHealth();
      if (reachable) {
        setOnlineStatus(true);
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isOnline, pendingQueue.length, setOnlineStatus]);

  // On boot: check for ?group=...&secret=...&claim=...&link=... invite/device link, or sync user's groups
  const bootHandledRef = useRef(false);
  useEffect(() => {
    if (bootHandledRef.current) return;
    bootHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const inviteGroupId = params.get("group");
    const inviteSecret = params.get("secret") || undefined;
    const inviteClaim = params.get("claim") || undefined;
    const inviteLink = params.get("link") || undefined;
    const accountLinkToken = params.get("accountLink") || undefined;

    if (accountLinkToken) {
      params.delete("accountLink");
      const cleanQuery = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`
      );
      void completeAccountLink(accountLinkToken);
    } else if (inviteGroupId) {
      openInviteGroup(inviteGroupId, inviteSecret, inviteClaim, inviteLink).then((ok) => {
        const t = useAppStore.getState().tokens[inviteGroupId];
        if (!inviteClaim && !inviteLink && t?.groupSecret && !t?.keyRegistered) {
          setJoinGroupId(inviteGroupId);
        }
        if (ok && (inviteSecret || inviteClaim || inviteLink)) {
          params.delete("secret");
          params.delete("claim");
          params.delete("link");
          const cleanQuery = params.toString();
          window.history.replaceState(
            {},
            "",
            `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`
          );
        }
      });
    } else if (currentUser && navigator.onLine && pendingQueue.length > 0) {
      void flushQueue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync browser/PWA History API so device Back button navigates views & closes modals instead of exiting
  const lastNavRef = useRef<{ nav: string; groupId: string | null }>({
    nav: activeNav,
    groupId: activeGroupId,
  });
  const isPoppingRef = useRef(false);
  const skipNextPopRef = useRef(false);
  const historyReadyRef = useRef(false);

  const anyOverlayOpen =
    expenseModalOpen ||
    groupModalOpen ||
    friendModalOpen ||
    identityModalOpen ||
    !!joinGroupId ||
    !!shareGroupId ||
    !!settleTarget ||
    accountLinkOpen ||
    !!membersGroupId ||
    mobileSidebarOpen;

  const anyOverlayOpenRef = useRef(anyOverlayOpen);
  anyOverlayOpenRef.current = anyOverlayOpen;
  const prevOverlayOpenRef = useRef(false);

  const closeAllOverlays = useCallback(() => {
    setExpenseModalOpen(false);
    setGroupModalOpen(false);
    setFriendModalOpen(false);
    setIdentityModalOpen(false);
    setJoinGroupId(null);
    setShareGroupId(null);
    setMembersGroupId(null);
    setSettleTarget(null);
    setAccountLinkOpen(false);
    setMobileSidebarOpen(false);
  }, []);

  useEffect(() => {
    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      // Ensure Dashboard sits at the base of the history stack in standalone PWA mode
      if (activeNav !== "dashboard") {
        window.history.replaceState(
          { splitrNav: "dashboard", splitrGroupId: null },
          "",
          window.location.pathname
        );
        const currentUrl =
          activeNav === "group" && activeGroupId
            ? `${window.location.pathname}?group=${activeGroupId}`
            : window.location.pathname;
        window.history.pushState(
          { splitrNav: activeNav, splitrGroupId: activeGroupId },
          "",
          currentUrl
        );
      } else {
        window.history.replaceState(
          { splitrNav: "dashboard", splitrGroupId: null },
          "",
          window.location.pathname
        );
      }
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      return;
    }

    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      return;
    }

    if (
      lastNavRef.current.nav !== activeNav ||
      lastNavRef.current.groupId !== activeGroupId
    ) {
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      const nextUrl =
        activeNav === "group" && activeGroupId
          ? `${window.location.pathname}?group=${activeGroupId}`
          : window.location.pathname;
      window.history.pushState(
        { splitrNav: activeNav, splitrGroupId: activeGroupId },
        "",
        nextUrl
      );
    }
  }, [activeNav, activeGroupId]);

  useEffect(() => {
    if (anyOverlayOpen && !prevOverlayOpenRef.current) {
      window.history.pushState(
        { splitrModal: true, splitrNav: activeNav, splitrGroupId: activeGroupId },
        "",
        window.location.href
      );
    } else if (
      !anyOverlayOpen &&
      prevOverlayOpenRef.current &&
      window.history.state?.splitrModal
    ) {
      skipNextPopRef.current = true;
      window.history.back();
    }
    prevOverlayOpenRef.current = anyOverlayOpen;
  }, [anyOverlayOpen, activeNav, activeGroupId]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      if (skipNextPopRef.current) {
        skipNextPopRef.current = false;
        return;
      }

      if (anyOverlayOpenRef.current) {
        closeAllOverlays();
        return;
      }

      const targetNav =
        (e.state?.splitrNav as "dashboard" | "activity" | "friends" | "group") ||
        "dashboard";
      const targetGroupId = (e.state?.splitrGroupId as string | null) ?? null;
      isPoppingRef.current = true;
      lastNavRef.current = { nav: targetNav, groupId: targetGroupId };
      setActiveNav(targetNav, targetGroupId);
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [setActiveNav, closeAllOverlays]);

  // Real-time WebSocket for query invalidation & device approvals, plus 15s fallback poll for outgoing approval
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
  const incomingApprovalsQuery = useIncomingApprovalsQuery(
    !!currentUser && hasTrustedAccountAccess && !pendingReqId && !approvalStatus
  );
  const incomingApprovals = incomingApprovalsQuery.data ?? [];
  const hasAuthedOnceRef = useRef(false);
  const canAddExpense =
    !!currentUser &&
    !!verifiedGroupId &&
    (activeNav !== "group" ||
      !!(
        activeGroupId &&
        isTokenForUser(tokens[activeGroupId], currentUser.id, true)
      ));

  useEffect(() => {
    hasAuthedOnceRef.current = false;
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser || !isOnline) return;
    if (!accountKeyReady && !verifiedGroupId && !pendingReqId) return;

    const disconnect = connectDeviceAuthWs({
      personId: verifiedPersonId || currentUser.id,
      proof:
        verifiedGroupId && verifiedGroupSecret
          ? { groupId: verifiedGroupId, groupSecret: verifiedGroupSecret }
          : undefined,
      watchRequestId: pendingReqId ?? undefined,
      watchPollToken: pendingPollToken,
      onAuthOk: () => {
        if (hasAuthedOnceRef.current) {
          void queryClient.invalidateQueries({ refetchType: "active" });
        } else {
          hasAuthedOnceRef.current = true;
          void queryClient.invalidateQueries({ stale: true });
        }
      },
      onQueryInvalidate: (keys) => {
        const st = useAppStore.getState();
        for (const key of keys) {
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
      onResolved: (status, resolvedGroups) => {
        if (status === "approved" && resolvedGroups) {
          void applyApprovedGroups(resolvedGroups);
        } else if (status === "completed") {
          void pollOutgoingApproval();
        } else if (status === "denied" || status === "expired") {
          handleApprovalOutcome(status);
        }
      },
      onDeviceRevoked: (kid) => {
        void handleDeviceRevoked(kid);
      },
      onGroupKicked: (groupId) => {
        handleGroupKicked(groupId);
      },
      onAuthError: (_message, code) => {
        if (
          code === "poll_token_invalid" ||
          code === "timestamp_expired" ||
          code === "nonce_reused"
        ) {
          return;
        }
        if (hasTrustedAccountAccess) {
          void handleDeviceRevoked(undefined, true);
        } else if (verifiedGroupId) {
          useAppStore.getState().setGroupTokens(verifiedGroupId, { keyRegistered: false });
          void invalidateUserGroups(currentUser?.id);
        }
      },
      onStatusChange: (connected) => {
        setWsConnected(connected);
      },
    });

    // Fallback HTTP check for outgoing device approval in case a proxy blocks WebSockets
    if (pendingReqId) void pollOutgoingApproval();
    const onFocus = () => {
      if (document.visibilityState === "visible" && pendingReqId) {
        void pollOutgoingApproval();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const fallbackTimer = window.setInterval(() => {
      if (pendingReqId) void pollOutgoingApproval();
    }, 15000);

    return () => {
      disconnect();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(fallbackTimer);
    };
  }, [
    currentUser,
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
    handleGroupKicked,
  ]);

  // Global keyboard shortcuts: N for New Expense, Esc to close modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isTyping =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        (e.target as HTMLElement)?.isContentEditable;

      if (e.key === "Escape") {
        closeAllOverlays();
        return;
      }

      if (
        !isTyping &&
        (e.key === "n" || e.key === "N") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (!canAddExpense) return;
        e.preventDefault();
        setEditingExpense(null);
        setExpenseModalOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canAddExpense, closeAllOverlays]);

  const openNewExpense = () => {
    if (!canAddExpense) {
      pushToast("Verify this device or join the group before adding expenses.", "info");
      return;
    }
    setEditingExpense(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setExpenseModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#09090B] flex flex-col lg:flex-row overflow-x-hidden">
      {/* Mobile Header Bar */}
      <header className="lg:hidden sticky top-0 z-30 h-12 px-4 bg-[#FFFFFF] border-b border-[#E4E4E7] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => setMobileSidebarOpen(true)}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center -ml-2 rounded-md text-[#09090B] hover:bg-[#FAFAFA]"
            aria-label="Open menu"
          >
            <Menu size={18} />
          </button>
          <div className="flex items-center gap-2">
            <BrandLogo size={20} />
            <span className="font-semibold text-[14px] tracking-tight">Splitr</span>
          </div>
          {(!isOnline || pendingQueue.length > 0 || isSyncingQueue) && (
            <button
              type="button"
              onClick={() => isOnline && pendingQueue.length > 0 && !isSyncingQueue && flushQueue()}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                !isOnline
                  ? "bg-[#FFF1F2] text-[#BE123C] border-[#BE123C]/25"
                  : "bg-amber-50 text-amber-800 border-amber-300"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  !isOnline ? "bg-[#F43F5E]" : "bg-amber-500 animate-pulse"
                }`}
              />
              {!isOnline
                ? "Offline"
                : isSyncingQueue
                ? "Syncing"
                : `${pendingQueue.length} pending`}
            </button>
          )}
        </div>

        {canAddExpense && (
          <button
            onClick={openNewExpense}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium flex-shrink-0"
          >
            <Plus size={14} /> New
          </button>
        )}
      </header>

      {/* Column 1: Left Sidebar (240px) */}
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNewExpense={openNewExpense}
        onNewGroup={() => setGroupModalOpen(true)}
        onOpenIdentity={() => setIdentityModalOpen(true)}
        onOpenAccountLink={() => setAccountLinkOpen(true)}
      />

      {/* Columns 2 & 3: Main Feed + Right Context Panel */}
      <main className="flex-1 min-w-0 max-w-[1280px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6">
        {/* Non-blocking Device Approval / Half-Login Banners */}
        {(pendingApprovalRequest ||
          approvalStatus === "expired" ||
          approvalStatus === "denied" ||
          (currentUser && groups.length > 0 && !verifiedGroupId)) && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-[#FFFFFF] border border-[#09090B]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone size={16} className="text-[#09090B] flex-shrink-0" />
              <p className="text-[12px] text-[#09090B]">
                {!isOnline ? (
                  <span className="text-[#BE123C] font-medium">
                    You are offline — approval sync paused. Reconnect to finish linking this device.
                  </span>
                ) : pendingApprovalRequest ? (
                  <>
                    Approve this device on your other device · Code:{" "}
                    <span className="font-mono-nums font-semibold tracking-wider">
                      {pendingApprovalRequest.code}
                    </span>
                    <span className="ml-2 text-[11px] text-[#52525B]">
                      ({wsConnected ? "Waiting for approval…" : "Checking…"})
                    </span>
                  </>
                ) : approvalStatus === "expired" ? (
                  <span>Approval code expired. Resend a new code to your other device.</span>
                ) : approvalStatus === "denied" ? (
                  <span className="text-[#BE123C]">
                    Sign-in request was denied. You can resend or log out.
                  </span>
                ) : approvalStatus === "no_device" ? (
                  <span>
                    First-time setup: open or paste your group invite link below to unlock your groups.
                  </span>
                ) : (
                  <span>
                    Approval needed on your other device to add or edit expenses here.
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {approvalStatus !== "no_device" && (
                <button
                  onClick={() => void resendOutgoingApproval()}
                  disabled={!isOnline}
                  className="px-2.5 py-1 rounded-lg bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] disabled:opacity-40 cursor-pointer"
                >
                  Resend
                </button>
              )}
              <button
                onClick={logoutUser}
                className="px-2.5 py-1 rounded-lg border border-[#E4E4E7] text-[11px] font-medium text-[#52525B] hover:text-[#09090B] cursor-pointer"
              >
                Log out
              </button>
              {pendingApprovalRequest && (
                <button
                  onClick={dismissOutgoingApproval}
                  className="min-w-[28px] min-h-[28px] flex items-center justify-center text-[#52525B] hover:text-[#09090B] cursor-pointer"
                  aria-label="Dismiss approval banner"
                  title="Dismiss"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {incomingApprovals.map((req) => (
          <div
            key={req._id}
            className="mb-4 px-4 py-3 rounded-xl bg-[#09090B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck size={16} className="text-[#10B981] flex-shrink-0" />
              <p className="text-[12px]">
                Approve sign-in from <strong>{req.deviceLabel}</strong>? Code:{" "}
                <span className="font-mono-nums font-semibold tracking-wider text-[#10B981]">
                  {req.code}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={() => respondIncomingApproval(req._id, "deny")}
                className="px-2.5 py-1 rounded-lg border border-white/20 text-[11px] font-medium hover:bg-white/10 cursor-pointer"
              >
                Deny
              </button>
              <button
                onClick={() => respondIncomingApproval(req._id, "approve")}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#10B981] text-[#09090B] text-[11px] font-semibold hover:opacity-90 cursor-pointer"
              >
                <Check size={12} /> Approve
              </button>
            </div>
          </div>
        ))}
        {/* Global Offline Sync Conflict Resolution Banner */}
        {conflicts.length > 0 && (
          <div className="mb-4 rounded-xl bg-[#FFFFFF] border border-[#BE123C]/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#BE123C]">
              <AlertTriangle size={14} />
              <span>
                {conflicts.length} Offline Sync {conflicts.length === 1 ? "Conflict" : "Conflicts"}
              </span>
            </div>
            <div className="space-y-2">
              {conflicts.map((c) => {
                const grp = groups.find((g) => g.id === c.groupId);
                return (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#09090B] truncate">
                        {c.localPayload.description}{" "}
                        <span className="font-mono-nums">({formatINR(c.localPayload.amount)})</span>
                        {grp ? <span className="text-[#52525B] font-normal"> · {grp.name}</span> : null}
                      </p>
                      <p className="text-[11px] text-[#52525B]">{c.message}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {c.reason === "version_mismatch" ? (
                        <button
                          onClick={() => resolveConflict(c.id, "overwrite")}
                          className="px-2.5 py-1 rounded-md bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] cursor-pointer"
                        >
                          {c.mutationType === "DELETE_EXPENSE" ? "Force Delete" : "Keep Mine"}
                        </button>
                      ) : c.reason === "validation_rejected" ? (
                        <button
                          onClick={() => resolveConflict(c.id, "overwrite")}
                          className="px-2.5 py-1 rounded-md bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] cursor-pointer"
                        >
                          Retry
                        </button>
                      ) : (
                        <button
                          onClick={() => resolveConflict(c.id, "recreate")}
                          className="px-2.5 py-1 rounded-md bg-[#09090B] text-white text-[11px] font-medium hover:bg-[#18181B] cursor-pointer"
                        >
                          Re-create as New
                        </button>
                      )}
                      <button
                        onClick={() => resolveConflict(c.id, "discard")}
                        className="px-2.5 py-1 rounded-md bg-[#FFFFFF] border border-[#E4E4E7] text-[11px] font-medium text-[#52525B] hover:text-[#09090B] cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(verifiedGroupId || groups.length === 0) && (currentUser || activeNav === "group") && (
          <div className="xl:hidden mb-4 grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7]">
            <button
              type="button"
              onClick={() => setMobileViewTab("feed")}
              className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                mobileViewTab === "feed"
                  ? "bg-[#09090B] text-white"
                  : "text-[#52525B] hover:text-[#09090B]"
              }`}
            >
              {activeNav === "group" ? "Expenses" : "Overview"}
            </button>
            <button
              type="button"
              onClick={() => setMobileViewTab("balances")}
              className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                mobileViewTab === "balances"
                  ? "bg-[#09090B] text-white"
                  : "text-[#52525B] hover:text-[#09090B]"
              }`}
            >
              Balances &amp; Settle
            </button>
          </div>
        )}

        <div className="flex flex-col xl:flex-row items-start gap-6">
          <div className={`w-full flex-1 min-w-0 ${mobileViewTab === "balances" ? "hidden xl:block" : "block"}`}>
            <MainFeed
              onNewExpense={openNewExpense}
              onEditExpense={openEditExpense}
              onNewGroup={() => setGroupModalOpen(true)}
              onAddFriend={() => {
                setTargetGroupForMember(null);
                setFriendModalOpen(true);
              }}
              onSplitWithFriend={async (friendId) => {
                try {
                  await ensureDirectGroup(friendId);
                  setEditingExpense(null);
                  setExpenseModalOpen(true);
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not start 1-on-1 split",
                    "error"
                  );
                }
              }}
              onAddMemberToGroup={(gId) => {
                setTargetGroupForMember(gId);
                setFriendModalOpen(true);
              }}
              onOpenIdentity={() => setIdentityModalOpen(true)}
              onJoinGroup={(gId) => setJoinGroupId(gId)}
              onShareGroup={(gId) => setShareGroupId(gId)}
              onViewMembers={(gId) => setMembersGroupId(gId)}
            />
          </div>

          {(verifiedGroupId || groups.length === 0) && (
            <div
              className={`w-full xl:w-[320px] xl:sticky xl:top-6 flex-shrink-0 ${
                mobileViewTab === "feed" ? "hidden xl:block" : "block"
              }`}
            >
              <RightPanel
                onSettleEdge={(edge, groupId) => setSettleTarget({ edge, groupId })}
                onJoinGroup={(gId) => setJoinGroupId(gId)}
              />
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      <IdentityModal
        isOpen={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
      />

      <ExpenseFormModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        editingExpense={editingExpense}
      />

      <GroupFormModal
        isOpen={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
      />

      <FriendFormModal
        isOpen={friendModalOpen}
        onClose={() => {
          setFriendModalOpen(false);
          setTargetGroupForMember(null);
        }}
        targetGroupId={targetGroupForMember}
      />

      <JoinGroupModal
        groupId={joinGroupId}
        groupName={groups.find((g) => g.id === joinGroupId)?.name}
        onClose={() => setJoinGroupId(null)}
      />

      <ShareGroupModal
        groupId={shareGroupId}
        groupName={groups.find((g) => g.id === shareGroupId)?.name}
        onClose={() => setShareGroupId(null)}
      />

      <GroupMembersModal
        groupId={membersGroupId}
        onClose={() => setMembersGroupId(null)}
        onAddMember={(gId) => {
          setTargetGroupForMember(gId);
          setFriendModalOpen(true);
        }}
      />

      <SettleConfirmModal
        target={settleTarget}
        onClose={() => setSettleTarget(null)}
      />

      <AccountDeviceLinkModal
        isOpen={accountLinkOpen}
        onClose={() => setAccountLinkOpen(false)}
      />

      <ToastStack />
    </div>
  );
}
