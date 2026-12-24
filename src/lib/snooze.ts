const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** "Not now" on a reminder about ways back in: away for a week, on this browser. */
export function isSnoozed(key: string): boolean {
  try {
    const at = Number(localStorage.getItem(key));
    return at > 1 && Date.now() - at < WEEK_MS;
  } catch {
    return false;
  }
}

export function snooze(key: string): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // No storage: it comes back on the next visit.
  }
}
