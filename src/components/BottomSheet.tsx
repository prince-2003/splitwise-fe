import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { useModalFocusTrap } from "@/components/useModalFocusTrap";
import { Icon } from "@/components/Icon";
import { FADE_TRANSITION, SHEET_SPRING } from "@/components/motion";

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

const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
    setIsDesktop(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    }
  }, []);

  return isDesktop;
}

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
  const dragControls = useDragControls();
  const isDesktop = useIsDesktop();

  useModalFocusTrap(isOpen, onClose, sheetRef);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:justify-center md:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_TRANSITION}
            onClick={onClose}
            className="fixed inset-0 bg-[var(--scrim)] touch-none"
          />
          <motion.div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={subtitle ? subtitleId : undefined}
            transition={SHEET_SPRING}
            initial={
              isDesktop
                ? { opacity: 0, scale: 0.96, y: 10 }
                : { y: "100%" }
            }
            animate={
              isDesktop
                ? { opacity: 1, scale: 1, y: 0 }
                : { y: 0 }
            }
            exit={
              isDesktop
                ? { opacity: 0, scale: 0.96, y: 10 }
                : { y: "100%" }
            }
            drag={isDesktop ? false : "y"}
            dragControls={dragControls}
            dragListener={false}
            // Spring back if the close is declined (e.g. "Discard changes?").
            dragSnapToOrigin
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (!isDesktop && (info.offset.y > 90 || info.velocity.y > 500)) {
                onClose();
              }
            }}
            className={`relative z-10 w-full ${maxWidthClass} max-h-[92dvh] md:max-h-[88vh] flex flex-col overflow-hidden bg-light-surface-card border-t border-warm-stone rounded-t-2xl shadow-(--shadow-overlay) md:rounded-2xl md:border md:border-warm-stone will-change-transform`}
          >
            {/* Mobile-only grab handle: drag-to-dismiss is strictly scoped to this handle */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="md:hidden py-3 flex justify-center touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
              aria-hidden="true"
            >
              <div className="w-9 h-1 rounded-full bg-light-outline-strong" />
            </div>

            <div className="px-5 py-3 md:py-4 border-b border-warm-stone flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h2
                  id={titleId}
                  className="text-headline-md font-semibold text-light-on-surface truncate"
                >
                  {title}
                </h2>
                {subtitle && (
                  <p
                    id={subtitleId}
                    className="text-body-sm text-light-on-surface-muted mt-0.5"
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
                      className="relative w-8 h-8 rounded-full bg-light-surface-subtle border border-transparent hover:border-warm-stone text-light-on-surface flex items-center justify-center transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-2 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                    >
                      <Icon name="close" size={16} />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)] md:pb-0 flex flex-col">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
