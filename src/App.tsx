import { useCallback, useEffect, useState } from "react";
import {
  applyPendingSwUpdate,
  dismissPendingSwUpdate,
  hasPendingSwUpdate,
  SW_UPDATE_EVENT,
} from "@/core/swUpdate";
import { MotionConfig } from "motion/react";
import {
  getActiveVerifiedToken,
  hasTrustedAccountToken,
  isTokenForUser,
  useAppStore,
} from "@/core/store";
import type {
  DebtEdge,
  Expense,
  NavSection,
  Person,
  SyncConflict,
} from "@/core/types";
import { usePwaBackStack } from "@/hooks/usePwaBackStack";
import {
  useAccountDevicesQuery,
  useAccountKeyReady,
  useIncomingApprovalsQuery,
  useSplitrData,
} from "@/hooks/useSplitrData";
import {
  useSyncLifecycle,
  type ExternalInvitePromptPayload,
} from "@/hooks/useSyncLifecycle";
import { ActivityView } from "@/features/activity/ActivityView";
import { ApprovalBanners } from "@/features/banners/ApprovalBanners";
import { ConflictBanner } from "@/features/banners/ConflictBanner";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { DevicesVaultView } from "@/features/devices/DevicesVaultView";
import { FriendsView } from "@/features/friends/FriendsView";
import { GroupLedgerView } from "@/features/group/GroupLedgerView";
import { AddFriendModal } from "@/features/modals/AddFriendModal";
import { ConflictDetailModal } from "@/features/modals/ConflictDetailModal";
import { CreateGroupModal } from "@/features/modals/CreateGroupModal";
import { ExpenseDetailModal } from "@/features/modals/ExpenseDetailModal";
import { ExpenseFormModal } from "@/features/modals/ExpenseFormModal";
import { GroupShareMembersModal } from "@/features/modals/GroupShareMembersModal";
import {
  ExternalInviteGuardModal,
  IdentityModal,
  JoinGroupModal,
} from "@/features/modals/IdentityModals";
import { RecoverMemberModal } from "@/features/modals/RecoverMemberModal";
import { SettleModal } from "@/features/modals/SettleModal";
import { DeviceVerifyView } from "@/features/onboarding/DeviceVerifyView";
import { InviteLandingView } from "@/features/onboarding/InviteLandingView";
import { OnboardingCarousel } from "@/features/onboarding/OnboardingCarousel";
import { WelcomeEntryView } from "@/features/onboarding/WelcomeEntryView";
import { AppShell } from "@/features/shell/AppShell";
import { ToastStack } from "@/ui/ToastStack";

