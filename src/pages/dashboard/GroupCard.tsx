import { motion } from "motion/react";
import { isDirectLedger } from "@/domain/directLedger";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { computeMemberSpend } from "@/domain/ledger/balances";
import { isTokenForUser, useAppStore } from "@/store";
import type { Expense, Group, Settlement } from "@/domain/types";
import { AnimatedAmount } from "@/components/AnimatedAmount";
import { Icon } from "@/components/Icon";
import { LIST_SPRING, staggerDelay } from "@/components/motion";
import { getGroupIconName } from "@/pages/dashboard/getGroupIconName";

interface GroupCardProps {
  group: Group;
  index: number;
  expenses: Expense[];
  settlements: Settlement[];
  isTrustedAccount: boolean;
}

export function GroupCard({
  group: g,
  index: idx,
  expenses,
  settlements,
  isTrustedAccount,
}: GroupCardProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  const tokens = useAppStore((s) => s.tokens);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const openEmailSheet = useAppStore((s) => s.openEmailSheet);
  const gExp = expenses.filter((e) => e.groupId === g.id);
  const gSet = settlements.filter((s) => s.groupId === g.id);
  const bal = computeGroupBalancesWithKitty(g, gExp, gSet).balances;
  const net = currentUserId ? bal[currentUserId] ?? 0 : 0;
  const totalSpend = computeMemberSpend(gExp).totalPaise / 100;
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
      className="w-full text-left bg-light-surface-card border border-warm-stone rounded-xl px-3.5 py-3 sm:px-4 min-h-[64px] flex items-center justify-between gap-3 transition-transform duration-100 active:scale-[0.96] hover:border-light-outline-strong cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-obsidian text-on-obsidian flex items-center justify-center shrink-0">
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
                ·{" "}
                <span>
                  <AnimatedAmount amount={totalSpend} />
                </span>{" "}
                spent
              </>
            ) : needsEmailVerification ? (
              `${g.memberIds.length} ${
                g.memberIds.length === 1 ? "member" : "members"
              } · Verify your email to open`
            ) : isTrustedAccount ? (
              `${g.memberIds.length} ${
                g.memberIds.length === 1 ? "member" : "members"
              } · Loading…`
            ) : (
              `${g.memberIds.length} ${
                g.memberIds.length === 1 ? "member" : "members"
              } · Needs an invite link`
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="text-right">
          {!hasAccess ? (
            <span className="text-label-sm font-semibold text-light-on-surface-muted">
              {/* The subtitle already says why, or that it is loading. */}
              {needsEmailVerification || !isTrustedAccount
                ? "Locked"
                : null}
            </span>
          ) : Math.abs(net) < 0.01 ? (
            <span className="text-label-sm font-semibold text-light-on-surface-muted">
              Settled
            </span>
          ) : (
            <div>
              <span
                className={`block text-mono-md font-semibold ${
                  net > 0 ? "text-light-success" : "text-light-error"
                }`}
              >
                <AnimatedAmount amount={net} showSign />
              </span>
              <span className="block text-label-sm text-light-on-surface-muted">
                {net > 0 ? "owed to you" : "you owe"}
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
}
