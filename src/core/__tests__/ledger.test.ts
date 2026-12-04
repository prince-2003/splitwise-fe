import { describe, expect, it } from "vitest";
import { CATEGORY_META, inferCategory } from "@/core/categories";
import {
  buildEvenExactMap,
  buildEvenPctMap,
  computeDirectDebts,
  computeGroupBalances,
  computeSimplifiedDebts,
  computeSplitPreview,
  formatINR,
} from "@/core/ledger";
import type { Expense, Settlement } from "@/core/types";

describe("buildEvenExactMap", () => {
  it("distributes remainder cents to the earliest members", () => {
    expect(buildEvenExactMap(["a", "b", "c"], 100)).toEqual({
      a: "33.34",
      b: "33.33",
      c: "33.33",
    });

    expect(buildEvenExactMap(["a", "b", "c"], 100.01)).toEqual({
      a: "33.34",
      b: "33.34",
      c: "33.33",
    });
  });

  it("returns empty map for empty members or non-positive amounts", () => {
    expect(buildEvenExactMap([], 100)).toEqual({});
    expect(buildEvenExactMap(["a", "b"], 0)).toEqual({});
    expect(buildEvenExactMap(["a", "b"], -50)).toEqual({});
  });
});

describe("buildEvenPctMap", () => {
  it("distributes 10,000 basis points evenly across members", () => {
    expect(buildEvenPctMap(["a", "b", "c"])).toEqual({
      a: "33.34",
      b: "33.33",
      c: "33.33",
    });
    expect(buildEvenPctMap(["a", "b"])).toEqual({
      a: "50.00",
      b: "50.00",
    });
  });

  it("returns empty map for empty members", () => {
    expect(buildEvenPctMap([])).toEqual({});
  });
});

describe("computeSplitPreview", () => {
  it("allocates equal splits with integer-cent remainder assignment", () => {
    const preview = computeSplitPreview({
      splitMethod: "equal",
      activeMemberIds: ["a", "b", "c"],
      amount: 100,
    });
    expect(preview.isValid).toBe(true);
    expect(preview.remainingOk).toBe(true);
    expect(preview.splits).toEqual([
      { personId: "a", share: 33.34 },
      { personId: "b", share: 33.33 },
      { personId: "c", share: 33.33 },
    ]);
    const total = preview.splits.reduce((acc, s) => acc + Math.round(s.share * 100), 0);
    expect(total).toBe(10000);
  });

  it("validates exact splits against total cents", () => {
    const valid = computeSplitPreview({
      splitMethod: "exact",
      activeMemberIds: ["a", "b"],
      amount: 150,
      exactValues: { a: "100", b: "50" },
    });
    expect(valid.isValid).toBe(true);
    expect(valid.remainingOk).toBe(true);
    expect(valid.statusLabel).toBe("Allocated 100%");
    expect(valid.splits).toEqual([
      { personId: "a", share: 100 },
      { personId: "b", share: 50 },
    ]);

    const under = computeSplitPreview({
      splitMethod: "exact",
      activeMemberIds: ["a", "b"],
      amount: 150,
      exactValues: { a: "90", b: "50" },
    });
    expect(under.isValid).toBe(false);
    expect(under.remainingOk).toBe(false);
    expect(under.statusLabel).toBe("₹10 remaining");

    const over = computeSplitPreview({
      splitMethod: "exact",
      activeMemberIds: ["a", "b"],
      amount: 150,
      exactValues: { a: "110", b: "50" },
    });
    expect(over.isValid).toBe(false);
    expect(over.statusLabel).toBe("₹10 over");
  });

  it("assigns remainder cents to the last positive member in percentage mode", () => {
    const preview = computeSplitPreview({
      splitMethod: "percentage",
      activeMemberIds: ["a", "b", "c"],
      amount: 100,
      pctValues: { a: "33.34", b: "33.33", c: "33.33" },
    });
    expect(preview.isValid).toBe(true);
    expect(preview.statusLabel).toBe("100% allocated");
    expect(preview.splits).toEqual([
      { personId: "a", share: 33.34 },
      { personId: "b", share: 33.33 },
      { personId: "c", share: 33.33 },
    ]);

    const remainderLast = computeSplitPreview({
      splitMethod: "percentage",
      activeMemberIds: ["a", "b", "c", "d"],
      amount: 10.01,
      pctValues: { a: "50", b: "50", c: "0", d: "0" },
    });
    expect(remainderLast.isValid).toBe(true);
    // 1001 * 50 / 100 = 500.5 -> rounds to 501 for 'a', last positive 'b' gets 1001 - 501 = 500
    expect(remainderLast.splits).toEqual([
      { personId: "a", share: 5.01 },
      { personId: "b", share: 5 },
    ]);
  });

  it("assigns remainder cents to the last positive member in shares mode", () => {
    const preview = computeSplitPreview({
      splitMethod: "shares",
      activeMemberIds: ["a", "b", "c", "d"],
      amount: 100,
      shareValues: { a: "1", b: "1", c: "1", d: "0" },
    });
    expect(preview.isValid).toBe(true);
    expect(preview.statusLabel).toBe("3 total shares");
    // 10000 * 1 / 3 = 3333.33 -> 3333 for a, 3333 for b, last positive c gets 10000 - 6666 = 3334
    expect(preview.splits).toEqual([
      { personId: "a", share: 33.33 },
      { personId: "b", share: 33.33 },
      { personId: "c", share: 33.34 },
    ]);
  });
});

