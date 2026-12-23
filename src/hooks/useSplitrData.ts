import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  api,
  ApiError,
  isDeviceRevokedError,
  revokedReason,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
  type RawGroupDetail,
  type RawMember,
  type RawPaymentNudge,
  type RawRecurringTemplate,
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
  refetchActiveQueries,
  queryClient,
} from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { readGuestSecret } from "@/core/storageConstants";
import {
  hasTrustedAccountToken,
  inferCategory,
  isTokenForUser,
  removedDeviceMessage,
  useAppStore,
} from "@/core/store";
import type {
  Expense,
  ExpenseDispute,
  Group,
  PaymentNudge,
  Person,
  RecurringTemplate,
  Settlement,
} from "@/core/types";

function extractId(
  val?: string | { _id: string; name?: string }
): string | undefined {
  if (!val) return undefined;
  return typeof val === "string" ? val : val._id;
}

function extractName(
  val?: string | { _id: string; name?: string }
): string | undefined {
  if (!val || typeof val === "string") return undefined;
  return val.name;
}

function mapRawExpense(groupId: string, e: RawExpense): Expense {
  const createdBySource = e.created_by ?? e.createdBy;
  const lastEditedBySource = e.last_edited_by ?? e.lastEditedBy;
  const createdBy = extractId(createdBySource);
  const createdByName = e.createdByName || extractName(createdBySource);
  const lastEditedBy = extractId(lastEditedBySource);
  const disputes: ExpenseDispute[] | undefined = Array.isArray(e.disputes)
    ? e.disputes.map((d) => {
        const actorSource = d.person ?? d.by;
        return {
          by: extractId(actorSource) || "",
          byName: d.byName || extractName(actorSource),
          reason: d.reason,
          createdAt: d.createdAt,
        };
      })
    : undefined;

  return {
    id: e._id,
    groupId,
    title: e.description,
    amount: e.amount,
    paidBy: e.paid_by?._id ?? "",
    ...(createdBy ? { createdBy } : {}),
    ...(createdByName ? { createdByName } : {}),
    ...(lastEditedBy ? { lastEditedBy } : {}),
    date: (e.expenseDate || e.createdAt || new Date().toISOString()).slice(
      0,
      10
    ),
    category: e.category || inferCategory(e.description),
    splitMethod: "exact",
    version: e.version ?? 1,
    splits: e.split_details.map((s) => ({
      personId: s.id,
      name: s.name,
      share: s.share,
    })),
    ...(e.notes ? { notes: e.notes } : {}),
    ...(disputes && disputes.length > 0 ? { disputes } : {}),
    ...(e.kind ? { kind: e.kind } : {}),
    ...(e.source ? { source: e.source } : {}),
    ...mapExpenseConfirmation(e),
    createdAt: e.createdAt,
  };
}

/** Mirrors the server: naming someone else as payer makes the expense wait for them. */
function optimisticConfirmation(
  paidBy: string | undefined,
  requesterId: string | null | undefined
): Pick<Expense, "status" | "pendingPayerIds"> {
  if (paidBy && requesterId && paidBy !== requesterId) {
    return { status: "pending", pendingPayerIds: [paidBy] };
  }
  return { status: "active", pendingPayerIds: undefined };
}

/** Payer-confirmation fields; legacy rows without a status are active. */
function mapExpenseConfirmation(e: RawExpense): Partial<Expense> {
  const status = e.status === "pending" || e.status === "rejected" ? e.status : "active";
  const rejectedBy = e.rejectedBy ? extractId(e.rejectedBy) : undefined;
  const rejectedByName = e.rejectedBy ? extractName(e.rejectedBy) : undefined;
  return {
    status,
    ...(status === "pending"
      ? { pendingPayerIds: (e.pendingPayerIds ?? []).map((id) => String(id)) }
      : {}),
    ...(status === "rejected" && rejectedBy ? { rejectedBy } : {}),
    ...(status === "rejected" && rejectedByName ? { rejectedByName } : {}),
    ...(status === "rejected" && e.rejectedReason ? { rejectedReason: e.rejectedReason } : {}),
  };
}

function mapRawNudge(n: RawPaymentNudge): PaymentNudge {
  const groupId = extractId(n.group) || "";
  const groupName = n.groupName || extractName(n.group);
  const from = extractId(n.from) || "";
  const fromName = n.fromName || extractName(n.from);
  const to = extractId(n.to) || "";
  const toName = n.toName || extractName(n.to);
  return {
    id: n._id,
    groupId,
    ...(groupName ? { groupName } : {}),
    from,
    ...(fromName ? { fromName } : {}),
    to,
    ...(toName ? { toName } : {}),
    amount: n.amount,
    ...(n.message ? { message: n.message } : {}),
    readAt: n.readAt ?? null,
    createdAt: n.createdAt,
  };
}

