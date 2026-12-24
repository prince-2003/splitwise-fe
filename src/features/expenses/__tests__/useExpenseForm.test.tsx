import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useExpenseForm,
  type ExpenseFormPrefill,
  type UseExpenseFormOptions,
} from "@/features/expenses/useExpenseForm";
import { STORAGE_KEYS, writeDraft } from "@/lib/storageConstants";
import type { Expense, Group, Person } from "@/domain/types";

// Records what the form starts with and what it saves, for every way of opening it.
const people: Person[] = ["Asha", "Bala", "Chitra"].map((name, i) => ({
  id: `u${i + 1}`,
  name,
  email: `${name}@example.com`,
}));
const groups: Group[] = [
  { id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2", "u3"] },
  { id: "g2", name: "Flat", category: "home", memberIds: ["u1", "u2"], kittyEnabled: true, kittyHolder: "u2" },
];
const token = { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" };
const tokens = { g1: token, g2: token };
const expense: Expense = {
  id: "e1",
  groupId: "g1",
  title: "Dinner",
  amount: 90,
  paidBy: "u2",
  date: "2026-03-04",
  category: "food",
  splitMethod: "exact",
  createdAt: "2026-03-04T10:00:00Z",
  notes: "late",
  splits: [
    { personId: "u1", share: 60 },
    { personId: "u2", share: 30 },
  ],
};

function open(extra: Partial<UseExpenseFormOptions> = {}) {
  const onSave = vi.fn(async () => {});
  const onClose = vi.fn();
  const options: UseExpenseFormOptions = {
    isOpen: true,
    activeGroupId: "g1",
    groups,
    people,
    currentUserId: "u1",
    tokens,
    onSave,
    onClose,
    ...extra,
  };
  const hook = renderHook(() => useExpenseForm(options));
  return { ...hook, onSave, onClose };
}

const state = (f: ReturnType<typeof useExpenseForm>) => ({
  groupId: f.groupId,
  title: f.title,
  amount: f.amountStr,
  paidBy: f.paidBy,
  category: f.category,
  date: f.expenseDate,
  notes: f.notes,
  kind: f.kind,
  source: f.source,
  repeat: `${f.repeatMonthly}/${f.cadence}`,
  method: f.splitMethod,
  included: f.included,
  exact: f.exactValues,
  exactTyped: f.exactTyped,
  pct: f.pctValues,
  pctTyped: f.pctTyped,
  shares: f.shareValues,
  label: f.splitPreview.statusLabel,
});

const splits = [
  { personId: "u1", share: 40 },
  { personId: "u2", share: 60 },
];

describe("expense form starting values", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-06T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("new expense", () => expect(state(open().result.current)).toMatchSnapshot());

  it("editing", () =>
    expect(state(open({ editingExpense: expense }).result.current)).toMatchSnapshot());

  it("adds up a person the stored split lists twice", () => {
    const splits = [
      { personId: "u1", share: 20.1 },
      { personId: "u2", share: 50 },
      { personId: "u1", share: 19.9 },
    ];
    const { result } = open({ editingExpense: { ...expense, splits } });
    expect(result.current.exactValues).toMatchObject({ u1: "40", u2: "50" });
  });

  it.each<[string, ExpenseFormPrefill]>([
    ["100% to one person", { groupId: "g1", title: "Top up", amount: 50, split100ToPersonId: "u2" }],
    ["percentage", { splits, splitMethod: "percentage", title: "Cab" }],
    ["shares", { splits, splitMethod: "shares" }],
    ["equal", { splits, splitMethod: "equal", amount: 100 }],
    ["exact", { splits, amount: 100, paidBy: "u2", notes: "n" }],
    ["no splits", { groupId: "g2", kind: "kitty_topup", source: "personal" }],
  ])("prefill: %s", (_name, prefill) =>
    expect(state(open({ prefill }).result.current)).toMatchSnapshot());

  it("restores a draft saved before exactTyped and pctTyped existed", () => {
    writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, {
      userId: "u1",
      mode: "new",
      editingExpenseId: null,
      groupId: "gone",
      title: "Old draft",
      amountStr: "12",
      paidBy: "",
      splitMethod: "percentage",
      included: { u1: true, u2: true },
      exactValues: { u1: "5" },
      pctValues: { u1: "70", u2: "30" },
      shareValues: {},
      updatedAt: Date.now(),
    });
    expect(state(open().result.current)).toMatchSnapshot();
  });

  it("kitty top up gives it all to the holder", () => {
    const { result } = open({ activeGroupId: "g2" });
    act(() => result.current.selectKittyMode("kitty_topup"));
    expect(state(result.current)).toMatchSnapshot();
  });

  it.each(["percentage", "shares", "exact"] as const)("saves a repeating %s split", async (method) => {
    const { result, onSave, onClose } = open();
    act(() => result.current.setTitle(" Rent "));
    act(() => result.current.handleAmountChange("100"));
    act(() => result.current.handleTabChange(method));
    act(() => result.current.setRepeatMonthly(true));
    await act(() => result.current.handleSubmit());
    expect(onSave.mock.calls).toMatchSnapshot();
    expect(onClose).toHaveBeenCalled();
  });
});
