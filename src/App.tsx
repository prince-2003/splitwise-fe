import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copyToClipboard } from "@/core/clipboard";
import { runCloseGuard } from "@/core/closeGuard";
import {
  applyPendingSwUpdate,
  hasPendingSwUpdate,
  isSwUpdateBannerSnoozed,
  setUpdateBlocked,
  deferSwUpdateForSession,
  SW_UPDATE_EVENT,
} from "@/core/swUpdate";
import { MotionConfig } from "motion/react";
import {
  clearDraft,
  readDraft,
  readGuestSecret,
  STORAGE_KEYS,
} from "@/core/storageConstants";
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
import type {
  ExpenseDraft,
  ExpenseFormPrefill,
} from "@/hooks/useExpenseForm";
import type { GroupDraft } from "@/features/modals/CreateGroupModal";
import type { SettleDraft } from "@/features/modals/SettleModal";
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
import { ApprovalBanners } from "@/features/banners/ApprovalBanners";
import { ConflictBanner } from "@/features/banners/ConflictBanner";
import { SecurityAlertBanner } from "@/features/banners/SecurityAlertBanner";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { AppShell } from "@/features/shell/AppShell";
import { ToastStack } from "@/ui/ToastStack";

const ActivityView = lazy(() =>
  import("@/features/activity/ActivityView").then((m) => ({
    default: m.ActivityView,
  }))
);
const DevicesVaultView = lazy(() =>
  import("@/features/devices/DevicesVaultView").then((m) => ({
    default: m.DevicesVaultView,
  }))
);
const FriendsView = lazy(() =>
  import("@/features/friends/FriendsView").then((m) => ({
    default: m.FriendsView,
  }))
);
const GroupLedgerView = lazy(() =>
  import("@/features/group/GroupLedgerView").then((m) => ({
    default: m.GroupLedgerView,
  }))
);
const AddFriendModal = lazy(() =>
  import("@/features/modals/AddFriendModal").then((m) => ({
    default: m.AddFriendModal,
  }))
);
const ConflictDetailModal = lazy(() =>
  import("@/features/modals/ConflictDetailModal").then((m) => ({
    default: m.ConflictDetailModal,
  }))
);
const CreateGroupModal = lazy(() =>
  import("@/features/modals/CreateGroupModal").then((m) => ({
    default: m.CreateGroupModal,
  }))
);
const DeleteAccountModal = lazy(() =>
  import("@/features/modals/DeleteAccountModal").then((m) => ({
    default: m.DeleteAccountModal,
  }))
);
const ExpenseDetailModal = lazy(() =>
  import("@/features/modals/ExpenseDetailModal").then((m) => ({
    default: m.ExpenseDetailModal,
  }))
);
const ExpenseFormModal = lazy(() =>
  import("@/features/modals/ExpenseFormModal").then((m) => ({
    default: m.ExpenseFormModal,
  }))
);
const FriendDetailModal = lazy(() =>
  import("@/features/modals/FriendDetailModal").then((m) => ({
    default: m.FriendDetailModal,
  }))
);
const GroupShareMembersModal = lazy(() =>
  import("@/features/modals/GroupShareMembersModal").then((m) => ({
    default: m.GroupShareMembersModal,
  }))
);
const ExternalInviteGuardModal = lazy(() =>
  import("@/features/modals/IdentityModals").then((m) => ({
    default: m.ExternalInviteGuardModal,
  }))
);
const IdentityModal = lazy(() =>
  import("@/features/modals/IdentityModals").then((m) => ({
    default: m.IdentityModal,
  }))
);
const JoinGroupModal = lazy(() =>
  import("@/features/modals/IdentityModals").then((m) => ({
    default: m.JoinGroupModal,
  }))
);
const RecoverMemberModal = lazy(() =>
  import("@/features/modals/RecoverMemberModal").then((m) => ({
    default: m.RecoverMemberModal,
  }))
);
const SettleModal = lazy(() =>
  import("@/features/modals/SettleModal").then((m) => ({
    default: m.SettleModal,
  }))
);
const DeviceVerifyView = lazy(() =>
  import("@/features/onboarding/DeviceVerifyView").then((m) => ({
    default: m.DeviceVerifyView,
  }))
);
const InviteLandingView = lazy(() =>
  import("@/features/onboarding/InviteLandingView").then((m) => ({
    default: m.InviteLandingView,
  }))
);
const OnboardingCarousel = lazy(() =>
  import("@/features/onboarding/OnboardingCarousel").then((m) => ({
    default: m.OnboardingCarousel,
  }))
);
const WelcomeEntryView = lazy(() =>
  import("@/features/onboarding/WelcomeEntryView").then((m) => ({
    default: m.WelcomeEntryView,
  }))
);

