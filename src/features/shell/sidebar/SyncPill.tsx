import { useAppStore } from "@/core/store";

/**
 * Offline / syncing / pending status pill. Renders nothing while in sync:
 * status is shown only when it needs the user's attention.
 */
export function SyncPill() {
  const { pendingQueue, isSyncingQueue, isOnline, flushQueue } = useAppStore();

  if (!isOnline) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-tint text-on-amber-tint text-caption leading-4 font-semibold shrink-0 whitespace-nowrap">
        <span
          className="w-1.5 h-1.5 rounded-full bg-amber shrink-0"
          aria-hidden="true"
        />
        <span>Offline</span>
      </span>
    );
  }

  if (isSyncingQueue) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-tint text-on-amber-tint text-caption leading-4 font-semibold shrink-0 whitespace-nowrap">
        <span
          className="w-1.5 h-1.5 rounded-full bg-amber motion-safe:animate-pulse shrink-0"
          aria-hidden="true"
        />
        <span>Syncing...</span>
      </span>
    );
  }

  if (pendingQueue.length > 0) {
    return (
      <button
        type="button"
        onClick={() => void flushQueue()}
        aria-label="Sync pending changes"
        title="Sync pending changes"
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-tint text-on-amber-tint text-caption leading-4 font-semibold shrink-0 whitespace-nowrap cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <span
          className="w-1.5 h-1.5 rounded-full bg-amber shrink-0"
          aria-hidden="true"
        />
        <span>{pendingQueue.length} pending</span>
      </button>
    );
  }

  return null;
}
