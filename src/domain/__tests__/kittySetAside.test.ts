import { describe, expect, it } from "vitest";
import {
  applyKittySetAside,
  computeGroupBalancesWithKitty,
  kittyNoteFor,
} from "@/domain/ledger/kitty";
import { toPaise } from "@/domain/ledger/balances";
import type { Expense } from "@/domain/types";

const group = { memberIds: ["A", "B", "C"], kittyEnabled: true, kittyHolder: "A" };

let n = 0;
const exp = (o: Partial<Expense> & Pick<Expense, "paidBy" | "amount" | "splits">): Expense => ({
  id: `e${n++}`,
  groupId: "g",
  title: "x",
  date: "2026-12-01",
  category: "other",
  splitMethod: "exact",
  createdAt: "2026-12-01T00:00:00Z",
  ...o,
});
const topup = (by: string, amount: number) =>
  exp({ paidBy: by, amount, kind: "kitty_topup", splits: [{ personId: "A", share: amount }] });
const spend = (amount: number, shares: Record<string, number>) =>
  exp({
    paidBy: "A",
    amount,
    source: "kitty",
    splits: Object.entries(shares).map(([personId, share]) => ({ personId, share })),
  });
const bal = (g: typeof group, e: Expense[]) => computeGroupBalancesWithKitty(g, e, []);

describe("applyKittySetAside", () => {
  const base = [topup("B", 3000), topup("C", 3000), spend(4500, { A: 1500, B: 1500, C: 1500 })];

  it("sets aside the remaining pool", () => {
    const { balances, kitty } = bal(group, base);
    expect(balances).toEqual({ A: -1500, B: 750, C: 750 });
    expect(kitty.setAsidePaise).toBe(150000);
    expect(kitty.stakes).toEqual([
      { personId: "B", paise: 75000 },
      { personId: "C", paise: 75000 },
    ]);
    expect(kittyNoteFor(kitty, "B")).toBe("₹750 of yours is in the kitty");
    expect(kittyNoteFor(kitty, "A")).toContain("You're holding");
  });

  it("counts the holder's own top-ups as their stake", () => {
    const { balances, kitty } = bal(group, [topup("A", 3000), topup("B", 3000), topup("C", 3000), spend(4500, { A: 1500, B: 1500, C: 1500 })]);
    expect(balances).toEqual({ A: 0, B: 0, C: 0 });
    expect(kitty.stakes.find((s) => s.personId === "A")?.paise).toBe(150000);
  });

  it("does nothing when kitty is disabled or has no holder", () => {
    expect(bal({ ...group, kittyEnabled: false }, base).balances.A).toBe(-3000);
    expect(bal({ ...group, kittyHolder: "" }, base).balances.A).toBe(-3000);
  });

  it("does nothing for a negative or empty pool", () => {
    const over = [topup("B", 1000), spend(1500, { B: 750, C: 750 })];
    expect(bal(group, over).kitty.setAsidePaise).toBe(0);
  });

  it("splits remainder paise by fractional remainder then id; sums exactly", () => {
    const e = [topup("B", 100), topup("C", 100), topup("A2", 100)];
    const g = { ...group, memberIds: ["A", "B", "C", "A2"] };
    const r = applyKittySetAside({}, g, e);
    expect(r.setAsidePaise).toBe(30000);
    expect(r.stakes.reduce((s, x) => s + x.paise, 0)).toBe(30000);

    const uneven = applyKittySetAside({}, group, [topup("B", 100), topup("C", 200.01), spend(0.01, { B: 0.01 })]);
    expect(uneven.stakes.reduce((s, x) => s + x.paise, 0)).toBe(uneven.setAsidePaise);
    const tiny = applyKittySetAside({}, { ...group, memberIds: ["A", "B", "C", "D"] }, [
      topup("B", 0.02),
      topup("C", 0.02),
      topup("D", 0.02),
      spend(0.02, { B: 0.02 }),
    ]);
    expect(tiny.setAsidePaise).toBe(4);
    expect(tiny.stakes).toEqual([
      { personId: "B", paise: 2 },
      { personId: "C", paise: 1 },
      { personId: "D", paise: 1 },
    ]);
  });

  it("a partial refund reduces that contributor's stake", () => {
    const refund = exp({
      paidBy: "A",
      amount: 500,
      kind: "kitty_refund",
      splits: [{ personId: "B", share: 500 }],
    });
    const r = applyKittySetAside({}, group, [...base, refund]);
    expect(r.setAsidePaise).toBe(100000);
    // contributions B 2500, C 3000 -> 100000 * 2500/5500 = 45454.5.., C 54545.4..
    expect(r.stakes.map((s) => s.paise)).toEqual([45455, 54545]);
  });

  it("excludes departed contributors", () => {
    const r = applyKittySetAside({}, { ...group, memberIds: ["A", "B"] }, base);
    expect(r.stakes).toEqual([{ personId: "B", paise: 150000 }]);
    expect(toPaise(1500)).toBe(150000);
  });
});
