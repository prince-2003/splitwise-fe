/**
 * Minimal TrueType reader for PDF embedding: unwraps WOFF 1.0, then reads only
 * what a PDF needs (glyph ids, advance widths, a few metrics). No shaping, no
 * subsetting: the app's font files are already small per-script subsets.
 */

export interface TrueTypeFont {
  /** Plain sfnt (TrueType) bytes, ready for /FontFile2. */
  sfnt: Uint8Array;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: [number, number, number, number];
  italicAngle: number;
  /** Unicode code point -> glyph id. */
  cmap: Map<number, number>;
  /** Advance width (font units) by glyph id. */
  advances: Uint16Array;
}

const tag = (dv: DataView, off: number) =>
  String.fromCharCode(dv.getUint8(off), dv.getUint8(off + 1), dv.getUint8(off + 2), dv.getUint8(off + 3));

/** One-chunk byte stream (Blob.stream() is missing in some test DOMs). */
export function bytesStream(data: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  });
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  // WOFF tables are zlib streams, which is what "deflate" means for DecompressionStream.
  const stream = bytesStream(data).pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** WOFF 1.0 -> sfnt. Returns the input untouched when it is already a TTF/OTF. */
export async function woffToSfnt(input: Uint8Array): Promise<Uint8Array> {
  const dv = new DataView(input.buffer, input.byteOffset, input.byteLength);
  if (tag(dv, 0) !== "wOFF") return input;
  const flavor = dv.getUint32(4);
  const numTables = dv.getUint16(12);

  const tables: { tag: number; checksum: number; data: Uint8Array }[] = [];
  for (let i = 0; i < numTables; i++) {
    const e = 44 + i * 20;
    const offset = dv.getUint32(e + 4);
    const compLength = dv.getUint32(e + 8);
    const origLength = dv.getUint32(e + 12);
    const raw = input.subarray(offset, offset + compLength);
    tables.push({
      tag: dv.getUint32(e),
      checksum: dv.getUint32(e + 16),
      data: compLength < origLength ? await inflate(raw) : raw,
    });
  }
  tables.sort((a, b) => a.tag - b.tag);

  const headerLen = 12 + numTables * 16;
  const total = tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), headerLen);
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  let pow = 1;
  let log = 0;
  while (pow * 2 <= numTables) {
    pow *= 2;
    log++;
  }
  ov.setUint32(0, flavor);
  ov.setUint16(4, numTables);
  ov.setUint16(6, pow * 16);
  ov.setUint16(8, log);
  ov.setUint16(10, numTables * 16 - pow * 16);
  let cursor = headerLen;
  tables.forEach((t, i) => {
    const r = 12 + i * 16;
    ov.setUint32(r, t.tag);
    ov.setUint32(r + 4, t.checksum);
    ov.setUint32(r + 8, cursor);
    ov.setUint32(r + 12, t.data.length);
    out.set(t.data, cursor);
    cursor += (t.data.length + 3) & ~3;
  });
  return out;
}

function readCmap(dv: DataView, base: number): Map<number, number> {
  const map = new Map<number, number>();
  const count = dv.getUint16(base + 2);
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < count; i++) {
    const r = base + 4 + i * 8;
    const platform = dv.getUint16(r);
    const encoding = dv.getUint16(r + 2);
    const sub = base + dv.getUint32(r + 4);
    const format = dv.getUint16(sub);
    const score =
      platform === 3 && encoding === 10 && format === 12 ? 3
      : platform === 0 && format === 12 ? 3
      : platform === 3 && encoding === 1 && format === 4 ? 2
      : platform === 0 && format === 4 ? 2
      : 0;
    if (score > bestScore) {
      bestScore = score;
      best = sub;
    }
  }
  if (best < 0) throw new Error("Font has no Unicode cmap");

  const format = dv.getUint16(best);
  if (format === 12) {
    const groups = dv.getUint32(best + 12);
    for (let g = 0; g < groups; g++) {
      const r = best + 16 + g * 12;
      const start = dv.getUint32(r);
      const end = dv.getUint32(r + 4);
      const gid = dv.getUint32(r + 8);
      for (let cp = start; cp <= end; cp++) map.set(cp, gid + (cp - start));
    }
    return map;
  }

  // Format 4
  const segX2 = dv.getUint16(best + 6);
  const ends = best + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  for (let s = 0; s < segX2; s += 2) {
    const end = dv.getUint16(ends + s);
    const start = dv.getUint16(starts + s);
    const delta = dv.getInt16(deltas + s);
    const rangeOffset = dv.getUint16(ranges + s);
    for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
      let gid: number;
      if (rangeOffset === 0) {
        gid = (cp + delta) & 0xffff;
      } else {
        const at = ranges + s + rangeOffset + (cp - start) * 2;
        gid = dv.getUint16(at);
        if (gid !== 0) gid = (gid + delta) & 0xffff;
      }
      if (gid !== 0) map.set(cp, gid);
    }
  }
  return map;
}

/** Parses a WOFF or TTF file into what the PDF writer needs. */
export async function parseTrueType(bytes: Uint8Array): Promise<TrueTypeFont> {
  const sfnt = await woffToSfnt(bytes);
  const dv = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const numTables = dv.getUint16(4);
  const dir = new Map<string, number>();
  for (let i = 0; i < numTables; i++) {
    const r = 12 + i * 16;
    dir.set(tag(dv, r), dv.getUint32(r + 8));
  }
  const need = (name: string) => {
    const off = dir.get(name);
    if (off === undefined) throw new Error(`Font is missing the ${name} table`);
    return off;
  };
  if (!dir.has("glyf")) throw new Error("Only TrueType-outline fonts are supported");

  const head = need("head");
  const unitsPerEm = dv.getUint16(head + 18);
  const bbox: [number, number, number, number] = [
    dv.getInt16(head + 36),
    dv.getInt16(head + 38),
    dv.getInt16(head + 40),
    dv.getInt16(head + 42),
  ];

  const hhea = need("hhea");
  const ascent = dv.getInt16(hhea + 4);
  const descent = dv.getInt16(hhea + 6);
  const numHMetrics = dv.getUint16(hhea + 34);

  const numGlyphs = dv.getUint16(need("maxp") + 4);
  const hmtx = need("hmtx");
  const advances = new Uint16Array(numGlyphs);
  let last = 0;
  for (let g = 0; g < numGlyphs; g++) {
    if (g < numHMetrics) last = dv.getUint16(hmtx + g * 4);
    advances[g] = last;
  }

  let capHeight = Math.round(ascent * 0.7);
  const os2 = dir.get("OS/2");
  if (os2 !== undefined && dv.getUint16(os2) >= 2) capHeight = dv.getInt16(os2 + 88);

  const post = dir.get("post");
  const italicAngle = post !== undefined ? dv.getInt32(post + 4) / 65536 : 0;

  return {
    sfnt,
    unitsPerEm,
    ascent,
    descent,
    capHeight,
    bbox,
    italicAngle,
    cmap: readCmap(dv, need("cmap")),
    advances,
  };
}
