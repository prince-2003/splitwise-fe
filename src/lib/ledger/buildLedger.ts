import {
  ApiError,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
  type RawGroupDetail,
  type RawSettlementHistoryItem,
  type RawUserGroup,
} from "@/lib/api";
import { applyPendingQueue } from "@/lib/ledger/applyPendingQueue";
import {
  mapRawExpense,
  mapRawSettlement,
  toGroup,
  toPerson,
} from "@/lib/ledger/mappers";
import type { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

export interface LedgerSources {
  currentUser: Person | null;
  userId: string;
  userGroups: RawUserGroup[];
  /** Groups fetched one by one for group-only keys. */
  localDetails: (RawGroupDetail | undefined)[];
  activeDetail: RawGroupDetail | undefined;
  /** Groups whose money is fetched; the two result lists line up with it. */
  verifiedGroups: (RawUserGroup | RawGroupDetail)[];
  expenseQueries: {
    data: RawExpense[] | PaginatedResponse<RawExpense> | undefined;
    error: unknown;
  }[];
  settlementPages: (
    | RawSettlementHistoryItem[]
    | PaginatedResponse<RawSettlementHistoryItem>
    | undefined
  )[];
  pendingQueue: ReturnType<typeof useAppStore.getState>["pendingQueue"];
}

/** Turns the server responses and the offline queue into what screens show. */
export function buildLedger({
  currentUser,
  userId,
  userGroups,
  localDetails,
  activeDetail,
  verifiedGroups,
  expenseQueries,
  settlementPages,
  pendingQueue,
}: LedgerSources) {
  const peopleMap = new Map<string, Person>();
  if (currentUser) peopleMap.set(currentUser.id, currentUser);
  const groupMap = new Map<string, Group>();

  const addGroup = (g: RawUserGroup | RawGroupDetail) => {
    for (const m of g.members) {
      peopleMap.set(m._id, toPerson(m, peopleMap.get(m._id)));
    }
    groupMap.set(g._id, toGroup(g));
  };

  userGroups.forEach(addGroup);
  for (const d of localDetails) {
    if (d && !groupMap.has(d._id)) addGroup(d);
  }
  // Merge active group detail (handles guest invite preview AND latest member changes)
  if (activeDetail) addGroup(activeDetail);

  const groupErrors: Record<string, string> = {};
  const hasMoreExpensesByGroup: Record<string, boolean> = {};
  const hasMoreSettlementsByGroup: Record<string, boolean> = {};
  const expenses: Expense[] = [];
  const settlements: Settlement[] = [];

  verifiedGroups.forEach((g, idx) => {
    const expQ = expenseQueries[idx];
    const stlData = settlementPages[idx];

    if (expQ?.error instanceof ApiError) {
      if (expQ.error.status === 403) {
        groupErrors[g._id] =
          "Access to this group's expenses expired. Open a fresh invite link to restore access.";
      } else if (expQ.error.status === 404) {
        groupErrors[g._id] = "This group could not be found on the server.";
      }
    }

    const expPage = unwrapPaginated(expQ?.data);
    hasMoreExpensesByGroup[g._id] = expPage.hasMore;
    for (const raw of expPage.items) {
      if (raw.paid_by) {
        const existingPayer = peopleMap.get(raw.paid_by._id);
        if (!existingPayer) {
          peopleMap.set(raw.paid_by._id, {
            id: raw.paid_by._id,
            name: raw.paid_by.name,
            email: raw.paid_by.email || "",
            upiId: raw.paid_by.upiId,
          });
        } else if (
          raw.paid_by.upiId !== undefined &&
          existingPayer.upiId === undefined
        ) {
          peopleMap.set(raw.paid_by._id, {
            ...existingPayer,
            upiId: raw.paid_by.upiId,
          });
        }
      }
      expenses.push(mapRawExpense(g._id, raw));
    }

    const stlPage = unwrapPaginated(stlData);
    hasMoreSettlementsByGroup[g._id] = stlPage.hasMore;
    for (const raw of stlPage.items) {
      settlements.push(mapRawSettlement(g._id, raw));
    }
  });

  return {
    groups: Array.from(groupMap.values()),
    people: peopleMap,
    ...applyPendingQueue(
      pendingQueue,
      { expenses, settlements },
      peopleMap,
      userId,
      currentUser?.name
    ),
    groupErrors,
    hasMoreExpensesByGroup,
    hasMoreSettlementsByGroup,
  };
}
