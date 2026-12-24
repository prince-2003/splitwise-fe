import { isTokenForUser } from "@/store";
import { SelectDropdown } from "@/components/SelectDropdown";
import type { UseExpenseFormResult } from "@/features/expenses/form/types";
import type { Group, GroupTokens } from "@/domain/types";

/** Which group, and who paid. */
export function PeopleFields({ form, groups, tokens, currentUserId, isEditing }: { form: UseExpenseFormResult; groups: Group[]; tokens: Record<string, GroupTokens>; currentUserId: string; isEditing: boolean }) {
  const payerName = (
    form.groupMembers.find((m) => m.id === form.paidBy)?.name ?? "Member"
  ).split(" ")[0];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <label
          htmlFor="expense-group"
          className="block text-label-sm text-light-on-surface-muted"
        >
          Group
          <span className="text-light-error ml-0.5" aria-hidden="true">
            *
          </span>
        </label>
        <SelectDropdown
          id="expense-group"
          ariaLabel="Group"
          variant="field"
          value={form.groupId}
          onChange={form.handleGroupChange}
          disabled={isEditing}
          options={groups.map((g) => {
            const canWrite =
              !g.archivedAt &&
              isTokenForUser(tokens[g.id], currentUserId, true);
            return {
              value: g.id,
              label: g.name,
              disabled: !canWrite,
              hint: g.archivedAt
                ? "(Archived)"
                : !canWrite
                  ? "(View-only)"
                  : undefined,
            };
          })}
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="expense-paid-by"
          className="block text-label-sm text-light-on-surface-muted"
        >
          Paid by
        </label>
        <SelectDropdown
          id="expense-paid-by"
          ariaLabel="Paid by"
          variant="field"
          value={form.paidBy}
          onChange={form.setPaidBy}
          options={form.groupMembers.map((m) => ({
            value: m.id,
            label: m.id === currentUserId ? `${m.name} (You)` : m.name,
          }))}
        />
        {form.paidBy !== currentUserId && (
          <p
            className="text-caption text-light-on-surface-muted"
            data-testid="pending-payer-note"
          >
            {payerName} confirms it before it counts.
          </p>
        )}
      </div>
    </div>
  );
}
