/**
 * Lets an open form veto "close everything" requests that don't come from the
 * form itself (hardware/browser Back, global Escape), so half-filled input
 * isn't discarded without asking.
 *
 * A registered guard returns `true` when it blocked the close (e.g. it showed
 * a "Discard changes?" prompt instead).
 */
type CloseGuard = () => boolean;

let activeGuard: CloseGuard | null = null;

export function setCloseGuard(guard: CloseGuard | null): () => void {
  activeGuard = guard;
  return () => {
    if (activeGuard === guard) activeGuard = null;
  };
}

/** Returns true if an open form blocked the close request. */
export function runCloseGuard(): boolean {
  try {
    return activeGuard ? activeGuard() : false;
  } catch {
    return false;
  }
}
