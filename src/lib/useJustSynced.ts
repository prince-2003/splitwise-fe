import { useEffect, useRef, useState } from "react";

const SHOWN_MS = 2000;

/** True for a moment after queued changes all reach the server; false if any is left or conflicted. */
export function useJustSynced(syncing: boolean, pending: number, conflicts: number): boolean {
  const conflictsBefore = useRef<number | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (syncing) {
      conflictsBefore.current ??= conflicts;
      setDone(false);
      return;
    }
    const before = conflictsBefore.current;
    conflictsBefore.current = null;
    if (before !== null && pending === 0 && conflicts <= before) setDone(true);
  }, [syncing, pending, conflicts]);

  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => setDone(false), SHOWN_MS);
    return () => window.clearTimeout(id);
  }, [done]);

  return done;
}
