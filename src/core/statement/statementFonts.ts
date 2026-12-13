import latin400 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff?url";
import latin700 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff?url";
import latinExt400 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-400-normal.woff?url";
import latinExt700 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-700-normal.woff?url";

/**
 * Raw font bytes for the PDF. We use the WOFF (1.0) files on purpose: the PDF
 * writer embeds whole TrueType files and unwraps WOFF 1.0 itself (zlib), whereas
 * WOFF2 would need a brotli decoder shipped alongside.
 *
 * No single Plus Jakarta Sans subset has every glyph we need (the latin subset
 * lacks the rupee sign, latin-ext lacks accented vowels), so each weight ships
 * a primary and a fallback face.
 */
export interface StatementFontBytes {
  regular: { primary: Uint8Array; fallback: Uint8Array };
  bold: { primary: Uint8Array; fallback: Uint8Array };
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load font (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Fetches the bundled fonts; they are precached by the service worker, so this works offline. Also runs inside the statement worker. */
export async function loadStatementFonts(): Promise<StatementFontBytes> {
  const [r1, r2, b1, b2] = await Promise.all([
    fetchBytes(latin400),
    fetchBytes(latinExt400),
    fetchBytes(latin700),
    fetchBytes(latinExt700),
  ]);
  return {
    regular: { primary: r1, fallback: r2 },
    bold: { primary: b1, fallback: b2 },
  };
}
