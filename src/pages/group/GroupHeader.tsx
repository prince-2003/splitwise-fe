import { useState, type ReactNode } from "react";
import { AnimatedAmount } from "@/components/AnimatedAmount";
import { formatINR } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import type { Group } from "@/domain/types";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { ExportMenu } from "@/pages/group/ExportMenu";
import { GroupOptionsSheet } from "@/pages/group/GroupOptionsSheet";
import { getGroupIconName } from "@/features/groups/getGroupIconName";
import type { LedgerExporter } from "@/pages/group/useLedgerExport";

interface GroupHeaderProps {
  activeGroup: Group;
  totalSpend: number;
  /** What the signed-in member is owed (positive) or owes (negative). */
  myBalance?: number;
  spendShare?: ReactNode;
  hasWriteAccess: boolean;
  isDirectGroup: boolean;
  exporter: LedgerExporter;
  onShareGroup: (groupId: string) => void;
  onGroupSettings?: (groupId: string) => void;
}

/**
 * Title block with two quiet actions: Share & members, and a "…" menu that
 * holds the rarer options (group settings, export) for people who can write.
 */
export function GroupHeader({
  activeGroup,
  totalSpend,
  myBalance,
  spendShare,
  hasWriteAccess,
  isDirectGroup,
  exporter,
  onShareGroup,
  onGroupSettings,
}: GroupHeaderProps) {
  const { currentUser, setActiveNav } = useAppStore();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const canOpenSettings = !isDirectGroup && hasWriteAccess && Boolean(onGroupSettings);
  const memberCount = activeGroup.memberIds.length;

  return (
    <header className="space-y-1">
      {currentUser && (
        <button
          type="button"
          onClick={() => setActiveNav("dashboard", null)}
          className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer min-h-tap md:min-h-[32px] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <Icon name="arrow_back" size={16} />
          <span>All groups</span>
        </button>
      )}

      <div className="flex items-center gap-3 min-w-0">
        <div className="w-11 h-11 rounded-xl bg-obsidian text-on-obsidian flex items-center justify-center shrink-0">
          <Icon name={getGroupIconName(activeGroup.category)} size={20} />
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-headline-lg font-bold text-light-on-surface truncate">
            {activeGroup.name}
          </h1>
          <p className="text-body-sm text-light-on-surface-muted truncate">
            {memberCount} {memberCount === 1 ? "member" : "members"} ·{" "}
            <span>
              <AnimatedAmount amount={totalSpend} />
            </span>{" "}
            spent
          </p>
          {myBalance !== undefined && (
            <p
              className={`md:hidden text-label-lg font-semibold ${
                Math.abs(myBalance) < 0.01
                  ? "text-light-on-surface-muted"
                  : myBalance > 0
                    ? "text-light-success"
                    : "text-light-error"
              }`}
            >
              {Math.abs(myBalance) < 0.01
                ? "You're settled up"
                : `${myBalance > 0 ? "Owed to you" : "You owe"} ${formatINR(Math.abs(myBalance))}`}
            </p>
          )}
          {spendShare}
        </div>

        <div className="no-print flex items-center gap-1.5 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            aria-label="Share & members"
            onClick={() => onShareGroup(activeGroup.id)}
            className="!min-w-tap !px-0 md:!px-3.5 gap-1.5"
          >
            <Icon name="person_add" size={17} />
            <span className="hidden md:inline">Share</span>
          </Button>
          {hasWriteAccess && (
            <Button
              variant="secondary"
              size="sm"
              aria-label="More group options"
              aria-haspopup="dialog"
              onClick={() => setOptionsOpen(true)}
              className="!min-w-tap !px-0"
            >
              <Icon name="more_horiz" size={18} />
            </Button>
          )}
        </div>
      </div>

      <GroupOptionsSheet
        isOpen={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        onExport={() => setExportOpen(true)}
        onGroupSettings={
          canOpenSettings ? () => onGroupSettings?.(activeGroup.id) : undefined
        }
      />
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
