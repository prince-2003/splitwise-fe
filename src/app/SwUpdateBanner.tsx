import { deferSwUpdateForSession, applyPendingSwUpdate } from "@/core/swUpdate";
import { useAppStore } from "@/core/store";

interface SwUpdateBannerProps {
  swUpdateReady: boolean;
  swBannerSnoozed: boolean;
  anyOverlayOpen: boolean;
}

/** "Update ready" toast, hidden while a sheet is open. */
export function SwUpdateBanner({
  swUpdateReady,
  swBannerSnoozed,
  anyOverlayOpen,
}: SwUpdateBannerProps) {
  const { pushToast } = useAppStore();

  return (
    // Hidden while a sheet is open so it never covers the sheet's actions
    // (and sits outside its focus trap); it reappears once the sheet closes.
    swUpdateReady && !swBannerSnoozed && !anyOverlayOpen ? (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-24 left-4 right-4 md:bottom-6 md:left-6 md:right-auto z-[55] pointer-events-none flex justify-center md:justify-start"
      >
        <div className="pointer-events-auto inline-flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 bg-obsidian text-on-obsidian border border-obsidian-inset rounded-2xl sm:rounded-full px-4 py-2 shadow-(--shadow-overlay) max-w-full">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full bg-emerald shrink-0"
              aria-hidden="true"
            />
            <span className="text-label-sm font-semibold">
              Update ready
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => void applyPendingSwUpdate()}
              className="min-h-[44px] md:min-h-[32px] px-3 rounded-full bg-alabaster text-obsidian text-label-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              Update now
            </button>
            <button
              type="button"
              onClick={() => {
                deferSwUpdateForSession();
                pushToast(
                  "The update will install next time you leave Splitr",
                  "info"
                );
              }}
              className="min-h-[44px] md:min-h-[32px] px-2.5 rounded-full text-warm-stone hover:text-on-obsidian text-label-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    ) : null
  );
}
