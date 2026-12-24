import type { Person } from "@/domain/types";

/**
 * Generates a UPI payment deep link when a UPI VPA is provided.
 */
export function buildUpiLink(
  receiver: Person | undefined,
  amount: number,
  note: string,
  upiVpa?: string
): string | null {
  if (!upiVpa || !receiver) return null;
  const params = new URLSearchParams({
    pa: upiVpa,
    pn: receiver.name,
    am: amount.toFixed(2),
    cu: "INR",
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}
