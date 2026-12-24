import type { Group } from "@/domain/types";

/**
 * True when the group is a 1:1 (direct) ledger. The server's `isDirect` flag is authoritative;
 * legacy payloads without it fall back to the 2-member "default" category heuristic. A ledger
 * that had someone added is converted server-side and reports `isDirect: false`.
 */
export function isDirectLedger(
  group: Pick<Group, "isDirect" | "category" | "memberIds"> | null | undefined
): boolean {
  if (!group) return false;
  if (typeof group.isDirect === "boolean") return group.isDirect;
  return group.category === "default" && group.memberIds.length === 2;
}

export function directLedgerConversionMessage(friendName?: string | null): string {
  const name = (friendName || "").trim() || "your friend";
  return `Adding someone turns your 1:1 with ${name} into a group. History and balances are kept.`;
}
