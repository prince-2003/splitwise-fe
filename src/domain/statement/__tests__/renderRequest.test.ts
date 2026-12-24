import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleRenderRequest } from "@/domain/statement/renderRequest";
import type { StatementFontBytes } from "@/domain/statement/statementFonts";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import { GROUP, PEOPLE, smallLedger } from "@/domain/statement/__tests__/fixtures";

const dir = "node_modules/@fontsource/plus-jakarta-sans/files/";
const read = (name: string) => new Uint8Array(readFileSync(`${dir}plus-jakarta-sans-${name}-normal.woff`));
const fonts: StatementFontBytes = {
  regular: { primary: read("latin-400"), fallback: read("latin-ext-400") },
  bold: { primary: read("latin-700"), fallback: read("latin-ext-700") },
};

const statement = () => {
  const { expenses, settlements } = smallLedger();
  return buildGroupStatement({ group: GROUP, people: PEOPLE, expenses, settlements, currentUserId: "p1" });
};

describe("handleRenderRequest", () => {
  it("returns the PDF as an ArrayBuffer", async () => {
    const res = await handleRenderRequest({ statement: statement() }, { fonts });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.bytes).toBeInstanceOf(ArrayBuffer);
    expect(new TextDecoder().decode(new Uint8Array(res.bytes, 0, 5))).toBe("%PDF-");
  });

  it("reports failures instead of throwing", async () => {
    const bad = { ...statement(), members: undefined } as unknown as ReturnType<typeof statement>;
    const res = await handleRenderRequest({ statement: bad }, { fonts });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.length).toBeGreaterThan(0);
  });
});
