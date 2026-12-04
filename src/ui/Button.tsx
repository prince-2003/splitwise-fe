import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "emerald";

export type ButtonSize = "md" | "sm" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-obsidian text-on-obsidian hover:bg-obsidian/90",
  secondary:
    "bg-light-surface-card text-light-on-surface border border-warm-stone hover:bg-light-surface-subtle",
  ghost: "bg-transparent text-light-on-surface hover:bg-light-surface-subtle",
  danger: "bg-coral text-white hover:bg-light-error",
  emerald: "bg-emerald text-white hover:bg-light-success",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[48px] px-5 text-label-lg",
  sm: "min-h-[48px] md:min-h-[40px] px-3.5 text-label-sm",
  icon: "min-h-[48px] min-w-[48px] p-0",
};

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold cursor-pointer select-none touch-manipulation active:scale-[0.975] transition-transform duration-100 disabled:opacity-50 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
