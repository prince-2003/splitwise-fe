import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  maxWidthClass?: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function ModalShell({
  isOpen,
  onClose,
  title,
  maxWidthClass = "max-w-sm",
  headerActions,
  children,
}: ModalShellProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const dialog = dialogRef.current;
    if (dialog) {
      const autoFocused = dialog.querySelector<HTMLElement>("[data-autofocus], input[autofocus]");
      if (autoFocused) {
        autoFocused.focus();
      } else {
        const first = dialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        first?.focus();
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!dialogRef.current) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab") {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`bg-[#FFFFFF] border border-[#E4E4E7] w-full ${maxWidthClass} rounded-t-2xl sm:rounded-xl max-h-[92vh] flex flex-col overflow-hidden`}
      >
        <div className="px-5 py-3 border-b border-[#E4E4E7] flex items-center justify-between gap-2 flex-shrink-0">
          <h2 id={titleId} className="text-[15px] font-semibold text-[#09090B] truncate">
            {title}
          </h2>
          <div className="flex items-center gap-1 flex-shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-[#52525B] hover:text-[#09090B] hover:bg-[#FAFAFA] cursor-pointer -mr-1.5"
            >
              <X size={16} />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
