import { motion } from "motion/react";
import { settlementStatusOf } from "@/domain/ledger/balances";
import { useAppStore } from "@/store";
import type { Group, Person, Settlement } from "@/domain/types";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { StatusTag } from "@/components/StatusTag";
import { Icon } from "@/components/Icon";
import { rowMotionProps } from "@/components/motion";
import {
  PendingSettlementActions,
  SettlementStatusBadge,
} from "@/features/settlements/PendingSettlements";

interface SettlementItemProps {
  settlement: Settlement;
  people: Person[];
  group: Group | undefined;
  currentUserId: string;
  index: number;
  listReady: boolean;
  animateLayout: boolean;
  voiding: boolean;
  canVoid: boolean;
  onVoid: (groupId: string, settlementId: string) => void;
}

export function SettlementItem({
  settlement: s,
  people,
  group: grp,
  currentUserId,
  index: idx,
  listReady,
  animateLayout,
  voiding,
  canVoid: allowVoid,
  onVoid: handleVoidSettlement,
}: SettlementItemProps) {
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const personById = (id: string) => people.find((p) => p.id === id);
  const fromName =
    s.from === currentUserId
      ? "You"
      : personById(s.from)?.name.split(" ")[0] ?? "?";
  const toName =
    s.to === currentUserId
      ? "You"
      : personById(s.to)?.name.split(" ")[0] ?? "?";
  const isPendingSync = s.id.startsWith("offline_");
  const stlStatus = settlementStatusOf(s);
  const isApplied = stlStatus === "confirmed";
  const isClosed =
    stlStatus === "rejected" ||
    stlStatus === "cancelled" ||
    stlStatus === "voided";
  const counterpartyId =
    s.to === currentUserId ? s.from : s.to;
  const counterpartyName =
    personById(counterpartyId)?.name.split(" ")[0] ?? undefined;

  return (
    <motion.div
      {...rowMotionProps(idx, listReady, animateLayout)}
      className="px-3.5 py-3 sm:px-4 space-y-2 hover:bg-alabaster/60 transition-colors"
    >
      <button
        type="button"
        onClick={() => setActiveNav("group", s.groupId)}
        className="w-full min-h-tap flex items-center gap-3 min-w-0 rounded-lg text-left cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <div
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 ${
            isClosed ? "bg-light-surface-subtle" : "bg-emerald-tint"
          }`}
        >
          <Icon
            name={isClosed ? "close" : "payments"}
            size={18}
            className={
              isClosed
                ? "text-light-on-surface-muted"
                : "text-on-emerald-tint"
            }
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-title-md text-light-on-surface truncate">
            <span className="font-semibold">{fromName}</span>{" "}
            {isApplied ? "settled with" : "paid"}{" "}
            <span className="font-semibold">
              {toName === "You" ? "you" : toName}
            </span>
          </p>
          <p className="text-body-sm text-light-on-surface-muted truncate">
            {[grp?.name, s.note].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-0.5">
          <CurrencyText
            amount={s.amount}
            className={`text-mono-md font-semibold ${
              isApplied
                ? "text-light-success"
                : isClosed
                  ? "text-light-on-surface-muted line-through"
                  : "text-light-on-surface"
            }`}
          />
          {!isPendingSync && (
            <SettlementStatusBadge settlement={s} />
          )}
          {isPendingSync && (
            <StatusTag tone="amber">Syncing</StatusTag>
          )}
        </div>
      </button>

      <div className="flex items-center justify-end gap-1.5 empty:hidden">
        <PendingSettlementActions
          settlement={s}
          counterpartyName={counterpartyName}
          archived={!!grp?.archivedAt}
        />

        {allowVoid && (
          <ConfirmAction
            idleLabel={
              <>
                <Icon name="delete" size={13} />
                <span>Undo payment</span>
              </>
            }
            confirmLabel="Confirm undo"
            cancelLabel="Cancel"
            variant="danger"
            compact
            busy={voiding}
            busyLabel="Undoing..."
            ariaLabel={`Undo payment from ${fromName} to ${toName}`}
            onConfirm={() =>
              handleVoidSettlement(s.groupId, s.id)
            }
          />
        )}
      </div>
    </motion.div>
  );
}
