import { describe, expect, it } from "vitest";
import { buildGroupCsvContent } from "@/domain/exportLedger";
import {
  computeGroupBalances,
  computeMemberSpend,
  isActiveExpense,
  countingPending,
  isAppliedSettlement,
} from "@/domain/ledger/balances";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import { GROUP, PEOPLE, smallLedger } from "@/domain/statement/__tests__/fixtures";

const NOW = new Date(2026, 11, 13, 16, 5);

function build(simplify = true) {
  const { expenses, settlements } = smallLedger();
  return {
    expenses,
    settlements,
    st: buildGroupStatement({
      group: GROUP,
      people: PEOPLE,
      expenses,
      settlements,
      currentUserId: "p1",
      simplify,
      now: NOW,
    }),
  };
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

describe("buildGroupStatement", () => {
  it("excludes pending expenses and kitty top-ups from spend", () => {
    const { st } = build();
    // e1 + e2 + e3 + e6; e4 is pending, e5 is a kitty top-up
    expect(st.totals.spend).toBeCloseTo(3000.5 + 1800 + 950.75 + 300, 2);
    expect(st.totals.expenseCount).toBe(4);
    expect(st.pending).toEqual({ count: 1, amount: 700 });
  });

  it("member nets sum to zero and match computeGroupBalances", () => {
    const { st, expenses, settlements } = build();
    const total = st.members.reduce((s, m) => s + Math.round(m.net * 100), 0);
    expect(total).toBe(0);
    const expected = computeGroupBalances(
      st.members.map((m) => m.id),
      expenses.filter(isActiveExpense),
      settlements.filter(isAppliedSettlement)
    );
    for (const m of st.members) expect(m.net).toBeCloseTo(expected[m.id] ?? 0, 2);
  });

  it("transfers settle every net (simplified and direct)", () => {
    for (const simplify of [true, false]) {
      const { st, expenses, settlements } = build(simplify);
      // Simplified transfers settle nets after the kitty set-aside (money still in the kitty stays put).
      const adjusted = computeGroupBalancesWithKitty(
        GROUP,
        expenses.filter(isActiveExpense),
        countingPending(settlements).filter(isAppliedSettlement)
      ).balances;
      const nets = new Map(st.members.map((m) => [m.id, Math.round((adjusted[m.id] ?? 0) * 100)]));
      if (simplify) {
        for (const t of st.transfers) {
          nets.set(t.from, (nets.get(t.from) ?? 0) + Math.round(t.amount * 100));
          nets.set(t.to, (nets.get(t.to) ?? 0) - Math.round(t.amount * 100));
        }
        for (const v of nets.values()) expect(v).toBe(0);
      }
      expect(st.simplified).toBe(simplify);
      expect(st.transfers.length > 0).toBe(!st.allSettled);
    }
  });

  it("carries payee UPI ids on transfers", () => {
    const { st } = build();
    const withUpi = st.transfers.filter((t) => t.toUpiId);
    for (const t of withUpi) {
      expect(PEOPLE.find((p) => p.id === t.to)?.upiId).toBe(t.toUpiId);
    }
  });

  it("category percentages add up to about 100", () => {
    const { st } = build();
    const sum = st.categories.reduce((s, c) => s + c.pct, 0);
    expect(sum).toBeGreaterThan(99.7);
    expect(sum).toBeLessThan(100.3);
    expect(st.categories[0].amount).toBeGreaterThanOrEqual(st.categories[1].amount);
  });

  it("groups rows by month in ascending order", () => {
    const { st } = build();
    expect(st.months.map((m) => m.key)).toEqual(["2026-11", "2026-12"]);
    expect(st.months[0].label).toBe("November 2026");
    expect(st.months[0].rows.map((r) => r.id)).toEqual(["e1", "e2"]);
    const dec = st.months[1].rows.map((r) => r.id);
    expect(dec).not.toContain("e4");
    expect(st.periodStart).toBe("2026-11-03");
    expect(st.periodEnd).toBe("2026-12-05");
  });

  it("lists only confirmed settlements and counts them", () => {
    const { st } = build();
    expect(st.settlements.map((s) => s.id)).toEqual(["s1"]);
    expect(st.totals.settled).toBe(500);
  });

  it("populates you and labels deleted members", () => {
    const { st } = build();
    expect(st.you?.id).toBe("p1");
    expect(st.you?.name).toContain("(you)");
    expect(st.members.find((m) => m.id === "p4")?.name).toBe("Deleted user");
    expect(st.kittyBalance).toBe(1000);
  });
});

describe("buildGroupCsvContent", () => {
  it("member columns sum to the Balance row and negatives are not prefixed", () => {
    const { expenses, settlements } = smallLedger();
    const csv = buildGroupCsvContent({
      group: GROUP,
      people: PEOPLE,
      expenses,
      settlements,
      currentUserId: "p1",
    }).replace(/^\uFEFF/, "");
    const rows = parseCsv(csv);
    const header = rows[0];
    const first = header.indexOf("Amount (INR)") + 1;
    const last = header.indexOf("Notes") - 1;
    const balance = rows.find((r) => r[1] === "Balance");
    expect(balance).toBeTruthy();
    const dataRows = rows.slice(1).filter((r) => r.length > 4 && r[0] && r[1] !== "To settle");
    for (let c = first; c <= last; c++) {
      const sum = dataRows.reduce((s, r) => s + Math.round(parseFloat(r[c] || "0") * 100), 0);
      expect(sum).toBe(Math.round(parseFloat(balance![c]) * 100));
    }
    expect(csv).not.toMatch(/'-\d/);
    expect(csv).toMatch(/,-\d+\.\d{2}/);
  });
});

describe("your share of spending", () => {
  // The same figure the group page shows: kitty top-ups and refunds are not spending.
  it("leaves kitty movements out", () => {
    const { expenses, st } = build();
    const { share, paid } = computeMemberSpend(expenses.filter((e) => e.groupId === GROUP.id));
    expect(st.yourSpend).toEqual({ share: (share.p1 ?? 0) / 100, paid: (paid.p1 ?? 0) / 100 });
    expect(st.yourSpend!.share).toBeLessThan(st.you!.share);
  });
});
