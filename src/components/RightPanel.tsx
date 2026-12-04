import { ArrowRight, CheckCircle2 } from "lucide-react";
import { isTokenForUser, useAppStore } from "@/utils/store";
import { useSplitrData } from "@/queries/useSplitrQueries";
import {
  computeDirectDebts,
  computeGroupBalances,
  computeSimplifiedDebts,
  formatINR,
} from "@/utils/ledger";
import type { DebtEdge } from "@/types";

interface RightPanelProps {
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  onJoinGroup?: (groupId: string) => void;
}

export function RightPanel({ onSettleEdge, onJoinGroup }: RightPanelProps) {
  const {
    currentUser,
    tokens,
    activeNav,
    activeGroupId,
    simplifyDebts,
  } = useAppStore();

  const { people, groups, expenses, settlements } = useSplitrData();

  const currentUserId = currentUser?.id ?? "";
  const personById = (id: string) => people.find((p) => p.id === id);

  const scopedGroups =
    activeNav === "group" && activeGroupId
      ? groups.filter((g) => g.id === activeGroupId)
      : groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId));

  let totalOwedToYou = 0;
  let totalYouOwe = 0;

  const actionableDebts: { edge: DebtEdge; groupId: string; groupName: string }[] = [];
  const groupBalancesById = new Map<string, Record<string, number>>();

  for (const g of scopedGroups) {
    const gExp = expenses.filter((e) => e.groupId === g.id);
    const gSet = settlements.filter((s) => s.groupId === g.id);
    const balances = computeGroupBalances(g.memberIds, gExp, gSet);
    groupBalancesById.set(g.id, balances);

    const edges = simplifyDebts
      ? computeSimplifiedDebts(balances)
      : computeDirectDebts(gExp, gSet);

    for (const edge of edges) {
      if (currentUserId && edge.to === currentUserId) totalOwedToYou += edge.amount;
      if (currentUserId && edge.from === currentUserId) totalYouOwe += edge.amount;
      actionableDebts.push({ edge, groupId: g.id, groupName: g.name });
    }
  }

  totalOwedToYou = Math.round(totalOwedToYou * 100) / 100;
  totalYouOwe = Math.round(totalYouOwe * 100) / 100;
  const netTotal = Math.round((totalOwedToYou - totalYouOwe) * 100) / 100;
  const sumVolume = totalOwedToYou + totalYouOwe;
  const owedPct = sumVolume > 0 ? (totalOwedToYou / sumVolume) * 100 : 50;

  const isGuestGroupView = !currentUser && activeNav === "group" && !!activeGroupId;

  return (
    <aside className="w-full xl:w-[320px] flex-shrink-0 space-y-4">
      {/* Net Balance Summary Card */}
      {isGuestGroupView ? (
        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl p-4 space-y-2.5">
          <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#52525B]">
            Your Group Position
          </h2>
          <p className="text-[12px] text-[#52525B]">
            Join this group to see your personal balance and settle up.
          </p>
          {tokens[activeGroupId!]?.groupSecret && onJoinGroup && (
            <button
              type="button"
              onClick={() => onJoinGroup(activeGroupId!)}
              className="w-full py-2 px-3 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] cursor-pointer"
            >
              Join Group
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#52525B]">
              {activeNav === "group" ? "Group Net Position" : "Overall Net Position"}
            </h2>
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                netTotal > 0.01
                  ? "text-[#047857] border-[#047857]/25 bg-[#10B981]/10"
                  : netTotal < -0.01
                  ? "text-[#BE123C] border-[#BE123C]/25 bg-[#F43F5E]/10"
                  : "text-[#52525B] border-[#E4E4E7] bg-[#FAFAFA]"
              }`}
            >
              {netTotal > 0.01 ? "Net Owed" : netTotal < -0.01 ? "Net Owes" : "Settled"}
            </span>
          </div>

          <div>
            <p
              className={`text-2xl font-semibold font-mono-nums tracking-tight ${
                netTotal > 0.01
                  ? "text-[#047857]"
                  : netTotal < -0.01
                  ? "text-[#BE123C]"
                  : "text-[#09090B]"
              }`}
            >
              {Math.abs(netTotal) < 0.01 ? "₹0" : formatINR(netTotal, true)}
            </p>
          </div>

          {/* Segmented Progress Bar */}
          <div className="space-y-2">
            <div className="h-2 w-full rounded-full bg-[#FAFAFA] border border-[#E4E4E7] overflow-hidden flex">
              {sumVolume > 0 ? (
                <>
                  <div
                    className="h-full bg-[#10B981] transition-all duration-300"
                    style={{ width: `${owedPct}%` }}
                  />
                  <div
                    className="h-full bg-[#F43F5E] transition-all duration-300"
                    style={{ width: `${100 - owedPct}%` }}
                  />
                </>
              ) : (
                <div className="h-full w-full bg-[#E4E4E7]" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7]">
                <p className="text-[11px] text-[#52525B]">You are owed</p>
                <p className="text-[14px] font-semibold font-mono-nums text-[#047857] mt-0.5">
                  {formatINR(totalOwedToYou)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7]">
                <p className="text-[11px] text-[#52525B]">You owe</p>
                <p className="text-[14px] font-semibold font-mono-nums text-[#BE123C] mt-0.5">
                  {formatINR(totalYouOwe)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Simplified Settlements List */}
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#52525B]">
            {simplifyDebts ? "Simplified Settlements" : "Direct Balances"}
          </h2>
          <span className="text-[11px] font-mono-nums text-[#52525B]">
            {actionableDebts.length} {actionableDebts.length === 1 ? "transfer" : "transfers"}
          </span>
        </div>

        {actionableDebts.length === 0 ? (
          <div className="py-8 text-center space-y-1.5 border border-dashed border-[#E4E4E7] rounded-lg bg-[#FAFAFA]">
            <CheckCircle2 size={20} className="mx-auto text-[#047857]" />
            <p className="text-[13px] font-medium text-[#09090B]">All settled up</p>
            <p className="text-[11px] text-[#52525B]">No pending balances to clear.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {actionableDebts.map(({ edge, groupId, groupName }, idx) => {
              const fromPerson = personById(edge.from);
              const toPerson = personById(edge.to);
              const fromYou = edge.from === currentUserId;
              const toYou = edge.to === currentUserId;

              const fromLabel = fromYou ? "You" : fromPerson?.name.split(" ")[0] ?? "?";
              const toLabel = toYou ? "You" : toPerson?.name.split(" ")[0] ?? "?";
              const hasAccess = fromYou && isTokenForUser(tokens[groupId], currentUserId, true);
              const balances = groupBalancesById.get(groupId);
              const maxNetSettle = (() => {
                if (!hasAccess) return 0;
                if (simplifyDebts || !balances) return edge.amount;
                const myDebt = Math.max(0, -(balances[currentUserId] ?? 0));
                const receiverOwed = Math.max(0, balances[edge.to] ?? 0);
                return Math.round(Math.min(edge.amount, myDebt, receiverOwed) * 100) / 100;
              })();
              const canSettle = hasAccess && maxNetSettle >= 0.01;

              return (
                <div
                  key={`${groupId}-${edge.from}-${edge.to}-${idx}`}
                  className="p-3 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA]/60 hover:bg-[#FAFAFA] transition-colors space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] text-[#09090B] flex items-center gap-1.5 flex-wrap">
                        <span className="font-medium">{fromLabel}</span>
                        <ArrowRight size={12} className="text-[#52525B] flex-shrink-0" />
                        <span className="font-medium">{toLabel}</span>
                      </p>
                      {activeNav !== "group" && (
                        <p className="text-[11px] text-[#52525B] mt-0.5 truncate">
                          {groupName}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-[13px] font-semibold font-mono-nums flex-shrink-0 ${
                        toYou
                          ? "text-[#047857]"
                          : fromYou
                          ? "text-[#BE123C]"
                          : "text-[#09090B]"
                      }`}
                    >
                      {formatINR(edge.amount)}
                    </span>
                  </div>

                  {canSettle && (
                    <button
                      onClick={() =>
                        onSettleEdge(
                          maxNetSettle < edge.amount
                            ? { ...edge, amount: maxNetSettle }
                            : edge,
                          groupId
                        )
                      }
                      className="w-full py-1.5 px-2.5 rounded-md bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] transition-colors cursor-pointer"
                    >
                      {maxNetSettle < edge.amount
                        ? `Settle Up (${formatINR(maxNetSettle)})`
                        : "Settle Up"}
                    </button>
                  )}
                  {hasAccess && !canSettle && (
                    <p className="text-[11px] text-[#52525B] bg-[#FFFFFF] border border-[#E4E4E7] rounded-md px-2 py-1">
                      Covered by group net balance — enable Simplified Debts to settle net totals.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
