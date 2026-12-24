import { useCallback, useEffect, useRef } from "react";
import { clearDraft, STORAGE_KEYS, writeDraft } from "@/lib/storageConstants";
import { SW_APPLYING_EVENT } from "@/lib/swUpdate";
import type { ExpenseDraft } from "@/features/expenses/form/types";

/**
 * Keeps the open form in session storage, so a reload or app update loses
 * nothing. `draft` is null until the form is ready to be saved.
 */
export function useExpenseDraftAutosave(isOpen: boolean, draft: ExpenseDraft | null) {
  const closingOrSavedRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef<ExpenseDraft | null>(null);
  latestDraftRef.current = closingOrSavedRef.current ? null : draft;

  // Changes only when the content does, so typing restarts the debounce.
  const content = draft ? JSON.stringify({ ...draft, updatedAt: 0 }) : null;

  const stopTimer = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (content === null || closingOrSavedRef.current || !latestDraftRef.current) {
      return;
    }
    const snapshot: ExpenseDraft = { ...latestDraftRef.current, updatedAt: Date.now() };
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      if (!closingOrSavedRef.current) {
        writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, snapshot);
      }
    }, 150);
    return stopTimer;
  }, [content]);

  useEffect(() => {
    if (!isOpen) return;
    const flushDraft = () => {
      if (closingOrSavedRef.current || !latestDraftRef.current) return;
      writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, {
        ...latestDraftRef.current,
        updatedAt: Date.now(),
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener(SW_APPLYING_EVENT, flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener(SW_APPLYING_EVENT, flushDraft);
    };
  }, [isOpen]);

  /** A new editing session: start saving again. */
  const resume = useCallback(() => {
    closingOrSavedRef.current = false;
  }, []);

  const discard = useCallback(() => {
    latestDraftRef.current = null;
  }, []);

  const cancelAndClear = useCallback(() => {
    closingOrSavedRef.current = true;
    latestDraftRef.current = null;
    stopTimer();
    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
  }, []);

  return { resume, discard, cancelAndClear };
}
