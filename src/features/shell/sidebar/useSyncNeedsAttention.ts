import { useAppStore } from "@/core/store";

/** True when the sync status is worth showing (offline, syncing or queued). */
export function useSyncNeedsAttention(): boolean {
  const { pendingQueue, isSyncingQueue, isOnline } = useAppStore();
  return !isOnline || isSyncingQueue || pendingQueue.length > 0;
}
