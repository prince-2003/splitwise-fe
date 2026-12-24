import { bytesStream, parseTrueType, type TrueTypeFont } from "@/domain/statement/pdf/ttf";

/**
 * A small PDF 1.7 writer covering exactly what the statement draws: text in
 * embedded TrueType fonts (Type0 / Identity-H, with a ToUnicode map so text
 * stays selectable and searchable), filled/stroked rectangles, lines, simple
 * SVG paths and circles, plus document metadata.
 *
 * The drawing API mirrors the subset of pdf-lib the renderer used, so layout
 * code reads the same. Coordinates are PDF points with the origin bottom-left.
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export const rgb = (r: number, g: number, b: number): RGB => ({ r, g, b });

const num = (n: number): string => {
  if (!Number.isFinite(n)) return "0";
  const s = (Math.round(n * 1000) / 1000).toString();
  return s === "-0" ? "0" : s;
};

const fillOp = (c: RGB) => `${num(c.r)} ${num(c.g)} ${num(c.b)} rg`;
const strokeOp = (c: RGB) => `${num(c.r)} ${num(c.g)} ${num(c.b)} RG`;

const hex4 = (n: number) => n.toString(16).padStart(4, "0");

/** UTF-16BE hex string with BOM, the safe way to store non-ASCII metadata. */
function utf16Hex(text: string): string {
  let out = "<FEFF";
  for (let i = 0; i < text.length; i++) out += hex4(text.charCodeAt(i));
  return `${out}>`;
}

function pdfDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `(D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z)`;
}

// Everything written as text is ASCII (glyphs and metadata are hex-encoded).
const encoder = new TextEncoder();
const ascii = (s: string) => encoder.encode(s);

async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = bytesStream(data).pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ------------------------------------------------------------------ fonts

export class PdfFont {
  readonly name: string;
  readonly ttf: TrueTypeFont;
  readonly resourceName: string;
  /** Glyph id -> code point, for ToUnicode and /W. */
  readonly used = new Map<number, number>();
  private readonly widthCache = new Map<string, number>();
  private readonly scale: number;

  constructor(ttf: TrueTypeFont, name: string, resourceName: string) {
    this.ttf = ttf;
    this.name = name.replace(/[^A-Za-z0-9-]/g, "");
    this.resourceName = resourceName;
    this.scale = 1000 / ttf.unitsPerEm;
  }

  getCharacterSet(): number[] {
    return [...this.ttf.cmap.keys()];
  }

  hasGlyph(cp: number): boolean {
    return this.ttf.cmap.has(cp);
  }

  /** Width in PDF glyph space (1/1000 em) of one code point. */
  private advance(cp: number): number {
    const gid = this.ttf.cmap.get(cp) ?? 0;
    return (this.ttf.advances[gid] ?? 0) * this.scale;
  }

  widthOfTextAtSize(text: string, size: number): number {
    let units = this.widthCache.get(text);
    if (units === undefined) {
      units = 0;
      for (const ch of text) units += this.advance(ch.codePointAt(0) ?? 0);
      if (this.widthCache.size < 5000) this.widthCache.set(text, units);
    }
    return (units * size) / 1000;
  }

  /** Hex glyph string for Tj, recording which glyphs the document uses. */
  encode(text: string): string {
    let out = "<";
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      const gid = this.ttf.cmap.get(cp) ?? 0;
      if (gid !== 0 && !this.used.has(gid)) this.used.set(gid, cp);
      out += hex4(gid);
    }
    return `${out}>`;
  }
}

// ------------------------------------------------------------------ pages

export class PdfPage {
  readonly width: number;
  readonly height: number;
  readonly ops: string[] = [];

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  drawText(text: string, o: { x: number; y: number; size: number; font: PdfFont; color?: RGB }): void {
    if (!text) return;
    this.ops.push(
      `BT ${fillOp(o.color ?? rgb(0, 0, 0))} /${o.font.resourceName} ${num(o.size)} Tf ${num(o.x)} ${num(o.y)} Td ${o.font.encode(text)} Tj ET`
    );
  }

