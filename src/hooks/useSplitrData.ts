import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  api,
  ApiError,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
  type RawGroupDetail,
  type RawSettlementHistoryItem,
  type RawUserGroup,
} from "@/core/apiClient";
import {
  bindAccountKeyToGroup,
  exportAccountPublicKeyJwk,
  generateNonce,
  getDeviceLabel,
  hasAccountKey,
  syncGroupKeyToAccount,
} from "@/core/deviceAuth";
import {
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import {
  getActiveVerifiedToken,
  hasTrustedAccountToken,
  inferCategory,
  isTokenForUser,
  useAppStore,
} from "@/core/store";
import type { Expense, Group, Person, Settlement } from "@/core/types";

function mapRawExpense(groupId: string, e: RawExpense): Expense {
  return {
    id: e._id,
    groupId,
    title: e.description,
    amount: e.amount,
    paidBy: e.paid_by?._id ?? "",
    date: (e.createdAt || new Date().toISOString()).slice(0, 10),
    category: inferCategory(e.description),
    splitMethod: "exact",
    version: e.version ?? 1,
    splits: e.split_details.map((s) => ({
      personId: s.id,
      name: s.name,
      share: s.share,
    })),
    createdAt: e.createdAt,
  };
}

function mapRawSettlement(
  groupId: string,
  st: RawSettlementHistoryItem
): Settlement {
  return {
    id: st._id,
    groupId,
    from: st.from?._id ?? "",
    to: st.to?._id ?? "",
    amount: st.amount,
    date: (st.settledAt || new Date().toISOString()).slice(0, 10),
    note: st.note,
  };
}

/** Ensures `ACCOUNT_KEY_SLOT` is ready (backfilling from any verified group key for legacy sessions). */
export function useAccountKeyReady(): boolean {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (await hasAccountKey()) {
        if (active) setReady(true);
        return;
      }
      if (currentUser) {
        for (const [gid, tok] of Object.entries(tokens)) {
          if (isTokenForUser(tok, currentUser.id, true)) {
            const copied = await syncGroupKeyToAccount(gid);
            if (copied) {
              if (active) setReady(true);
              return;
            }
          }
        }
      }
      if (active) setReady(false);
    };
    void check();
    return () => {
      active = false;
    };
  }, [currentUser, tokens]);

  return ready;
}

export function useUserGroupsQuery() {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const accountKeyReady = useAccountKeyReady();
  const userId = currentUser?.id ?? "";
  const isTrusted = hasTrustedAccountToken(
    tokens,
    userId,
    accountKeyReady,
    accountKeyTrusted
  );

  const query = useQuery<RawUserGroup[]>({
    queryKey: queryKeys.userGroups(userId || "__anon__"),
    enabled: !!userId && accountKeyReady && isTrusted,
    queryFn: () => api.getUserGroups(userId, generateNonce()),
  });

  useEffect(() => {
    if (
      isTrusted &&
      query.error instanceof ApiError &&
      query.error.status === 403
    ) {
      void useAppStore.getState().handleDeviceRevoked(undefined, true);
    }
  }, [isTrusted, query.error]);

  return query;
}

export function useGroupDetailQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const guestSecret = !isVerified ? tok?.groupSecret : undefined;
  const personId = tok?.personId || userId;

  return useQuery<RawGroupDetail>({
    queryKey: queryKeys.groupDetail(groupId || "__none__"),
    enabled: !!groupId && (isVerified || !!guestSecret),
    queryFn: () =>
      api.getGroup(
        groupId!,
        isVerified
          ? { personId, nonce: generateNonce() }
          : { groupSecret: guestSecret }
      ),
  });
}

export function useGroupBalancesQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const personId = tok?.personId || userId;

  return useQuery({
    queryKey: queryKeys.groupBalances(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getGroupBalances(groupId!, personId, generateNonce()),
  });
}

export function useGroupSettlementsQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const personId = tok?.personId || userId;

  return useQuery({
    queryKey: queryKeys.groupSettlements(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getGroupSettlements(groupId!, personId, generateNonce()),
  });
}

