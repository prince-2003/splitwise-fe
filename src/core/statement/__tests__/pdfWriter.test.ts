import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { PdfDoc, rgb } from "@/domain/statement/pdf/pdfWriter";

const font400 = new Uint8Array(
  readFileSync("node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff")
);

async function tinyDoc(): Promise<Uint8Array> {
  const doc = new PdfDoc();
  const font = await doc.embedFont(font400, "Test-Regular");
  doc.setTitle("Tiny test");
  doc.setAuthor("Splitr");
  doc.setCreationDate(new Date(2026, 0, 2));
  const page = doc.addPage([595, 842]);
  page.drawText("Hello café", { x: 40, y: 780, size: 14, font, color: rgb(0, 0, 0) });
  page.drawRectangle({ x: 40, y: 700, width: 100, height: 40, color: rgb(0.9, 0.9, 0.9) });
  page.drawRoundedRect({ x: 160, top: 740, width: 100, height: 40, radius: 8, color: rgb(0.1, 0.5, 0.3) });
  page.drawCircle({ x: 300, y: 720, size: 12, color: rgb(1, 0, 0) });
  page.drawSvgPath("M0 0 L10 0 L10 10 Z", { x: 340, y: 740, color: rgb(0, 0, 1) });
  page.drawLine({ start: { x: 40, y: 680 }, end: { x: 300, y: 680 }, thickness: 1, color: rgb(0, 0, 0) });
  doc.addPage([595, 842]).drawText("Page two", { x: 40, y: 780, size: 12, font });
  return doc.save();
}

describe("PdfDoc", () => {
  it("produces a document pdf-lib can load", async () => {
    const bytes = await tinyDoc();
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getTitle()).toBe("Tiny test");
    expect(loaded.getAuthor()).toBe("Splitr");
  });

  it("has a header, trailer and a correct xref table", async () => {
    const bytes = await tinyDoc();
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF-1.7")).toBe(true);
    expect(text.endsWith("%%EOF\n")).toBe(true);

    const startxref = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    const m = /^xref\s+0 (\d+)\s*\n([\s\S]*?)trailer/.exec(text.slice(startxref));
    expect(m).not.toBeNull();
    const count = Number(m?.[1]);
    const entries = (m?.[2] ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    expect(entries.length).toBe(count);
    for (let n = 1; n < count; n++) {
      const [offset, , kind] = entries[n].split(/\s+/);
      expect(kind).toBe("n");
      const at = Number(offset);
      expect(text.slice(at, at + String(n).length + 6)).toBe(`${n} 0 obj`);
    }
  });
});
