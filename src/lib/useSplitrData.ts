import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  api,
  isDeviceRevokedError,
  revokedReason,
  type PaginatedResponse,
  type RawExpense,
  type RawGroupDetail,
  type RawPaymentNudge,
  type RawRecurringTemplate,
  type RawSettlementHistoryItem,
  type RawUserGroup,
} from "@/lib/api";
import {
  generateNonce,
  hasAccountKey,
  syncGroupKeyToAccount,
} from "@/lib/deviceAuth";
import { buildLedger } from "@/lib/ledger/buildLedger";
import { mapRawNudge, mapRawTemplate } from "@/lib/ledger/mappers";
import { useLedgerPaging } from "@/lib/ledger/useLedgerPaging";
import { useSyncOwnUpi } from "@/lib/ledger/useSyncOwnUpi";
import { refetchActiveQueries } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { readGuestSecret } from "@/lib/storageConstants";
import { useUnlockInvitedGroups } from "@/lib/useUnlockInvitedGroups";
import { hasTrustedAccountToken, isTokenForUser, useAppStore } from "@/store";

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

/** The signed-in account, and whether this device may act for it. */
function useTrustedAccount() {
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
  return { userId, accountKeyReady, isTrusted };
}

/** How this device may read one group. */
function useGroupAccess(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  return { tok, isVerified, personId: tok?.personId || userId };
}

function useSignOutWhenRevoked(isTrusted: boolean, error: unknown) {
  useEffect(() => {
    if (isTrusted && isDeviceRevokedError(error)) {
      void useAppStore
        .getState()
        .handleDeviceRevoked(undefined, true, revokedReason(error));
    }
  }, [isTrusted, error]);
}

export function useUserGroupsQuery() {
  const { userId, accountKeyReady, isTrusted } = useTrustedAccount();

  const query = useQuery<RawUserGroup[]>({
    queryKey: queryKeys.userGroups(userId || "__anon__"),
    enabled: !!userId && accountKeyReady && isTrusted,
    queryFn: () => api.getUserGroups(userId, generateNonce()),
  });

  useSignOutWhenRevoked(isTrusted, query.error);

  return query;
}

export function useGroupDetailQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const guestSecret =
    !isVerified && groupId
      ? tok?.groupSecret || readGuestSecret(groupId)
      : undefined;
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
  const { isVerified, personId } = useGroupAccess(groupId);

  return useQuery({
    queryKey: queryKeys.groupBalances(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getGroupBalances(groupId!, personId, generateNonce()),
  });
}