export default function App() {
  const {
    currentUser,
    accountKeyTrusted,
    tokens,
    activeNav,
    activeGroupId,
    pendingApprovalRequest,
    approvalStatus,
    setActiveNav,
    ensureDirectGroup,
    generateMemberRecoveryUrl,
    pushToast,
  } = useAppStore();

  const accountKeyReady = useAccountKeyReady();
  const hasTrustedAccountAccess = hasTrustedAccountToken(
    tokens,
    currentUser?.id,
    accountKeyReady,
    accountKeyTrusted
  );

  const {
    groups,
    people,
    expenses,
    settlements,
    groupErrors,
    hasMoreExpensesByGroup,
    loadingOlderGroupId,
    loadOlderExpenses,
    isLoading,
    isFetching,
    refreshAll,
  } = useSplitrData();

  const verifiedEntry = getActiveVerifiedToken(groups, tokens, currentUser?.id);
  const verifiedGroupId = verifiedEntry?.[0] ?? null;

  const canAddExpense =
    !!currentUser &&
    !!verifiedGroupId &&
    (activeNav !== "group" ||
      !!(
        activeGroupId &&
        isTokenForUser(tokens[activeGroupId], currentUser.id, true)
      ));

  const accountDevicesQuery = useAccountDevicesQuery(
    hasTrustedAccountAccess && activeNav === "devices"
  );

  const incomingApprovalsQuery = useIncomingApprovalsQuery(
    hasTrustedAccountAccess && !pendingApprovalRequest && !approvalStatus
  );

  // Modal & sheet state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [inspectingExpense, setInspectingExpense] = useState<Expense | null>(null);
  const [focusedExpenseId, setFocusedExpenseId] = useState<string | null>(null);
  const [splittingFriendId, setSplittingFriendId] = useState<string | null>(null);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [friendTargetGroupId, setFriendTargetGroupId] = useState<string | null>(
    null
  );
  const [joinGroupId, setJoinGroupId] = useState<string | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    edge: DebtEdge;
    groupId: string;
  } | null>(null);
  const [shareMembersState, setShareMembersState] = useState<{
    groupId: string;
    initialTab: "share" | "members";
  } | null>(null);
  const [recoverState, setRecoverState] = useState<{
    memberName: string;
    url: string;
    loading: boolean;
    error?: string;
  } | null>(null);
  const [inspectingConflict, setInspectingConflict] =
    useState<SyncConflict | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<Person | null>(null);
  const [pairingRefreshKey, setPairingRefreshKey] = useState(0);
  const [viewOnlyGroupIds, setViewOnlyGroupIds] = useState<
    Record<string, boolean>
  >({});
  const [verifyScreenMode, setVerifyScreenMode] = useState(false);
  const [verifyDismissed, setVerifyDismissed] = useState(false);
  const [welcomeRecoveryMode, setWelcomeRecoveryMode] = useState(false);
  const [onboarded, setOnboarded] = useState<boolean>(() => {
    try {
      return localStorage.getItem("splitr_onboarded") === "1";
    } catch {
      return false;
    }
  });
  const [pendingExternalInvite, setPendingExternalInvite] =
    useState<ExternalInvitePromptPayload | null>(null);
  const [swUpdateReady, setSwUpdateReady] = useState<boolean>(() =>
    hasPendingSwUpdate()
  );

  useEffect(() => {
    const onSwUpdate = () => {
      setSwUpdateReady(true);
    };
    window.addEventListener(SW_UPDATE_EVENT, onSwUpdate);
    return () => {
      window.removeEventListener(SW_UPDATE_EVENT, onSwUpdate);
    };
  }, []);

  const handleCompleteOnboarding = useCallback(() => {
    try {
      localStorage.setItem("splitr_onboarded", "1");
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setOnboarded(true);
  }, []);

  const closeAllOverlays = useCallback(() => {
    setExpenseModalOpen(false);
    setEditingExpense(null);
    setInspectingExpense(null);
    setIdentityModalOpen(false);
    setGroupModalOpen(false);
    setFriendModalOpen(false);
    setFriendTargetGroupId(null);
    setJoinGroupId(null);
    setSettleTarget(null);
    setShareMembersState(null);
    setRecoverState(null);
    setInspectingConflict(null);
    setPendingExternalInvite(null);
  }, []);

  const anyOverlayOpen =
    expenseModalOpen ||
    !!inspectingExpense ||
    identityModalOpen ||
    groupModalOpen ||
    friendModalOpen ||
    !!joinGroupId ||
    !!settleTarget ||
    !!shareMembersState ||
    !!recoverState ||
    !!inspectingConflict ||
    !!pendingExternalInvite;

  const handleOpenNewExpense = useCallback(() => {
    if (!canAddExpense) return;
    setEditingExpense(null);
    setExpenseModalOpen(true);
  }, [canAddExpense]);

  const handleOpenJoinModal = useCallback(
    (gid: string) => {
      if (useAppStore.getState().currentUser) {
        setJoinGroupId(gid);
      } else {
        setViewOnlyGroupIds((prev) => {
          if (!prev[gid]) return prev;
          const next = { ...prev };
          delete next[gid];
          return next;
        });
      }
    },
    []
  );

  const { wsConnected } = useSyncLifecycle({
    groups,
    refreshAll,
    canAddExpense,
    onOpenJoinModal: handleOpenJoinModal,
    onConfirmExternalInvite: setPendingExternalInvite,
    onCloseAllOverlays: closeAllOverlays,
    onQuickAddExpense: handleOpenNewExpense,
  });

  const handleRestoreNav = useCallback(
    (nav: NavSection, groupId: string | null) => {
      setActiveNav(nav, groupId);
    },
    [setActiveNav]
  );

  usePwaBackStack({
    activeNav,
    activeGroupId,
    anyOverlayOpen,
    onCloseAllOverlays: closeAllOverlays,
    onRestoreNav: handleRestoreNav,
  });

  // Reset verify override once the user has trusted account access or signed out
  useEffect(() => {
    if (hasTrustedAccountAccess || !currentUser) {
      setVerifyScreenMode(false);
    }
  }, [hasTrustedAccountAccess, currentUser]);

  // Reset verification dismissal when approval request or signed-in user changes
  useEffect(() => {
    setVerifyDismissed(false);
  }, [pendingApprovalRequest?.requestId, currentUser?.id]);

  // Reset welcome recovery mode once signed in
  useEffect(() => {
    if (currentUser) {
      setWelcomeRecoveryMode(false);
    }
  }, [currentUser]);

  // Keep selectedFriend synced with updated people list
  useEffect(() => {
    if (!selectedFriend) return;
    const fresh = people.find((p) => p.id === selectedFriend.id) ?? null;
    if (!fresh) {
      setSelectedFriend(null);
    } else if (fresh.name !== selectedFriend.name) {
      setSelectedFriend(fresh);
    }
  }, [people, selectedFriend]);

  const handleSplitWithFriend = async (friend: Person) => {
    if (splittingFriendId) return;
    setSplittingFriendId(friend.id);
    try {
      const groupId = await ensureDirectGroup(friend.id);
      if (groupId) {
        setActiveNav("group", groupId);
        setEditingExpense(null);
        setExpenseModalOpen(true);
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not open friend group.",
        "error"
      );
    } finally {
      setSplittingFriendId(null);
    }
  };

  const handleRecoverMember = async (
    groupId: string,
    targetPersonId: string,
    memberName: string
  ) => {
    setRecoverState({ memberName, url: "", loading: true });
    try {
      const url = await generateMemberRecoveryUrl(groupId, targetPersonId);
      setRecoverState({ memberName, url, loading: false });
      try {
        await navigator.clipboard.writeText(url);
        pushToast(
          `Sign-in link for ${memberName} copied (expires in 5m).`,
          "success"
        );
      } catch {
        pushToast("Sign-in link generated (expires in 5m).", "info");
      }
    } catch (err) {
      setRecoverState({
        memberName,
        url: "",
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not generate sign-in link.",
      });
    }
  };

  const activeGroup =
    activeGroupId ? groups.find((g) => g.id === activeGroupId) ?? null : null;
  const activeGroupTokens = activeGroupId ? tokens[activeGroupId] : undefined;
  const joinGroupObj = joinGroupId
    ? groups.find((g) => g.id === joinGroupId)
    : undefined;

  const modals = (
    <>
      <ExpenseDetailModal
        expense={inspectingExpense}
        onClose={() => setInspectingExpense(null)}
        onEdit={(exp) => {
          setInspectingExpense(null);
          setEditingExpense(exp);
          setExpenseModalOpen(true);
        }}
        onOpenInGroup={(exp) => {
          setInspectingExpense(null);
          setFocusedExpenseId(exp.id);
          setActiveNav("group", exp.groupId);
        }}
      />

      <ExpenseFormModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        editingExpense={editingExpense}
      />

      <IdentityModal
        isOpen={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
        onUseRecoveryLink={() => {
          setIdentityModalOpen(false);
          setActiveNav("dashboard", null);
          setWelcomeRecoveryMode(true);
        }}
      />

      <JoinGroupModal
        groupId={joinGroupId}
        groupName={joinGroupObj?.name}
        onClose={() => setJoinGroupId(null)}
      />

      <ExternalInviteGuardModal
        pendingInvite={pendingExternalInvite}
        onClose={() => setPendingExternalInvite(null)}
      />

      <CreateGroupModal
        isOpen={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
      />

      <AddFriendModal
        isOpen={friendModalOpen}
        targetGroupId={friendTargetGroupId}
        onClose={() => {
          setFriendModalOpen(false);
          setFriendTargetGroupId(null);
        }}
      />

      <SettleModal
        target={settleTarget}
        onClose={() => setSettleTarget(null)}
      />

      <GroupShareMembersModal
        groupId={shareMembersState?.groupId ?? null}
        initialTab={shareMembersState?.initialTab ?? "share"}
        onClose={() => setShareMembersState(null)}
        onAddMember={(gid) => {
          setShareMembersState(null);
          setFriendTargetGroupId(gid);
          setFriendModalOpen(true);
        }}
        onRecoverMember={(personId, name) => {
          if (!shareMembersState?.groupId) return;
          void handleRecoverMember(shareMembersState.groupId, personId, name);
        }}
      />

      <RecoverMemberModal
        isOpen={!!recoverState}
        onClose={() => setRecoverState(null)}
        memberName={recoverState?.memberName}
        url={recoverState?.url ?? ""}
        loading={recoverState?.loading}
        error={recoverState?.error}
      />

      <ConflictDetailModal
        conflict={inspectingConflict}
        onClose={() => setInspectingConflict(null)}
      />
    </>
  );

  const swUpdateBanner = swUpdateReady ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-4 right-4 md:bottom-6 md:left-6 md:right-auto z-[55] pointer-events-none flex justify-center md:justify-start"
    >
      <div className="pointer-events-auto inline-flex items-center gap-3 bg-obsidian text-on-obsidian border border-obsidian-inset rounded-full px-4 py-2 shadow-(--shadow-overlay) max-w-full">
        <span
          className="w-2 h-2 rounded-full bg-emerald shrink-0"
          aria-hidden="true"
        />
        <span className="text-label-sm font-semibold whitespace-nowrap">
          New version ready
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void applyPendingSwUpdate()}
            className="min-h-[32px] px-3 rounded-full bg-alabaster text-obsidian text-label-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => {
              dismissPendingSwUpdate();
              setSwUpdateReady(false);
            }}
            className="min-h-[32px] px-2.5 rounded-full text-warm-stone hover:text-on-obsidian text-label-sm font-medium transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // 1. Standalone Guest Group Invite Landing (when opening ?group=...&secret=... unauthenticated)
  if (
    !currentUser &&
    activeNav === "group" &&
    activeGroupId &&
    activeGroupTokens?.groupSecret &&
    !isTokenForUser(activeGroupTokens, undefined, true) &&
    !viewOnlyGroupIds[activeGroupId]
  ) {
    const ownerName = activeGroup?.owner
      ? people.find((p) => p.id === activeGroup.owner)?.name
      : undefined;
    return (
      <>
        <InviteLandingView
          groupId={activeGroupId}
          groupName={activeGroup?.name}
          groupCategory={activeGroup?.category}
          memberCount={activeGroup?.memberIds.length}
          inviterName={ownerName}
          onPreviewViewOnly={() =>
            setViewOnlyGroupIds((prev) => ({
              ...prev,
              [activeGroupId]: true,
            }))
          }
          onUseRecoveryLink={() => {
            setWelcomeRecoveryMode(true);
            setActiveNav("dashboard", null);
          }}
          onJoined={() => setActiveNav("group", activeGroupId)}
        />
        {modals}
        {swUpdateBanner}
        <ToastStack />
      </>
    );
  }

  // 2. Standalone Unauthenticated Passwordless Entry (or explicit verification mode)
  if (!currentUser && activeNav !== "group") {
    if (verifyScreenMode) {
      return (
        <>
          <DeviceVerifyView
            wsConnected={wsConnected}
            onCreateGroup={() => setGroupModalOpen(true)}
            onSwitchAccount={() => setVerifyScreenMode(false)}
            onUnlocked={() => setVerifyScreenMode(false)}
            onDismiss={() => setVerifyScreenMode(false)}
          />
          {modals}
          {swUpdateBanner}
          <ToastStack />
        </>
      );
    }
    if (!welcomeRecoveryMode && !onboarded) {
      return (
        <>
          <OnboardingCarousel onComplete={handleCompleteOnboarding} />
          {modals}
          {swUpdateBanner}
          <ToastStack />
        </>
      );
    }
    return (
      <>
        <WelcomeEntryView
          initialRecoveryMode={welcomeRecoveryMode}
          onSuccess={() => {
            setWelcomeRecoveryMode(false);
            const st = useAppStore.getState();
            if (
              st.pendingApprovalRequest ||
              st.approvalStatus === "expired" ||
              st.approvalStatus === "denied"
            ) {
              setVerifyScreenMode(true);
            }
          }}
        />
        {modals}
        {swUpdateBanner}
        <ToastStack />
      </>
    );
  }

  // 3. Standalone Device Verification screen (half-login approval or explicit Verify tab on untrusted device)
  const needsVerificationScreen =
    !!currentUser &&
    (verifyScreenMode ||
      (!hasTrustedAccountAccess &&
        !verifiedGroupId &&
        !verifyDismissed &&
        (activeNav === "devices" ||
          (!!pendingApprovalRequest && activeNav !== "group") ||
          approvalStatus === "expired" ||
          approvalStatus === "denied")));

  if (needsVerificationScreen) {
    return (
      <>
        <DeviceVerifyView
          wsConnected={wsConnected}
          onCreateGroup={() => setGroupModalOpen(true)}
          onSwitchAccount={() => setVerifyScreenMode(false)}
          onUnlocked={() => setVerifyScreenMode(false)}
          onDismiss={() => {
            setVerifyScreenMode(false);
            setVerifyDismissed(true);
            if (activeNav === "devices" && !hasTrustedAccountAccess) {
              setActiveNav("dashboard");
            }
          }}
        />
        {modals}
        {swUpdateBanner}
        <ToastStack />
      </>
    );
  }

  // 4. Main Responsive Workspace (Mobile < 768px + 3-column Desktop >= 768px)
  const renderMainContent = () => {
    switch (activeNav) {
      case "activity":
        return (
          <ActivityView
            groups={groups}
            people={people}
            expenses={expenses}
            settlements={settlements}
            isLoading={isLoading}
            onInspectExpense={(exp) => setInspectingExpense(exp)}
          />
        );
      case "friends":
        return (
          <FriendsView
            groups={groups}
            people={people}
            expenses={expenses}
            settlements={settlements}
            selectedFriend={selectedFriend}
            splittingFriendId={splittingFriendId}
            isLoading={isLoading}
            onAddFriend={() => {
              setFriendTargetGroupId(null);
              setFriendModalOpen(true);
            }}
            onSplitWithFriend={(friend) => {
              void handleSplitWithFriend(friend);
            }}
            onSelectFriend={(friend) => setSelectedFriend(friend)}
          />
        );
      case "devices":
        return (
          <DevicesVaultView
            hasTrustedAccountAccess={hasTrustedAccountAccess}
            devices={accountDevicesQuery.data ?? []}
            loading={accountDevicesQuery.isLoading}
            fetching={accountDevicesQuery.isFetching}
            pairingRefreshKey={pairingRefreshKey}
            onRefreshDevices={async () => {
              setPairingRefreshKey((k) => k + 1);
              await Promise.all([
                accountDevicesQuery.refetch({ throwOnError: true }),
                hasTrustedAccountAccess
                  ? incomingApprovalsQuery.refetch()
                  : Promise.resolve(),
              ]);
            }}
            groups={groups}
          />
        );
      case "group":
        return (
          <GroupLedgerView
            groups={groups}
            people={people}
            expenses={expenses}
            settlements={settlements}
            groupErrors={groupErrors}
            hasMoreExpensesByGroup={hasMoreExpensesByGroup}
            loadingOlderGroupId={loadingOlderGroupId}
            isLoading={isLoading}
            focusedExpenseId={focusedExpenseId}
            onClearFocusedExpense={() => setFocusedExpenseId(null)}
            onLoadOlderExpenses={loadOlderExpenses}
            onNewExpense={handleOpenNewExpense}
            onEditExpense={(exp) => {
              setEditingExpense(exp);
              setExpenseModalOpen(true);
            }}
            onNewGroup={() => setGroupModalOpen(true)}
            onAddMemberToGroup={(gid) => {
              setFriendTargetGroupId(gid);
              setFriendModalOpen(true);
            }}
            onShareGroup={(gid) =>
              setShareMembersState({ groupId: gid, initialTab: "share" })
            }
            onViewMembers={(gid) =>
              setShareMembersState({ groupId: gid, initialTab: "members" })
            }
            onJoinGroup={(gid) => setJoinGroupId(gid)}
            onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
          />
        );
      case "dashboard":
      default:
        return (
          <DashboardView
            groups={groups}
            people={people}
            expenses={expenses}
            settlements={settlements}
            hasTrustedAccountAccess={hasTrustedAccountAccess}
            isLoading={isLoading}
            onNewGroup={() => setGroupModalOpen(true)}
            onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
            onJoinGroup={(gid) => setJoinGroupId(gid)}
            onInspectExpense={(exp) => setInspectingExpense(exp)}
          />
        );
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <>
        <AppShell
        groups={groups}
        people={people}
        expenses={expenses}
        settlements={settlements}
        hasTrustedAccountAccess={hasTrustedAccountAccess}
        pairingRefreshKey={pairingRefreshKey}
        isFetching={isFetching}
        selectedFriend={selectedFriend}
        splittingFriendId={splittingFriendId}
        onRefresh={refreshAll}
        onNewExpense={handleOpenNewExpense}
        onNewGroup={() => setGroupModalOpen(true)}
        onOpenIdentity={() => setIdentityModalOpen(true)}
        onOpenAccountLink={() => setActiveNav("devices")}
        onOpenVerify={() => setVerifyScreenMode(true)}
        onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
        onJoinGroup={(gid) => setJoinGroupId(gid)}
        onSplitWithFriend={(friend) => {
          void handleSplitWithFriend(friend);
        }}
        banners={
          <>
            <ApprovalBanners
              groups={groups}
              hasTrustedAccountAccess={hasTrustedAccountAccess}
              incomingApprovals={incomingApprovalsQuery.data}
              wsConnected={wsConnected}
            />
            <ConflictBanner
              groups={groups}
              onInspectConflict={(c) => setInspectingConflict(c)}
            />
          </>
        }
      >
        {renderMainContent()}
      </AppShell>
      {modals}
      {swUpdateBanner}
    </>
    </MotionConfig>
  );
}
