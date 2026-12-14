import type { HTMLAttributes } from "react";

export type StatusTone = "amber" | "coral" | "emerald" | "neutral";

const TONE_TEXT: Record<StatusTone, string> = {
  amber: "text-on-amber-tint",
  coral: "text-light-error",
  emerald: "text-light-success",
  neutral: "text-light-on-surface-muted",
};

const TONE_DOT: Record<StatusTone, string> = {
  amber: "bg-amber",
  coral: "bg-coral",
  emerald: "bg-emerald",
  neutral: "bg-light-outline-strong",
};

export interface StatusTagProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
}

/**
 * Quiet status marker: a coloured dot plus a short word ("Pending").
 * Used instead of filled pills so lists stay calm.
 */
export function StatusTag({
  tone = "neutral",
  className = "",
  children,
  ...rest
}: StatusTagProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-label-sm font-semibold whitespace-nowrap shrink-0 ${TONE_TEXT[tone]} ${className}`.trim()}
      {...rest}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${TONE_DOT[tone]}`}
        aria-hidden="true"
      />
      <span>{children}</span>
    </span>
  );
}
