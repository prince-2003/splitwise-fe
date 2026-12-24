import { useCallback, useEffect, useRef, useState } from "react";
import type { Expense, Group } from "@/domain/types";

/**
 * Tracks expenses whose server version/amount/title changed after the first
 * load of a group, flagging them for 1.8s so rows can show a "synced" pulse.
 */
export function useRecentlySyncedExpenses(
  activeGroupId: string | null,
  activeGroup: Group | null,
  groupExpenses: Expense[]
): Set<string> {
  const [recentlySyncedIds, setRecentlySyncedIds] = useState<Set<string>>(
    () => new Set()
  );

  const seenSignaturesRef = useRef<Map<string, string>>(new Map());
  const initializedGroupRef = useRef<string | null>(null);
  const syncTimersRef = useRef<Map<string, number>>(new Map());

  const clearSyncTimers = useCallback(() => {
    for (const timerId of syncTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    syncTimersRef.current.clear();
  }, []);

  useEffect(() => {
    clearSyncTimers();
    seenSignaturesRef.current.clear();
    initializedGroupRef.current = null;
    setRecentlySyncedIds(new Set());
  }, [activeGroupId, clearSyncTimers]);

  useEffect(() => {
    return () => {
      clearSyncTimers();
    };
  }, [clearSyncTimers]);

  useEffect(() => {
    if (!activeGroup) return;

    const serverExpenses = groupExpenses.filter(
      (e) => !e.id.startsWith("offline_")
    );

    if (initializedGroupRef.current !== activeGroup.id) {
      if (serverExpenses.length === 0) return;
      const initialMap = new Map<string, string>();
      for (const e of serverExpenses) {
        initialMap.set(e.id, `${e.version ?? ""}:${e.amount}:${e.title}`);
      }
      seenSignaturesRef.current = initialMap;
      initializedGroupRef.current = activeGroup.id;
      return;
    }

    const changedIds: string[] = [];
    const nextSeen = new Map<string, string>();
    for (const e of serverExpenses) {
      const sig = `${e.version ?? ""}:${e.amount}:${e.title}`;
      nextSeen.set(e.id, sig);
      if (seenSignaturesRef.current.get(e.id) !== sig) {
        changedIds.push(e.id);
      }
    }
    seenSignaturesRef.current = nextSeen;

    if (changedIds.length === 0) return;

    setRecentlySyncedIds((prev) => {
      const next = new Set(prev);
      for (const id of changedIds) next.add(id);
      return next;
    });

    for (const id of changedIds) {
      const existingTimer = syncTimersRef.current.get(id);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      const timerId = window.setTimeout(() => {
        syncTimersRef.current.delete(id);
        setRecentlySyncedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, 1800);
      syncTimersRef.current.set(id, timerId);
    }
  }, [activeGroup, groupExpenses]);

  return recentlySyncedIds;
}
