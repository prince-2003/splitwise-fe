import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { LoadingDots } from "@/components/Button";
import { haptic } from "@/components/haptics";
import { EASE_TACTILE, MICRO_PRESS } from "@/components/motion";

export interface ConfirmActionProps {
  idleLabel: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  busyLabel?: string;
  disabled?: boolean;
  disabledTitle?: string;
  onDisabledClick?: () => void;
  onConfirm: () => void | Promise<void>;
  variant?: "danger" | "neutral";
  busy?: boolean;
  compact?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Two-step inline confirmation control to prevent accidental destructive actions.
 */
export function ConfirmAction({
  idleLabel,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  busyLabel,
  disabled = false,
  disabledTitle,
  onDisabledClick,
  onConfirm,
  variant = "danger",
  busy = false,
  compact = false,
  ariaLabel,
  className = "",
}: ConfirmActionProps) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const idleRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // Only move focus after a user-driven toggle, never on first mount.
  const focusOnToggleRef = useRef(false);

  useEffect(() => {
    if (!focusOnToggleRef.current) return;
    focusOnToggleRef.current = false;
    // Swapping the idle button for Confirm/Cancel would otherwise drop focus
    // to <body>, letting the next Tab escape the surrounding sheet.
    (confirming ? confirmRef : idleRef).current?.focus({ preventScroll: true });
  }, [confirming]);

  const cancelConfirm = () => {
    focusOnToggleRef.current = true;
    setConfirming(false);
  };

  useEffect(() => {
    if (disabled) {
      setConfirming(false);
    }
  }, [disabled]);

  const isBusy = busy || submitting;

  const handleIdleClick = () => {
    if (disabled) {
      onDisabledClick?.();
      return;
    }
    focusOnToggleRef.current = true;
    setConfirming(true);
  };

  const handleConfirm = async () => {
    if (isBusy || disabled) return;
    if (variant === "danger") haptic("warning");
    setSubmitting(true);
    try {
      await onConfirm();
      cancelConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  const confirmClasses =
    variant === "danger"
      ? "bg-light-error text-on-obsidian hover:opacity-90"
      : "bg-obsidian text-on-obsidian hover:opacity-90";

  const idleVariantClasses =
    variant === "danger"
      ? "bg-coral-tint text-on-coral-tint hover:bg-coral/15 border border-transparent"
      : "bg-alabaster border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle";

  const useAriaDisabled = disabled && !!onDisabledClick;
  const buttonSizeClasses = compact
    ? "min-h-tap md:min-h-control-sm px-2.5"
    : "min-h-tap-lg md:min-h-control-sm px-3";

  if (confirming) {
    return (
      <motion.div
        key="confirming"
        transition={{ duration: 0.12, ease: EASE_TACTILE }}
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className={`inline-flex items-center ${compact ? "gap-1.5" : "gap-2"} shrink-0 ${className}`}
        onKeyDown={(e) => {
          // Escape backs out of the confirm step only — not the whole sheet.
          if (e.key === "Escape" && !isBusy) {
            e.preventDefault();
            e.stopPropagation();
            cancelConfirm();
          }
        }}
      >
        <motion.button
          ref={confirmRef}
          type="button"
          whileTap={isBusy ? undefined : MICRO_PRESS}
          transition={{ duration: 0.12, ease: EASE_TACTILE }}
          onClick={() => void handleConfirm()}
          disabled={isBusy}
          aria-busy={isBusy ? true : undefined}
          className={`${buttonSizeClasses} rounded-full text-label-sm font-semibold inline-flex items-center justify-center gap-2 touch-manipulation transition-colors duration-150 disabled:opacity-50 cursor-pointer ${confirmClasses}`}
        >
          {isBusy ? (
            <motion.span
              key="busy"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.12, ease: EASE_TACTILE }}
              className="inline-flex items-center gap-2"
            >
              <LoadingDots size="xs" />
              <span>{busyLabel ?? confirmLabel}</span>
            </motion.span>
          ) : (
            confirmLabel
          )}
        </motion.button>
        <motion.button
          type="button"
          whileTap={isBusy ? undefined : MICRO_PRESS}
          transition={{ duration: 0.12, ease: EASE_TACTILE }}
          onClick={cancelConfirm}
          disabled={isBusy}
          className={`${buttonSizeClasses} rounded-full bg-alabaster border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle touch-manipulation transition-colors disabled:opacity-50 cursor-pointer`}
        >
          {cancelLabel}
        </motion.button>
      </motion.div>
    );
  }

  return (
    <motion.button
      key="idle"
      ref={idleRef}
      type="button"
      whileTap={disabled ? undefined : MICRO_PRESS}
      transition={{ duration: 0.12, ease: EASE_TACTILE }}
      onClick={handleIdleClick}
      disabled={disabled && !useAriaDisabled}
      aria-disabled={useAriaDisabled ? true : undefined}
      aria-label={ariaLabel}
      title={disabled ? disabledTitle : undefined}
      className={`${buttonSizeClasses} rounded-full text-label-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 touch-manipulation ${idleVariantClasses} ${
        disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer"
      } ${className}`}
    >
      {idleLabel}
    </motion.button>
  );
}
