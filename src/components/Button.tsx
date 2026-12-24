import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import { haptic } from "@/components/haptics";
import { MICRO_PRESS, STATUS_SWAP_TRANSITION } from "@/components/motion";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "emerald";

export type ButtonSize = "md" | "sm" | "icon";

export interface KineticDotsProps {
  className?: string;
  dotClassName?: string;
  size?: "xs" | "sm" | "md";
}

const DOT_SIZE_CLASSES: Record<NonNullable<KineticDotsProps["size"]>, string> = {
  xs: "w-1 h-1",
  sm: "w-1.5 h-1.5",
  md: "w-2 h-2",
};

const DOT_DELAYS_MS = [0, 120, 240] as const;

/**
 * Tactile 3-dot kinetic wave indicator driven by GPU-only transform + opacity keyframes.
 * Inherits currentColor so it pairs cleanly with any button, badge, or inspector surface.
 */
export function KineticDots({
  className = "",
  dotClassName = "",
  size = "sm",
}: KineticDotsProps) {
  return (
    <motion.span
      aria-hidden="true"
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={STATUS_SWAP_TRANSITION}
      className={`inline-flex items-center gap-[3px] shrink-0 ${className}`.trim()}
    >
      {DOT_DELAYS_MS.map((delayMs) => (
        <span
          key={delayMs}
          style={{ animationDelay: `${delayMs}ms` }}
          className={`rounded-full bg-current splitr-dot-wave ${DOT_SIZE_CLASSES[size]} ${dotClassName}`.trim()}
        />
      ))}
    </motion.span>
  );
}

export const LoadingDots = KineticDots;

export interface ButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "onAnimationStart" | "onDrag" | "onDragEnd" | "onDragStart"
  > {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingText?: string;
  whileTap?: HTMLMotionProps<"button">["whileTap"];
  children?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-obsidian text-on-obsidian hover:bg-obsidian/90",
  secondary:
    "bg-light-surface-card text-light-on-surface border border-warm-stone hover:bg-light-surface-subtle",
  ghost: "bg-transparent text-light-on-surface hover:bg-light-surface-subtle",
  // Darker success/error fills: white text on emerald/coral fails WCAG AA
  danger: "bg-light-error text-on-obsidian hover:opacity-90",
  emerald: "bg-light-success text-on-obsidian hover:opacity-90",
};

/** Only the high-emphasis variants buzz; haptics on every button get annoying. */
const HAPTIC_VARIANTS: ReadonlySet<ButtonVariant> = new Set(["primary", "danger"]);

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-tap-lg px-5 text-label-lg",
  sm: "min-h-tap-lg md:min-h-control px-3.5 text-label-sm",
  icon: "min-h-tap-lg min-w-tap-lg p-0",
};

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className = "",
  disabled = false,
  loading = false,
  loadingText,
  whileTap = MICRO_PRESS,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const ariaBusy = loading ? true : rest["aria-busy"];

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={ariaBusy}
      whileTap={isDisabled ? undefined : whileTap}
      onClick={(e) => {
        if (!isDisabled && HAPTIC_VARIANTS.has(variant)) haptic("tap");
        onClick?.(e);
      }}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold cursor-pointer select-none touch-manipulation transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        // Both share one cell: the hidden label holds the width while loading.
        <span className="grid place-items-center">
          {size === "icon" ? null : (
            <span aria-hidden="true" className="invisible col-start-1 row-start-1 inline-flex items-center gap-2">
              {children}
            </span>
          )}
          <motion.span
            key="loading"
            initial={{ opacity: 0, y: 1 }}
            animate={{ opacity: 1, y: 0 }}
            transition={STATUS_SWAP_TRANSITION}
            className="col-start-1 row-start-1 inline-flex items-center justify-center gap-2"
          >
            <KineticDots size={size === "sm" ? "xs" : "sm"} />
            {size === "icon" && !loadingText ? null : (
              <span>{loadingText ?? children}</span>
            )}
          </motion.span>
        </span>
      ) : (
        children
      )}
    </motion.button>
  );
}
