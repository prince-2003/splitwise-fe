import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

// Recent focus history (most recent last). React applies `autoFocus` during
// commit — before this hook's effect runs — so by the time the effect reads
// document.activeElement it is already the field *inside* the sheet. We use
// this history to find the element that had focus before the sheet opened.
const focusHistory: HTMLElement[] = [];
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (e) => {
      const el = e.target;
      if (!(el instanceof HTMLElement)) return;
      const idx = focusHistory.indexOf(el);
      if (idx !== -1) focusHistory.splice(idx, 1);
      focusHistory.push(el);
      if (focusHistory.length > 10) focusHistory.shift();
    },
    true
  );
}

// Stack of open traps (topmost last). Only the topmost sheet reacts to
// Escape/Tab, so one Escape never closes two stacked sheets at once.
const openTrapStack: symbol[] = [];

function findFocusBefore(container: HTMLElement | null): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  if (!container || !active || !container.contains(active)) return active;
  for (let i = focusHistory.length - 1; i >= 0; i--) {
    const el = focusHistory[i];
    if (el && el.isConnected && !container.contains(el)) return el;
  }
  return null;
}

/**
 * Traps keyboard Tab navigation inside a modal/sheet container while open,
 * handles Escape to close, and restores focus to the previously active element on close.
 */
export function useModalFocusTrap(
  isOpen: boolean,
  onClose: () => void,
  containerRef: RefObject<HTMLElement | null>
): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const targetContainerRef = useRef(containerRef);
  targetContainerRef.current = containerRef;

  useEffect(() => {
    if (!isOpen) return;
    const container = targetContainerRef.current.current;
    previousFocusRef.current = findFocusBefore(container);

    let focusTimer: ReturnType<typeof setTimeout> | undefined;
    // A field inside the sheet is already focused (React `autoFocus` ran during
    // the opening tap). Leave it alone: re-focusing after a delay would close
    // the mobile keyboard, and iOS won't reopen it outside a user gesture.
    const alreadyFocusedInside =
      !!container &&
      !!document.activeElement &&
      document.activeElement !== container &&
      container.contains(document.activeElement);
    if (container && !alreadyFocusedInside) {
      const autoFocused = container.querySelector<HTMLElement>(
        "[data-autofocus], input[autofocus]"
      );
      const focusTarget =
        autoFocused ??
        (() => {
          const allFocusable = Array.from(
            container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
          );
          return (
            allFocusable.find((el) => el.offsetParent !== null) ?? allFocusable[0]
          );
        })();

      if (focusTarget) {
        const isCoarsePointer =
          typeof window !== "undefined" &&
          window.matchMedia?.("(pointer: coarse)").matches;
        const isTextInput =
          focusTarget instanceof HTMLInputElement ||
          focusTarget instanceof HTMLTextAreaElement;

        if (isCoarsePointer && isTextInput) {
          if (!container.hasAttribute("tabindex")) {
            container.setAttribute("tabindex", "-1");
          }
          container.focus({ preventScroll: true });
          focusTimer = setTimeout(() => {
            if (focusTarget.isConnected) {
              focusTarget.focus({ preventScroll: true });
            }
          }, 240);
        } else {
          focusTarget.focus({ preventScroll: true });
        }
      }
    }

    const trapId = Symbol("focus-trap");
    openTrapStack.push(trapId);

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeContainer = targetContainerRef.current.current;
      if (!activeContainer) return;
      if (openTrapStack[openTrapStack.length - 1] !== trapId) return;
      // An inner control (dropdown, inline confirm, inline editor) already
      // handled this key.
      if (e.defaultPrevented) return;

      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab") {
        const focusables = Array.from(
          activeContainer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      if (focusTimer !== undefined) {
        clearTimeout(focusTimer);
      }
      document.removeEventListener("keydown", handleKeyDown);
      const idx = openTrapStack.indexOf(trapId);
      if (idx !== -1) openTrapStack.splice(idx, 1);
      previousFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);
}
