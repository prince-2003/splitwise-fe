import { useId, useState } from "react";
import { CATEGORY_META } from "@/domain/categories";
import type { ExpenseCategory, Person } from "@/domain/types";
import { Icon, type IconName } from "@/components/Icon";
import type { LedgerFilters as LedgerFilterState } from "@/features/group/groupLedger/useLedgerFilters";

interface LedgerFiltersProps {
  groupName: string;
  members: Person[];
  currentUserId: string;
  filters: LedgerFilterState;
}

const CHIP =
  "min-h-tap md:min-h-control-sm px-3.5 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian";
const CHIP_ON = "bg-obsidian text-on-obsidian";
const CHIP_OFF =
  "bg-light-surface-subtle text-light-on-surface-muted hover:text-light-on-surface";

/**
 * One row: search + a single "Filter" control. Payer and category chips
 * appear only when Filter is open (or a filter is active).
 */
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
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const activeCount =
    (categoryFilter !== "all" ? 1 : 0) + (payerFilter !== "all" ? 1 : 0);
  const showPanel = open || activeCount > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Icon
            name="search"
            size={17}
            className="text-light-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={`Search expenses in ${groupName}`}
            placeholder="Search expenses"
            className="min-h-tap md:min-h-control w-full rounded-full bg-light-surface-card border border-light-outline-input pl-10 pr-4 text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        <button
          type="button"
          aria-expanded={showPanel}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className={`min-h-tap md:min-h-control px-3.5 rounded-full border text-label-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
            activeCount > 0
              ? "bg-obsidian text-on-obsidian border-transparent"
              : "bg-light-surface-card border-warm-stone text-light-on-surface hover:bg-light-surface-subtle"
          }`}
        >
          <Icon name="tune" size={16} />
          <span>Filter</span>
          {activeCount > 0 && (
            <span className="text-label-sm">{activeCount}</span>
          )}
        </button>
      </div>

      {showPanel && (
        <div id={panelId} className="space-y-1.5">
          <div
            role="group"
            aria-label="Filter by payer"
            className="min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain py-0.5"
          >
            <button
              type="button"
              aria-pressed={payerFilter === "all"}
              onClick={() => setPayerFilter("all")}
              className={`${CHIP} ${payerFilter === "all" ? CHIP_ON : CHIP_OFF}`}
            >
              Anyone paid
            </button>
            {members.map((member) => {
              const active = payerFilter === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPayerFilter(active ? "all" : member.id)}
                  className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
                >
                  {member.id === currentUserId
                    ? "You paid"
                    : `${member.name.split(" ")[0]} paid`}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Filter by category"
            className="min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain py-0.5"
          >
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              aria-pressed={categoryFilter === "all"}
              className={`${CHIP} ${categoryFilter === "all" ? CHIP_ON : CHIP_OFF}`}
            >
              All categories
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
                  onClick={() => setCategoryFilter(active ? "all" : key)}
                  aria-pressed={active}
                  className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
                >
                  <Icon name={meta.iconName} size={14} />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
