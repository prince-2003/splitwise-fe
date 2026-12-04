import type { HTMLAttributes } from "react";
import { motion } from "motion/react";

export type BadgeVariant =
  | "emerald"
  | "coral"
  | "amber"
  | "obsidian"
  | "neutral"
  | "outline";

export type BadgeSize = "sm" | "md";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  emerald: "bg-emerald-tint text-on-emerald-tint",
  coral: "bg-coral-tint text-on-coral-tint",
  amber: "bg-amber-tint text-on-amber-tint",
  obsidian: "bg-obsidian text-on-obsidian",
  neutral: "bg-light-surface-subtle text-light-on-surface-muted",
  outline: "bg-light-surface-card text-light-on-surface border border-warm-stone",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  emerald: "bg-emerald",
  coral: "bg-coral",
  amber: "bg-amber",
  obsidian: "bg-on-obsidian",
  neutral: "bg-light-on-surface-muted",
  outline: "bg-obsidian",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: "px-2.5 py-0.5 text-label-sm",
  md: "px-3 py-1 text-label-sm",
};

export function Badge({
  variant = "neutral",
  size = "sm",
  dot = false,
  className = "",
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap shrink-0 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {dot &&
        (variant === "amber" ? (
          <motion.span
            animate={{ opacity: [1, 0.45, 1], scale: [1, 1.18, 1] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            className={`w-2 h-2 rounded-full shrink-0 ${DOT_CLASSES[variant]}`}
            aria-hidden="true"
          />
        ) : (
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${DOT_CLASSES[variant]}`}
            aria-hidden="true"
          />
        ))}
      {children}
    </span>
  );
}
