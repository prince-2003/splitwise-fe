import { Suspense, useCallback, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import {
  hasTrustedAccountToken,
  isTokenForUser,
  useAppStore,
} from "@/store";
import { readGuestSecret } from "@/lib/storageConstants";
import type { NavSection } from "@/domain/types";
import { usePwaBackStack } from "@/app/routing/usePwaBackStack";
import {
  useAccountDevicesQuery,
  useAccountKeyReady,
  useIncomingApprovalsQuery,
  SplitrDataProvider, useSplitrData,
} from "@/lib/useSplitrData";
import { useSyncLifecycle } from "@/app/lifecycle/useSyncLifecycle";
import { AppShell } from "@/app/shell/AppShell";
import { ToastStack } from "@/components/ToastStack";
import { AppModals } from "@/app/AppModals";
import {
  DeviceVerifyView,
  InviteLandingView,
  OnboardingCarousel,
  PasskeyPrompt,
  RouteSuspenseFallback,
  WelcomeEntryView,
} from "@/app/lazyViews";
import { MainContent } from "@/app/MainContent";
import { WorkspaceBanners } from "@/app/WorkspaceBanners";
import { useAddExpenseAccess } from "@/app/useAddExpenseAccess";
import { SwUpdateBanner } from "@/app/lifecycle/SwUpdateBanner";
import { useAuthFlowState } from "@/features/auth/useAuthFlowState";
import { useDraftRestore } from "@/app/lifecycle/useDraftRestore";
import { useAccountKeyGuard } from "@/app/lifecycle/useAccountKeyGuard";
import { usePendingJoin } from "@/app/lifecycle/usePendingJoin";
import { useApprovalDeepLink } from "@/app/lifecycle/useApprovalDeepLink";
import { useFullLedgerHydration } from "@/app/lifecycle/useFullLedgerHydration";
import { useIsDesktop } from "@/lib/useIsDesktop";
import { useOverlayActions } from "@/app/useOverlayActions";
import { useOverlays } from "@/app/useOverlays";
import { useSwUpdate } from "@/app/lifecycle/useSwUpdate";
import { useLandingVisibility } from "@/app/lifecycle/useLandingVisibility";

export default function App() {
  const {
    currentUser,
    accountKeyTrusted,
    unconfirmedAccountId,
    oneMoreStep,
    tokens,
    pendingQueue,
    activeNav,
    activeGroupId,
    pendingApprovalRequest,
    approvalStatus,
    setActiveNav,
    pendingJoinGroupId,
    setPendingJoinGroupId,
  } = useAppStore();

  useLandingVisibility(
    !!currentUser || activeNav === "group" || window.location.pathname !== "/"
  );
  const accountKeyReady = useAccountKeyReady();
  const hasTrustedAccountAccess = hasTrustedAccountToken(
    tokens,
    currentUser?.id,
    accountKeyReady,
    accountKeyTrusted
  );
  const splitrData = useSplitrData();
  const {
    groups,
    people,
    expenses,
    settlements,
    nudges = [],
    hasMoreExpensesByGroup,
    hasMoreSettlementsByGroup,
    isLoading,
    isFetching,
    error: dataError,
    refreshAll,
  } = splitrData;

  const incompleteLedgerGroupIds = useFullLedgerHydration(
    hasMoreExpensesByGroup,
    hasMoreSettlementsByGroup
  );

  const unreadNudgesCount = nudges.filter(
    (n) => !n.readAt && (!currentUser?.id || n.to === currentUser.id)
  ).length;

  const { verifiedGroupId, activeGroupObj, canAddExpense } = useAddExpenseAccess(
    groups
  );

  const accountDevicesQuery = useAccountDevicesQuery(
    hasTrustedAccountAccess && activeNav === "devices"
  );

  const incomingApprovalsQuery = useIncomingApprovalsQuery(
    hasTrustedAccountAccess && !pendingApprovalRequest && !approvalStatus
  );

  const overlays = useOverlays(people, expenses);
  const {
    anyOverlayOpen,
    setIdentityModalOpen,
    setGroupModalOpen,
    setSettleTarget,
    setJoinGroupId,
    setInspectingConflict,
    setInspectingExpense,
    setPendingExternalInvite,
    closeAllOverlays,
    selectedFriend,
    splittingFriendId,
  } = overlays;
  const isDesktop = useIsDesktop();
  const [pairingRefreshKey, setPairingRefreshKey] = useState(0);
  const [viewOnlyGroupIds, setViewOnlyGroupIds] = useState<
    Record<string, boolean>
  >({});
  const {
    verifyScreenMode,
    setVerifyScreenMode,
    verifyDismissed,
    setVerifyDismissed,
    welcomeRecoveryMode,
    setWelcomeRecoveryMode,
    welcomeStartMode,
    setWelcomeStartMode,
    onboarded,
    handleCompleteOnboarding,
  } = useAuthFlowState({
    hasTrustedAccountAccess,
    currentUser,
    pendingApprovalRequestId: pendingApprovalRequest?.requestId,
  });

  usePendingJoin(hasTrustedAccountAccess);
  useAccountKeyGuard(hasTrustedAccountAccess, accountKeyReady);
  useApprovalDeepLink();

  const updateBlocked = anyOverlayOpen || pendingQueue.length > 0;
  const { swUpdateReady, swBannerSnoozed } = useSwUpdate(
    updateBlocked,
    pendingQueue.length
  );

  useDraftRestore(overlays, groups, expenses, isLoading);

  const actions = useOverlayActions(overlays, {
    canAddExpense,
    verifiedGroupId,
    activeGroupArchivedAt: activeGroupObj?.archivedAt,
  });
  const { handleOpenNewExpense, handleSplitWithFriend, handleAddPeopleWithFriend } = actions;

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
    [setJoinGroupId]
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
  const activeGroup =
    activeGroupId ? groups.find((g) => g.id === activeGroupId) ?? null : null;
  const activeGroupTokens = activeGroupId ? tokens[activeGroupId] : undefined;

  const modals = (
    <SplitrDataProvider value={splitrData}>
      <AppModals
        overlays={overlays}
        actions={actions}
        groups={groups}
        expenses={expenses}
        settlements={settlements}
        setWelcomeRecoveryMode={setWelcomeRecoveryMode}
      />
    </SplitrDataProvider>
  );

  const swUpdateBanner = (
    <SwUpdateBanner
      swUpdateReady={swUpdateReady}
      swBannerSnoozed={swBannerSnoozed}
      anyOverlayOpen={anyOverlayOpen}
    />
  );

  const renderStandalone = (screen: ReactNode) => (
    <>
      <Suspense fallback={<RouteSuspenseFallback />}>{screen}</Suspense>
      {modals}
      {swUpdateBanner}
      <ToastStack />
    </>
  );

  // 1. Standalone Guest Group Invite Landing (when opening ?group=...&secret=... unauthenticated)
  if (
    !currentUser &&
    activeNav === "group" &&
    activeGroupId &&
    (activeGroupTokens?.groupSecret || readGuestSecret(activeGroupId)) &&
    !isTokenForUser(activeGroupTokens, undefined, true) &&
    !viewOnlyGroupIds[activeGroupId]
  ) {
    const ownerName = activeGroup?.owner
      ? people.find((p) => p.id === activeGroup.owner)?.name?.trim() || undefined
      : undefined;
    return renderStandalone(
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
        onChooseSignIn={(mode) => {
          // Joining needs an account: sign up / sign in first, then the app
          // joins this group (signed) automatically.
          setPendingJoinGroupId(activeGroupId);
          setWelcomeStartMode(mode);
          setActiveNav("dashboard", null);
        }}
      />
    );
  }

  // 2. Standalone Unauthenticated Passwordless Entry (or explicit verification mode)
  if (!currentUser && activeNav !== "group") {
    if (verifyScreenMode) {
      return renderStandalone(
        <DeviceVerifyView
          onSwitchAccount={() => setVerifyScreenMode(false)}
          onUnlocked={() => setVerifyScreenMode(false)}
          onDismiss={() => setVerifyScreenMode(false)}
        />
      );
    }
    if (!welcomeRecoveryMode && !onboarded && !pendingJoinGroupId) {
      return renderStandalone(
        <OnboardingCarousel onComplete={handleCompleteOnboarding} />
      );
    }
    return renderStandalone(
      <WelcomeEntryView
        initialMode={welcomeStartMode}
        inviteContext={
          pendingJoinGroupId
            ? {
                groupName: groups.find((g) => g.id === pendingJoinGroupId)?.name,
                onPreviewViewOnly: () => {
                  setPendingJoinGroupId(null);
                  setActiveNav("group", pendingJoinGroupId);
                },
              }
            : undefined
        }
        initialRecoveryMode={welcomeRecoveryMode}
        onSuccess={() => setWelcomeRecoveryMode(false)}
      />
    );
  }

  // 3. Standalone Device Verification screen (half-login approval or explicit Verify tab on untrusted device)
  // This browser lost its key: nothing works until they sign in again, so there is no way past it.
  const unconfirmed =
    !!currentUser?.id && unconfirmedAccountId === currentUser.id && !hasTrustedAccountAccess;
  const needsVerificationScreen =
    !!currentUser &&
    (verifyScreenMode ||
      unconfirmed ||
      (!!oneMoreStep && !hasTrustedAccountAccess) ||
      (!hasTrustedAccountAccess &&
        !verifiedGroupId &&
        !verifyDismissed &&
        (activeNav === "devices" ||
          activeNav === "account" ||
          // "" is a sign-in that is not finished: the server has not said whose account it is yet.
          ((!!pendingApprovalRequest || currentUser.id === "") && activeNav !== "group") ||
          approvalStatus === "expired" ||
          approvalStatus === "denied")));
  if (needsVerificationScreen) {
    return renderStandalone(
      <DeviceVerifyView
        onSwitchAccount={() => setVerifyScreenMode(false)}
        onUnlocked={() => setVerifyScreenMode(false)}
        unconfirmed={unconfirmed}
        onDismiss={
          unconfirmed
            ? undefined
            : () => {
                setVerifyScreenMode(false);
                setVerifyDismissed(true);
                useAppStore.setState({ oneMoreStep: null });
                if (
                  (activeNav === "devices" || activeNav === "account") &&
                  !hasTrustedAccountAccess
                ) {
                  setActiveNav("dashboard");
                }
              }
        }
      />
    );
  }

  // 4. Main Responsive Workspace (Mobile < 768px + 3-column Desktop >= 768px)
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
          syncError={dataError ? String(dataError) : null}
          unreadNudgesCount={unreadNudgesCount}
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
          onInspectExpense={(expense) => setInspectingExpense(expense)}
          onAddPeopleWithFriend={(friend) => {
            void handleAddPeopleWithFriend(friend);
          }}
          banners={
          <WorkspaceBanners
            groups={groups}
            hasTrustedAccountAccess={hasTrustedAccountAccess}
            incomingApprovals={incomingApprovalsQuery.data}
            wsConnected={wsConnected}
            onInspectConflict={setInspectingConflict}
          />
        }
      >
        <MainContent
          activeNav={activeNav}
          data={splitrData}
          overlays={overlays}
          actions={actions}
          hasTrustedAccountAccess={hasTrustedAccountAccess}
          incompleteLedgerGroupIds={incompleteLedgerGroupIds}
          isDesktop={isDesktop}
          devices={{
            accountDevicesQuery,
            incomingApprovalsQuery,
            pairingRefreshKey,
            setPairingRefreshKey,
          }}
        />
      </AppShell>
      {modals}
      {hasTrustedAccountAccess && currentUser && (
        <Suspense fallback={null}>
          <PasskeyPrompt key={currentUser.id} userId={currentUser.id} blocked={anyOverlayOpen} />
        </Suspense>
      )}
      {swUpdateBanner}
      </>
    </MotionConfig>
  );
}
