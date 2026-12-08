import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { formatShortDate, settlementStatusOf } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import type { Group, Person, Settlement } from "@/core/types";
import {
  PendingSettlementActions,
  SettlementStatusBadge,
} from "@/features/settlements/PendingSettlements";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";
import { MAX_LAYOUT_ROWS, rowMotionProps, useListReady } from "@/ui/motion";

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
          err instanceof Error ? err.message : "Could not void settlement",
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

  return (
    <section aria-label="Recorded settlements" className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-title-md font-semibold text-light-on-surface">
          Recorded settlements
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-mono-sm text-light-on-surface-muted tabular-mono">
            {groupSettlements.length} of {allGroupSettlements.length} shown
          </span>
          {allGroupSettlements.length > 10 && (
            <button
              type="button"
              onClick={() => setShowAllSettlements((prev) => !prev)}
              className="no-print text-label-sm font-semibold text-light-on-surface hover:underline cursor-pointer"
            >
              {showAllSettlements
                ? "Show fewer"
                : `Show all (${allGroupSettlements.length})`}
            </button>
          )}
        </div>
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
              className="p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0 basis-[clamp(11rem,55vw,16rem)]">
                <div className="w-9 h-9 rounded-lg bg-emerald-tint flex items-center justify-center shrink-0">
                  <Icon
                    name="check_circle"
                    size={18}
                    className="text-light-success"
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-body-sm text-light-on-surface truncate">
                      <span className="font-semibold">{fromName}</span>{" "}
                      {isApplied ? "settled with" : "paid"}{" "}
                      <span className="font-semibold">{toName}</span>
                    </p>
                    {!isPending && <SettlementStatusBadge settlement={s} />}
                    {isPending && (
                      <Badge variant="amber" dot size="sm">
                        Pending sync
                      </Badge>
                    )}
                  </div>
                  <p className="text-label-sm text-light-on-surface-muted truncate mt-0.5">
                    <span className="tabular-mono">
                      {formatShortDate(s.date)}
                    </span>
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 ml-auto">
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
                        <span>Void</span>
                      </>
                    }
                    confirmLabel="Confirm void"
                    cancelLabel="Cancel"
                    variant="danger"
                    busy={voidingId === s.id}
                    busyLabel="Voiding..."
                    ariaLabel={`Void settlement from ${fromName} to ${toName}`}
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
