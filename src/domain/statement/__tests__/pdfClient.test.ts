import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import { GROUP, PEOPLE, smallLedger } from "@/domain/statement/__tests__/fixtures";

vi.mock("@/domain/statement/statementFonts", () => {
  const dir = "node_modules/@fontsource/plus-jakarta-sans/files/";
  const read = (name: string) =>
    new Uint8Array(readFileSync(`${dir}plus-jakarta-sans-${name}-normal.woff`));
  return {
    loadStatementFonts: async () => ({
      regular: { primary: read("latin-400"), fallback: read("latin-ext-400") },
      bold: { primary: read("latin-700"), fallback: read("latin-ext-700") },
    }),
  };
});

describe("renderStatementInWorker", () => {
  it("falls back to the main thread when Worker is unavailable", async () => {
    expect(typeof Worker).toBe("undefined");
    const { renderStatementInWorker } = await import("@/domain/statement/pdfClient");
    const { expenses, settlements } = smallLedger();
    const st = buildGroupStatement({
      group: GROUP,
      people: PEOPLE,
      expenses,
      settlements,
      currentUserId: "p1",
    });
    const bytes = await renderStatementInWorker(st);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  }, 20000);
});
