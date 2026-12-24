import { describe, expect, it } from "vitest";
import { CATEGORY_META, inferCategory } from "@/domain/categories";
import {
  buildEvenExactMap,
  buildEvenPctMap,
  computeSplitPreview,
} from "@/domain/ledger/splits";
import {
  computeDirectDebts,
  computeGroupBalances,
  computeSimplifiedDebts,
  getUserImpactOnExpense,
} from "@/domain/ledger/balances";
import {
  computeKittyPoolBalance,
  computeKittyRemainingPaise,
} from "@/domain/ledger/kitty";
import {
  computeNextDueDate,
  isRecurringTemplateDue,
  resolveTemplateInrSplits,
} from "@/domain/ledger/recurring";
import { formatINR } from "@/domain/ledger/format";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import type { Expense, Group, Settlement } from "@/domain/types";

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

  it("handles awkward fractional amounts (0.1, 0.2, 33.33, 100/3) with zero IEEE-754 drift", () => {
    const fractionalExpenses: Expense[] = [
      {
        id: "f1",
        groupId: "g1",
        title: "Candy 0.1 + 0.2",
        amount: 0.1 + 0.2,
        paidBy: "a",
        date: "2026-01-01",
        category: "food",
        splitMethod: "exact",
        splits: [
          { personId: "a", share: 0.1 },
          { personId: "b", share: 0.2 },
        ],
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "f2",
        groupId: "g1",
        title: "Repeating 100/3 splits",
        amount: 99.99,
        paidBy: "b",
        date: "2026-01-02",
        category: "food",
        splitMethod: "equal",
        splits: [
          { personId: "a", share: 100 / 3 },
          { personId: "b", share: 33.33 },
          { personId: "c", share: 33.33 },
        ],
        createdAt: "2026-01-02T00:00:00Z",
      },
      {
        id: "f3",
        groupId: "g1",
        title: "Thirds remainder",
        amount: 100,
        paidBy: "c",
        date: "2026-01-03",
        category: "other",
        splitMethod: "equal",
        splits: [
          { personId: "a", share: 33.34 },
          { personId: "b", share: 33.33 },
          { personId: "c", share: 33.33 },
        ],
        createdAt: "2026-01-03T00:00:00Z",
      },
    ];

    const rawBalances = computeGroupBalances(
      ["a", "b", "c"],
      fractionalExpenses,
      []
    );
    // a: +0.30 - 0.10 - 33.33 - 33.34 = -66.47
    // b: -0.20 + 99.99 - 33.33 - 33.33 = +33.13
    // c: -33.33 + 100.00 - 33.33 = +33.34
    expect(rawBalances).toEqual({
      a: -66.47,
      b: 33.13,
      c: 33.34,
    });

    const simplified = computeSimplifiedDebts(rawBalances);
    expect(simplified).toEqual([
      { from: "a", to: "c", amount: 33.34 },
      { from: "a", to: "b", amount: 33.13 },
    ]);

    const exactSettlements: Settlement[] = [
      { id: "fs1", groupId: "g1", from: "a", to: "c", amount: 33.34, date: "2026-01-04" },
      { id: "fs2", groupId: "g1", from: "a", to: "b", amount: 33.13, date: "2026-01-04" },
    ];
    const settledBalances = computeGroupBalances(
      ["a", "b", "c"],
      fractionalExpenses,
      exactSettlements
    );
    expect(settledBalances).toEqual({ a: 0, b: 0, c: 0 });
    expect(computeSimplifiedDebts(settledBalances)).toEqual([]);

    // Direct debts with 0.1 / 0.2 cancellation balance cleanly to zero
    const cancellingExpenses: Expense[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `c-${idx}`,
      groupId: "g1",
      title: "Micro split",
      amount: 0.3,
      paidBy: "a",
      date: "2026-01-05",
      category: "food",
      splitMethod: "exact",
      splits: [
        { personId: "a", share: 0.1 },
        { personId: "b", share: 0.2 },
      ],
      createdAt: "2026-01-05T00:00:00Z",
    }));
    const microSettlements: Settlement[] = [
      { id: "ms1", groupId: "g1", from: "b", to: "a", amount: 2, date: "2026-01-06" },
    ];
    expect(computeDirectDebts(cancellingExpenses, microSettlements)).toEqual([]);
    expect(
      computeGroupBalances(["a", "b"], cancellingExpenses, microSettlements)
    ).toEqual({ a: 0, b: 0 });
  });
});

