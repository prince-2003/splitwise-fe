import { useMemo } from "react";
import {
  getActiveVerifiedToken,
  hasTrustedAccountToken,
  isTokenForUser,
  useAppStore,
} from "@/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  Settlement,
} from "@/domain/types";
import { AttentionCard } from "@/features/expenses/AttentionCard";
import { flaggedForMe } from "@/features/expenses/attentionItems";
import {
  NetPositionAndSettlementsPanel,
} from "@/features/settlements/BalancePanel";
import { useAccountKeyReady } from "@/lib/useSplitrData";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyArt } from "@/components/EmptyArt";
import { Icon } from "@/components/Icon";
import { SkeletonCard } from "@/components/Skeleton";
import { SkeletonHandoff } from "@/components/SkeletonHandoff";
import { ArchivedGroups } from "@/pages/dashboard/ArchivedGroups";
import { GroupCard } from "@/pages/dashboard/GroupCard";
import { RecentExpenses } from "@/pages/dashboard/RecentExpenses";
import { RecoveryNudge } from "@/pages/dashboard/RecoveryNudge";
import { UnverifiedDeviceCard } from "@/pages/dashboard/UnverifiedDeviceCard";

export interface DashboardViewProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  hasTrustedAccountAccess?: boolean;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onNewGroup: () => void;
  onSettleEdge?: (edge: DebtEdge, groupId: string) => void;
  onJoinGroup?: (groupId: string) => void;
  onInspectExpense?: (expense: Expense) => void;
}

export function DashboardView({
  groups,
  people,
  expenses,
  settlements,
  hasTrustedAccountAccess,
  isLoading = false,
  error = null,
  onRetry,
  onNewGroup,
  onSettleEdge,
  onJoinGroup,
  onInspectExpense,
}: DashboardViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const pendingApprovalRequest = useAppStore((s) => s.pendingApprovalRequest);
  const approvalStatus = useAppStore((s) => s.approvalStatus);

  const currentUserId = currentUser?.id ?? "";
  const accountKeyReady = useAccountKeyReady();
  const isTrustedAccount =
    hasTrustedAccountAccess ??
    hasTrustedAccountToken(
      tokens,
      currentUserId,
      accountKeyReady,
      accountKeyTrusted
    );

  const verifiedEntry = useMemo(
    () => getActiveVerifiedToken(groups, tokens, currentUserId),
    [groups, tokens, currentUserId]
  );
  const verifiedGroupId = verifiedEntry?.[0] ?? null;

  const accessibleGroups = useMemo(
    () => groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId)),
    [groups, tokens, currentUserId]
  );

  const hasUnverifiedDevice =
    !!currentUser &&
    !isTrustedAccount &&
    groups.length > 0 &&
    accessibleGroups.length === 0;

  const hasApprovalBanner = Boolean(pendingApprovalRequest || approvalStatus);

  const accessibleGroupIds = useMemo(
    () => new Set(accessibleGroups.map((g) => g.id)),
    [accessibleGroups]
  );

  const displayGroups = useMemo(() => {
    if (verifiedGroupId || isTrustedAccount) return groups;
    return accessibleGroups;
  }, [verifiedGroupId, isTrustedAccount, groups, accessibleGroups]);

  const activeDisplayGroups = useMemo(
    () => displayGroups.filter((g) => !g.archivedAt),
    [displayGroups]
  );

  const archivedDisplayGroups = useMemo(
    () => displayGroups.filter((g) => !!g.archivedAt),
    [displayGroups]
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Mobile page title for assistive tech; the desktop h1 is in the header. */}
      <h1 className="sr-only md:hidden">Dashboard</h1>

      {onInspectExpense && (
        <AttentionCard
          items={flaggedForMe(expenses, currentUserId)}
          groups={groups}
          people={people}
          currentUserId={currentUserId}
          onReview={onInspectExpense}
        />
      )}

      {/* Mobile Net Position Hero (< 768px) — compact to keep Your groups visible above the fold */}
      <div className="md:hidden">
        <NetPositionAndSettlementsPanel
          groups={groups}
          people={people}
          expenses={expenses}
          settlements={settlements}
          onSettleEdge={onSettleEdge ?? (() => {})}
          onJoinGroup={onJoinGroup}
          showSettlementsList={false}
          compactTransfersToggle
        />
      </div>

      {/* Desktop page title (mobile leads with the balance card instead). */}
      <h1 className="hidden md:block text-headline-lg font-bold text-light-on-surface">
        Dashboard
      </h1>

      {/* Groups */}
      <section aria-label="Your groups" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-headline-md font-semibold text-light-on-surface">
            Groups
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={onNewGroup}
            className="-mr-2 !px-3 gap-1.5"
          >
            <Icon name="add" size={16} />
            <span>New group</span>
          </Button>
        </div>

        <SkeletonHandoff
          loading={!error && isLoading && groups.length === 0}
          skeleton={
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          }
        >
          {error && groups.length === 0 ? (
            <Card variant="coral" padding="lg" role="alert" className="py-8 px-5 text-center space-y-3">
              <Icon name="warning" size={22} className="mx-auto text-on-coral-tint" />
              <div className="space-y-1">
                <p className="text-title-md font-semibold">
                  Could not load your groups
                </p>
                <p className="text-body-sm opacity-90 max-w-md mx-auto">
                  {error}
                </p>
              </div>
              {onRetry && (
                <div>
                  <Button variant="secondary" size="sm" onClick={onRetry}>
                    Try again
                  </Button>
                </div>
              )}
            </Card>
          ) : hasUnverifiedDevice ? (
            <UnverifiedDeviceCard
              hasApprovalBanner={hasApprovalBanner}
              onNewGroup={onNewGroup}
            />
          ) : groups.length === 0 || displayGroups.length === 0 ? (
            <Card variant="elevated" padding="lg" className="py-12 px-5 text-center space-y-3">
              <EmptyArt kind="no-groups" />
              <p className="text-title-md font-semibold text-light-on-surface">
                No groups on your account yet
              </p>
              <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
                Create your first trip or flat group to start splitting expenses.
              </p>
              <div>
                <Button variant="primary" size="sm" onClick={onNewGroup}>
                  <Icon name="add" size={16} />
                  <span>Create group</span>
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {activeDisplayGroups.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {activeDisplayGroups.map((g, idx) => (
                    <GroupCard
                      key={g.id}
                      group={g}
                      index={idx}
                      expenses={expenses}
                      settlements={settlements}
                      isTrustedAccount={isTrustedAccount}
                    />
                  ))}
                </div>
              )}

              {archivedDisplayGroups.length > 0 && (
                <ArchivedGroups
                  groups={archivedDisplayGroups}
                  expenses={expenses}
                  settlements={settlements}
                />
              )}
            </div>
          )}
        </SkeletonHandoff>
      </section>

      <RecoveryNudge
        isTrustedAccount={isTrustedAccount}
        currentUserId={currentUserId}
      />

      <RecentExpenses
        expenses={expenses}
        groups={groups}
        people={people}
        accessibleGroupIds={accessibleGroupIds}
        onInspectExpense={onInspectExpense}
      />
    </div>
  );
}