  drawRectangle(o: {
    x: number;
    y: number;
    width: number;
    height: number;
    color?: RGB;
    borderColor?: RGB;
    borderWidth?: number;
  }): void {
    this.paint(`${num(o.x)} ${num(o.y)} ${num(o.width)} ${num(o.height)} re`, o.color, o.borderColor, o.borderWidth);
  }

  drawLine(o: { start: { x: number; y: number }; end: { x: number; y: number }; thickness?: number; color?: RGB }): void {
    this.ops.push(
      `q ${strokeOp(o.color ?? rgb(0, 0, 0))} ${num(o.thickness ?? 1)} w ${num(o.start.x)} ${num(o.start.y)} m ${num(o.end.x)} ${num(o.end.y)} l S Q`
    );
  }

  drawCircle(o: { x: number; y: number; size: number; color?: RGB; borderColor?: RGB; borderWidth?: number }): void {
    const { x, y, size: r } = o;
    const k = r * 0.5522847498;
    const path = [
      `${num(x + r)} ${num(y)} m`,
      `${num(x + r)} ${num(y + k)} ${num(x + k)} ${num(y + r)} ${num(x)} ${num(y + r)} c`,
      `${num(x - k)} ${num(y + r)} ${num(x - r)} ${num(y + k)} ${num(x - r)} ${num(y)} c`,
      `${num(x - r)} ${num(y - k)} ${num(x - k)} ${num(y - r)} ${num(x)} ${num(y - r)} c`,
      `${num(x + k)} ${num(y - r)} ${num(x + r)} ${num(y - k)} ${num(x + r)} ${num(y)} c h`,
    ].join(" ");
    this.paint(path, o.color, o.borderColor, o.borderWidth);
  }

  /** Rounded rectangle whose TOP-left corner is (x, top), matching the renderer's convention. */
  drawRoundedRect(o: {
    x: number;
    top: number;
    width: number;
    height: number;
    radius: number;
    color?: RGB;
    borderColor?: RGB;
    borderWidth?: number;
  }): void {
    const { x, width: w, height: h } = o;
    const y = o.top - h;
    const r = Math.max(0, Math.min(o.radius, w / 2, h / 2));
    const k = r * 0.5522847498;
    const path = [
      `${num(x + r)} ${num(y)} m`,
      `${num(x + w - r)} ${num(y)} l`,
      `${num(x + w - r + k)} ${num(y)} ${num(x + w)} ${num(y + r - k)} ${num(x + w)} ${num(y + r)} c`,
      `${num(x + w)} ${num(y + h - r)} l`,
      `${num(x + w)} ${num(y + h - r + k)} ${num(x + w - r + k)} ${num(y + h)} ${num(x + w - r)} ${num(y + h)} c`,
      `${num(x + r)} ${num(y + h)} l`,
      `${num(x + r - k)} ${num(y + h)} ${num(x)} ${num(y + h - r + k)} ${num(x)} ${num(y + h - r)} c`,
      `${num(x)} ${num(y + r)} l`,
      `${num(x)} ${num(y + r - k)} ${num(x + r - k)} ${num(y)} ${num(x + r)} ${num(y)} c h`,
    ].join(" ");
    this.paint(path, o.color, o.borderColor, o.borderWidth);
  }

