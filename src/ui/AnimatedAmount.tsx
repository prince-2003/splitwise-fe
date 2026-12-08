import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { formatINR } from "@/core/ledger";

export interface AnimatedAmountProps {
  amount: number;
  showSign?: boolean;
  className?: string;
  /** Tween length in seconds. */
  duration?: number;
}

/**
 * Currency figure that counts to its new value when `amount` changes. It
 * never animates on first mount or under reduced motion. The animating text
 * is aria-hidden; assistive tech reads the final formatted value.
 */
export function AnimatedAmount({
  amount,
  showSign = false,
  className = "",
  duration = 0.4,
}: AnimatedAmountProps) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(amount);
  const shownRef = useRef(amount);

  useEffect(() => {
    if (reduce || shownRef.current === amount) {
      shownRef.current = amount;
      setDisplay(amount);
      return;
    }
    const controls = animate(shownRef.current, amount, {
      duration,
      ease: [0.2, 0, 0, 1],
      onUpdate: (v) => {
        shownRef.current = v;
        setDisplay(v);
      },
      onComplete: () => {
        shownRef.current = amount;
        setDisplay(amount);
      },
    });
    return () => controls.stop();
  }, [amount, reduce, duration]);

  const final = formatINR(amount, showSign);
  // Round intermediate values to paise so the digits stay stable while counting.
  const shown = display === amount ? amount : Math.round(display * 100) / 100;

  return (
    <span className={`tabular-mono ${className}`.trim()}>
      <span aria-hidden="true">{formatINR(shown, showSign)}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
