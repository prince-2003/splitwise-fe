import { CATEGORY_META } from "@/core/categories";
import type { ExpenseCategory, Person } from "@/core/types";
import { Icon, type IconName } from "@/ui/Icon";
import { SelectDropdown } from "@/ui/SelectDropdown";
import type { LedgerFilters as LedgerFilterState } from "./useLedgerFilters";

interface LedgerFiltersProps {
  groupName: string;
  members: Person[];
  currentUserId: string;
  filters: LedgerFilterState;
}

/** Search box, payer dropdown and category filter pills. */
export function LedgerFilters({
  groupName,
  members,
  currentUserId,
  filters,
}: LedgerFiltersProps) {
  const {
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    payerFilter,
    setPayerFilter,
  } = filters;

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Icon
            name="search"
            size={17}
            className="text-light-on-surface-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={`Search expenses in ${groupName}`}
            placeholder={`Search expenses in ${groupName}...`}
            className="min-h-[48px] md:min-h-[40px] w-full rounded-full bg-light-surface-card border border-light-outline-input pl-10 pr-4 text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        <SelectDropdown
          ariaLabel="Filter by payer"
          variant="pill"
          value={payerFilter}
          onChange={setPayerFilter}
          className="w-full sm:w-auto shrink-0"
          options={[
            { value: "all", label: "All payers" },
            ...members.map((member) => ({
              value: member.id,
              label:
                member.id === currentUserId ? "Paid by You" : member.name,
            })),
          ]}
        />
      </div>

      {/* Category Filter Pills */}
      <div
        role="group"
        aria-label="Filter by category"
        className="min-w-0 w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain py-0.5"
      >
        <button
          type="button"
          onClick={() => setCategoryFilter("all")}
          aria-pressed={categoryFilter === "all"}
          className={`min-h-[48px] md:min-h-[40px] px-3.5 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
            categoryFilter === "all"
              ? "bg-obsidian text-on-obsidian border border-transparent"
              : "bg-light-surface-card border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
          }`}
        >
          All
        </button>

        {(
          Object.entries(CATEGORY_META) as [
            ExpenseCategory,
            { label: string; iconName: IconName },
          ][]
        ).map(([key, meta]) => {
          const active = categoryFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              aria-pressed={active}
              className={`min-h-[48px] md:min-h-[40px] px-3.5 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                active
                  ? "bg-obsidian text-on-obsidian border border-transparent"
                  : "bg-light-surface-card border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              <Icon name={meta.iconName} size={14} />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
