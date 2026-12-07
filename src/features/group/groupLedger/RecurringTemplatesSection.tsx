import { useEffect, useState } from "react";
import { formatINR, formatShortDate } from "@/core/ledger";
import type { Group, RecurringTemplate } from "@/core/types";
import type { ExpenseFormPrefill } from "@/hooks/useExpenseForm";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { Icon } from "@/ui/Icon";
import { useRecurringTemplates } from "./useRecurringTemplates";

interface RecurringTemplatesSectionProps {
  activeGroup: Group;
  currentUserId: string;
  templates: RecurringTemplate[];
  hasWriteAccess: boolean;
  isArchived: boolean;
  isDirectGroup: boolean;
  onPrefillExpense?: (prefill: ExpenseFormPrefill) => void;
}

/** Due-template review banner plus the collapsible template manager. */
export function RecurringTemplatesSection({
  activeGroup,
  currentUserId,
  templates,
  hasWriteAccess,
  isArchived,
  isDirectGroup,
  onPrefillExpense,
}: RecurringTemplatesSectionProps) {
  const {
    groupTemplates,
    dueTemplates,
    postingTemplateId,
    skippingTemplateId,
    togglingTemplateId,
    deletingTemplateId,
    handlePostTemplate,
    handleSkipTemplate,
    handleTogglePauseTemplate,
    handleDeleteTemplate,
  } = useRecurringTemplates({
    activeGroup,
    templates,
    hasWriteAccess,
    isArchived,
    isDirectGroup,
  });
  const [templatesOpen, setTemplatesOpen] = useState(false);

  useEffect(() => {
    setTemplatesOpen(false);
  }, [activeGroup.id]);

  return (
    <>
      {/* Due Recurring Review Banner */}
      {dueTemplates.length > 0 && (
        <section aria-label="Due recurring expenses" className="space-y-2">
          {dueTemplates.map((tpl) => {
            const busy =
              postingTemplateId === tpl.id || skippingTemplateId === tpl.id;
            return (
              <Card
                key={tpl.id}
                variant="subtle"
                padding="md"
                className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-warm-stone"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-light-surface-card border border-warm-stone flex items-center justify-center shrink-0 text-light-on-surface">
                    <Icon name="repeat" size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-body-sm font-semibold text-light-on-surface truncate">
                        {tpl.title}
                      </p>
                      <Badge variant="neutral" size="sm">
                        {tpl.cadence === "weekly" ? "Due weekly" : "Due monthly"}
                      </Badge>
                    </div>
                    <p className="text-caption text-light-on-surface-muted">
                      {tpl.cadence === "weekly"
                        ? "Weekly"
                        : `Monthly on day ${tpl.dayOfMonth}`}{" "}
                      •{" "}
                      <span className="tabular-mono font-semibold text-light-on-surface">
                        {formatINR(tpl.amount)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0 ml-auto">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    loading={postingTemplateId === tpl.id}
                    loadingText="Posting..."
                    onClick={() => void handlePostTemplate(tpl)}
                    className="!min-h-[44px] md:!min-h-[34px] !px-3"
                  >
                    Post {formatINR(tpl.amount)}
                  </Button>
                  {onPrefillExpense && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        onPrefillExpense({
                          key: `tpl-${tpl.id}`,
                          groupId: activeGroup.id,
                          title: tpl.title,
                          amount: tpl.amount,
                          paidBy: tpl.paidBy || currentUserId,
                          category: tpl.category,
                          notes: tpl.notes,
                          splitMethod: tpl.splitMethod,
                          splits: tpl.splits,
                          templateIdToAdvance: tpl.id,
                        })
                      }
                      className="!min-h-[44px] md:!min-h-[34px] !px-3"
                    >
                      Edit &amp; Post
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    loading={skippingTemplateId === tpl.id}
                    loadingText="Skipping..."
                    onClick={() => void handleSkipTemplate(tpl)}
                    className="!min-h-[44px] md:!min-h-[34px] !px-2.5"
                  >
                    Skip
                  </Button>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      {/* Collapsible Recurring Templates Management */}
      {groupTemplates.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            aria-expanded={templatesOpen}
            onClick={() => setTemplatesOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer px-0.5"
          >
            <Icon name="repeat" size={14} />
            <span>Recurring templates ({groupTemplates.length})</span>
            <Icon
              name={templatesOpen ? "expand_less" : "expand_more"}
              size={14}
            />
          </button>

          {templatesOpen && (
            <Card
              variant="elevated"
              padding="none"
              className="divide-y divide-warm-stone overflow-hidden"
            >
              {groupTemplates.map((tpl) => {
                const ownerId = activeGroup.owner || activeGroup.memberIds[0];
                const canManage =
                  !tpl.createdBy ||
                  tpl.createdBy === currentUserId ||
                  ownerId === currentUserId;
                const rowBusy =
                  togglingTemplateId === tpl.id ||
                  deletingTemplateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className="p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-body-sm font-semibold text-light-on-surface truncate">
                          {tpl.title}
                        </span>
                        <Badge
                          variant={tpl.paused ? "neutral" : "emerald"}
                          size="sm"
                        >
                          {tpl.paused ? "Paused" : "Active"}
                        </Badge>
                      </div>
                      <p className="text-caption text-light-on-surface-muted">
                        {tpl.cadence === "weekly"
                          ? "Weekly"
                          : `Monthly (Day ${tpl.dayOfMonth})`}{" "}
                        · Next: {formatShortDate(tpl.nextDueDate)} ·{" "}
                        <span className="tabular-mono font-semibold text-light-on-surface">
                          {formatINR(tpl.amount)}
                        </span>
                      </p>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={rowBusy}
                          loading={togglingTemplateId === tpl.id}
                          loadingText="Updating..."
                          onClick={() => void handleTogglePauseTemplate(tpl)}
                          className="!min-h-[44px] md:!min-h-[32px] !px-2.5"
                        >
                          {tpl.paused ? "Resume" : "Pause"}
                        </Button>
                        <ConfirmAction
                          compact
                          idleLabel="Delete"
                          confirmLabel="Confirm"
                          cancelLabel="Cancel"
                          variant="danger"
                          busy={deletingTemplateId === tpl.id}
                          busyLabel="Deleting..."
                          ariaLabel={`Delete ${tpl.title} template`}
                          onConfirm={() => handleDeleteTemplate(tpl)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
