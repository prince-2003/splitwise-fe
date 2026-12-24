import type { HTMLAttributes } from "react";
import { formatINR } from "@/domain/ledger/format";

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
      className={`${semanticClass} ${className}`.trim()}
      {...rest}
    >
      {formatINR(amount, showSign)}
    </span>
  );
}
