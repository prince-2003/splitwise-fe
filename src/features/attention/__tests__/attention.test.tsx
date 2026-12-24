import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Expense, Person } from "@/domain/types";
import { AttentionCard } from "@/features/attention/AttentionCard";
import { flaggedForMe } from "@/features/attention/attentionItems";

const exp = (over: Partial<Expense>): Expense =>
  ({
    id: "e1",
    groupId: "g1",
    title: "Dinner",
    amount: 500,
    paidBy: "me",
    createdBy: "me",
    createdAt: "2026-01-01",
    ...over,
  }) as Expense;
const flag = (by: string, createdAt: string) => ({
  by,
  byName: by === "riya" ? "Riya" : undefined,
  reason: "Wrong amount",
  createdAt,
});

describe("flaggedForMe", () => {
  it("keeps only my active expenses flagged by others, newest first", () => {
    const a = exp({ id: "a", disputes: [flag("riya", "2026-02-01")] });
    const b = exp({ id: "b", disputes: [flag("riya", "2026-03-01")] });
    const own = exp({ id: "own", disputes: [flag("me", "2026-04-01")] });
    const theirs = exp({
      id: "t",
      createdBy: "riya",
      paidBy: "riya",
      disputes: [flag("riya", "2026-04-01")],
    });
    const rejected = exp({
      id: "r",
      status: "rejected",
      disputes: [flag("riya", "2026-04-01")],
    });
    expect(
      flaggedForMe([a, own, theirs, rejected, b, exp({ id: "none" })], "me").map(
        (e) => e.id
      )
    ).toEqual(["b", "a"]);
  });
});

describe("AttentionCard", () => {
  const people = [{ id: "riya", name: "Riya" }] as Person[];
  it("lists a flagged expense and calls onReview", () => {
    const e = exp({ disputes: [flag("riya", "2026-02-01")] });
    const onReview = vi.fn();
    render(
      <AttentionCard
        items={[e]}
        people={people}
        currentUserId="me"
        onReview={onReview}
      />
    );
    expect(screen.getByText(/Riya flagged Dinner/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Review/ }));
    expect(onReview).toHaveBeenCalledWith(e);
  });
  it("renders nothing when empty", () => {
    const { container } = render(
      <AttentionCard items={[]} people={people} currentUserId="me" onReview={vi.fn()} />
    );
    expect(container.innerHTML).toBe("");
  });
});