export function useGroupInviteQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const personId = tok?.personId || userId;

  return useQuery({
    queryKey: queryKeys.groupInvite(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getInviteSecret(groupId!, personId, generateNonce()),
  });
}

export function useGroupDevicesQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const personId = tok?.personId || userId;

  return useQuery({
    queryKey: queryKeys.groupDevices(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getMyDevices(groupId!, personId, generateNonce()),
  });
}

export function useAccountDevicesQuery(enabled: boolean) {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const accountKeyReady = useAccountKeyReady();
  const userId = currentUser?.id ?? "";
  const isTrusted = hasTrustedAccountToken(
    tokens,
    userId,
    accountKeyReady,
    accountKeyTrusted
  );

  const query = useQuery({
    queryKey: queryKeys.accountDevices(userId || "__anon__"),
    enabled: enabled && !!userId && accountKeyReady && isTrusted,
    queryFn: () => api.listAccountDevices(userId, generateNonce()),
  });

  useEffect(() => {
    if (
      isTrusted &&
      query.error instanceof ApiError &&
      query.error.status === 403
    ) {
      void useAppStore.getState().handleDeviceRevoked(undefined, true);
    }
  }, [isTrusted, query.error]);

  return query;
}

export function useIncomingApprovalsQuery(enabled: boolean) {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const accountKeyReady = useAccountKeyReady();
  const isOnline = useAppStore((s) => s.isOnline);
  const userId = currentUser?.id ?? "";
  const isTrusted = hasTrustedAccountToken(
    tokens,
    userId,
    accountKeyReady,
    accountKeyTrusted
  );

  const query = useQuery({
    queryKey: queryKeys.accountApprovals(userId || "__anon__"),
    enabled: enabled && !!userId && accountKeyReady && isTrusted && isOnline,
    queryFn: () => api.listPendingDeviceApprovals(userId, generateNonce()),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (
      isTrusted &&
      query.error instanceof ApiError &&
      query.error.status === 403
    ) {
      void useAppStore.getState().handleDeviceRevoked(undefined, true);
    }
  }, [isTrusted, query.error]);

  return query;
}

/**
 * Bridge hook combining TanStack Query server state with Zustand offline `pendingQueue`
 * optimistic items so UI components get real-time WS invalidation AND offline-first UX.
 */
