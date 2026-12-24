

export const directGroupInFlight = new Map<string, Promise<string>>();

/** Error `code` thrown by joinGroupViaInvite when another account must sign in first. */
export const JOIN_NEEDS_SIGN_IN = "JOIN_NEEDS_SIGN_IN";

export const PENDING_JOIN_KEY = "splitr:pending-join:v1";

// Only the group id is kept (the invite secret is already a guest secret in
// sessionStorage), so the join can resume after signing in; cleared after use.
export function readPendingJoin(): string | null {
  try {
    return sessionStorage.getItem(PENDING_JOIN_KEY);
  } catch {
    return null;
  }
}

export function writePendingJoin(groupId: string | null): void {
  try {
    if (groupId) sessionStorage.setItem(PENDING_JOIN_KEY, groupId);
    else sessionStorage.removeItem(PENDING_JOIN_KEY);
  } catch {
    // Ignore storage errors
  }
}
