import { useState } from "react";
import { motion } from "motion/react";
import { AnimatedAmount } from "@/ui/AnimatedAmount";
import { useAppStore } from "@/core/store";
import type { Group } from "@/core/types";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { SNAPPY_SPRING } from "@/ui/motion";
import { ExportMenu } from "./ExportMenu";
import { GroupOptionsSheet } from "./GroupOptionsSheet";
import { getGroupIconName } from "./getGroupIconName";
import type { LedgerExporter } from "./useLedgerExport";

interface GroupHeaderProps {
  activeGroup: Group;
  totalSpend: number;
  hasWriteAccess: boolean;
  isDirectGroup: boolean;
  exporter: LedgerExporter;
  onShareGroup: (groupId: string) => void;
  onGroupSettings?: (groupId: string) => void;
}

export function GroupHeader({
  activeGroup,
  totalSpend,
  hasWriteAccess,
  isDirectGroup,
  exporter,
  onShareGroup,
  onGroupSettings,
}: GroupHeaderProps) {
  const { currentUser, simplifyDebts, setActiveNav, toggleSimplifyDebts } =
    useAppStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const canOpenSettings = !isDirectGroup && hasWriteAccess && Boolean(onGroupSettings);
  const hasOverflow = canOpenSettings || hasWriteAccess;

  return (
    <header className="space-y-4">
      <div className="space-y-2">
        {currentUser && (
          <button
            type="button"
            onClick={() => setActiveNav("dashboard", null)}
            className="inline-flex items-center gap-1.5 rounded-md px-1 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer min-h-[44px] md:min-h-[36px] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <Icon name="arrow_back" size={16} />
            <span>All groups</span>
          </button>
        )}

        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-light-surface-card border border-warm-stone flex items-center justify-center shrink-0">
            <Icon
              name={getGroupIconName(activeGroup.category)}
              size={22}
              className="text-light-on-surface"
            />
          </div>

          <div className="min-w-0">
            <h1 className="text-headline-lg font-bold text-light-on-surface truncate">
              {activeGroup.name}
            </h1>
            <p className="text-body-sm text-light-on-surface-muted mt-0.5">
              {activeGroup.memberIds.length}{" "}
              {activeGroup.memberIds.length === 1 ? "member" : "members"} ·{" "}
              <span className="whitespace-nowrap">
                Total spend{" "}
                <span className="tabular-mono font-semibold text-light-on-surface">
                  <AnimatedAmount amount={totalSpend} />
                </span>
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Action Row */}
      <div className="no-print flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onShareGroup(activeGroup.id)}
          className="px-3 sm:px-3.5 gap-1.5 sm:gap-2"
        >
          <Icon name="group" size={15} />
          <span>Share &amp; Members ({activeGroup.memberIds.length})</span>
        </Button>

        <button
          type="button"
          role="switch"
          aria-checked={simplifyDebts}
          onClick={toggleSimplifyDebts}
          className="min-h-[48px] md:min-h-[40px] px-3 sm:px-3.5 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface inline-flex items-center gap-1.5 sm:gap-2 hover:bg-light-surface-subtle transition-colors cursor-pointer active:scale-[0.98] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <Icon
            name="tune"
            size={15}
            className={
              simplifyDebts ? "text-light-success" : "text-light-on-surface-muted"
            }
          />
          <span>Simplify</span>
          <span
            aria-hidden="true"
            className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center justify-start ${
              simplifyDebts ? "bg-obsidian" : "bg-light-on-surface-muted"
            }`}
          >
            <motion.span
              initial={false}
              animate={{ x: simplifyDebts ? 12 : 0 }}
              transition={SNAPPY_SPRING}
              className="w-3 h-3 rounded-full bg-on-obsidian"
            />
          </span>
        </button>

        {canOpenSettings && (
          <span className="hidden md:contents">
            <Button
              variant="secondary"
              size="sm"
              aria-label="Group settings"
              onClick={() => onGroupSettings?.(activeGroup.id)}
              className="px-3"
            >
              <Icon name="settings" size={15} />
              <span>Settings</span>
            </Button>
          </span>
        )}

        {hasWriteAccess && (
          <span className="hidden md:contents">
            <Button
              variant="secondary"
              size="sm"
              aria-label="Export statement"
              aria-haspopup="dialog"
              onClick={() => setExportOpen(true)}
              className="px-3 gap-1.5"
            >
              <Icon name="download" size={15} />
              <span>Export</span>
            </Button>
          </span>
        )}

        {hasOverflow && (
          <span className="md:hidden">
            <Button
              variant="secondary"
              size="sm"
              aria-label="More group options"
              aria-haspopup="dialog"
              onClick={() => setOptionsOpen(true)}
              className="px-3"
            >
              <Icon name="more_horiz" size={18} />
            </Button>
          </span>
        )}
      </div>
      {hasOverflow && (
        <GroupOptionsSheet
          isOpen={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          exporter={exporter}
          canExport={hasWriteAccess}
          onGroupSettings={
            canOpenSettings ? () => onGroupSettings?.(activeGroup.id) : undefined
          }
        />
      )}
      {hasWriteAccess && (
        <ExportMenu
          isOpen={exportOpen}
          onClose={() => setExportOpen(false)}
          exporter={exporter}
        />
      )}
    </header>
  );
}
