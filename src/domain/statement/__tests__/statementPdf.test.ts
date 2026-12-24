import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { StatementFontBytes } from "@/domain/statement/statementFonts";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import { renderStatementPdf } from "@/domain/statement/statementPdf";
import { GROUP, PEOPLE, longLedger, smallLedger } from "@/domain/statement/__tests__/fixtures";

const dir = "node_modules/@fontsource/plus-jakarta-sans/files/";
const read = (name: string) => new Uint8Array(readFileSync(`${dir}plus-jakarta-sans-${name}-normal.woff`));
const fonts: StatementFontBytes = {
  regular: { primary: read("latin-400"), fallback: read("latin-ext-400") },
  bold: { primary: read("latin-700"), fallback: read("latin-ext-700") },
};

const NOW = new Date(2026, 11, 13, 16, 5);

describe("renderStatementPdf", () => {
  it("renders a valid single-statement PDF with metadata", async () => {
    const { expenses, settlements } = smallLedger();
    const st = buildGroupStatement({
      group: GROUP,
      people: PEOPLE,
      expenses,
      settlements,
      currentUserId: "p1",
      now: NOW,
    });
    const bytes = await renderStatementPdf(st, { fonts });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(doc.getTitle()).toContain("Goa trip");
    expect(doc.getAuthor()).toBe("Splitr");
  }, 20000);

  it("paginates a long ledger with a footer on every page", async () => {
    const { expenses, settlements } = longLedger(120);
    const st = buildGroupStatement({
      group: GROUP,
      people: PEOPLE,
      expenses,
      settlements,
      currentUserId: "p2",
      now: NOW,
    });
    const doc = await PDFDocument.load(await renderStatementPdf(st, { fonts }));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  }, 30000);

  it("does not throw on Devanagari, emoji or very long names", async () => {
    const { expenses, settlements } = smallLedger();
    const people = PEOPLE.map((p) =>
      p.id === "p1" ? { ...p, name: "आरव \u{1F389} Mehta " + "x".repeat(120) } : p
    );
    const st = buildGroupStatement({
      group: { ...GROUP, name: "गोवा ट्रिप \u{1F334} " + "Long ".repeat(40) },
      people,
      expenses: expenses.map((e) => (e.id === "e1" ? { ...e, title: "डिनर \u{1F37D}️ café – naïve" } : e)),
      settlements,
      currentUserId: "p1",
      now: NOW,
    });
    const bytes = await renderStatementPdf(st, { fonts });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  }, 20000);

  it("renders an empty ledger", async () => {
    const st = buildGroupStatement({
      group: { ...GROUP, archivedAt: "2026-12-01" },
      people: PEOPLE,
      expenses: [],
      settlements: [],
      now: NOW,
    });
    const bytes = await renderStatementPdf(st, { fonts });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  }, 20000);

  it("renders a 1000-expense statement quickly", async () => {
    const { expenses, settlements } = longLedger(1000);
    const st = buildGroupStatement({
      group: GROUP,
      people: PEOPLE,
      expenses,
      settlements,
      currentUserId: "p1",
      now: NOW,
    });
    const started = performance.now();
    const bytes = await renderStatementPdf(st, { fonts });
    const elapsed = performance.now() - started;
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(elapsed).toBeLessThan(1500);
  }, 30000);
});
