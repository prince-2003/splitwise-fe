import type { HTMLAttributes } from "react";

export type CardVariant =
  | "elevated"
  | "subtle"
  | "obsidian"
  | "amber"
  | "coral";

export type CardPadding = "none" | "sm" | "md" | "lg";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  elevated:
    "bg-light-surface-card border border-warm-stone text-light-on-surface rounded-xl",
  subtle:
    "bg-light-surface-subtle border border-warm-stone text-light-on-surface rounded-xl",
  obsidian:
    "bg-obsidian text-on-obsidian border border-on-obsidian/12 rounded-xl",
  amber:
    "bg-amber-tint border border-amber text-on-amber-tint rounded-xl",
  coral:
    "bg-coral-tint border border-coral/30 text-on-coral-tint rounded-xl",
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
  lg: "p-5",
};

export function Card({
  variant = "elevated",
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
