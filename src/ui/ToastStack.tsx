import { useAppStore } from "@/core/store";
import { Icon } from "@/ui/Icon";

/**
 * Floating obsidian notification stack anchored above the mobile bottom dock
 * and at the bottom-right corner on desktop viewports.
 */
export function ToastStack() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-24 right-4 left-4 sm:left-auto md:bottom-6 md:right-6 z-[60] flex flex-col items-end gap-2 pointer-events-none max-w-sm ml-auto">
      {toasts.map((t) => {
        const dotClass =
          t.type === "error"
            ? "bg-coral"
            : t.type === "info"
            ? "bg-light-outline-strong"
            : "bg-emerald";

        return (
          <div
            key={t.id}
            role="status"
            aria-live="polite"
            className="pointer-events-auto w-full sm:w-auto max-w-sm bg-obsidian text-on-obsidian rounded-2xl md:rounded-full px-4 py-2.5 border border-light-secondary shadow-xl flex items-center justify-between gap-3"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
                aria-hidden="true"
              />
              <span className="text-[12px] font-semibold leading-snug text-on-obsidian">
                {t.message}
              </span>
            </span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-full text-warm-stone hover:text-on-obsidian -mr-1 shrink-0 cursor-pointer transition-colors"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