export function useSplitrData() {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const activeNav = useAppStore((s) => s.activeNav);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const isOnline = useAppStore((s) => s.isOnline);
  const setGroupTokens = useAppStore((s) => s.setGroupTokens);
  const pruneRemovedGroupTokens = useAppStore((s) => s.pruneRemovedGroupTokens);

  const userId = currentUser?.id ?? "";
  const accountKeyReady = useAccountKeyReady();
  const isTrustedAccount = hasTrustedAccountToken(
    tokens,
    userId,
    accountKeyReady,
    accountKeyTrusted
  );
  const userGroupsQuery = useUserGroupsQuery();
  const rawUserGroups = useMemo(
    () => userGroupsQuery.data ?? [],
    [userGroupsQuery.data]
  );

  // For group-only/owner-recovered keys (trustedForAccount: false), fetch group details directly per registered token
  const localVerifiedGroupIds = useMemo(() => {
    if (!userId || isTrustedAccount) return [] as string[];
    return Object.keys(tokens).filter((gid) => isTokenForUser(tokens[gid], userId, true));
  }, [tokens, userId, isTrustedAccount]);

  const combineDetailQueries = useCallback(
    (results: UseQueryResult<RawGroupDetail>[]) => results.map((r) => r.data),
    []
  );

  const localDetailQueryOptions = useMemo(
    () =>
      localVerifiedGroupIds.map((gid) => {
        const personId = tokens[gid]?.personId || userId;
        return {
          queryKey: queryKeys.groupDetail(gid),
          enabled: !!gid && !!personId,
          queryFn: () => api.getGroup(gid, { personId, nonce: generateNonce() }),
        };
      }),
    [localVerifiedGroupIds, tokens, userId]
  );

  const localGroupDetailQueries = useQueries({
    queries: localDetailQueryOptions,
    combine: combineDetailQueries,
  });

  // Active group detail (covers both verified active group member updates and pre-claim guest invite preview)
  const activeDetailGroupId = activeNav === "group" ? activeGroupId : null;
  const activeDetailQuery = useGroupDetailQuery(activeDetailGroupId);
  // Keep balances & settlements queries active for the active verified group so WS invalidations keep them fresh
  useGroupBalancesQuery(activeDetailGroupId);
  useGroupSettlementsQuery(activeDetailGroupId);

  // Auto-unlock newly invited groups when this device already has a trusted account key
  const attemptedUnlockKeyRef = useRef<string>("");
  useEffect(() => {
    if (!userId || !isOnline || !isTrustedAccount || userGroupsQuery.status !== "success") return;
    const lockedIds = rawUserGroups
      .filter((g) => !isTokenForUser(tokens[g._id], userId, true))
      .map((g) => g._id);
    if (lockedIds.length === 0) {
      attemptedUnlockKeyRef.current = "";
      return;
    }

    const activeGroups: Group[] = rawUserGroups.map((g) => ({
      id: g._id,
      name: g.name,
      category: g.category || "trip",
      memberIds: g.members.map((m) => m._id),
      owner: g.owner || g.members[0]?._id,
      createdAt: g.createdAt,
    }));
    const proofEntry = getActiveVerifiedToken(activeGroups, tokens, userId);
    if (!proofEntry) return;

    const unlockAttemptKey = `${userId}:${lockedIds.sort().join(",")}`;
    if (attemptedUnlockKeyRef.current === unlockAttemptKey) return;
    attemptedUnlockKeyRef.current = unlockAttemptKey;

    let cancelled = false;
    (async () => {
      try {
        const pubJwk = await exportAccountPublicKeyJwk();
        const unlocked = await api.unlockInvitedGroups(
          pubJwk,
          getDeviceLabel(),
          userId,
          generateNonce()
        );
        if (cancelled) return;
        for (const g of unlocked.groups) {
          const existingTok = useAppStore.getState().tokens[g.groupId];
          if (!isTokenForUser(existingTok, userId, true)) {
            await bindAccountKeyToGroup(g.groupId);
            setGroupTokens(g.groupId, {
              groupSecret: g.groupSecret,
              keyRegistered: true,
              trustedForAccount: true,
              personId: userId,
            });
            void invalidateGroupQueries(g.groupId);
          }
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          const [proofGroupId] = proofEntry;
          setGroupTokens(proofGroupId, { keyRegistered: false });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, isOnline, isTrustedAccount, userGroupsQuery.status, rawUserGroups, tokens, setGroupTokens]);

  // Clean up tokens for groups the user is no longer a member of
  useEffect(() => {
    if (!userId || !isOnline || userGroupsQuery.status !== "success") return;
    const serverIds = rawUserGroups.map((g) => g._id);
    pruneRemovedGroupTokens(serverIds);
  }, [userId, isOnline, userGroupsQuery.status, rawUserGroups, pruneRemovedGroupTokens]);

  // Determine which groups have registered device keys so we can fetch their expenses & settlements
  const verifiedGroups = useMemo(() => {
    const byId = new Map<string, RawUserGroup | RawGroupDetail>();
    for (const g of rawUserGroups) {
      if (isTokenForUser(tokens[g._id], userId, true)) {
        byId.set(g._id, g);
      }
    }
    for (let i = 0; i < localVerifiedGroupIds.length; i++) {
      const gid = localVerifiedGroupIds[i];
      const detail = localGroupDetailQueries[i];
      if (detail && !byId.has(gid)) {
        byId.set(gid, detail);
      }
    }
    if (
      activeDetailQuery.data &&
      isTokenForUser(tokens[activeDetailQuery.data._id], userId, true) &&
      !byId.has(activeDetailQuery.data._id)
    ) {
      byId.set(activeDetailQuery.data._id, activeDetailQuery.data);
    }
    return Array.from(byId.values());
  }, [rawUserGroups, localVerifiedGroupIds, localGroupDetailQueries, activeDetailQuery.data, tokens, userId]);

  const combineExpenseQueries = useCallback(
    (results: UseQueryResult<RawExpense[] | PaginatedResponse<RawExpense>>[]) =>
      results.map((r) => ({
        data: r.data,
        error: r.error,
        isLoading: r.isLoading,
        isFetching: r.isFetching,
      })),
    []
  );

  const combineSettlementQueries = useCallback(
    (
      results: UseQueryResult<
        RawSettlementHistoryItem[] | PaginatedResponse<RawSettlementHistoryItem>
      >[]
    ) => results.map((r) => r.data),
    []
  );

  const expenseQueryOptions = useMemo(
    () =>
      verifiedGroups.map((g) => {
        const personId = tokens[g._id]?.personId || userId;
        return {
          queryKey: queryKeys.groupExpenses(g._id),
          enabled: !!userId && !!personId && isTokenForUser(tokens[g._id], userId, true),
          queryFn: () => api.getGroupExpenses(g._id, personId, generateNonce()),
        };
      }),
    [verifiedGroups, tokens, userId]
  );

  const settlementQueryOptions = useMemo(
    () =>
      verifiedGroups.map((g) => {
        const personId = tokens[g._id]?.personId || userId;
        return {
          queryKey: queryKeys.groupSettlementsHistory(g._id),
          enabled: !!userId && !!personId && isTokenForUser(tokens[g._id], userId, true),
          queryFn: () => api.getSettlementHistory(g._id, personId, generateNonce()),
        };
      }),
    [verifiedGroups, tokens, userId]
  );

  const expenseQueries = useQueries({
    queries: expenseQueryOptions,
    combine: combineExpenseQueries,
  });

  const settlementHistoryQueries = useQueries({
    queries: settlementQueryOptions,
    combine: combineSettlementQueries,
  });

  const [loadingOlderGroupId, setLoadingOlderGroupId] = useState<string | null>(null);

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

  const refreshAll = useCallback(async () => {
    if (!navigator.onLine) return;
    const st = useAppStore.getState();
    if (st.pendingQueue.length > 0) {
      await st.flushQueue();
    }
    const uid = st.currentUser?.id;
    if (uid) {
      await invalidateUserGroups(uid);
    }
    await queryClient.invalidateQueries({ refetchType: "active" });
  }, []);

  const derived = useMemo(() => {
    const peopleMap = new Map<string, Person>();
    if (currentUser) {
      peopleMap.set(currentUser.id, currentUser);
    }

    const groupMap = new Map<string, Group>();

    for (const g of rawUserGroups) {
      for (const m of g.members) {
        const existing = peopleMap.get(m._id);
        peopleMap.set(m._id, {
          id: m._id,
          name: m.name,
          email: m.email || existing?.email || "",
        });
      }
      groupMap.set(g._id, {
        id: g._id,
        name: g.name,
        category: g.category || "trip",
        memberIds: g.members.map((m) => m._id),
        owner: g.owner || g.members[0]?._id,
        createdAt: g.createdAt,
      });
    }

    for (const d of localGroupDetailQueries) {
      if (!d || groupMap.has(d._id)) continue;
      for (const m of d.members) {
        const existing = peopleMap.get(m._id);
        peopleMap.set(m._id, {
          id: m._id,
          name: m.name,
          email: m.email || existing?.email || "",
        });
      }
      groupMap.set(d._id, {
        id: d._id,
        name: d.name,
        category: d.category || "trip",
        memberIds: d.members.map((m) => m._id),
        owner: d.owner || d.members[0]?._id,
        createdAt: d.createdAt,
      });
    }

    // Merge active group detail (handles guest invite preview AND latest member changes)
    const activeDetail = activeDetailQuery.data;
    if (activeDetail) {
      for (const m of activeDetail.members) {
        const existing = peopleMap.get(m._id);
        peopleMap.set(m._id, {
          id: m._id,
          name: m.name,
          email: m.email || existing?.email || "",
        });
      }
      groupMap.set(activeDetail._id, {
        id: activeDetail._id,
        name: activeDetail.name,
        category: activeDetail.category || "trip",
        memberIds: activeDetail.members.map((m) => m._id),
        owner: activeDetail.owner || activeDetail.members[0]?._id,
        createdAt: activeDetail.createdAt,
      });
    }

    const groupErrors: Record<string, string> = {};
    const hasMoreExpensesByGroup: Record<string, boolean> = {};
    let expenses: Expense[] = [];
    let settlements: Settlement[] = [];

    verifiedGroups.forEach((g, idx) => {
      const expQ = expenseQueries[idx];
      const stlData = settlementHistoryQueries[idx];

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
        if (raw.paid_by && !peopleMap.has(raw.paid_by._id)) {
          peopleMap.set(raw.paid_by._id, {
            id: raw.paid_by._id,
            name: raw.paid_by.name,
            email: raw.paid_by.email || "",
          });
        }
        expenses.push(mapRawExpense(g._id, raw));
      }

      const stlPage = unwrapPaginated(stlData);
      for (const raw of stlPage.items) {
        settlements.push(mapRawSettlement(g._id, raw));
      }
    });

    // Apply optimistic offline pendingQueue mutations cleanly on top of query cache
    for (const item of pendingQueue) {
      if (item.type === "ADD_EXPENSE") {
        const optimistic: Expense = {
          id: item.tempId,
          groupId: item.groupId,
          title: item.payload.description,
          amount: item.payload.amount,
          paidBy: item.payload.paid_by,
          date: item.createdAt.slice(0, 10),
          category: inferCategory(item.payload.description),
          splitMethod: "exact",
          splits: item.payload.split_details.map((s) => ({
            personId: s.id,
            name: peopleMap.get(s.id)?.name,
            share: s.share,
          })),
          createdAt: item.createdAt,
        };
        expenses = [optimistic, ...expenses];
      } else if (item.type === "UPDATE_EXPENSE") {
        expenses = expenses.map((e) =>
          e.id === item.expenseId
            ? {
                ...e,
                title: item.payload.description,
                amount: item.payload.amount,
                paidBy: item.payload.paid_by,
                category: inferCategory(item.payload.description),
                splits: item.payload.split_details.map((s) => ({
                  personId: s.id,
                  name: peopleMap.get(s.id)?.name,
                  share: s.share,
                })),
              }
            : e
        );
      } else if (item.type === "DELETE_EXPENSE") {
        expenses = expenses.filter((e) => e.id !== item.expenseId);
      } else if (item.type === "RECORD_SETTLEMENT") {
        const optimisticStl: Settlement = {
          id: item.tempId,
          groupId: item.groupId,
          from: item.from || userId,
          to: item.payload.to,
          amount: item.payload.amount,
          date: item.createdAt.slice(0, 10),
          note: item.payload.note,
        };
        settlements = [optimisticStl, ...settlements];
      }
    }

    const isLoading =
      userGroupsQuery.isLoading ||
      activeDetailQuery.isLoading ||
      expenseQueries.some((q) => q.isLoading);

    const isFetching =
      userGroupsQuery.isFetching ||
      activeDetailQuery.isFetching ||
      expenseQueries.some((q) => q.isFetching);

    return {
      groups: Array.from(groupMap.values()),
      people: Array.from(peopleMap.values()),
      expenses,
      settlements,
      groupErrors,
      hasMoreExpensesByGroup,
      loadingOlderGroupId,
      loadOlderExpenses,
      isLoading,
      isFetching,
      refreshAll,
    };
  }, [
    currentUser,
    userId,
    rawUserGroups,
    activeDetailQuery.data,
    activeDetailQuery.isLoading,
    activeDetailQuery.isFetching,
    verifiedGroups,
    localGroupDetailQueries,
    expenseQueries,
    settlementHistoryQueries,
    pendingQueue,
    userGroupsQuery.isLoading,
    userGroupsQuery.isFetching,
    loadingOlderGroupId,
    loadOlderExpenses,
    refreshAll,
  ]);

  return derived;
}
