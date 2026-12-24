import { useState } from "react";
import type { Expense, Group, Person } from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { CurrencyText } from "@/components/CurrencyText";
import { Icon } from "@/components/Icon";
import { StatusTag } from "@/components/StatusTag";

const COLLAPSED_ROWS = 3;

export interface AttentionCardProps {
  items: Expense[];
  groups?: Group[];
  people: Person[];
  currentUserId: string;
  onReview: (expense: Expense) => void;
}

export function AttentionCard({
  items,
  groups,
  people,
  currentUserId,
  onReview,
}: AttentionCardProps) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) return null;
  const visible = showAll ? items : items.slice(0, COLLAPSED_ROWS);

  return (
    <section aria-label="Needs your attention">
      <Card variant="coral" padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="flag" size={18} />
          <h2 className="text-title-sm font-semibold">Needs your attention</h2>
          <StatusTag tone="coral">{items.length}</StatusTag>
        </div>
        <ul className="divide-y divide-coral/20">
          {visible.map((e) => {
            const others = (e.disputes ?? []).filter(
              (d) => d.by !== currentUserId
            );
            const first = others[0];
            const name =
              first.byName ||
              people.find((p) => p.id === first.by)?.name ||
              "Someone";
            const flaggers = new Set(others.map((d) => d.by)).size;
            const group = groups?.find((g) => g.id === e.groupId);
            return (
              <li key={e.id} className="flex items-center gap-3 py-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-body-md font-medium">
                    {name}
                    {flaggers > 1 ? ` +${flaggers - 1} more` : ""} flagged{" "}
                    {e.title}
                  </p>
                  <p className="line-clamp-2 break-words text-body-sm opacity-80">
                    <CurrencyText amount={e.amount} />
                    {group ? ` · ${group.name}` : ""}
                    {first.reason ? ` · “${first.reason}”` : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="shrink-0"
                  aria-label={`Review flag on ${e.title}`}
                  onClick={() => onReview(e)}
                >
                  Review
                </Button>
              </li>
            );
          })}
        </ul>
        {items.length > COLLAPSED_ROWS && (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showAll}
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? "Show less" : `Show all (${items.length})`}
          </Button>
        )}
      </Card>
    </section>
  );
}
