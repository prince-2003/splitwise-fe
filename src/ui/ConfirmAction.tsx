import { useEffect, useState, type ReactNode } from "react";

export interface ConfirmActionProps {
  idleLabel: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  disabled?: boolean;
  disabledTitle?: string;
  onDisabledClick?: () => void;
  onConfirm: () => void | Promise<void>;
  variant?: "danger" | "neutral";
  busy?: boolean;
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
  disabled = false,
  disabledTitle,
  onDisabledClick,
  onConfirm,
  variant = "danger",
  busy = false,
  ariaLabel,
  className = "",
}: ConfirmActionProps) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
    setConfirming(true);
  };

  const handleConfirm = async () => {
    if (isBusy || disabled) return;
    setSubmitting(true);
    try {
      await onConfirm();
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (confirming) {
    const confirmClasses =
      variant === "danger"
        ? "bg-coral text-on-obsidian hover:bg-light-error"
        : "bg-obsidian text-on-obsidian hover:opacity-90";

    return (
      <div className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}>
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={isBusy}
          className={`min-h-[48px] md:min-h-[36px] px-3 rounded-full text-[12px] font-semibold transition-transform duration-100 active:scale-[0.98] disabled:opacity-50 cursor-pointer ${confirmClasses}`}
        >
          {isBusy ? "..." : confirmLabel}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={isBusy}
          className="min-h-[48px] md:min-h-[36px] px-3 rounded-full bg-alabaster border border-warm-stone text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-subtle transition-colors disabled:opacity-50 cursor-pointer"
        >
          {cancelLabel}
        </button>
      </div>
    );
  }

  const idleVariantClasses =
    variant === "danger"
      ? "bg-coral-tint text-on-coral-tint hover:bg-coral/15 border border-transparent"
      : "bg-alabaster border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle";

  const useAriaDisabled = disabled && !!onDisabledClick;

  return (
    <button
      type="button"
      onClick={handleIdleClick}
      disabled={disabled && !useAriaDisabled}
      aria-disabled={useAriaDisabled ? true : undefined}
      aria-label={ariaLabel}
      title={disabled ? disabledTitle : undefined}
      className={`min-h-[48px] md:min-h-[36px] px-3 rounded-full text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-transform duration-100 active:scale-[0.98] shrink-0 ${idleVariantClasses} ${
        disabled
          ? "opacity-45 cursor-not-allowed active:scale-100"
          : "cursor-pointer"
      } ${className}`}
    >
      {idleLabel}
    </button>
  );
}
