import { useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { CATEGORY_META } from "@/core/categories";
import { isDirectLedger } from "@/core/directLedger";
import {
  computeGroupBalances,
  formatShortDate,
  getUserImpactOnExpense,
  isActiveExpense,
} from "@/core/ledger";
import {
  getActiveVerifiedToken,
  hasTrustedAccountToken,
  isTokenForUser,
  useAppStore,
} from "@/core/store";
import type { DebtEdge, Expense, Group, Person, Settlement } from "@/core/types";
import { NetPositionAndSettlementsPanel } from "@/features/shell/RightInspector";
import {
  useAccountPasskeysQuery,
  useAccountRecoveryCodesStatusQuery,
} from "@/hooks/useAccountRecoveryQueries";
import { useAccountKeyReady } from "@/hooks/useSplitrData";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { AnimatedAmount } from "@/ui/AnimatedAmount";
import { CurrencyText } from "@/ui/CurrencyText";
import { CategoryGlyph, Icon, type IconName } from "@/ui/Icon";
import { LIST_SPRING, SNAPPY_SPRING, staggerDelay } from "@/ui/motion";
import { SkeletonCard } from "@/ui/Skeleton";


const RECOVERY_NUDGE_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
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

function getGroupIconName(category: string): IconName {
  const c = category.toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return "flight";
  if (["rent", "apartment", "house", "home"].includes(c)) return "home";
  if (["stay", "hotel"].includes(c)) return "bed";
  if (["food", "restaurant", "dinner"].includes(c)) return "restaurant";
  if (["groceries"].includes(c)) return "shopping_cart";
  if (["utilities", "bills"].includes(c)) return "bolt";
  if (["entertainment", "movie"].includes(c)) return "movie";
  return "receipt_long";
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
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const simplifyDebts = useAppStore((s) => s.simplifyDebts);
  const pendingApprovalRequest = useAppStore((s) => s.pendingApprovalRequest);
  const approvalStatus = useAppStore((s) => s.approvalStatus);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const openEmailSheet = useAppStore((s) => s.openEmailSheet);
  const toggleSimplifyDebts = useAppStore((s) => s.toggleSimplifyDebts);
  const unlockWithLinkUrl = useAppStore((s) => s.unlockWithLinkUrl);

  const [pastedLink, setPastedLink] = useState("");
  const [unlockingLink, setUnlockingLink] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);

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

  const [nudgeDismissed, setNudgeDismissed] = useState(false);

  useEffect(() => {
    if (!currentUserId) {
      setNudgeDismissed(true);
      return;
    }
    try {
      // "Later" snoozes the reminder; it comes back after a few days because a
      // passkey or backup codes are what make a full sign-out safe.
      const raw = localStorage.getItem(
        `splitr_recovery_nudge_dismissed_${currentUserId}`
      );
      const snoozedAt = raw ? Number(raw) : NaN;
      setNudgeDismissed(
        Number.isFinite(snoozedAt) &&
          snoozedAt > 1 &&
          Date.now() - snoozedAt < RECOVERY_NUDGE_SNOOZE_MS
      );
    } catch {
      setNudgeDismissed(false);
    }
  }, [currentUserId]);

  // Shown from the very first visit (right after onboarding), not only once
  // the user has a group: without a passkey or backup codes, this device is
  // the only way into the account.
  const shouldCheckRecoveryNudge =
    isTrustedAccount && !!currentUserId && !nudgeDismissed;

  const passkeysQuery = useAccountPasskeysQuery(shouldCheckRecoveryNudge);
  const recoveryStatusQuery = useAccountRecoveryCodesStatusQuery(
    shouldCheckRecoveryNudge
  );

  const showRecoveryNudge =
    shouldCheckRecoveryNudge &&
    passkeysQuery.isSuccess &&
    passkeysQuery.data.count === 0 &&
    recoveryStatusQuery.isSuccess &&
    !recoveryStatusQuery.data.hasCodes;

  const handleDismissRecoveryNudge = () => {
    if (currentUserId) {
      try {
        localStorage.setItem(
          `splitr_recovery_nudge_dismissed_${currentUserId}`,
          String(Date.now())
        );
      } catch {
        // Ignore storage unavailability
      }
    }
    setNudgeDismissed(true);
  };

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

  const pendingExpenseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of pendingQueue) {
      if (q.type === "ADD_EXPENSE") ids.add(q.tempId);
      if (q.type === "UPDATE_EXPENSE") ids.add(q.expenseId);
    }
    return ids;
  }, [pendingQueue]);

  const recentExpenses = useMemo(() => {
    return expenses
      .filter((e) => accessibleGroupIds.has(e.groupId))
      .slice()
      .sort((a, b) => {
        const ka = a.createdAt || a.date;
        const kb = b.createdAt || b.date;
        return ka < kb ? 1 : ka > kb ? -1 : 0;
      })
      .slice(0, 5);
  }, [expenses, accessibleGroupIds]);

  const personById = (id: string) => people.find((p) => p.id === id);
  const groupById = (id: string) => groups.find((g) => g.id === id);

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLinkError("");
    if (!pastedLink.trim()) {
      setLinkError("Please paste an invite or recovery link.");
      return;
    }
    setUnlockingLink(true);
    try {
      await unlockWithLinkUrl(pastedLink);
      setPastedLink("");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not unlock with that link.";
      // Shown inline (role="alert") next to the field; a toast too would
      // announce the same error twice.
      setLinkError(msg);
    } finally {
      setUnlockingLink(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Mobile page title for assistive tech; the desktop h1 is in the header. */}
      <h1 className="sr-only md:hidden">Dashboard</h1>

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

      {/* Desktop Workspace Header (>= 768px) + Shared Responsive Controls */}
      <header className="flex flex-wrap items-center justify-between gap-3 md:gap-4">
        <div className="hidden md:block">
          <h1 className="text-headline-lg font-bold text-light-on-surface">
            Dashboard
          </h1>
          <p className="text-body-sm text-light-on-surface-muted">
            Your cross-group balances in INR ₹
          </p>
        </div>

        <h2 className="md:hidden text-headline-md font-semibold text-light-on-surface">
          Your groups ({activeDisplayGroups.length})
        </h2>

        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-1.5 md:gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={simplifyDebts}
            onClick={toggleSimplifyDebts}
            className="min-h-[48px] md:min-h-[40px] px-2.5 sm:px-3 md:px-4 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface inline-flex items-center gap-1.5 md:gap-2 hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <Icon
              name="tune"
              size={16}
              className={
                simplifyDebts ? "text-light-success" : "text-light-on-surface-muted"
              }
            />
            <span>Simplify</span>
            <span
              aria-hidden="true"
              className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center justify-start ${
                simplifyDebts ? "bg-obsidian" : "bg-light-on-surface-muted"
              }`}
            >
              <motion.span
                initial={false}
                animate={{ x: simplifyDebts ? 12 : 0 }}
                transition={SNAPPY_SPRING}
                className="w-3 h-3 rounded-full bg-on-obsidian"
              />
            </span>
          </button>

          <Button
            variant="primary"
            size="sm"
            onClick={onNewGroup}
            className="min-h-[48px] md:min-h-[40px] px-3 sm:px-3.5"
          >
            <Icon name="add" size={16} />
            <span>New group</span>
          </Button>
        </div>
      </header>

      {/* Groups Hub Section */}
      <section
        aria-label="Your groups"
        className="space-y-3 -mt-3 md:mt-0"
      >
        <div className="hidden md:flex items-center justify-between gap-2">
          <h2 className="text-headline-md font-semibold text-light-on-surface">
            Your groups ({activeDisplayGroups.length})
          </h2>
        </div>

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
        ) : isLoading && groups.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : hasUnverifiedDevice ? (
          <Card variant="elevated" padding="lg" className="py-8 px-5 text-center space-y-4">
            <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
              <Icon name="lock" size={20} />
            </div>
            <div className="space-y-1">
              <h3 className="text-title-md font-semibold text-light-on-surface">
                {hasApprovalBanner
                  ? "Have an invite or sign-in link?"
                  : "Confirm this device to view your groups"}
              </h3>
              <p className="text-body-sm text-light-on-surface-muted max-w-md mx-auto">
                {hasApprovalBanner
                  ? "Paste a Splitr invite or recovery link below to unlock a group immediately, or create a new group."
                  : "Your existing groups stay locked until you approve this browser from a verified device or paste a Splitr invite or recovery link below."}
              </p>
            </div>

            <form
              onSubmit={handleUnlockSubmit}
              className="max-w-md mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <label htmlFor="dashboard-unlock-link" className="sr-only">
                Paste your Splitr invite or device link
              </label>
              <input
                id="dashboard-unlock-link"
                type="text"
                value={pastedLink}
                onChange={(e) => setPastedLink(e.target.value)}
                aria-invalid={linkError ? true : undefined}
                aria-describedby={linkError ? "dashboard-unlock-error" : undefined}
                placeholder="Paste your Splitr invite or device link"
                className="min-h-[48px] flex-1 min-w-0 px-4 rounded-full border border-light-outline-input bg-alabaster font-mono text-base md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={!pastedLink.trim()}
                loading={unlockingLink}
                loadingText="Unlocking..."
                className="shrink-0"
              >
                Unlock
              </Button>
            </form>

            {linkError && (
              <p
                id="dashboard-unlock-error"
                role="alert"
                className="text-body-sm text-light-error"
              >
                {linkError}
              </p>
            )}

            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={onNewGroup}>
                <Icon name="add" size={15} />
                <span>Create group</span>
              </Button>
            </div>
          </Card>
        ) : groups.length === 0 || displayGroups.length === 0 ? (
          <Card variant="elevated" padding="lg" className="py-12 px-5 text-center space-y-3">
            <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
              <Icon name="receipt_long" size={20} />
            </div>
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
                {activeDisplayGroups.map((g, idx) => {
                  const gExp = expenses.filter((e) => e.groupId === g.id);
                  const gSet = settlements.filter((s) => s.groupId === g.id);
                  const bal = computeGroupBalances(g.memberIds, gExp, gSet);
                  const net = currentUserId ? bal[currentUserId] ?? 0 : 0;
                  const totalSpend = gExp
                    .filter(isActiveExpense)
                    .reduce((sum, e) => sum + e.amount, 0);
                  const hasAccess = isTokenForUser(
                    tokens[g.id],
                    currentUserId,
                    true
                  );
                  // Invited by email but the account's email isn't verified yet.
                  const needsEmailVerification =
                    !hasAccess && !!g.emailVerificationRequired;

                  return (
                    <motion.button
                      key={g.id}
                      type="button"
                      initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        idx < 6
                          ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                          : undefined
                      }
                      onClick={() =>
                        needsEmailVerification
                          ? openEmailSheet("verify")
                          : setActiveNav("group", g.id)
                      }
                      className="w-full text-left bg-light-surface-card border border-warm-stone rounded-xl p-3.5 sm:p-4 md:p-5 min-h-[48px] flex items-center justify-between gap-3 transition-transform duration-100 active:scale-[0.98] hover:border-light-outline-strong cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-obsidian text-on-obsidian flex items-center justify-center shrink-0">
                          <Icon
                            name={getGroupIconName(g.category)}
                            size={20}
                            className="text-on-obsidian"
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-title-md font-semibold text-light-on-surface truncate">
                            {g.name}
                          </h3>
                          <p className="text-body-sm text-light-on-surface-muted truncate">
                            {hasAccess ? (
                              <>
                                {isDirectLedger(g) ? (
                                  "1:1 ledger"
                                ) : (
                                  <>
                                    {g.memberIds.length}{" "}
                                    {g.memberIds.length === 1 ? "member" : "members"}
                                  </>
                                )}{" "}
                                •{" "}
                                <span className="tabular-mono">
                                  <AnimatedAmount amount={totalSpend} />
                                </span>{" "}
                                • {gExp.length}{" "}
                                {gExp.length === 1 ? "expense" : "expenses"}
                              </>
                            ) : needsEmailVerification ? (
                              `${g.memberIds.length} ${
                                g.memberIds.length === 1 ? "member" : "members"
                              } • Verify your email to open`
                            ) : isTrustedAccount ? (
                              `${g.memberIds.length} ${
                                g.memberIds.length === 1 ? "member" : "members"
                              } • Loading group access...`
                            ) : (
                              `${g.memberIds.length} ${
                                g.memberIds.length === 1 ? "member" : "members"
                              } • Needs invite link to open`
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          {!hasAccess ? (
                            <Badge variant="neutral" size="sm">
                              {needsEmailVerification
                                ? "Verify email to open"
                                : isTrustedAccount
                                  ? "Loading"
                                  : "Locked"}
                            </Badge>
                          ) : Math.abs(net) < 0.01 ? (
                            <Badge variant="emerald" size="sm">
                              Settled
                            </Badge>
                          ) : (
                            <div>
                              <Badge
                                variant={net > 0 ? "emerald" : "coral"}
                                size="sm"
                              >
                                <AnimatedAmount amount={net} showSign />
                              </Badge>
                              <span className="hidden md:block text-label-sm text-light-on-surface-muted mt-1">
                                {net > 0 ? "Owed to you" : "You owe"}
                              </span>
                            </div>
                          )}
                        </div>
                        <Icon
                          name="chevron_right"
                          size={18}
                          className="text-light-on-surface-muted"
                        />
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}

            {archivedDisplayGroups.length > 0 && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  aria-expanded={archivedOpen}
                  onClick={() => setArchivedOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-subtle border border-warm-stone text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer"
                >
                  <Icon name="archive" size={14} />
                  <span>Archived ({archivedDisplayGroups.length})</span>
                  <Icon
                    name={archivedOpen ? "expand_less" : "expand_more"}
                    size={15}
                  />
                </button>

                {archivedOpen && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {archivedDisplayGroups.map((g) => {
                      const gExp = expenses.filter((e) => e.groupId === g.id);
                      const gSet = settlements.filter((s) => s.groupId === g.id);
                      const bal = computeGroupBalances(g.memberIds, gExp, gSet);
                      const net = currentUserId ? bal[currentUserId] ?? 0 : 0;
                      const totalSpend = gExp
                        .filter(isActiveExpense)
                        .reduce((sum, e) => sum + e.amount, 0);

                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setActiveNav("group", g.id)}
                          className="w-full text-left bg-light-surface-card border border-warm-stone rounded-xl p-3.5 sm:p-4 min-h-[48px] flex items-center justify-between gap-3 opacity-80 hover:opacity-100 hover:border-light-outline-strong transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-light-surface-subtle border border-warm-stone text-light-on-surface-muted flex items-center justify-center shrink-0">
                              <Icon
                                name={getGroupIconName(g.category)}
                                size={18}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h3 className="text-title-md font-semibold text-light-on-surface truncate">
                                  {g.name}
                                </h3>
                                <Badge variant="neutral" size="sm">
                                  Archived
                                </Badge>
                              </div>
                              <p className="text-body-sm text-light-on-surface-muted truncate">
                                {g.memberIds.length}{" "}
                                {g.memberIds.length === 1 ? "member" : "members"}{" "}
                                •{" "}
                                <span className="tabular-mono">
                                  <AnimatedAmount amount={totalSpend} />
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {Math.abs(net) < 0.01 ? (
                              <Badge variant="neutral" size="sm">
                                Settled
                              </Badge>
                            ) : (
                              <Badge
                                variant={net > 0 ? "emerald" : "coral"}
                                size="sm"
                              >
                                <AnimatedAmount amount={net} showSign />
                              </Badge>
                            )}
                            <Icon
                              name="chevron_right"
                              size={18}
                              className="text-light-on-surface-muted"
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Deferred Post-Value Account Protection Nudge */}
      {showRecoveryNudge && (
        <section
          aria-label="Account backup reminder"
        >
          <Card
            variant="elevated"
            padding="md"
            className="p-4 flex flex-wrap items-center justify-between gap-3 border-warm-stone"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-lg bg-emerald-tint text-on-emerald-tint flex items-center justify-center shrink-0">
                <Icon name="verified_user" size={19} />
              </div>
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-title-md font-semibold text-light-on-surface">
                  Protect your account
                </h2>
                <p className="text-body-sm text-light-on-surface-muted">
                  Right now this device is your only way in. Add Face ID / Touch
                  ID (passkey) or save backup codes so you can sign out safely
                  and never lose access if you switch phones or clear browser
                  data.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDismissRecoveryNudge}
                className="min-h-[44px] md:min-h-[40px]"
              >
                Later
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveNav("devices")}
                className="min-h-[44px] md:min-h-[40px]"
              >
                Set up
              </Button>
            </div>
          </Card>
        </section>
      )}

      {/* Recent expenses Preview (Top 5 across accessible groups) */}
      {recentExpenses.length > 0 && (
        <section aria-label="Recent expenses" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-headline-md font-semibold text-light-on-surface">
              Recent expenses
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav("activity", null)}
              className="min-h-[48px] md:min-h-[36px] px-2 rounded-md inline-flex items-center gap-1 text-label-lg font-semibold text-light-on-surface hover:opacity-80 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <span>View all</span>
              <Icon name="arrow_forward" size={17} />
            </button>
          </div>

          <Card variant="elevated" padding="none" className="divide-y divide-warm-stone overflow-hidden">
            {recentExpenses.map((e, idx) => {
              const impact = currentUserId
                ? getUserImpactOnExpense(e, currentUserId)
                : 0;
              const payer = personById(e.paidBy);
              const payerLabel =
                e.paidBy === currentUserId
                  ? "You"
                  : payer?.name.split(" ")[0] ?? "?";
              const grp = groupById(e.groupId);
              const isPendingSync =
                e.id.startsWith("offline_") || pendingExpenseIds.has(e.id);
              const catMeta = CATEGORY_META[e.category] ?? CATEGORY_META.other;

              return (
                <motion.button
                  key={e.id}
                  type="button"
                  initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={
                    idx < 6
                      ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                      : undefined
                  }
                  onClick={() =>
                    onInspectExpense
                      ? onInspectExpense(e)
                      : setActiveNav("group", e.groupId)
                  }
                  className="w-full text-left px-3.5 py-3 sm:p-4 flex items-center justify-between gap-3 hover:bg-alabaster/60 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-obsidian"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${catMeta.tintClass}`}
                    >
                      <CategoryGlyph
                        category={e.category}
                        size={18}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
                        <p className="text-title-md font-semibold text-light-on-surface truncate">
                          {e.title}
                        </p>
                        {isPendingSync && (
                          <Badge variant="amber" size="sm" dot>
                            Pending sync
                          </Badge>
                        )}
                      </div>
                      <p className="text-body-sm text-light-on-surface-muted truncate">
                        {formatShortDate(e.date)} •{" "}
                        {grp?.name ? `${grp.name} • ` : ""}Paid by {payerLabel}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {Math.abs(impact) < 0.01 ? (
                      <span className="font-mono text-mono-md text-light-on-surface-muted tabular-mono block">
                        —
                      </span>
                    ) : (
                      <CurrencyText
                        amount={impact}
                        showSign
                        semantic
                        className="text-mono-md font-semibold block"
                      />
                    )}
                    <CurrencyText
                      amount={e.amount}
                      className="text-mono-sm text-light-on-surface-muted block"
                    />
                  </div>
                </motion.button>
              );
            })}
          </Card>
        </section>
      )}
    </div>
  );
}
