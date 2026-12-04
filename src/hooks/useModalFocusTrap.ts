import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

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
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    let focusTimer: ReturnType<typeof setTimeout> | undefined;
    const container = targetContainerRef.current.current;
    if (container) {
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

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeContainer = targetContainerRef.current.current;
      if (!activeContainer) return;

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
      previousFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);
}
