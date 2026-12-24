import { useCallback, useEffect, useRef, useState } from "react";
import { setCloseGuard } from "@/lib/closeGuard";

interface DiscardGuardOptions {
  isOpen: boolean;
  isDirty: boolean;
  submitting: boolean;
  clearDraft: () => void;
  onClose: () => void;
}

/** Asks before closing throws away what was typed. */
export function useDiscardGuard({
  isOpen,
  isDirty,
  submitting,
  clearDraft,
  onClose,
}: DiscardGuardOptions) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const discardAndClose = useCallback(() => {
    setConfirmDiscard(false);
    clearDraft();
    onClose();
  }, [clearDraft, onClose]);

  const handleClose = useCallback(() => {
    // Never close mid-save: a later error would land on a hidden form.
    if (submitting) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    discardAndClose();
  }, [submitting, isDirty, discardAndClose]);

  const keepEditing = useCallback(() => setConfirmDiscard(false), []);

  // Let Back / global close requests ask before discarding input.
  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const submittingRef = useRef(submitting);
  submittingRef.current = submitting;
  useEffect(() => {
    if (!isOpen) {
      setConfirmDiscard(false);
      return;
    }
    return setCloseGuard(() => {
      if (!isDirtyRef.current && !submittingRef.current) return false;
      handleCloseRef.current();
      return true;
    });
  }, [isOpen]);

  return { confirmDiscard, keepEditing, discardAndClose, handleClose };
}
