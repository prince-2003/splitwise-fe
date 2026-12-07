import type { HTMLAttributes } from "react";
import { formatINR } from "@/core/ledger";

export interface CurrencyTextProps extends HTMLAttributes<HTMLSpanElement> {
  amount: number;
  showSign?: boolean;
  semantic?: boolean;
}

export function CurrencyText({
  amount,
  showSign = false,
  semantic = false,
  className = "",
  ...rest
}: CurrencyTextProps) {
  const semanticClass = semantic
    ? amount > 0.005
      ? "text-light-success"
      : amount < -0.005
        ? "text-light-error"
        : "text-light-on-surface-muted"
    : "";

  return (
    <span
      className={`tabular-mono ${semanticClass} ${className}`.trim()}
      {...rest}
    >
      {formatINR(amount, showSign)}
    </span>
  );
}
