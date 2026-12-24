import { PdfDoc } from "@/domain/statement/pdf/pdfWriter";
import { loadStatementFonts, type StatementFontBytes } from "@/domain/statement/statementFonts";
import type { GroupStatement } from "@/domain/statement/statementModel";
import { TextKit, makeFace } from "@/domain/statement/layout/textKit";
import { StatementRenderer } from "@/domain/statement/layout/StatementRenderer";

/**
 * Renders a GroupStatement as a branded, multi-page A4 PDF. Pure presentation:
 * every number comes from the statement model, nothing is recomputed here.
 */

export interface RenderStatementOptions {
  /** Inject font bytes (tests); defaults to the bundled Plus Jakarta Sans files. */
  fonts?: StatementFontBytes;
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