describe("a person stored twice in one split", () => {
  const expense = {
    id: "e1",
    groupId: "g1",
    title: "Dinner",
    amount: 100,
    paidBy: "a",
    createdAt: "2026-12-01",
    splits: [
      { personId: "a", share: 30.1 },
      { personId: "b", share: 20.2 },
      { personId: "b", share: 49.7 },
    ],
  } as Expense;

  it("shows the whole share, the same figure the balance uses", () => {
    expect(getUserImpactOnExpense(expense, "b")).toBe(-69.9);
    expect(getUserImpactOnExpense(expense, "a")).toBe(69.9);
    expect(getUserImpactOnExpense(expense, "c")).toBe(0);
    expect(computeGroupBalances(["a", "b"], [expense], []).b).toBe(-69.9);
  });

  it("shows the whole share in the statement", () => {
    const group = { id: "g1", name: "Trip", memberIds: ["a", "b"] } as Group;
    const st = buildGroupStatement({
      group, people: [], expenses: [expense], settlements: [], currentUserId: "b", simplify: true, now: new Date(2026, 11, 2),
    });
    expect(st.months[0].rows[0].yourShare).toBe(69.9);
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

describe("Wave D ledger helpers (Trip Kitty & Recurring Templates)", () => {
  it("computes Trip Kitty remaining balance in integer paise without float drift", () => {
    const kittyExpenses: Expense[] = [
      {
        id: "k1",
        groupId: "g1",
        title: "Kitty Topup",
        amount: 1000.1,
        paidBy: "a",
        date: "2026-12-01",
        category: "other",
        splitMethod: "exact",
        kind: "kitty_topup",
        source: "personal",
        splits: [{ personId: "a", share: 1000.1 }],
        createdAt: "2026-12-01T10:00:00Z",
      },
      {
        id: "k2",
        groupId: "g1",
        title: "Snacks from Kitty",
        amount: 333.35,
        paidBy: "a",
        date: "2026-12-02",
        category: "food",
        splitMethod: "equal",
        kind: "standard",
        source: "kitty",
        splits: [
          { personId: "a", share: 166.68 },
          { personId: "b", share: 166.67 },
        ],
        createdAt: "2026-12-02T10:00:00Z",
      },
      {
        id: "k3",
        groupId: "g1",
        title: "Refund",
        amount: 166.75,
        paidBy: "a",
        date: "2026-12-03",
        category: "other",
        splitMethod: "exact",
        kind: "kitty_refund",
        source: "personal",
        splits: [{ personId: "a", share: 166.75 }],
        createdAt: "2026-12-03T10:00:00Z",
      },
    ];

    expect(computeKittyRemainingPaise(kittyExpenses)).toBe(50000);
    expect(computeKittyPoolBalance(kittyExpenses)).toBe(500);
  });

  it("evaluates recurring due dates, advances weekly/monthly, and resolves percentage/share template splits", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    expect(
      isRecurringTemplateDue(
        { paused: false, nextDueDate: "2026-12-06T09:00:00Z" },
        now
      )
    ).toBe(true);
    expect(
      isRecurringTemplateDue(
        { paused: true, nextDueDate: "2026-12-01T09:00:00Z" },
        now
      )
    ).toBe(false);
    expect(
      isRecurringTemplateDue(
        { paused: false, nextDueDate: "2026-12-07T09:00:00Z" },
        now
      )
    ).toBe(false);

    expect(computeNextDueDate("2026-12-06", "weekly", 6)).toBe("2026-12-13");
    expect(computeNextDueDate("2026-12-31", "monthly", 31)).toBe("2027-01-28");

    expect(
      resolveTemplateInrSplits({
        amount: 1000,
        splitMethod: "percentage",
        splits: [
          { personId: "a", share: 60 },
          { personId: "b", share: 40 },
        ],
      })
    ).toEqual([
      { personId: "a", share: 600 },
      { personId: "b", share: 400 },
    ]);

    expect(
      resolveTemplateInrSplits({
        amount: 100,
        splitMethod: "shares",
        splits: [
          { personId: "a", share: 1 },
          { personId: "b", share: 2 },
        ],
      })
    ).toEqual([
      { personId: "a", share: 33.33 },
      { personId: "b", share: 66.67 },
    ]);
  });
});

describe("computeSplitPreview validation", () => {
  const ids = ["a", "b"];
  const sum = (r: ReturnType<typeof computeSplitPreview>) =>
    Math.round(r.splits.reduce((t, s) => t + s.share, 0) * 100);

  it.each([
    ["exact negative", { splitMethod: "exact", exactValues: { a: "-5", b: "15" } }],
    ["pct negative", { splitMethod: "percentage", pctValues: { a: "-50", b: "150" } }],
    ["shares negative", { splitMethod: "shares", shareValues: { a: "-1", b: "3" } }],
    ["exact abc", { splitMethod: "exact", exactValues: { a: "abc", b: "10" } }],
    ["exact 12abc", { splitMethod: "exact", exactValues: { a: "12abc", b: "-2" } }],
    ["pct 12abc", { splitMethod: "percentage", pctValues: { a: "12abc", b: "88" } }],
    ["shares 1e", { splitMethod: "shares", shareValues: { a: "1e", b: "1" } }],
  ] as const)("rejects %s", (_n, input) => {
    const r = computeSplitPreview({ activeMemberIds: ids, amount: 10, ...input });
    expect(r.isValid).toBe(false);
    expect(r.splits).toEqual([]);
  });

  it("splits 3 people equally over 100 to the cent", () => {
    const r = computeSplitPreview({ splitMethod: "equal", activeMemberIds: ["a", "b", "c"], amount: 100 });
    expect(r.isValid).toBe(true);
    expect(sum(r)).toBe(10000);
  });

  it("allocates 7 equal shares of 0.05 exactly", () => {
    const m = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`p${i}`, "1"]));
    const r = computeSplitPreview({ splitMethod: "shares", activeMemberIds: Object.keys(m), amount: 0.05, shareValues: m });
    expect(r.isValid).toBe(true);
    expect(sum(r)).toBe(5);
  });

  it.each([
    ["99.99", ["33.33", "33.33", "33.33"], true],
    ["100", ["33.33", "33.33", "33.34"], true],
    ["100.01", ["33.34", "33.34", "33.33"], true],
    ["99.98", ["33.33", "33.33", "33.32"], false],
    ["100.02", ["33.34", "33.34", "33.34"], false],
  ])("percentages summing to %s", (_n, vals, valid) => {
    const r = computeSplitPreview({
      splitMethod: "percentage",
      activeMemberIds: ["a", "b", "c"],
      amount: 100,
      pctValues: { a: vals[0], b: vals[1], c: vals[2] },
    });
    expect(r.isValid).toBe(valid);
    if (valid) expect(sum(r)).toBe(10000);
  });

  it("rejects many tiny percentages whose rounding overshoots a small amount", () => {
    const m = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`p${i}`, "1"]));
    const r = computeSplitPreview({ splitMethod: "percentage", activeMemberIds: Object.keys(m), amount: 0.5, pctValues: m });
    expect(r.isValid).toBe(false);
  });

  it("gives the last percentage member the plain remainder", () => {
    const r = computeSplitPreview({
      splitMethod: "percentage",
      activeMemberIds: ["a", "b", "c"],
      amount: 0.1,
      pctValues: { a: "33.33", b: "33.33", c: "33.34" },
    });
    expect(r.isValid).toBe(true);
    expect(sum(r)).toBe(10);
  });
});
