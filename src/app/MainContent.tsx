import { Suspense } from "react";
import { motion } from "motion/react";
import type { NavSection } from "@/domain/types";
import { useAppStore } from "@/store";
import { VIEW_ENTER } from "@/components/motion";
import { DashboardView } from "@/features/dashboard/DashboardView";
import type {
  useAccountDevicesQuery,
  useIncomingApprovalsQuery,
  useSplitrData,
} from "@/lib/useSplitrData";
import {
  AccountView,
  ActivityView,
  DevicesVaultView,
  FriendsView,
  GroupLedgerView,
  WorkspaceSuspenseFallback,
} from "@/app/lazyViews";
import type { OverlayActions } from "@/app/useOverlayActions";
import type { Overlays } from "@/app/useOverlays";

interface MainContentProps {
  activeNav: NavSection;
  data: ReturnType<typeof useSplitrData>;
  overlays: Overlays;
  actions: OverlayActions;
  hasTrustedAccountAccess: boolean;
  incompleteLedgerGroupIds: Set<string>;
  isDesktop: boolean;
  devices: {
    accountDevicesQuery: ReturnType<typeof useAccountDevicesQuery>;
    incomingApprovalsQuery: ReturnType<typeof useIncomingApprovalsQuery>;
    pairingRefreshKey: number;
    setPairingRefreshKey: React.Dispatch<React.SetStateAction<number>>;
  };
}

/** Routes the active nav section to its (lazily loaded) workspace view. */
export function MainContent(props: MainContentProps) {
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  // Keyed by section (+ group) so only real navigation animates, never refetches.
  const viewKey =
    props.activeNav === "group" ? `group:${activeGroupId ?? ""}` : props.activeNav;
  return (
    <motion.div
      key={viewKey}
      initial={VIEW_ENTER.initial}
      animate={VIEW_ENTER.animate}
      transition={VIEW_ENTER.transition}
    >
      <SectionView {...props} />
    </motion.div>
  );
}

function SectionView({
  activeNav,
  data,
  overlays,
  actions,
  hasTrustedAccountAccess,
  incompleteLedgerGroupIds,
  isDesktop,
  devices,
}: MainContentProps) {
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
    error: dataError,
    refreshAll,
  } = data;
  const {
    selectedFriend,
    setSelectedFriend,
    setMobileFriendDetail,
    splittingFriendId,
    focusedExpenseId,
    setFocusedExpenseId,
    setInspectingExpense,
    setSettleTarget,
    setFriendTargetGroupId,
    setFriendModalOpen,
    setDeleteAccountModalOpen,
    setEditingExpense,
    setExpensePrefill,
    setExpenseModalOpen,
    setGroupModalOpen,
    setShareMembersState,
    setJoinGroupId,
  } = overlays;
  const { handleOpenNewExpense, handleSplitWithFriend, handleAddPeopleWithFriend } =
    actions;
  const {
    accountDevicesQuery,
    incomingApprovalsQuery,
    pairingRefreshKey,
    setPairingRefreshKey,
  } = devices;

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
          />
        </Suspense>
      );
    case "account":
      return (
        <Suspense fallback={<WorkspaceSuspenseFallback />}>
          <AccountView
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
            onInspectExpense={(exp) => setInspectingExpense(exp)}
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
}