describe("computeGroupBalances, computeSimplifiedDebts, computeDirectDebts", () => {
  const expenses: Expense[] = [
    {
      id: "e1",
      groupId: "g1",
      title: "Dinner",
      amount: 300,
      paidBy: "a",
      date: "2026-01-01",
      category: "food",
      splitMethod: "equal",
      splits: [
        { personId: "a", share: 100 },
        { personId: "b", share: 100 },
        { personId: "c", share: 100 },
      ],
      createdAt: "2026-01-01T00:00:00Z",
    },
    {
      id: "e2",
      groupId: "g1",
      title: "Cab",
      amount: 200,
      paidBy: "b",
      date: "2026-01-02",
      category: "transport",
      splitMethod: "equal",
      splits: [
        { personId: "b", share: 100 },
        { personId: "c", share: 100 },
      ],
      createdAt: "2026-01-02T00:00:00Z",
    },
  ];

  const settlements: Settlement[] = [
    {
      id: "s1",
      groupId: "g1",
      from: "c",
      to: "b",
      amount: 50,
      date: "2026-01-03",
    },
  ];

  it("computes accurate net group balances across expenses and settlements", () => {
    const balances = computeGroupBalances(["a", "b", "c"], expenses, settlements);
    // a: +300 - 100 = +200
    // b: -100 + (200 - 100) - 50 = -50
    // c: -100 - 100 + 50 = -150
    expect(balances).toEqual({
      a: 200,
      b: -50,
      c: -150,
    });
  });

  it("computes minimum-transaction simplified debts", () => {
    const balances = computeGroupBalances(["a", "b", "c"], expenses, settlements);
    expect(computeSimplifiedDebts(balances)).toEqual([
      { from: "c", to: "a", amount: 150 },
      { from: "b", to: "a", amount: 50 },
    ]);
  });

  it("computes direct pairwise debts without simplification", () => {
    expect(computeDirectDebts(expenses, settlements)).toEqual([
      { from: "b", to: "a", amount: 100 },
      { from: "c", to: "a", amount: 100 },
      { from: "c", to: "b", amount: 50 },
    ]);
  });
});

describe("formatINR", () => {
  it("formats Indian Rupee amounts with en-IN grouping and optional signs", () => {
    expect(formatINR(123456)).toBe("₹1,23,456");
    expect(formatINR(1234.5)).toBe("₹1,234.50");
    expect(formatINR(500, true)).toBe("+₹500");
    expect(formatINR(-500, true)).toBe("-₹500");
    expect(formatINR(0, true)).toBe("₹0");
  });
});

describe("categories", () => {
  it("infers expense categories using exact regexes", () => {
    expect(inferCategory("Blinkit order")).toBe("groceries");
    expect(inferCategory("BESCOM electricity bill")).toBe("utilities");
    expect(inferCategory("Uber cab to airport")).toBe("transport");
    expect(inferCategory("Goa Airbnb villa")).toBe("stay");
    expect(inferCategory("Movie tickets")).toBe("entertainment");
    expect(inferCategory("Biryani dinner")).toBe("food");
    expect(inferCategory("Misc supplies")).toBe("other");
  });

  it("maps every category to Material Symbols icon names", () => {
    expect(CATEGORY_META.groceries.iconName).toBe("shopping_cart");
    expect(CATEGORY_META.utilities.iconName).toBe("bolt");
    expect(CATEGORY_META.food.iconName).toBe("restaurant");
    expect(CATEGORY_META.transport.iconName).toBe("directions_car");
    expect(CATEGORY_META.stay.iconName).toBe("bed");
    expect(CATEGORY_META.entertainment.iconName).toBe("movie");
    expect(CATEGORY_META.other.iconName).toBe("receipt_long");
  });
});
