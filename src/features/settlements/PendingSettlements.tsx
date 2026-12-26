import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { settlementStatusOf } from "@/domain/ledger/balances";
import { isTokenForUser, useAppStore } from "@/store";
import type { Group, Person, Settlement } from "@/domain/types";
import { Button } from "@/components/Button";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { Icon } from "@/components/Icon";
import { StatusTag } from "@/components/StatusTag";

/** True for a moment when a payment on screen goes from pending to confirmed. */
function useJustConfirmed(status: string): boolean {
  const previous = useRef(status);
  const [just, setJust] = useState(false);
  useEffect(() => {
    if (previous.current === "pending" && status === "confirmed") setJust(true);
    previous.current = status;
  }, [status]);
  useEffect(() => {
    if (!just) return;
    const id = window.setTimeout(() => setJust(false), 2500);
    return () => window.clearTimeout(id);
  }, [just]);
  return just;
}

/** Status marker for a settlement; a confirmed one shows only as it gets confirmed. */
export function SettlementStatusBadge({ settlement }: { settlement: Settlement }) {
  const status = settlementStatusOf(settlement);
  const justConfirmed = useJustConfirmed(status);
  if (justConfirmed) {
    return (
      <StatusTag tone="emerald">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden="true">
          <motion.path
            d="M5 13l4 4L19 7"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.32 }}
          />
        </svg>
        Confirmed
        </span>
      </StatusTag>
    );
  }
  if (status === "pending") return <StatusTag tone="amber">Pending</StatusTag>;
  if (status === "rejected") return <StatusTag tone="coral">Rejected</StatusTag>;
  if (status === "cancelled") return <StatusTag>Cancelled</StatusTag>;
  if (status === "voided") return <StatusTag>Undone</StatusTag>;
  return null;
}

export interface PendingSettlementActionsProps {
  settlement: Settlement;
  /** Display name of the other party, for accessible labels. */
  counterpartyName?: string;
  archived?: boolean;
}

/**
 * Confirm / Reject for the receiver, Cancel for the payer. Renders nothing when the
 * settlement isn't pending, hasn't synced yet, or the viewer can't write to the group.
 */
export function PendingSettlementActions({
  settlement,
  counterpartyName,
  archived = false,
}: PendingSettlementActionsProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  const tokens = useAppStore((s) => s.tokens);
  const confirmSettlement = useAppStore((s) => s.confirmSettlement);
  const rejectSettlement = useAppStore((s) => s.rejectSettlement);
  const cancelSettlement = useAppStore((s) => s.cancelSettlement);
  const [busy, setBusy] = useState<"confirm" | "reject" | "cancel" | null>(null);

  if (settlementStatusOf(settlement) !== "pending") return null;
  if (settlement.id.startsWith("offline_")) return null;
  if (archived || !currentUserId) return null;
  if (!isTokenForUser(tokens[settlement.groupId], currentUserId, true)) return null;

  const isReceiver = settlement.to === currentUserId;
  const isPayer = settlement.from === currentUserId;
  if (!isReceiver && !isPayer) return null;

  const run = async (action: "confirm" | "reject" | "cancel") => {
    setBusy(action);
    try {
      if (action === "confirm") {
        await confirmSettlement(settlement.groupId, settlement.id);
      } else if (action === "reject") {
        await rejectSettlement(settlement.groupId, settlement.id);
      } else {
        await cancelSettlement(settlement.groupId, settlement.id);
      }
    } finally {
      setBusy(null);
    }
  };

  const who = counterpartyName ? ` from ${counterpartyName}` : "";

  if (isReceiver) {
    return (
      <div className="flex flex-nowrap items-center gap-1.5 shrink-0 ml-auto">
        <Button
          variant="emerald"
          size="sm"
          loading={busy === "confirm"}
          loadingText="Confirming..."
          disabled={busy !== null}
          onClick={() => void run("confirm")}
          aria-label={`Confirm payment${who}`}
          className="md:!min-h-control-sm !px-3.5"
        >
          <Icon name="check" size={14} />
          <span>Confirm</span>
        </Button>
        <ConfirmAction
          idleLabel={
            <>
              <Icon name="close" size={13} />
              <span>Reject</span>
            </>
          }
          confirmLabel="Yes, reject"
          cancelLabel="Keep"
          variant="danger"
          busy={busy === "reject"}
          busyLabel="Rejecting..."
          disabled={busy !== null && busy !== "reject"}
          ariaLabel={`Reject payment${who}`}
          compact
          onConfirm={() => run("reject")}
        />
      </div>
    );
  }

  return (
    <ConfirmAction
      idleLabel={
        <>
          <Icon name="close" size={13} />
          <span>Cancel</span>
        </>
      }
      confirmLabel="Cancel payment"
      cancelLabel="Keep"
      variant="neutral"
      busy={busy === "cancel"}
      busyLabel="Cancelling..."
      ariaLabel={`Cancel pending payment${counterpartyName ? ` to ${counterpartyName}` : ""}`}
      compact
      onConfirm={() => run("cancel")}
    />
  );
}

export interface PendingSettlementsListProps {
  settlements: Settlement[];
  people: Person[];
  groups: Group[];
  /** Only show settlements in these groups (defaults to all given). */
  groupIds?: Set<string>;
  /** Only show settlements between the current user and this person. */
  withPersonId?: string;
  showGroupName?: boolean;
  className?: string;
}

/**
 * Pending settlements that involve the current user, with Confirm/Reject (receiver) or
 * Cancel (payer). Renders nothing when there are none.
 */
export function PendingSettlementsList({
  settlements,
  people,
  groups,
  groupIds,
  withPersonId,
  showGroupName = true,
  className = "",
}: PendingSettlementsListProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  if (!currentUserId) return null;

  const rows = settlements.filter((s) => {
    if (settlementStatusOf(s) !== "pending") return false;
    if (groupIds && !groupIds.has(s.groupId)) return false;
    if (s.from !== currentUserId && s.to !== currentUserId) return false;
    if (withPersonId && s.from !== withPersonId && s.to !== withPersonId) return false;
    return true;
  });
  if (rows.length === 0) return null;

  const nameOf = (id: string) =>
    id === currentUserId
      ? "You"
      : people.find((p) => p.id === id)?.name.split(" ")[0] ?? "Member";

  return (
    <section
      aria-label="Payments awaiting confirmation"
      className={`space-y-2 ${className}`.trim()}
    >
      <h3 className="px-0.5 text-label-sm font-semibold text-light-on-surface-muted">
        Awaiting confirmation
      </h3>
      <div className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone">
        {rows.map((s) => {
          const group = groups.find((g) => g.id === s.groupId);
          const isReceiver = s.to === currentUserId;
          const other = isReceiver ? s.from : s.to;
          return (
            <div key={s.id} className="px-3.5 py-2.5 space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-label-lg font-semibold text-light-on-surface truncate">
                    {nameOf(s.from)}
                    <span aria-hidden="true" className="font-normal text-light-on-surface-muted">
                      {" → "}
                    </span>
                    <span className="sr-only"> to </span>
                    {nameOf(s.to)}
                  </p>
                </div>
                <CurrencyText
                  amount={s.amount}
                  className="text-mono-md font-semibold shrink-0 text-light-on-surface"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <p className="min-w-0 flex-1 basis-16 text-label-sm text-light-on-surface-muted">
                  {[
                    showGroupName && group ? group.name : null,
                    isReceiver ? null : `Waiting for ${nameOf(other)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Did you receive it?"}
                </p>
                <PendingSettlementActions
                  settlement={s}
                  counterpartyName={nameOf(other)}
                  archived={!!group?.archivedAt}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
