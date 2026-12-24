import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { useMemo } from "react";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

/** Each member of the group with their balance. */
export function useMemberRows(
  group: Group | undefined,
  people: Person[],
  expenses: Expense[],
  settlements: Settlement[]
) {
  const memberRows = useMemo(() => {
    if (!group) return [];
    const groupExpenses = expenses.filter((e) => e.groupId === group.id);
    const groupSettlements = settlements.filter((s) => s.groupId === group.id);
    const { balances: netMap } = computeGroupBalancesWithKitty(
      group,
      groupExpenses,
      groupSettlements
    );
    const ownerId = group.owner || group.memberIds[0];
    return group.memberIds.map((id) => {
      const person = people.find((p) => p.id === id);
      const balance = netMap[id] ?? 0;
      return {
        id,
        name: person?.name || "Unknown member",
        email: person?.email || "",
        claimed: person?.claimed,
        isOwner: id === ownerId,
        net: balance,
      };
    });
  }, [group, people, expenses, settlements]);

  return memberRows;
}

export type MemberRowData = ReturnType<typeof useMemberRows>[number];
