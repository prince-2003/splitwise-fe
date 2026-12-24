import { PdfDoc, rgb, type PdfFont, type PdfPage, type RGB } from "@/domain/statement/pdf/pdfWriter";
import { loadStatementFonts, type StatementFontBytes } from "@/domain/statement/statementFonts";
import type {
  GroupStatement,
  StatementExpenseRow,
  StatementMember,
  StatementTransfer,
} from "@/domain/statement/statementModel";

/**
 * Renders a GroupStatement as a branded, multi-page A4 PDF. Pure presentation:
 * every number comes from the statement model, nothing is recomputed here.
 */

export interface RenderStatementOptions {
  /** Inject font bytes (tests); defaults to the bundled Plus Jakarta Sans files. */
  fonts?: StatementFontBytes;
}

// ---------------------------------------------------------------- palette

const hex = (value: string): RGB => {
  const n = parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const C = {
  obsidian: hex("#121316"),
  alabaster: hex("#f6f5f0"),
  stone: hex("#e6e4dc"),
  inkSecondary: hex("#464744"),
  inkMuted: hex("#757570"),
  paper2: hex("#efece4"),
  emerald: hex("#0d9458"),
  emeraldTint: hex("#eaf7f0"),
  emeraldBright: hex("#3fc38b"),
  emeraldBorder: hex("#bfe6d1"),
  success: hex("#006d3f"),
  error: hex("#b4281f"),
  errorTint: hex("#fbeceb"),
  errorBorder: hex("#f1c6c2"),
  onDarkMuted: hex("#bdbcb4"),
  white: hex("#ffffff"),
};

// ----------------------------------------------------------------- layout

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 40;
const CW = PAGE_W - 2 * M;
const FOOTER_RULE_Y = 42;
const FOOTER_TEXT_Y = 28;
const BOTTOM = 58;

// ------------------------------------------------------------- formatting

const INR = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function money(n: number, signed = false): string {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  if (v < 0) return `-₹${INR.format(-v)}`;
  return `${signed && v > 0 ? "+" : ""}₹${INR.format(v)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseYmd(ymd: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function dayMonth(ymd: string): string {
  const p = parseYmd(ymd);
  return p ? `${p.d} ${MONTHS[p.m - 1] ?? ""}` : ymd || "-";
}

function fullDate(ymd: string): string {
  const p = parseYmd(ymd);
  return p ? `${p.d} ${MONTHS[p.m - 1] ?? ""} ${p.y}` : ymd || "-";
}

function generatedLabel(d: Date): string {
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h12}:${mm} ${h < 12 ? "am" : "pm"}`;
}

// ------------------------------------------------------------ text engine

interface Face {
  font: PdfFont;
  chars: Set<number>;
}

type Align = "left" | "right" | "center";

interface TextStyle {
  size: number;
  bold?: boolean;
  color?: RGB;
  align?: Align;
}

/** Splits text into runs by which embedded face has each glyph; unknown glyphs become "?". */
class TextKit {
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

function roundRect(
  page: PdfPage,
  x: number,
  top: number,
  w: number,
  h: number,
  r: number,
  opts: { fill?: RGB; border?: RGB; borderWidth?: number }
): void {
  page.drawRoundedRect({
    x,
    top,
    width: w,
    height: h,
    radius: r,
    color: opts.fill,
    borderColor: opts.border,
    borderWidth: opts.border ? (opts.borderWidth ?? 0.75) : undefined,
  });
}

/** Splitr mark (see src/components/BrandLogo.tsx), drawn as vectors. `top` is the y of the mark's top edge. */
function drawLogo(page: PdfPage, x: number, top: number, size: number, onDark: boolean): void {
  const s = size / 32;
  roundRect(page, x, top, size, size, 8 * s, {
    fill: onDark ? C.alabaster : C.obsidian,
  });
  const half = onDark ? C.obsidian : C.alabaster;
  page.drawSvgPath(
    "M9 11.5C9 10.1193 10.1193 9 11.5 9H21.5L17.5 14.5H11.5C10.1193 14.5 9 13.3807 9 12V11.5Z",
    { x, y: top, scale: s, color: half }
  );
  page.drawSvgPath(
    "M23 20.5C23 21.8807 21.8807 23 20.5 23H10.5L14.5 17.5H20.5C21.8807 17.5 23 18.6193 23 20V20.5Z",
    { x, y: top, scale: s, color: half }
  );
  page.drawCircle({
    x: x + 21.25 * s,
    y: top - 11.75 * s,
    size: 2.1 * s,
    color: C.emerald,
  });
}

/** Small right-pointing arrow drawn as lines, so no glyph is needed. Returns its width. */
function drawArrow(page: PdfPage, x: number, yMid: number, color: RGB, len = 14): number {
  const t = 0.9;
  page.drawLine({ start: { x, y: yMid }, end: { x: x + len, y: yMid }, thickness: t, color });
  page.drawLine({
    start: { x: x + len, y: yMid },
    end: { x: x + len - 3.4, y: yMid + 2.6 },
    thickness: t,
    color,
  });
  page.drawLine({
    start: { x: x + len, y: yMid },
    end: { x: x + len - 3.4, y: yMid - 2.6 },
    thickness: t,
    color,
  });
  return len;
}

// ---------------------------------------------------------------- renderer

async function makeFace(doc: PdfDoc, bytes: Uint8Array, name: string): Promise<Face> {
  const font = await doc.embedFont(bytes, name);
  return { font, chars: new Set(font.getCharacterSet()) };
}

class StatementRenderer {
  readonly pages: PdfPage[] = [];
  page!: PdfPage;
  /** Top edge of the next element. */
  y = 0;

  private readonly doc: PdfDoc;
  private readonly t: TextKit;
  private readonly st: GroupStatement;

  constructor(doc: PdfDoc, t: TextKit, st: GroupStatement) {
    this.doc = doc;
    this.t = t;
    this.st = st;
  }

  // -- pages

  newPage(): void {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pages.push(this.page);
    if (this.pages.length === 1) {
      this.drawBand();
      return;
    }
    const top = PAGE_H - 26;
    drawLogo(this.page, M, top, 16, false);
    this.t.draw(this.page, "Splitr", M + 22, top - 12, { size: 10, bold: true });
    this.t.draw(
      this.page,
      this.t.fit(this.st.group.name, 300, 8.5),
      M + CW,
      top - 11.5,
      { size: 8.5, color: C.inkMuted, align: "right" }
    );
    this.page.drawLine({
      start: { x: M, y: top - 26 },
      end: { x: M + CW, y: top - 26 },
      thickness: 0.75,
      color: C.stone,
    });
    this.y = top - 26 - 20;
  }

  ensure(h: number): void {
    if (this.y - h < BOTTOM) this.newPage();
  }

  // -- first-page band

  private drawBand(): void {
    const { st, t, page } = this;
    const nameLines = t.wrap(st.group.name, CW, 22, true, 2);
    // eyebrow 82, name baseline 106 (+27 per extra line), subline 22 below that.
    const sublineFromTop = 106 + (nameLines.length - 1) * 27 + 22;
    const bandH = sublineFromTop + 20;
    page.drawRectangle({
      x: 0,
      y: PAGE_H - bandH,
      width: PAGE_W,
      height: bandH,
      color: C.obsidian,
    });
    page.drawRectangle({ x: 0, y: PAGE_H - bandH - 2.5, width: PAGE_W, height: 2.5, color: C.emerald });

    const logoTop = PAGE_H - 26;
    drawLogo(page, M, logoTop, 28, true);
    t.draw(page, "Splitr", M + 36, logoTop - 19, { size: 15, bold: true, color: C.alabaster });

    if (st.group.archived) {
      const label = "Archived";
      const w = t.width(label, 8, true) + 16;
      roundRect(page, M + CW - w, logoTop - 4, w, 18, 9, { border: C.onDarkMuted, borderWidth: 0.75 });
      t.draw(page, label, M + CW - w / 2, logoTop - 16, {
        size: 8,
        bold: true,
        color: C.onDarkMuted,
        align: "center",
      });
    }

    let by = PAGE_H - 82;
    t.draw(page, "GROUP STATEMENT", M, by, { size: 8, bold: true, color: C.emeraldBright });
    by -= 24;
    for (const line of nameLines) {
      t.draw(page, line, M, by, { size: 22, bold: true, color: C.alabaster });
      by -= 27;
    }
    by = PAGE_H - sublineFromTop;
    const parts = [
      st.periodStart && st.periodEnd
        ? `${fullDate(st.periodStart)} ${t.dash} ${fullDate(st.periodEnd)}`
        : "No activity yet",
      st.group.isDirect
        ? "1-on-1 ledger"
        : `${st.group.memberCount} ${st.group.memberCount === 1 ? "member" : "members"}`,
      `Generated ${generatedLabel(st.generatedAt)}`,
    ];
    t.draw(page, t.fit(parts.join("  ·  "), CW, 9), M, by, {
      size: 9,
      color: C.onDarkMuted,
    });
    this.y = PAGE_H - bandH - 2.5 - 20;
  }

  // -- shared pieces

  heading(title: string, note: string | undefined, needAfter: number): void {
    this.ensure(30 + needAfter);
    const { page, t } = this;
    page.drawRectangle({ x: M, y: this.y - 14, width: 3, height: 14, color: C.emerald });
    t.draw(page, title, M + 11, this.y - 11.5, { size: 12.5, bold: true });
    if (note) {
      t.draw(page, note, M + CW, this.y - 11, { size: 8, color: C.inkMuted, align: "right" });
    }
    this.y -= 30;
  }

  tableHeader(cols: { label: string; x: number; align?: Align }[]): void {
    const { page, t } = this;
    const h = 20;
    page.drawRectangle({ x: M, y: this.y - h, width: CW, height: h, color: C.obsidian });
    for (const c of cols) {
      t.draw(page, c.label.toUpperCase(), M + c.x, this.y - 13.2, {
        size: 7,
        bold: true,
        color: C.alabaster,
        align: c.align,
      });
    }
    this.y -= h;
  }

  /** Lays rows out top to bottom, repeating `header` after each page break. */
  rows<T>(
    items: T[],
    rowH: (item: T) => number,
    draw: (item: T, top: number, h: number, index: number) => void,
    header?: () => void,
    zebra = true
  ): void {
    items.forEach((item, i) => {
      const h = rowH(item);
      if (this.y - h < BOTTOM) {
        this.newPage();
        header?.();
      }
      if (zebra && i % 2 === 1) {
        this.page.drawRectangle({ x: M, y: this.y - h, width: CW, height: h, color: C.paper2 });
      }
      draw(item, this.y, h, i);
      this.y -= h;
    });
    // closing hairline for tables
    if (zebra) {
      this.page.drawLine({
        start: { x: M, y: this.y },
        end: { x: M + CW, y: this.y },
        thickness: 0.75,
        color: C.stone,
      });
    }
  }

  // -- sections

  summary(): void {
    const { st, t } = this;
    const gap = 10;
    const tileW = (CW - gap * 3) / 4;
    const tileH = 54;
    this.ensure(tileH + (st.you ? 62 : 0) + 24);

    const tiles: { label: string; value: string; color?: RGB; sub?: string }[] = [
      { label: "TOTAL SPEND", value: money(st.totals.spend) },
      { label: "EXPENSES", value: String(st.totals.expenseCount) },
      { label: "PER PERSON", value: money(st.totals.perHead) },
      st.allSettled
        ? { label: "STILL TO SETTLE", value: "All settled", color: C.success }
        : { label: "STILL TO SETTLE", value: money(st.totals.outstanding) },
    ];
    tiles.forEach((tile, i) => {
      const x = M + i * (tileW + gap);
      roundRect(this.page, x, this.y, tileW, tileH, 7, { fill: C.alabaster, border: C.stone });
      t.draw(this.page, tile.label, x + 12, this.y - 19, { size: 7, bold: true, color: C.inkMuted });
      let size = 15;
      while (size > 9 && t.width(tile.value, size, true) > tileW - 22) size -= 0.5;
      t.draw(this.page, tile.value, x + 12, this.y - 40, {
        size,
        bold: true,
        color: tile.color ?? C.obsidian,
      });
    });
    this.y -= tileH + 12;

    const you = st.you;
    if (you) {
      const h = 40;
      const owed = you.net > 0.004;
      const owes = you.net < -0.004;
      const accent = owed ? C.success : owes ? C.error : C.inkSecondary;
      roundRect(this.page, M, this.y, CW, h, 7, {
        fill: owed ? C.emeraldTint : owes ? C.errorTint : C.alabaster,
        border: owed ? C.emeraldBorder : owes ? C.errorBorder : C.stone,
      });
      this.page.drawRectangle({ x: M, y: this.y - h + 7, width: 3, height: h - 14, color: accent });
      const headline = owed
        ? `You are owed ${money(you.net)}`
        : owes
          ? `You owe ${money(-you.net)}`
          : "You're all square";
      t.draw(this.page, "YOUR POSITION", M + 16, this.y - 15, { size: 6.5, bold: true, color: C.inkMuted });
      t.draw(this.page, headline, M + 16, this.y - 30, { size: 12.5, bold: true, color: accent });
      t.draw(
        this.page,
        `Your share ${money(st.yourSpend?.share ?? 0)}  ·  You paid ${money(st.yourSpend?.paid ?? 0)}`,
        M + CW - 14,
        this.y - 24,
        { size: 8.5, color: C.inkSecondary, align: "right" }
      );
      this.y -= h + 12;
    }
    this.y -= 6;
  }

  settleUp(): void {
    const { st, t } = this;
    const transfers = st.transfers;
    this.heading(
      "Settle up",
      transfers.length === 0 ? undefined : st.simplified ? "Simplified to the fewest payments" : "Direct balances",
      transfers.length ? 40 : 30
    );
    if (transfers.length === 0) {
      this.ensure(30);
      roundRect(this.page, M, this.y, CW, 28, 6, { fill: C.emeraldTint, border: C.emeraldBorder });
      t.draw(this.page, "Everyone is settled up.", M + 14, this.y - 18, {
        size: 9.5,
        bold: true,
        color: C.success,
      });
      this.y -= 28 + 16;
      return;
    }
    const gap = 6;
    this.rows<StatementTransfer>(
      transfers,
      (tr) => (tr.toUpiId ? 38 : 28) + gap,
      (tr, top, h) => {
        const ch = h - gap;
        roundRect(this.page, M, top, CW, ch, 6, { fill: C.alabaster, border: C.stone });
        const baseY = tr.toUpiId ? top - 16 : top - ch / 2 - 3.5;
        const nameW = 185;
        const from = t.fit(tr.fromName, nameW, 10, true);
        const to = t.fit(tr.toName, nameW, 10, true);
        let x = M + 14;
        t.draw(this.page, from, x, baseY, { size: 10, bold: true });
        x += t.width(from, 10, true) + 9;
        x += drawArrow(this.page, x, baseY + 3.4, C.emerald) + 9;
        t.draw(this.page, to, x, baseY, { size: 10, bold: true });
        t.draw(this.page, money(tr.amount), M + CW - 14, baseY, { size: 11, bold: true, align: "right" });
        if (tr.toUpiId) {
          t.draw(this.page, t.fit(`UPI: ${tr.toUpiId}`, CW - 40, 8), M + 14, top - 29, {
            size: 8,
            color: C.inkMuted,
          });
        }
      },
      undefined,
      false
    );
    this.y -= 10;
  }

  memberBalances(): void {
    const { st, t } = this;
    const members = st.members;
    if (members.length === 0) return;
    const cols = [
      { label: "Member", x: 10 },
      { label: "Paid", x: 250, align: "right" as Align },
      { label: "Share", x: 316, align: "right" as Align },
      { label: "Sent", x: 380, align: "right" as Align },
      { label: "Received", x: 444, align: "right" as Align },
      { label: "Net", x: CW - 10, align: "right" as Align },
    ];
    this.heading("Member balances", "Net: + is owed, - owes", 20 + 26);
    const header = () => this.tableHeader(cols);
    header();
    this.rows<StatementMember>(
      members,
      () => 26,
      (m, top) => {
        const base = top - 16;
        const bold = m.isYou;
        t.draw(this.page, t.fit(m.name, 190, 9, bold), M + 10, base, { size: 9, bold });
        const num = (v: number, x: number) =>
          t.draw(this.page, money(v), M + x, base, { size: 8.5, bold, color: C.inkSecondary, align: "right" });
        num(m.paid, 250);
        num(m.share, 316);
        num(m.settledOut, 380);
        num(m.settledIn, 444);
        const net = Math.abs(m.net) < 0.005 ? 0 : m.net;
        t.draw(this.page, money(net, true), M + CW - 10, base, {
          size: 9,
          bold: true,
          color: net > 0 ? C.success : net < 0 ? C.error : C.inkMuted,
          align: "right",
        });
      },
      header
    );
    if (st.kittyBalance !== null) {
      this.y -= 12;
      t.draw(this.page, "Paid and Share in this table include money moved into and out of the kitty.", M + 10, this.y, {
        size: 7.5,
        color: C.inkMuted,
      });
    }
    this.y -= 18;
  }

  categories(): void {
    const { st, t } = this;
    if (st.categories.length === 0) return;
    this.heading("Where the money went", undefined, 30);
    this.rows(
      st.categories,
      () => 24,
      (c, top) => {
        const base = top - 15;
        t.draw(this.page, t.fit(c.label, 118, 9, true), M + 4, base, { size: 9, bold: true });
        const barX = M + 130;
        const barW = 170;
        // roundRect takes the bar's top edge; centre the 7pt bar on the label's x-height.
        roundRect(this.page, barX, top - 9, barW, 7, 3.5, { fill: C.stone });
        const w = Math.max(7, (barW * Math.min(100, c.pct)) / 100);
        roundRect(this.page, barX, top - 9, w, 7, 3.5, { fill: C.emerald });
        t.draw(this.page, `${c.count} ${c.count === 1 ? "expense" : "expenses"}`, M + 372, base, {
          size: 8,
          color: C.inkMuted,
          align: "right",
        });
        t.draw(this.page, `${c.pct.toFixed(1)}%`, M + 420, base, {
          size: 8.5,
          color: C.inkSecondary,
          align: "right",
        });
        t.draw(this.page, money(c.amount), M + CW - 4, base, { size: 9, bold: true, align: "right" });
      },
      undefined,
      false
    );
    const big = st.totals.largestExpense;
    if (big) {
      this.ensure(20);
      t.draw(
        this.page,
        t.fit(`Largest expense: ${big.title}  ·  ${money(big.amount)}  ·  ${fullDate(big.date)}`, CW - 8, 8),
        M + 4,
        this.y - 12,
        { size: 8, color: C.inkMuted }
      );
      this.y -= 20;
    }
    this.y -= 12;
  }

  expenses(): void {
    const { st, t } = this;
    if (st.months.length === 0) return;
    const hasYou = Boolean(st.you);
    const amtRight = hasYou ? CW - 98 : CW - 10;
    const descW = amtRight - 62 - 70;
    const cols = [
      { label: "Date", x: 10 },
      { label: "Description", x: 62 },
      { label: "Amount", x: amtRight, align: "right" as Align },
      ...(hasYou ? [{ label: "Your share", x: CW - 10, align: "right" as Align }] : []),
    ];
    this.heading("Expenses", undefined, 22 + 20 + 29);

    for (const month of st.months) {
      const bar = (cont: boolean) => {
        this.page.drawRectangle({ x: M, y: this.y - 22, width: CW, height: 22, color: C.emeraldTint });
        t.draw(this.page, cont ? `${month.label} (continued)` : month.label, M + 10, this.y - 14.5, {
          size: 9.5,
          bold: true,
          color: C.obsidian,
        });
        t.draw(this.page, `Spend ${money(month.spend)}`, M + CW - 10, this.y - 14.5, {
          size: 8.5,
          bold: true,
          color: C.success,
          align: "right",
        });
        this.y -= 22;
      };
      this.ensure(22 + 20 + 29);
      bar(false);
      const header = () => this.tableHeader(cols);
      header();
      this.rows<StatementExpenseRow>(
        month.rows,
        () => 29,
        (r, top) => {
          const kitty = r.kind !== "expense";
          t.draw(this.page, dayMonth(r.date), M + 10, top - 12, { size: 8.5, color: C.inkSecondary });
          t.draw(this.page, t.fit(r.title, descW, 9, true), M + 62, top - 12, { size: 9, bold: true });
          const sub =
            r.kind === "expense"
              ? r.fundedBy === "kitty"
                ? `${r.categoryLabel}  ·  Paid from kitty`
                : `${r.categoryLabel}  ·  Paid by ${r.paidByName}`
              : `${r.categoryLabel}  ·  ${r.paidByName}`;
          t.draw(this.page, t.fit(sub, descW, 7.5), M + 62, top - 22.5, { size: 7.5, color: C.inkMuted });
          t.draw(this.page, money(r.amount), M + amtRight, top - 12, {
            size: 9,
            bold: !kitty,
            color: kitty ? C.inkMuted : C.obsidian,
            align: "right",
          });
          if (hasYou) {
            t.draw(this.page, r.yourShare === null ? "—" : money(r.yourShare), M + CW - 10, top - 12, {
              size: 8.5,
              color: r.yourShare === null ? C.inkMuted : C.inkSecondary,
              align: "right",
            });
          }
        },
        () => {
          bar(true);
          header();
        }
      );
      this.y -= 12;
    }
    this.y -= 6;
  }

  payments(): void {
    const { st, t } = this;
    if (st.settlements.length === 0) return;
    const cols = [
      { label: "Date", x: 10 },
      { label: "From / To", x: 84 },
      { label: "Note", x: 300 },
      { label: "Amount", x: CW - 10, align: "right" as Align },
    ];
    this.heading("Payments", "Confirmed settlements", 20 + 26 * 2);
    const header = () => this.tableHeader(cols);
    header();
    this.rows(
      st.settlements,
      () => 26,
      (s, top) => {
        const base = top - 16;
        t.draw(this.page, fullDate(s.date), M + 10, base, { size: 8.5, color: C.inkSecondary });
        const from = t.fit(s.fromName, 92, 9, true);
        const to = t.fit(s.toName, 92, 9, true);
        let x = M + 84;
        t.draw(this.page, from, x, base, { size: 9, bold: true });
        x += t.width(from, 9, true) + 7;
        x += drawArrow(this.page, x, base + 3.1, C.emerald, 12) + 7;
        t.draw(this.page, to, x, base, { size: 9, bold: true });
        if (s.note) {
          t.draw(this.page, t.fit(s.note, CW - 300 - 90, 8), M + 300, base, { size: 8, color: C.inkMuted });
        }
        t.draw(this.page, money(s.amount), M + CW - 10, base, { size: 9, bold: true, align: "right" });
      },
      header
    );
    this.y -= 14;
  }

  notes(): void {
    const { st, t } = this;
    const lines: string[] = [];
    if (st.pending.count > 0) {
      const n = st.pending.count;
      lines.push(
        `${n} ${n === 1 ? "expense" : "expenses"} worth ${money(st.pending.amount)} ${
          n === 1 ? "is" : "are"
        } awaiting confirmation and ${n === 1 ? "is" : "are"} not included.`
      );
    }
    if (st.kittyBalance !== null) lines.push(`Kitty balance: ${money(st.kittyBalance)}`);
    if (lines.length === 0) return;
    const wrapped = lines.flatMap((l) => t.wrap(l, CW - 28, 8.5));
    const h = 16 + wrapped.length * 12;
    this.ensure(h + 4);
    roundRect(this.page, M, this.y, CW, h, 6, { fill: C.alabaster, border: C.stone });
    wrapped.forEach((line, i) => {
      t.draw(this.page, line, M + 14, this.y - 17 - i * 12, { size: 8.5, color: C.inkSecondary });
    });
    this.y -= h + 4;
  }

  footers(): void {
    const total = this.pages.length;
    this.pages.forEach((page, i) => {
      page.drawLine({
        start: { x: M, y: FOOTER_RULE_Y },
        end: { x: M + CW, y: FOOTER_RULE_Y },
        thickness: 0.75,
        color: C.stone,
      });
      const right = `Page ${i + 1} of ${total}`;
      const rw = this.t.width(right, 7.5);
      this.t.draw(
        page,
        this.t.fit(`Splitr  ·  Group statement  ·  ${this.st.group.name}`, CW - rw - 16, 7.5),
        M,
        FOOTER_TEXT_Y,
        { size: 7.5, color: C.inkMuted }
      );
      this.t.draw(page, right, M + CW, FOOTER_TEXT_Y, { size: 7.5, color: C.inkMuted, align: "right" });
    });
  }
}

export async function renderStatementPdf(
  statement: GroupStatement,
  options: RenderStatementOptions = {}
): Promise<Uint8Array> {
  const bytes = options.fonts ?? (await loadStatementFonts());
  const doc = new PdfDoc();

  // Sequential so font resource names (F1..F4) are deterministic.
  const regP = await makeFace(doc, bytes.regular.primary, "PlusJakartaSans-Regular");
  const regF = await makeFace(doc, bytes.regular.fallback, "PlusJakartaSans-Regular-Ext");
  const boldP = await makeFace(doc, bytes.bold.primary, "PlusJakartaSans-Bold");
  const boldF = await makeFace(doc, bytes.bold.fallback, "PlusJakartaSans-Bold-Ext");
  const kit = new TextKit([regP, regF], [boldP, boldF]);

  doc.setTitle(`${kit.clean(statement.group.name)} - Splitr statement`);
  doc.setAuthor("Splitr");
  doc.setCreator("Splitr");
  doc.setProducer("Splitr");
  doc.setSubject("Group statement");
  doc.setCreationDate(statement.generatedAt);
  doc.setModificationDate(statement.generatedAt);

  const r = new StatementRenderer(doc, kit, statement);
  r.newPage();
  r.summary();
  r.settleUp();
  r.memberBalances();
  r.categories();
  r.expenses();
  r.payments();
  r.notes();
  r.footers();

  return doc.save();
}
