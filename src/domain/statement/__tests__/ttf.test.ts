import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTrueType, woffToSfnt } from "@/domain/statement/pdf/ttf";

const dir = "node_modules/@fontsource/plus-jakarta-sans/files/";
const load = (name: string) =>
  new Uint8Array(readFileSync(`${dir}plus-jakarta-sans-${name}-normal.woff`));

describe("ttf reader", () => {
  it("unwraps WOFF to a TrueType sfnt", async () => {
    for (const name of ["latin-400", "latin-700", "latin-ext-400", "latin-ext-700"]) {
      const sfnt = await woffToSfnt(load(name));
      const dv = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
      expect(dv.getUint32(0)).toBe(0x00010000);
    }
  });

  it("latin-ext has the rupee sign", async () => {
    const font = await parseTrueType(load("latin-ext-400"));
    expect(font.cmap.has(0x20b9)).toBe(true);
    expect(font.unitsPerEm).toBeGreaterThanOrEqual(900);
    expect(font.unitsPerEm).toBeLessThanOrEqual(2048);
    expect(font.advances[font.cmap.get(0x20b9) ?? 0]).toBeGreaterThan(0);
  });

  it("latin has accents and basic letters with positive advances", async () => {
    for (const name of ["latin-400", "latin-700"]) {
      const font = await parseTrueType(load(name));
      for (const cp of [0x41, 0xe9]) {
        const gid = font.cmap.get(cp);
        expect(gid).toBeGreaterThan(0);
        expect(font.advances[gid ?? 0]).toBeGreaterThan(0);
      }
      expect(font.ascent).toBeGreaterThan(0);
    }
  });
});
