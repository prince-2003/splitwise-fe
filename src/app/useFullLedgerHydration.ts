import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Keeps every group whose history spans more than one page fully hydrated and
 * returns the ids of groups that are still incomplete.
 */
export function useFullLedgerHydration(
  hasMoreExpensesByGroup: Record<string, boolean>,
  hasMoreSettlementsByGroup: Record<string, boolean> | undefined
): Set<string> {
  // Balances, "you owe / owed", settle-up amounts and totals are all computed
  // client-side from the ledger. A group whose history spans more than one
  // page (50 items) must therefore be fully loaded, or every one of those
  // figures is silently wrong. Keep such groups fully hydrated.
  const partialLedgerGroupIds = Array.from(
    new Set([
      ...Object.keys(hasMoreExpensesByGroup).filter(
        (gid) => hasMoreExpensesByGroup[gid]
      ),
      ...Object.keys(hasMoreSettlementsByGroup ?? {}).filter(
        (gid) => hasMoreSettlementsByGroup?.[gid]
      ),
    ])
  )
    .sort()
    .join(",");
  const incompleteLedgerGroupIds = useMemo(
    () => new Set(partialLedgerGroupIds.split(",").filter(Boolean)),
    [partialLedgerGroupIds]
  );
  const fullLedgerLoadRef = useRef<{
    inFlight: Set<string>;
    failedAt: Map<string, number>;
  }>({ inFlight: new Set(), failedAt: new Map() });
  const [fullLedgerRetryTick, setFullLedgerRetryTick] = useState(0);
  useEffect(() => {
    if (!partialLedgerGroupIds || !navigator.onLine) return;
    const { inFlight, failedAt } = fullLedgerLoadRef.current;
    const now = Date.now();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    for (const gid of partialLedgerGroupIds.split(",")) {
      if (inFlight.has(gid)) continue;
      const lastFail = failedAt.get(gid);
      if (lastFail !== undefined && now - lastFail < 30_000) {
        retryTimer ??= setTimeout(
          () => setFullLedgerRetryTick((n) => n + 1),
          30_000 - (now - lastFail)
        );
        continue;
      }
      inFlight.add(gid);
      void import("@/domain/exportLedger")
        .then((m) => m.ensureFullGroupLedgerLoaded(gid))
        .then(() => failedAt.delete(gid))
        .catch(() => failedAt.set(gid, Date.now()))
        .finally(() => inFlight.delete(gid));
    }
    return () => {
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [partialLedgerGroupIds, fullLedgerRetryTick]);

  return incompleteLedgerGroupIds;
}
