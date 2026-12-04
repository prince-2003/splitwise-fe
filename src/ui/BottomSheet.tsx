import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useModalFocusTrap } from "@/hooks/useModalFocusTrap";
import { Icon } from "@/ui/Icon";

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  maxWidthClass?: string;
  children: ReactNode;
  hideCloseButton?: boolean;
  headerActions?: ReactNode;
}

const DISMISS_DRAG_THRESHOLD_PX = 90;

/**
 * Mobile bottom sheet (< 768px) with handle-only drag-to-dismiss, transforming
 * into a centered modal dialog at md+ breakpoints.
 */
export function BottomSheet({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidthClass = "md:max-w-[460px]",
  children,
  hideCloseButton = false,
  headerActions,
}: BottomSheetProps) {
  const titleId = useId();
  const subtitleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useModalFocusTrap(isOpen, onClose, sheetRef);

  useEffect(() => {
    if (!isOpen) {
      dragStartYRef.current = null;
      setDragOffset(0);
      setIsDragging(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartYRef.current = e.clientY;
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    setDragOffset(delta);
  };

  const finishDrag = () => {
    if (dragStartYRef.current === null) return;
    const shouldClose = dragOffset > DISMISS_DRAG_THRESHOLD_PX;
    dragStartYRef.current = null;
    setIsDragging(false);
    setDragOffset(0);
    if (shouldClose) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:justify-center md:p-6 bg-obsidian/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        style={{
          transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
        }}
        className={`w-full ${maxWidthClass} max-h-[92dvh] md:max-h-[88vh] flex flex-col overflow-hidden bg-light-surface-card border-t border-warm-stone rounded-t-2xl shadow-[0_-8px_24px_rgba(18,19,22,0.08)] md:rounded-2xl md:border md:border-warm-stone md:shadow-xl animate-sheet-enter ${
          !isDragging ? "transition-transform duration-200 ease-out" : ""
        }`}
      >
        {/* Mobile-only grab handle: drag-to-dismiss is strictly scoped to this handle */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="md:hidden pt-3 pb-1.5 flex justify-center touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
          aria-hidden="true"
        >
          <div className="w-9 h-1 rounded-full bg-light-outline-strong" />
        </div>

        <header className="px-5 pt-2 md:pt-4 pb-3.5 border-b border-warm-stone flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-[18px] leading-[24px] font-semibold tracking-tight text-light-on-surface truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p
                id={subtitleId}
                className="text-[13px] leading-[18px] text-light-on-surface-muted mt-0.5"
              >
                {subtitle}
              </p>
            )}
          </div>

          {(headerActions || !hideCloseButton) && (
            <div className="flex items-center gap-1.5 shrink-0">
              {headerActions}
              {!hideCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="min-w-[48px] min-h-[48px] md:min-w-[36px] md:min-h-[36px] rounded-full bg-light-surface-subtle text-light-on-surface hover:border hover:border-warm-stone flex items-center justify-center transition-colors cursor-pointer -mr-1"
                >
                  <Icon name="close" size={18} />
                </button>
              )}
            </div>
          )}
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {children}
        </div>
      </div>
    </div>
  );
}