export function useGroupSettlementsQuery(groupId: string | null) {
  const { isVerified, personId } = useGroupAccess(groupId);

  return useQuery({
    queryKey: queryKeys.groupSettlements(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getGroupSettlements(groupId!, personId, generateNonce()),
  });
}

export function useGroupTemplatesQuery(groupId: string | null) {
  const { isVerified, personId } = useGroupAccess(groupId);

  return useQuery<RawRecurringTemplate[]>({
    queryKey: queryKeys.groupTemplates(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getGroupTemplates(groupId!, personId, generateNonce()),
  });
}

export function useUserNudgesQuery() {
  const { userId, accountKeyReady, isTrusted } = useTrustedAccount();

  const pendingNudgeReads = useAppStore((s) => s.pendingNudgeReads);
  const select = useCallback(
    (data: RawPaymentNudge[]) => {
      if (pendingNudgeReads.length === 0) return data;
      const pending = new Set(pendingNudgeReads);
      return data.map((n) =>
        n && !n.readAt && pending.has(n._id)
          ? { ...n, readAt: new Date(0).toISOString() }
          : n
      );
    },
    [pendingNudgeReads]
  );

  return useQuery<RawPaymentNudge[]>({
    queryKey: queryKeys.userNudges(userId || "__anon__"),
    enabled: !!userId && accountKeyReady && isTrusted,
    queryFn: () => api.getNudges(userId, generateNonce()),
    select,
  });
}

export function useGroupInviteQuery(groupId: string | null) {
  const { isVerified, personId } = useGroupAccess(groupId);

  return useQuery({
    queryKey: queryKeys.groupInvite(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getInviteSecret(groupId!, personId, generateNonce()),
  });
}

export function useGroupDevicesQuery(groupId: string | null) {
  const { isVerified, personId } = useGroupAccess(groupId);

  return useQuery({
    queryKey: queryKeys.groupDevices(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getMyDevices(groupId!, personId, generateNonce()),
  });
}

export function useAccountDevicesQuery(enabled: boolean) {
  const { userId, accountKeyReady, isTrusted } = useTrustedAccount();

  const query = useQuery({
    queryKey: queryKeys.accountDevices(userId || "__anon__"),
    enabled: enabled && !!userId && accountKeyReady && isTrusted,
    queryFn: () => api.listAccountDevices(userId, generateNonce()),
  });

  useSignOutWhenRevoked(isTrusted, query.error);

  return query;
}

export function useIncomingApprovalsQuery(enabled: boolean) {
  const isOnline = useAppStore((s) => s.isOnline);
  const { userId, accountKeyReady, isTrusted } = useTrustedAccount();

  const query = useQuery({
    queryKey: queryKeys.accountApprovals(userId || "__anon__"),
    enabled: enabled && !!userId && accountKeyReady && isTrusted && isOnline,
    queryFn: () => api.listPendingDeviceApprovals(userId, generateNonce()),
    refetchInterval: 15_000,
  });

  useSignOutWhenRevoked(isTrusted, query.error);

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
  const userNudgesQuery = useUserNudgesQuery();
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
  // Keep balances, settlements, and recurring templates queries active for the active verified group so WS invalidations keep them fresh
  useGroupBalancesQuery(activeDetailGroupId);
  useGroupSettlementsQuery(activeDetailGroupId);
  const activeTemplatesQuery = useGroupTemplatesQuery(activeDetailGroupId);

  useUnlockInvitedGroups(
    userId,
    isOnline && isTrustedAccount && userGroupsQuery.status === "success",
    rawUserGroups
  );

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

  const paging = useLedgerPaging();

  const refreshAll = useCallback(async (minAgeMs?: number) => {
    if (!navigator.onLine) return;
    const st = useAppStore.getState();
    if (st.pendingQueue.length > 0) {
      await st.flushQueue();
    }
    await refetchActiveQueries(minAgeMs);
  }, []);

  const ledger = useMemo(
    () =>
      buildLedger({
        currentUser,
        userId,
        userGroups: rawUserGroups,
        localDetails: localGroupDetailQueries,
        activeDetail: activeDetailQuery.data,
        verifiedGroups,
        expenseQueries,
        settlementPages: settlementHistoryQueries,
        pendingQueue,
      }),
    [
      currentUser,
      userId,
      rawUserGroups,
      localGroupDetailQueries,
      activeDetailQuery.data,
      verifiedGroups,
      expenseQueries,
      settlementHistoryQueries,
      pendingQueue,
    ]
  );
  const people = useMemo(() => Array.from(ledger.people.values()), [ledger]);
  const nudges = useMemo(
    () => (userNudgesQuery.data ?? []).map(mapRawNudge),
    [userNudgesQuery.data]
  );
  const activeGroupTemplates = useMemo(
    () => (activeTemplatesQuery.data ?? []).map(mapRawTemplate),
    [activeTemplatesQuery.data]
  );

  useSyncOwnUpi(currentUser, userGroupsQuery.data, activeDetailQuery.data);

  return {
    ...ledger,
    people,
    nudges,
    activeGroupTemplates,
    ...paging,
    isLoading:
      userGroupsQuery.isLoading ||
      activeDetailQuery.isLoading ||
      expenseQueries.some((q) => q.isLoading),
    isFetching:
      userGroupsQuery.isFetching ||
      activeDetailQuery.isFetching ||
      expenseQueries.some((q) => q.isFetching),
    error: userGroupsQuery.isError
      ? userGroupsQuery.error instanceof Error
        ? userGroupsQuery.error.message
        : "Could not load your groups."
      : null,
    refreshAll,
  };
}