function RouteSuspenseFallback() {
  return <div className="min-h-screen bg-alabaster" aria-hidden="true" />;
}

function WorkspaceSuspenseFallback() {
  return <div className="min-h-[40vh] bg-alabaster" aria-hidden="true" />;
}

export default function App() {
  const {
    currentUser,
    accountKeyTrusted,
    tokens,
    pendingQueue,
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
    nudges = [],
    activeGroupTemplates = [],
    groupErrors,
    hasMoreExpensesByGroup,
    loadingOlderGroupId,
    loadOlderExpenses,
    hasMoreSettlementsByGroup,
    loadingOlderSettlementsGroupId,
    loadOlderSettlements,
    isLoading,
    isFetching,
    error: dataError,
    refreshAll,
  } = useSplitrData();

  // Balances, "you owe / owed", settle-up amounts and totals are all computed
  // client-side from the ledger. A group whose history spans more than one
  // page (50 items) must therefore be fully loaded, or every one of those
  // figures is silently wrong. Keep such groups fully hydrated.
  const partialLedgerGroupIds = Array.from(
    new Set([
      ...Object.keys(hasMoreExpensesByGroup).filter(
        (gid) => hasMoreExpensesByGroup[gid]
      ),
      ...Object.keys(hasMoreSettlementsByGroup ?? {}).filter(
        (gid) => hasMoreSettlementsByGroup?.[gid]
      ),
    ])
  )
    .sort()
    .join(",");
  const incompleteLedgerGroupIds = useMemo(
    () => new Set(partialLedgerGroupIds.split(",").filter(Boolean)),
    [partialLedgerGroupIds]
  );
  const fullLedgerLoadRef = useRef<{
    inFlight: Set<string>;
    failedAt: Map<string, number>;
  }>({ inFlight: new Set(), failedAt: new Map() });
  const [fullLedgerRetryTick, setFullLedgerRetryTick] = useState(0);
  useEffect(() => {
    if (!partialLedgerGroupIds || !navigator.onLine) return;
    const { inFlight, failedAt } = fullLedgerLoadRef.current;
    const now = Date.now();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    for (const gid of partialLedgerGroupIds.split(",")) {
      if (inFlight.has(gid)) continue;
      const lastFail = failedAt.get(gid);
      if (lastFail !== undefined && now - lastFail < 30_000) {
        retryTimer ??= setTimeout(
          () => setFullLedgerRetryTick((n) => n + 1),
          30_000 - (now - lastFail)
        );
        continue;
      }
      inFlight.add(gid);
      void import("@/core/exportLedger")
        .then((m) => m.ensureFullGroupLedgerLoaded(gid))
        .then(() => failedAt.delete(gid))
        .catch(() => failedAt.set(gid, Date.now()))
        .finally(() => inFlight.delete(gid));
    }
    return () => {
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [partialLedgerGroupIds, fullLedgerRetryTick]);

  const unreadNudgesCount = nudges.filter(
    (n) => !n.readAt && (!currentUser?.id || n.to === currentUser.id)
  ).length;

  const verifiedEntry = getActiveVerifiedToken(groups, tokens, currentUser?.id);
  const verifiedGroupId = verifiedEntry?.[0] ?? null;

  const activeGroupObj = activeGroupId
    ? groups.find((g) => g.id === activeGroupId)
    : undefined;

  const canAddExpense =
    !!currentUser &&
    !!verifiedGroupId &&
    (activeNav !== "group" ||
      !!(
        activeGroupId &&
        !activeGroupObj?.archivedAt &&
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
  const [expensePrefill, setExpensePrefill] =
    useState<ExpenseFormPrefill | null>(null);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);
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
    initialTab: "share" | "members" | "settings";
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
  const [mobileFriendDetail, setMobileFriendDetail] = useState<Person | null>(
    null
  );
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return true;
    }
    return window.matchMedia("(min-width: 768px)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(min-width: 768px)");
    setIsDesktop(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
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
  const [swBannerSnoozed, setSwBannerSnoozed] = useState<boolean>(() =>
    isSwUpdateBannerSnoozed()
  );

  useEffect(() => {
    const onSwUpdate = () => {
      setSwUpdateReady(hasPendingSwUpdate());
      setSwBannerSnoozed(isSwUpdateBannerSnoozed());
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

  const closeAllOverlays = useCallback((): boolean => {
    // An open form with unsaved input asks before being discarded.
    if (runCloseGuard()) return false;
    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
    clearDraft(STORAGE_KEYS.DRAFT_SETTLE);
    clearDraft(STORAGE_KEYS.DRAFT_GROUP);
    setExpenseModalOpen(false);
    setEditingExpense(null);
    setExpensePrefill(null);
    setDeleteAccountModalOpen(false);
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
    setMobileFriendDetail(null);
    return true;
  }, []);

  const anyOverlayOpen =
    expenseModalOpen ||
    !!editingExpense ||
    !!inspectingExpense ||
    identityModalOpen ||
    groupModalOpen ||
    deleteAccountModalOpen ||
    friendModalOpen ||
    !!joinGroupId ||
    !!settleTarget ||
    !!shareMembersState ||
    !!recoverState ||
    !!inspectingConflict ||
    !!pendingExternalInvite ||
    !!mobileFriendDetail;

  const updateBlocked = anyOverlayOpen || pendingQueue.length > 0;
  // Was the user busy (sheet open / unsynced changes) at any point since this
  // update became ready? Then never reload under them in the foreground: wait
  // for "Update now" or for the app to be backgrounded.
  const blockedSinceUpdateReadyRef = useRef(false);

  useEffect(() => {
    setUpdateBlocked(updateBlocked);
    if (!swUpdateReady) {
      blockedSinceUpdateReadyRef.current = false;
    } else if (updateBlocked) {
      blockedSinceUpdateReadyRef.current = true;
    }
  }, [updateBlocked, swUpdateReady]);

  useEffect(() => {
    if (!swUpdateReady || updateBlocked || swBannerSnoozed) return;
    if (document.hidden) {
      void applyPendingSwUpdate();
      return;
    }
    if (blockedSinceUpdateReadyRef.current) return;
    const timer = window.setTimeout(() => {
      if (!updateBlocked && !isSwUpdateBannerSnoozed()) {
        void applyPendingSwUpdate();
      }
    }, 1500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [swUpdateReady, updateBlocked, swBannerSnoozed]);

  useEffect(() => {
    const onVisibilityChange = () => {
      // Install while the app is in the background, so it never reloads in
      // the user's face. Open forms flush their drafts on SW_APPLYING_EVENT and
      // are restored after the reload; only an in-flight offline sync waits.
      if (
        document.visibilityState === "hidden" &&
        hasPendingSwUpdate() &&
        pendingQueue.length === 0
      ) {
        void applyPendingSwUpdate();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pendingQueue.length]);

  const draftRestoredRef = useRef(false);

  useEffect(() => {
    if (draftRestoredRef.current || !currentUser) return;

    const expenseDraft = readDraft<ExpenseDraft>(
      STORAGE_KEYS.DRAFT_EXPENSE,
      currentUser.id
    );
    if (expenseDraft) {
      if (expenseDraft.mode === "edit" && expenseDraft.editingExpenseId) {
        const targetExpense = expenses.find(
          (e) => e.id === expenseDraft.editingExpenseId
        );
        if (targetExpense) {
          draftRestoredRef.current = true;
          setEditingExpense(targetExpense);
          setExpenseModalOpen(true);
          pushToast("App updated — unsaved draft restored", "info");
          return;
        }
        if (isLoading) return;
        clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
      } else if (expenseDraft.mode === "new") {
        if (groups.length === 0 && isLoading) return;
        if (groups.length > 0) {
          draftRestoredRef.current = true;
          setEditingExpense(null);
          setExpenseModalOpen(true);
          pushToast("App updated — unsaved draft restored", "info");
          return;
        }
        clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
      }
    }

    const settleDraft = readDraft<SettleDraft>(
      STORAGE_KEYS.DRAFT_SETTLE,
      currentUser.id
    );
    if (settleDraft) {
      if (groups.length === 0 && isLoading) return;
      draftRestoredRef.current = true;
      setSettleTarget({
        edge: {
          from: settleDraft.fromId,
          to: settleDraft.toId,
          amount: settleDraft.maxAmount,
        },
        groupId: settleDraft.groupId,
      });
      pushToast("App updated — unsaved draft restored", "info");
      return;
    }

    const groupDraft = readDraft<GroupDraft>(
      STORAGE_KEYS.DRAFT_GROUP,
      currentUser.id
    );
    if (groupDraft) {
      draftRestoredRef.current = true;
      setGroupModalOpen(true);
      pushToast("App updated — unsaved draft restored", "info");
      return;
    }

    if (!isLoading) {
      draftRestoredRef.current = true;
    }
  }, [currentUser, groups, expenses, isLoading, pushToast]);

  const handleOpenNewExpense = useCallback(() => {
    if (!canAddExpense) {
      // Never fail silently: say why an expense can't be added here.
      const st = useAppStore.getState();
      const reason = !st.currentUser
        ? "Sign in to add expenses."
        : !verifiedGroupId
          ? "Confirm this device or join a group to add expenses."
          : activeGroupObj?.archivedAt
            ? "This group is archived — expenses can't be added to it."
            : "You're only viewing this group — join it to add expenses.";
      st.pushToast(reason, "info");
      return;
    }
    setEditingExpense(null);
    setExpensePrefill(null);
    setExpenseModalOpen(true);
  }, [canAddExpense, verifiedGroupId, activeGroupObj?.archivedAt]);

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

  // Keep selectedFriend & mobileFriendDetail synced with updated people list
  useEffect(() => {
    if (selectedFriend) {
      const fresh = people.find((p) => p.id === selectedFriend.id) ?? null;
      if (!fresh) {
        setSelectedFriend(null);
      } else if (
        fresh.name !== selectedFriend.name ||
        fresh.upiId !== selectedFriend.upiId
      ) {
        setSelectedFriend(fresh);
      }
    }
    if (mobileFriendDetail) {
      const freshMobile =
        people.find((p) => p.id === mobileFriendDetail.id) ?? null;
      if (!freshMobile) {
        setMobileFriendDetail(null);
      } else if (
        freshMobile.name !== mobileFriendDetail.name ||
        freshMobile.upiId !== mobileFriendDetail.upiId
      ) {
        setMobileFriendDetail(freshMobile);
      }
    }
  }, [people, selectedFriend, mobileFriendDetail]);

  const handleSplitWithFriend = async (friend: Person) => {
    if (splittingFriendId) return;
    setSplittingFriendId(friend.id);
    try {
      const groupId = await ensureDirectGroup(friend.id, friend);
      if (groupId) {
        setActiveNav("group", groupId);
        setEditingExpense(null);
        setExpensePrefill(null);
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

  // "Add people" from a 1:1: open (or create) the 1:1 ledger, then add members to it. The server
  // converts it into a normal group on the first add; history and balances are kept.
  const handleAddPeopleWithFriend = async (friend: Person) => {
    if (splittingFriendId) return;
    setSplittingFriendId(friend.id);
    try {
      const groupId = await ensureDirectGroup(friend.id, friend);
      if (groupId) {
        setActiveNav("group", groupId);
        setFriendTargetGroupId(groupId);
        setFriendModalOpen(true);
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
      const copied = await copyToClipboard(url);
      pushToast(
        copied
          ? `Sign-in link for ${memberName} copied (expires in 5m).`
          : "Sign-in link generated (expires in 5m).",
        copied ? "success" : "info"
      );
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

  const liveInspectingExpense = inspectingExpense
    ? expenses.find((e) => e.id === inspectingExpense.id) ?? inspectingExpense
    : null;

  // If the expense being viewed disappears from the live ledger after we've
  // seen it there (deleted on another device, or a temp id replaced on sync),
  // close the sheet instead of showing a stale copy that can still be edited.
  const inspectingSeenLiveRef = useRef<string | null>(null);
  const inspectingIsLive =
    !!inspectingExpense && expenses.some((e) => e.id === inspectingExpense.id);
  useEffect(() => {
    if (!inspectingExpense) {
      inspectingSeenLiveRef.current = null;
      return;
    }
    if (inspectingIsLive) {
      inspectingSeenLiveRef.current = inspectingExpense.id;
      return;
    }
    if (inspectingSeenLiveRef.current !== inspectingExpense.id) return;
    inspectingSeenLiveRef.current = null;
    setInspectingExpense(null);
    if (!inspectingExpense.id.startsWith("offline_")) {
      pushToast("That expense was deleted", "info");
    }
  }, [inspectingExpense, inspectingIsLive, pushToast]);

  const modals = (
    <Suspense fallback={null}>
      <ExpenseDetailModal
        expense={liveInspectingExpense}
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
          setExpensePrefill(null);
        }}
        editingExpense={editingExpense}
        prefill={expensePrefill}
      />

      <DeleteAccountModal
        isOpen={deleteAccountModalOpen}
        onClose={() => setDeleteAccountModalOpen(false)}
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
          const gid = shareMembersState.groupId;
          // Hand off to the Recover sheet instead of stacking two sheets.
          setShareMembersState(null);
          void handleRecoverMember(gid, personId, name);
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

      <FriendDetailModal
        friend={mobileFriendDetail}
        groups={groups}
        expenses={expenses}
        settlements={settlements}
        splittingFriendId={splittingFriendId}
        onClose={() => setMobileFriendDetail(null)}
        onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
        onOpenGroup={(gid) => setActiveNav("group", gid)}
        onInspectExpense={(exp) => setInspectingExpense(exp)}
        onSplitWithFriend={(friend) => {
          void handleSplitWithFriend(friend);
        }}
        onAddPeople={(friend) => {
          void handleAddPeopleWithFriend(friend);
        }}
      />
    </Suspense>
  );

  const swUpdateBanner =
    // Hidden while a sheet is open so it never covers the sheet's actions
    // (and sits outside its focus trap); it reappears once the sheet closes.
    swUpdateReady && !swBannerSnoozed && !anyOverlayOpen ? (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-24 left-4 right-4 md:bottom-6 md:left-6 md:right-auto z-[55] pointer-events-none flex justify-center md:justify-start"
      >
        <div className="pointer-events-auto inline-flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 bg-obsidian text-on-obsidian border border-obsidian-inset rounded-2xl sm:rounded-full px-4 py-2 shadow-(--shadow-overlay) max-w-full">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full bg-emerald shrink-0"
              aria-hidden="true"
            />
            <span className="text-label-sm font-semibold">
              Update ready
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => void applyPendingSwUpdate()}
              className="min-h-[44px] md:min-h-[32px] px-3 rounded-full bg-alabaster text-obsidian text-label-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              Update now
            </button>
            <button
              type="button"
              onClick={() => {
                deferSwUpdateForSession();
                pushToast(
                  "The update will install next time you leave Splitr",
                  "info"
                );
              }}
              className="min-h-[44px] md:min-h-[32px] px-2.5 rounded-full text-warm-stone hover:text-on-obsidian text-label-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              Later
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
    (activeGroupTokens?.groupSecret || readGuestSecret(activeGroupId)) &&
    !isTokenForUser(activeGroupTokens, undefined, true) &&
    !viewOnlyGroupIds[activeGroupId]
  ) {
    const ownerName = activeGroup?.owner
      ? people.find((p) => p.id === activeGroup.owner)?.name
      : undefined;
    return (
      <>
        <Suspense fallback={<RouteSuspenseFallback />}>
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
        </Suspense>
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
          <Suspense fallback={<RouteSuspenseFallback />}>
            <DeviceVerifyView
              wsConnected={wsConnected}
              onSwitchAccount={() => setVerifyScreenMode(false)}
              onUnlocked={() => setVerifyScreenMode(false)}
              onDismiss={() => setVerifyScreenMode(false)}
            />
          </Suspense>
          {modals}
          {swUpdateBanner}
          <ToastStack />
        </>
      );
    }
    if (!welcomeRecoveryMode && !onboarded) {
      return (
        <>
          <Suspense fallback={<RouteSuspenseFallback />}>
            <OnboardingCarousel onComplete={handleCompleteOnboarding} />
          </Suspense>
          {modals}
          {swUpdateBanner}
          <ToastStack />
        </>
      );
    }
    return (
      <>
        <Suspense fallback={<RouteSuspenseFallback />}>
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
        </Suspense>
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
        <Suspense fallback={<RouteSuspenseFallback />}>
          <DeviceVerifyView
            wsConnected={wsConnected}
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
        </Suspense>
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
          <Suspense fallback={<WorkspaceSuspenseFallback />}>
            <ActivityView
              groups={groups}
              people={people}
              expenses={expenses}
              settlements={settlements}
              nudges={nudges}
              isLoading={isLoading}
              onInspectExpense={(exp) => setInspectingExpense(exp)}
              onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
              incompleteGroupIds={incompleteLedgerGroupIds}
            />
          </Suspense>
        );
      case "friends":
        return (
          <Suspense fallback={<WorkspaceSuspenseFallback />}>
            <FriendsView
              groups={groups}
              people={people}
              expenses={expenses}
              settlements={settlements}
              selectedFriend={selectedFriend}
              splittingFriendId={splittingFriendId}
              isLoading={isLoading}
              error={dataError}
              onRetry={() => void refreshAll()}
              onAddFriend={() => {
                setFriendTargetGroupId(null);
                setFriendModalOpen(true);
              }}
              onSplitWithFriend={(friend) => {
                void handleSplitWithFriend(friend);
              }}
              onAddPeopleWithFriend={(friend) => {
                void handleAddPeopleWithFriend(friend);
              }}
              onSelectFriend={(friend) => {
                if (isDesktop) {
                  setSelectedFriend(friend);
                } else {
                  setMobileFriendDetail(friend);
                }
              }}
            />
          </Suspense>
        );
      case "devices":
        return (
          <Suspense fallback={<WorkspaceSuspenseFallback />}>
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
              onOpenDeleteAccount={() => setDeleteAccountModalOpen(true)}
            />
          </Suspense>
        );
      case "group":
        return (
          <Suspense fallback={<WorkspaceSuspenseFallback />}>
            <GroupLedgerView
              groups={groups}
              people={people}
              expenses={expenses}
              settlements={settlements}
              groupErrors={groupErrors}
              hasMoreExpensesByGroup={hasMoreExpensesByGroup}
              loadingOlderGroupId={loadingOlderGroupId}
              hasMoreSettlementsByGroup={hasMoreSettlementsByGroup}
              loadingOlderSettlementsGroupId={loadingOlderSettlementsGroupId}
              isLoading={isLoading}
              focusedExpenseId={focusedExpenseId}
              onClearFocusedExpense={() => setFocusedExpenseId(null)}
              onLoadOlderExpenses={loadOlderExpenses}
              onLoadOlderSettlements={loadOlderSettlements}
              onNewExpense={handleOpenNewExpense}
              onEditExpense={(exp) => {
                setExpensePrefill(null);
                setEditingExpense(exp);
                setExpenseModalOpen(true);
              }}
              templates={activeGroupTemplates}
              onPrefillExpense={(pf) => {
                setEditingExpense(null);
                setExpensePrefill(pf);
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
              onGroupSettings={(gid) =>
                setShareMembersState({ groupId: gid, initialTab: "settings" })
              }
              onJoinGroup={(gid) => setJoinGroupId(gid)}
              onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
            />
          </Suspense>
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
            error={dataError}
            onRetry={() => void refreshAll()}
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
        banners={
          <>
            <SecurityAlertBanner />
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
