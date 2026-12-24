import { loadStatementFonts, type StatementFontBytes } from "@/domain/statement/statementFonts";
import type { GroupStatement } from "@/domain/statement/statementModel";
import { renderStatementPdf } from "@/domain/statement/statementPdf";

/** Message sent from the main thread to the statement worker. */
export interface RenderRequest {
  id: number;
  statement: GroupStatement;
}

export type RenderResult =
  | { ok: true; bytes: ArrayBuffer }
  | { ok: false; error: string };

/** Message the worker posts back (the result tagged with the request id). */
export type RenderResponse = { id: number } & RenderResult;

let fontsPromise: Promise<StatementFontBytes> | null = null;

/** Font bytes are fetched once per worker lifetime. A failed load is retried next time. */
function getFonts(): Promise<StatementFontBytes> {
  if (!fontsPromise) {
    fontsPromise = loadStatementFonts().catch((err) => {
      fontsPromise = null;
      throw err;
    });
  }
  return fontsPromise;
}

/**
 * Renders one statement request. Pure of any Worker API so it can be unit
 * tested; `fonts` lets tests skip the network fetch.
 */
export async function handleRenderRequest(
  req: Pick<RenderRequest, "statement">,
  options: { fonts?: StatementFontBytes } = {}
): Promise<RenderResult> {
  try {
    const fonts = options.fonts ?? (await getFonts());
    const bytes = await renderStatementPdf(req.statement, { fonts });
    const exact =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? (bytes.buffer as ArrayBuffer)
        : (bytes.slice().buffer as ArrayBuffer);
    return { ok: true, bytes: exact };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