  /**
   * Absolute SVG path subset (M L H V C Z), SVG y-down, placed with its origin at
   * (x, y) and scaled, like pdf-lib's drawSvgPath.
   */
  drawSvgPath(d: string, o: { x: number; y: number; scale?: number; color?: RGB; borderColor?: RGB; borderWidth?: number }): void {
    const s = o.scale ?? 1;
    const X = (v: number) => num(o.x + v * s);
    const Y = (v: number) => num(o.y - v * s);
    const tokens = d.match(/[MLHVCZmlhvcz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
    const out: string[] = [];
    let cx = 0;
    let cy = 0;
    let cmd = "";
    let i = 0;
    const next = () => Number(tokens[i++]);
    while (i < tokens.length) {
      if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
      switch (cmd) {
        case "M":
          cx = next();
          cy = next();
          out.push(`${X(cx)} ${Y(cy)} m`);
          cmd = "L";
          break;
        case "L":
          cx = next();
          cy = next();
          out.push(`${X(cx)} ${Y(cy)} l`);
          break;
        case "H":
          cx = next();
          out.push(`${X(cx)} ${Y(cy)} l`);
          break;
        case "V":
          cy = next();
          out.push(`${X(cx)} ${Y(cy)} l`);
          break;
        case "C": {
          const [x1, y1, x2, y2, x3, y3] = [next(), next(), next(), next(), next(), next()];
          out.push(`${X(x1)} ${Y(y1)} ${X(x2)} ${Y(y2)} ${X(x3)} ${Y(y3)} c`);
          cx = x3;
          cy = y3;
          break;
        }
        case "Z":
        case "z":
          out.push("h");
          break;
        default:
          throw new Error(`Unsupported SVG path command: ${cmd}`);
      }
    }
    this.paint(out.join(" "), o.color, o.borderColor, o.borderWidth);
  }

  private paint(path: string, fill?: RGB, stroke?: RGB, strokeWidth?: number): void {
    if (!fill && !stroke) return;
    const parts = ["q"];
    if (fill) parts.push(fillOp(fill));
    if (stroke) parts.push(strokeOp(stroke), `${num(strokeWidth ?? 1)} w`);
    parts.push(path, fill && stroke ? "B" : fill ? "f" : "S", "Q");
    this.ops.push(parts.join(" "));
  }
}

// --------------------------------------------------------------- document

interface Info {
  Title?: string;
  Author?: string;
  Subject?: string;
  Creator?: string;
  Producer?: string;
  CreationDate?: Date;
  ModDate?: Date;
}

export class PdfDoc {
  private readonly pages: PdfPage[] = [];
  private readonly fonts: PdfFont[] = [];
  private readonly info: Info = {};

  addPage([width, height]: [number, number]): PdfPage {
    const page = new PdfPage(width, height);
    this.pages.push(page);
    return page;
  }

  getPageCount(): number {
    return this.pages.length;
  }

  /** Embeds a WOFF 1.0 or TTF font (whole; pass already-small subsets). */
  async embedFont(bytes: Uint8Array, postScriptName = "Font"): Promise<PdfFont> {
    const font = new PdfFont(await parseTrueType(bytes), postScriptName, `F${this.fonts.length + 1}`);
    this.fonts.push(font);
    return font;
  }

  setTitle(v: string) { this.info.Title = v; }
  setAuthor(v: string) { this.info.Author = v; }
  setSubject(v: string) { this.info.Subject = v; }
  setCreator(v: string) { this.info.Creator = v; }
  setProducer(v: string) { this.info.Producer = v; }
  setCreationDate(v: Date) { this.info.CreationDate = v; }
  setModificationDate(v: Date) { this.info.ModDate = v; }

  async save(): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    const offsets: number[] = [];
    let length = 0;
    const push = (b: Uint8Array) => {
      chunks.push(b);
      length += b.length;
    };
    push(ascii("%PDF-1.7\n"));
    // Binary marker comment so transfer tools treat the file as binary.
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    let nextId = 1;
    const alloc = () => nextId++;
    const writeObj = (id: number, body: string) => {
      offsets[id] = length;
      push(ascii(`${id} 0 obj\n${body}\nendobj\n`));
    };
    const writeStream = async (id: number, dict: string, data: Uint8Array, compress = true) => {
      const packed = compress ? await deflate(data) : null;
      const bytes = packed && packed.length < data.length ? packed : data;
      const filter = bytes === data ? "" : " /Filter /FlateDecode";
      offsets[id] = length;
      push(ascii(`${id} 0 obj\n<< ${dict}${filter} /Length ${bytes.length} >>\nstream\n`));
      push(bytes);
      push(ascii("\nendstream\nendobj\n"));
    };

    const catalogId = alloc();
    const pagesId = alloc();
    const infoId = alloc();
    const fontIds = this.fonts.map(() => alloc());
    const pageIds = this.pages.map(() => ({ page: alloc(), content: alloc() }));

    writeObj(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    writeObj(
      pagesId,
      `<< /Type /Pages /Kids [${pageIds.map((p) => `${p.page} 0 R`).join(" ")}] /Count ${this.pages.length} >>`
    );

    const infoParts: string[] = [];
    for (const key of ["Title", "Author", "Subject", "Creator", "Producer"] as const) {
      const v = this.info[key];
      if (v) infoParts.push(`/${key} ${utf16Hex(v)}`);
    }
    if (this.info.CreationDate) infoParts.push(`/CreationDate ${pdfDate(this.info.CreationDate)}`);
    if (this.info.ModDate) infoParts.push(`/ModDate ${pdfDate(this.info.ModDate)}`);
    writeObj(infoId, `<< ${infoParts.join(" ")} >>`);

    const fontResources = this.fonts.map((f, i) => `/${f.resourceName} ${fontIds[i]} 0 R`).join(" ");
    for (let i = 0; i < this.pages.length; i++) {
      const page = this.pages[i];
      const ids = pageIds[i];
      writeObj(
        ids.page,
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] /Resources << /Font << ${fontResources} >> >> /Contents ${ids.content} 0 R >>`
      );
      await writeStream(ids.content, "", ascii(page.ops.join("\n")));
    }

    // Fonts last: their /W and ToUnicode cover only the glyphs pages actually used.
    for (let i = 0; i < this.fonts.length; i++) {
      await this.writeFont(this.fonts[i], fontIds[i], alloc, writeObj, writeStream);
    }

    const xrefAt = length;
    const count = nextId;
    let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let id = 1; id < count; id++) {
      xref += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
    }
    push(ascii(xref));
    push(
      ascii(`trailer\n<< /Size ${count} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`)
    );

    const out = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }

  private async writeFont(
    font: PdfFont,
    id: number,
    alloc: () => number,
    writeObj: (id: number, body: string) => void,
    writeStream: (id: number, dict: string, data: Uint8Array) => Promise<void>
  ): Promise<void> {
    const { ttf } = font;
    const k = 1000 / ttf.unitsPerEm;
    const cidId = alloc();
    const descId = alloc();
    const fileId = alloc();
    const toUniId = alloc();

    writeObj(
      id,
      `<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H /DescendantFonts [${cidId} 0 R] /ToUnicode ${toUniId} 0 R >>`
    );

    const gids = [...font.used.keys()].sort((a, b) => a - b);
    const widths = gids.map((g) => `${g} [${Math.round((ttf.advances[g] ?? 0) * k)}]`).join(" ");
    writeObj(
      cidId,
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descId} 0 R /DW ${Math.round((ttf.advances[0] ?? 0) * k)} /W [${widths}] /CIDToGIDMap /Identity >>`
    );

    const [x0, y0, x1, y1] = ttf.bbox.map((v) => Math.round(v * k));
    writeObj(
      descId,
      `<< /Type /FontDescriptor /FontName /${font.name} /Flags 32 /FontBBox [${x0} ${y0} ${x1} ${y1}] /ItalicAngle ${num(ttf.italicAngle)} /Ascent ${Math.round(ttf.ascent * k)} /Descent ${Math.round(ttf.descent * k)} /CapHeight ${Math.round(ttf.capHeight * k)} /StemV 80 /FontFile2 ${fileId} 0 R >>`
    );
    await writeStream(fileId, `/Length1 ${ttf.sfnt.length}`, ttf.sfnt);

    const lines: string[] = [];
    for (let i = 0; i < gids.length; i += 100) {
      const block = gids.slice(i, i + 100);
      lines.push(`${block.length} beginbfchar`);
      for (const g of block) {
        const cp = font.used.get(g) ?? 0xfffd;
        const s = String.fromCodePoint(cp);
        let u = "";
        for (let j = 0; j < s.length; j++) u += hex4(s.charCodeAt(j));
        lines.push(`<${hex4(g)}> <${u}>`);
      }
      lines.push("endbfchar");
    }
    const cmap = [
      "/CIDInit /ProcSet findresource begin",
      "12 dict begin",
      "begincmap",
      "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
      "/CMapName /Adobe-Identity-UCS def",
      "/CMapType 2 def",
      "1 begincodespacerange",
      "<0000> <FFFF>",
      "endcodespacerange",
      ...lines,
      "endcmap",
      "CMapName currentdict /CMap defineresource pop",
      "end",
      "end",
    ].join("\n");
    await writeStream(toUniId, "", ascii(cmap));
  }
}