function mapRawTemplate(t: RawRecurringTemplate): RecurringTemplate {
  const title = t.title ?? t.description ?? "";
  return {
    id: t._id,
    groupId: t.group,
    title,
    amount: t.amount,
    ...(t.amountPaise !== undefined ? { amountPaise: t.amountPaise } : {}),
    paidBy: extractId(t.paid_by) || extractId(t.createdBy) || "",
    category: t.category || inferCategory(title),
    splitMethod: t.splitMethod ?? "exact",
    splits: Array.isArray(t.split_details)
      ? t.split_details.map((s) => ({
          personId: extractId(s.id) || "",
          share: s.share,
        }))
      : [],
    ...(t.notes ? { notes: t.notes } : {}),
    cadence: t.cadence ?? "monthly",
    dayOfMonth: t.dayOfMonth ?? 1,
    nextDueDate: t.nextDueDate,
    paused: Boolean(t.paused),
    ...(t.createdBy ? { createdBy: t.createdBy } : {}),
    ...(t.createdAt ? { createdAt: t.createdAt } : {}),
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
    settledAt: st.settledAt,
    note: st.note,
    // Legacy rows have no status → confirmed (they already moved balances).
    status: st.status ?? "confirmed",
    ...(st.recordedBy ? { recordedBy: String(st.recordedBy) } : {}),
    ...(st.confirmedAt !== undefined ? { confirmedAt: st.confirmedAt } : {}),
    ...(st.respondedBy !== undefined
      ? { respondedBy: st.respondedBy ? String(st.respondedBy) : null }
      : {}),
    ...(st.rejectionReason !== undefined
      ? { rejectionReason: st.rejectionReason }
      : {}),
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
      isDeviceRevokedError(query.error)
    ) {
      void useAppStore
        .getState()
        .handleDeviceRevoked(undefined, true, revokedReason(query.error));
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

export function useGroupTemplatesQuery(groupId: string | null) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const userId = currentUser?.id ?? "";
  const tok = groupId ? tokens[groupId] : undefined;
  const isVerified = !!(groupId && isTokenForUser(tok, userId, true));
  const personId = tok?.personId || userId;

  return useQuery<RawRecurringTemplate[]>({
    queryKey: queryKeys.groupTemplates(groupId || "__none__"),
    enabled: !!groupId && isVerified && !!personId,
    queryFn: () => api.getGroupTemplates(groupId!, personId, generateNonce()),
  });
}

export function useUserNudgesQuery() {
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
      isDeviceRevokedError(query.error)
    ) {
      void useAppStore
        .getState()
        .handleDeviceRevoked(undefined, true, revokedReason(query.error));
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
      isDeviceRevokedError(query.error)
    ) {
      void useAppStore
        .getState()
        .handleDeviceRevoked(undefined, true, revokedReason(query.error));
    }
  }, [isTrusted, query.error]);

  return query;
}

/**
 * Bridge hook combining TanStack Query server state with Zustand offline `pendingQueue`
 * optimistic items so UI components get real-time WS invalidation AND offline-first UX.
 */
