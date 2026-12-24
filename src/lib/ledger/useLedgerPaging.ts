import { useCallback, useState } from "react";
import {
  api,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
  type RawSettlementHistoryItem,
} from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useAppStore } from "@/store";

/** "Load older" for a group's expenses and settlements. */
export function useLedgerPaging() {
  const [loadingOlderGroupId, setLoadingOlderGroupId] = useState<string | null>(null);
  const [loadingOlderSettlementsGroupId, setLoadingOlderSettlementsGroupId] =
    useState<string | null>(null);

  const loadOlderExpenses = useCallback(async (groupId: string) => {
    if (!navigator.onLine) return;
    const raw = queryClient.getQueryData<
      RawExpense[] | PaginatedResponse<RawExpense>
    >(queryKeys.groupExpenses(groupId));
    const current = unwrapPaginated(raw);
    if (!current.hasMore || !current.nextCursor) return;

    const st = useAppStore.getState();
    const personId = st.tokens[groupId]?.personId || st.currentUser?.id;
    if (!personId) return;

    setLoadingOlderGroupId(groupId);
    try {
      const older = await api.getGroupExpenses(
        groupId,
        personId,
        generateNonce(),
        { limit: 50, before: current.nextCursor }
      );
      const seen = new Set(current.items.map((e) => e._id));
      const merged = [
        ...current.items,
        ...older.items.filter((e) => !seen.has(e._id)),
      ];
      queryClient.setQueryData<PaginatedResponse<RawExpense>>(
        queryKeys.groupExpenses(groupId),
        {
          items: merged,
          nextCursor: older.nextCursor,
          hasMore: older.hasMore,
        }
      );
    } finally {
      setLoadingOlderGroupId((cur) => (cur === groupId ? null : cur));
    }
  }, []);

  const loadOlderSettlements = useCallback(async (groupId: string) => {
    if (!navigator.onLine) return;
    const raw = queryClient.getQueryData<
      RawSettlementHistoryItem[] | PaginatedResponse<RawSettlementHistoryItem>
    >(queryKeys.groupSettlementsHistory(groupId));
    const current = unwrapPaginated(raw);
    if (!current.hasMore || !current.nextCursor) return;

    const st = useAppStore.getState();
    const personId = st.tokens[groupId]?.personId || st.currentUser?.id;
    if (!personId) return;

    setLoadingOlderSettlementsGroupId(groupId);
    try {
      const older = await api.getSettlementHistory(
        groupId,
        personId,
        generateNonce(),
        { limit: 50, before: current.nextCursor }
      );
      const seen = new Set(current.items.map((s) => s._id));
      const merged = [
        ...current.items,
        ...older.items.filter((s) => !seen.has(s._id)),
      ];
      queryClient.setQueryData<PaginatedResponse<RawSettlementHistoryItem>>(
        queryKeys.groupSettlementsHistory(groupId),
        {
          items: merged,
          nextCursor: older.nextCursor,
          hasMore: older.hasMore,
        }
      );
    } finally {
      setLoadingOlderSettlementsGroupId((cur) =>
        cur === groupId ? null : cur
      );
    }
  }, []);

  return {
    loadingOlderGroupId,
    loadOlderExpenses,
    loadingOlderSettlementsGroupId,
    loadOlderSettlements,
  };
}
