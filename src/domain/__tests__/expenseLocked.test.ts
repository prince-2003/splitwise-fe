import { describe, expect, it } from "vitest";
import { isExpenseLocked } from "@/domain/ledger/balances";

const exp = (over: object = {}) => ({
  status: "active" as const,
  paidBy: "a",
  splits: [{ personId: "a" }, { personId: "b" }],
  ...over,
}) as Parameters<typeof isExpenseLocked>[0];
const people = [
  { id: "a", deleted: false },
  { id: "b", deleted: false },
];

describe("isExpenseLocked", () => {
  it("is open when everyone is a live member", () => {
    expect(isExpenseLocked(exp(), ["a", "b"], people)).toBe(false);
  });
  it("locks when the payer or a participant left the group", () => {
    expect(isExpenseLocked(exp(), ["b"], people)).toBe(true);
    expect(isExpenseLocked(exp(), ["a"], people)).toBe(true);
  });
  it("locks when a participant deleted their account", () => {
    expect(
      isExpenseLocked(exp(), ["a", "b"], [people[0], { id: "b", deleted: true }])
    ).toBe(true);
  });
  it("never locks pending or rejected expenses", () => {
    expect(isExpenseLocked(exp({ status: "pending" }), ["a"], people)).toBe(false);
  });
});
