import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { formatShortDate } from "@/domain/ledger/format";
import { settlementStatusOf } from "@/domain/ledger/balances";
import { useAppStore } from "@/store";
import type { Group, Person, Settlement } from "@/domain/types";
import {
  PendingSettlementActions,
  SettlementStatusBadge,
} from "@/features/settlements/PendingSettlements";
import { StatusTag } from "@/components/StatusTag";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { Icon } from "@/components/Icon";
import { MAX_LAYOUT_ROWS, rowMotionProps, useListReady } from "@/components/motion";

interface SettlementsSectionProps {
  activeGroup: Group;
  settlements: Settlement[];
  people: Person[];
  hasWriteAccess: boolean;
  isArchived: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder?: () => void;
}

/** Recorded settlements history with void/confirm actions and pagination. */
export function SettlementsSection({
  activeGroup,
  settlements,
  people,
  hasWriteAccess,
  isArchived,
  hasMore,
  loadingOlder,
  onLoadOlder,
}: SettlementsSectionProps) {
  const { currentUser, voidSettlement, pushToast } = useAppStore();
  const currentUserId = currentUser?.id ?? "";

  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [showAllSettlements, setShowAllSettlements] = useState(false);

  useEffect(() => {
    setShowAllSettlements(false);
  }, [activeGroup.id]);

  const personById = useCallback(
    (id: string) => people.find((p) => p.id === id),
    [people]
  );

  const allGroupSettlements = useMemo(() => {
    if (!activeGroup) return [];
    return settlements.filter((s) => s.groupId === activeGroup.id);
  }, [settlements, activeGroup]);

  const groupSettlements = useMemo(() => {
    if (showAllSettlements) return allGroupSettlements;
    return allGroupSettlements.slice(0, 10);
  }, [allGroupSettlements, showAllSettlements]);

  const canVoidSettlement = useCallback(
    (s: Settlement) => {
      if (!currentUserId || s.id.startsWith("offline_")) return false;
      // Only confirmed settlements are voided; pending ones are confirmed/rejected/cancelled.
      if (settlementStatusOf(s) !== "confirmed") return false;
      if (!activeGroup || !hasWriteAccess || isArchived) return false;
      const ownerId = activeGroup.owner || activeGroup.memberIds[0];
      return (
        s.from === currentUserId ||
        s.to === currentUserId ||
        ownerId === currentUserId
      );
    },
    [currentUserId, activeGroup, hasWriteAccess, isArchived]
  );

  const handleVoidSettlement = useCallback(
    async (groupId: string, settlementId: string) => {
      setVoidingId(settlementId);
      try {
        await voidSettlement(groupId, settlementId);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : "Could not undo the payment",
          "error"
        );
      } finally {
        setVoidingId((cur) => (cur === settlementId ? null : cur));
      }
    },
    [voidSettlement, pushToast]
  );

  const listReady = useListReady(groupSettlements.length > 0);
  const animateLayout = groupSettlements.length < MAX_LAYOUT_ROWS;

  if (allGroupSettlements.length === 0) return null;

  // On a phone the "Awaiting confirmation" card above already shows your own pending payments.
  const inAwaitingCard = (s: Settlement) =>
    settlementStatusOf(s) === "pending" && (s.from === currentUserId || s.to === currentUserId);

  return (
    <section
      aria-label="Recorded settlements"
      className={`space-y-3 ${allGroupSettlements.every(inAwaitingCard) ? "max-md:hidden" : ""}`}
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-headline-md font-semibold text-light-on-surface">
          <span className="md:hidden">Payment history</span>
          <span className="hidden md:inline">Settlements</span>
        </h2>
        {allGroupSettlements.length > 10 && (
        <div className="flex items-center gap-2">
          <span className="text-label-sm text-light-on-surface-muted">
            {groupSettlements.length} of {allGroupSettlements.length} shown
          </span>
          {(
            <button
              type="button"
              onClick={() => setShowAllSettlements((prev) => !prev)}
              className="no-print min-h-tap md:min-h-control-sm text-label-sm font-semibold text-light-on-surface hover:underline cursor-pointer"
            >
              {showAllSettlements
                ? "Show fewer"
                : `Show all (${allGroupSettlements.length})`}
            </button>
          )}
        </div>
        )}
      </div>

      <Card
        variant="elevated"
        padding="none"
        className="divide-y divide-warm-stone overflow-hidden"
      >
        <AnimatePresence>
        {groupSettlements.map((s, idx) => {
          const fromName =
            s.from === currentUserId
              ? "You"
              : personById(s.from)?.name.split(" ")[0] ?? "?";
          const toName =
            s.to === currentUserId
              ? "You"
              : personById(s.to)?.name.split(" ")[0] ?? "?";
          const isPending = s.id.startsWith("offline_");
          const allowVoid = canVoidSettlement(s);
          const stlStatus = settlementStatusOf(s);
          const isApplied = stlStatus === "confirmed";

          return (
            <motion.div
              key={s.id}
              {...rowMotionProps(idx, listReady, animateLayout)}
              className={`px-3.5 py-3 sm:px-4 space-y-2 ${inAwaitingCard(s) ? "max-md:hidden" : ""}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-emerald-tint flex items-center justify-center shrink-0">
                  <Icon
                    name="payments"
                    size={18}
                    className="text-on-emerald-tint"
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
                  <p className="text-body-sm text-light-on-surface-muted truncate mt-0.5">
                    {formatShortDate(s.date)}
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>

                <div className="shrink-0 flex flex-col items-end gap-0.5">
                  <CurrencyText
                    amount={s.amount}
                    className={`text-mono-md font-semibold ${
                      isApplied
                        ? "text-light-success"
                        : stlStatus === "pending"
                          ? "text-light-on-surface"
                          : "text-light-on-surface-muted line-through"
                    }`}
                  />
                  {!isPending && <SettlementStatusBadge settlement={s} />}
                  {isPending && <StatusTag tone="amber">Syncing</StatusTag>}
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 empty:hidden">
                <PendingSettlementActions
                  settlement={s}
                  counterpartyName={
                    s.to === currentUserId ? fromName : toName
                  }
                  archived={isArchived}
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
                    busy={voidingId === s.id}
                    busyLabel="Undoing..."
                    ariaLabel={`Undo payment from ${fromName} to ${toName}`}
                    onConfirm={() =>
                      handleVoidSettlement(activeGroup.id, s.id)
                    }
                  />
                )}
              </div>
            </motion.div>
          );
        })}
        </AnimatePresence>
      </Card>

      {hasMore && onLoadOlder && (
        <div className="no-print flex justify-center pt-1">
          <Button
            variant="secondary"
            size="sm"
            loading={loadingOlder}
            loadingText="Loading older settlements..."
            onClick={() => void onLoadOlder()}
          >
            Load older settlements
          </Button>
        </div>
      )}
    </section>
  );
}
