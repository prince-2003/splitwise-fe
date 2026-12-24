import type { LedgerMobileTab } from "@/features/group/groupLedger/useLedgerNavState";

interface MobileTabsProps {
  mobileTab: LedgerMobileTab;
  onChange: (tab: LedgerMobileTab) => void;
}

export function MobileTabs({ mobileTab, onChange }: MobileTabsProps) {
  return (
    <div
      role="group"
      aria-label="Group view sections"
      className="md:hidden grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-subtle"
    >
      {(
        [
          { id: "expenses", label: "Expenses" },
          { id: "balances", label: "Balances & settle" },
        ] as const
      ).map((tab) => {
        const active = mobileTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={`min-h-tap rounded-full text-label-sm font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
              active
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-light-on-surface"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