/** Name the server writes onto an anonymized (deleted) account. */
const DELETED_USER_NAME = "Deleted user";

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

  // Auto-unlock newly invited/created groups whenever this device holds a trusted account key
  // (works even when starting from 0 prior groups where `tokens` is empty).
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

    const unlockAttemptKey = `${userId}:${lockedIds.sort().join(",")}`;
    if (attemptedUnlockKeyRef.current === unlockAttemptKey) return;
    attemptedUnlockKeyRef.current = unlockAttemptKey;

    let cancelled = false;
    let settled = false;
    (async () => {
      try {
        const pubJwk = await exportAccountPublicKeyJwk();
        const unlocked = await api.unlockInvitedGroups(
          pubJwk,
          getDeviceLabel(),
          userId,
          generateNonce()
        );
        settled = true;
        if (cancelled) return;
        for (const g of unlocked.groups) {
          const existingTok = useAppStore.getState().tokens[g.groupId];
          if (!isTokenForUser(existingTok, userId, true)) {
            await bindAccountKeyToGroup(g.groupId);
            setGroupTokens(g.groupId, {
              keyRegistered: true,
              trustedForAccount: true,
              personId: userId,
            });
            void invalidateGroupQueries(g.groupId);
          }
        }
        if (unlocked.removedDevice) {
          useAppStore.getState().pushToast(removedDeviceMessage(unlocked.removedDevice), "info");
        }
      } catch (err) {
        settled = true;
        // `cancelled`: the account changed meanwhile, so this answer is not about the current one.
        if (!cancelled && isDeviceRevokedError(err)) {
          void useAppStore
            .getState()
            .handleDeviceRevoked(undefined, true, revokedReason(err));
          return;
        }
        if (attemptedUnlockKeyRef.current === unlockAttemptKey) {
          attemptedUnlockKeyRef.current = "";
        }
      }
    })();

    return () => {
      cancelled = true;
      if (!settled && attemptedUnlockKeyRef.current === unlockAttemptKey) {
        attemptedUnlockKeyRef.current = "";
      }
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

  const refreshAll = useCallback(async (minAgeMs?: number) => {
    if (!navigator.onLine) return;
    const st = useAppStore.getState();
    if (st.pendingQueue.length > 0) {
      await st.flushQueue();
    }
    await refetchActiveQueries(minAgeMs);
  }, []);

  const derived = useMemo(() => {
    const toPerson = (m: RawMember, existing: Person | undefined): Person => ({
      id: m._id,
      name: m.name,
      email: m.email || existing?.email || "",
      upiId: m.upiId !== undefined ? m.upiId : existing?.upiId,
      claimed: m.claimed !== undefined ? m.claimed : existing?.claimed,
      // Older servers send no flag; account deletion renames the person to "Deleted user".
      deleted: m.deleted ?? existing?.deleted ?? m.name === DELETED_USER_NAME,
    });
    const peopleMap = new Map<string, Person>();
    if (currentUser) {
      peopleMap.set(currentUser.id, currentUser);
    }

    const groupMap = new Map<string, Group>();

    for (const g of rawUserGroups) {
      for (const m of g.members) {
        peopleMap.set(m._id, toPerson(m, peopleMap.get(m._id)));
      }
      groupMap.set(g._id, {
        id: g._id,
        name: g.name,
        category: g.category || "trip",
        memberIds: g.members.map((m) => m._id),
        owner: g.owner || g.members[0]?._id,
        createdAt: g.createdAt,
        archivedAt: g.archivedAt ?? null,
        ...(g.isDirect !== undefined ? { isDirect: g.isDirect } : {}),
        ...(g.kittyEnabled !== undefined ? { kittyEnabled: g.kittyEnabled } : {}),
        ...(g.kittyHolder !== undefined ? { kittyHolder: g.kittyHolder } : {}),
        ...(g.kittyLog ? { kittyLog: g.kittyLog } : {}),
        ...(g.emailVerificationRequired
          ? { emailVerificationRequired: true }
          : {}),
      });
    }

    for (const d of localGroupDetailQueries) {
      if (!d || groupMap.has(d._id)) continue;
      for (const m of d.members) {
        peopleMap.set(m._id, toPerson(m, peopleMap.get(m._id)));
      }
      groupMap.set(d._id, {
        id: d._id,
        name: d.name,
        category: d.category || "trip",
        memberIds: d.members.map((m) => m._id),
        owner: d.owner || d.members[0]?._id,
        createdAt: d.createdAt,
        archivedAt: d.archivedAt ?? null,
        ...(d.isDirect !== undefined ? { isDirect: d.isDirect } : {}),
        ...(d.kittyEnabled !== undefined ? { kittyEnabled: d.kittyEnabled } : {}),
        ...(d.kittyHolder !== undefined ? { kittyHolder: d.kittyHolder } : {}),
        ...(d.kittyLog ? { kittyLog: d.kittyLog } : {}),
      });
    }

    // Merge active group detail (handles guest invite preview AND latest member changes)
    const activeDetail = activeDetailQuery.data;
    if (activeDetail) {
      for (const m of activeDetail.members) {
        peopleMap.set(m._id, toPerson(m, peopleMap.get(m._id)));
      }
      groupMap.set(activeDetail._id, {
        id: activeDetail._id,
        name: activeDetail.name,
        category: activeDetail.category || "trip",
        memberIds: activeDetail.members.map((m) => m._id),
        owner: activeDetail.owner || activeDetail.members[0]?._id,
        createdAt: activeDetail.createdAt,
        archivedAt: activeDetail.archivedAt ?? null,
        ...(activeDetail.isDirect !== undefined
          ? { isDirect: activeDetail.isDirect }
          : {}),
        ...(activeDetail.kittyEnabled !== undefined
          ? { kittyEnabled: activeDetail.kittyEnabled }
          : {}),
        ...(activeDetail.kittyHolder !== undefined
          ? { kittyHolder: activeDetail.kittyHolder }
          : {}),
        ...(activeDetail.kittyLog ? { kittyLog: activeDetail.kittyLog } : {}),
      });
    }

    const groupErrors: Record<string, string> = {};
    const hasMoreExpensesByGroup: Record<string, boolean> = {};
    const hasMoreSettlementsByGroup: Record<string, boolean> = {};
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

    // Apply optimistic offline pendingQueue mutations cleanly on top of query cache
    for (const item of pendingQueue) {
      if (item.type === "ADD_EXPENSE") {
        const optimistic: Expense = {
          id: item.tempId,
          groupId: item.groupId,
          title: item.payload.description,
          amount: item.payload.amount,
          paidBy: item.payload.paid_by,
          createdBy: userId,
          createdByName: currentUser?.name,
          date: item.payload.expenseDate || item.createdAt.slice(0, 10),
          category: item.payload.category || inferCategory(item.payload.description),
          splitMethod: "exact",
          ...(item.payload.notes ? { notes: item.payload.notes } : {}),
          ...(item.payload.kind ? { kind: item.payload.kind } : {}),
          ...(item.payload.source ? { source: item.payload.source } : {}),
          ...optimisticConfirmation(item.payload.paid_by, userId),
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
                lastEditedBy: userId,
                date: item.payload.expenseDate || e.date,
                category:
                  item.payload.category || inferCategory(item.payload.description),
                ...(item.payload.notes !== undefined
                  ? { notes: item.payload.notes }
                  : {}),
                ...(item.payload.kind !== undefined
                  ? { kind: item.payload.kind }
                  : {}),
                ...(item.payload.source !== undefined
                  ? { source: item.payload.source }
                  : {}),
                ...optimisticConfirmation(item.payload.paid_by, userId),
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
          from: item.payload.from || item.from || userId,
          to: item.payload.to,
          amount: item.payload.amount,
          date: item.createdAt.slice(0, 10),
          settledAt: item.createdAt,
          note: item.payload.note,
          // Queued debtor payments replay as pending; a receiver-recorded one confirms on sync.
          // Either way nothing moves balances until the server says so.
          status: "pending",
          recordedBy: userId,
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

    const error = userGroupsQuery.isError
      ? userGroupsQuery.error instanceof Error
        ? userGroupsQuery.error.message
        : "Could not load your groups."
      : null;

    const nudges = (userNudgesQuery.data ?? []).map(mapRawNudge);
    const activeGroupTemplates = (activeTemplatesQuery.data ?? []).map(
      mapRawTemplate
    );

    return {
      groups: Array.from(groupMap.values()),
      people: Array.from(peopleMap.values()),
      expenses,
      settlements,
      nudges,
      activeGroupTemplates,
      groupErrors,
      hasMoreExpensesByGroup,
      loadingOlderGroupId,
      loadOlderExpenses,
      hasMoreSettlementsByGroup,
      loadingOlderSettlementsGroupId,
      loadOlderSettlements,
      isLoading,
      isFetching,
      error,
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
    userGroupsQuery.isError,
    userGroupsQuery.error,
    userNudgesQuery.data,
    activeTemplatesQuery.data,
    loadingOlderGroupId,
    loadOlderExpenses,
    loadingOlderSettlementsGroupId,
    loadOlderSettlements,
    refreshAll,
  ]);

  // Hydrate currentUser.upiId from authenticated group member records across devices
  useEffect(() => {
    if (!currentUser?.id) return;
    const sources = [
      ...(userGroupsQuery.data ?? []),
      ...(activeDetailQuery.data ? [activeDetailQuery.data] : []),
    ];
    for (const grp of sources) {
      const meMember = grp.members.find((m) => m._id === currentUser.id);
      if (meMember && meMember.upiId !== undefined) {
        if ((currentUser.upiId ?? null) !== (meMember.upiId ?? null)) {
          useAppStore.setState((s) =>
            s.currentUser && s.currentUser.id === currentUser.id
              ? {
                  currentUser: {
                    ...s.currentUser,
                    upiId: meMember.upiId ?? null,
                  },
                }
              : {}
          );
        }
        break;
      }
    }
  }, [
    currentUser?.id,
    currentUser?.upiId,
    userGroupsQuery.data,
    activeDetailQuery.data,
  ]);

  return derived;
}
