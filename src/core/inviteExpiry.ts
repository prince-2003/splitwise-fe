/** Shown wherever a join/claim/preview fails because the invite link has expired. */
export const EXPIRED_INVITE_MESSAGE =
  "This invite link has expired. Ask a member for a new one.";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Link expires in 14 days" / "Link expires today" / "Link has expired"; null when unknown. */
export function formatLinkExpiry(
  expiresAt: string | null | undefined,
  now: number = Date.now()
): string | null {
  if (!expiresAt) return null;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return null;
  const remaining = ts - now;
  if (remaining <= 0) return "Link has expired";
  const days = Math.ceil(remaining / DAY_MS);
  if (remaining < DAY_MS) return "Link expires today";
  return `Link expires in ${days} ${days === 1 ? "day" : "days"}`;
}
