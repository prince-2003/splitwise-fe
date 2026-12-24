import { PdfDoc, type PdfFont, type PdfPage, type RGB } from "@/domain/statement/pdf/pdfWriter";
import { C } from "@/domain/statement/layout/theme";

interface Face {
  font: PdfFont;
  chars: Set<number>;
}

export type Align = "left" | "right" | "center";

interface TextStyle {
  size: number;
  bold?: boolean;
  color?: RGB;
  align?: Align;
}

/** Splits text into runs by which embedded face has each glyph; unknown glyphs become "?". */
export class TextKit {
  readonly ellipsis: string;
  readonly dash: string;

  private readonly regular: Face[];
  private readonly bold: Face[];

  constructor(regular: Face[], bold: Face[]) {
    this.regular = regular;
    this.bold = bold;
    this.ellipsis = regular[0].chars.has(0x2026) ? "…" : "...";
    this.dash = regular[0].chars.has(0x2013) ? "–" : "-";
  }

  clean(text: string): string {
    return text
      .normalize("NFC")
      .replace(/\u200B|\u200C|\u200D|\u2060|\uFE0E|\uFE0F/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  private runs(text: string, bold: boolean): { text: string; font: PdfFont }[] {
    const faces = bold ? this.bold : this.regular;
    const out: { text: string; font: PdfFont }[] = [];
    for (const ch of this.clean(text)) {
      let cp = ch.codePointAt(0) ?? 63;
      let face = faces.find((f) => f.chars.has(cp));
      if (!face) {
        cp = 63;
        face = faces[0];
      }
      const piece = cp === 63 ? "?" : ch;
      const last = out[out.length - 1];
      if (last && last.font === face.font) last.text += piece;
      else out.push({ text: piece, font: face.font });
    }
    return out;
  }

  width(text: string, size: number, bold = false): number {
    let w = 0;
    for (const run of this.runs(text, bold)) {
      w += run.font.widthOfTextAtSize(run.text, size);
    }
    return w;
  }

  draw(page: PdfPage, text: string, x: number, y: number, style: TextStyle): void {
    const { size, bold = false, color = C.obsidian, align = "left" } = style;
    const runs = this.runs(text, bold);
    const total = runs.reduce((s, r) => s + r.font.widthOfTextAtSize(r.text, size), 0);
    let cx = align === "right" ? x - total : align === "center" ? x - total / 2 : x;
    for (const run of runs) {
      page.drawText(run.text, { x: cx, y, size, font: run.font, color });
      cx += run.font.widthOfTextAtSize(run.text, size);
    }
  }

  /** Truncates with an ellipsis so the text fits maxWidth. */
  fit(text: string, maxWidth: number, size: number, bold = false): string {
    const t = this.clean(text);
    if (this.width(t, size, bold) <= maxWidth) return t;
    const chars = [...t];
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const candidate = chars.slice(0, mid).join("").trimEnd() + this.ellipsis;
      if (this.width(candidate, size, bold) <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return chars.slice(0, lo).join("").trimEnd() + this.ellipsis;
  }

  /** Greedy word wrap, hard-breaking over-long words, ellipsis if maxLines is exceeded. */
  wrap(text: string, maxWidth: number, size: number, bold = false, maxLines = 99): string[] {
    const words = this.clean(text).split(" ").filter(Boolean);
    const lines: string[] = [];
    let cur = "";
    for (let word of words) {
      const trial = cur ? `${cur} ${word}` : word;
      if (this.width(trial, size, bold) <= maxWidth) {
        cur = trial;
        continue;
      }
      if (cur) lines.push(cur);
      cur = "";
      while (this.width(word, size, bold) > maxWidth && [...word].length > 1) {
        const chars = [...word];
        let n = chars.length - 1;
        while (n > 1 && this.width(chars.slice(0, n).join(""), size, bold) > maxWidth) n--;
        lines.push(chars.slice(0, n).join(""));
        word = chars.slice(n).join("");
      }
      cur = word;
    }
    if (cur) lines.push(cur);
    if (lines.length === 0) return [""];
    if (lines.length > maxLines) {
      const kept = lines.slice(0, maxLines);
      kept[maxLines - 1] = this.fit(
        `${lines[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`,
        maxWidth,
        size,
        bold
      );
      return kept;
    }
    return lines;
  }
}

// ---------------------------------------------------------- vector helpers

export async function makeFace(doc: PdfDoc, bytes: Uint8Array, name: string): Promise<Face> {
  const font = await doc.embedFont(bytes, name);
  return { font, chars: new Set(font.getCharacterSet()) };
}
