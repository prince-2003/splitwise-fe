import { BottomSheet } from "@/ui/BottomSheet";
import { ExportOption } from "./ExportOption";
import { isTouchDevice } from "./isTouchDevice";
import { usePdfPrewarm, type LedgerExporter } from "./useLedgerExport";

interface ExportMenuProps {
  isOpen: boolean;
  onClose: () => void;
  exporter: LedgerExporter;
}

/** Export chooser: PDF statement or CSV spreadsheet. */
export function ExportMenu({ isOpen, onClose, exporter }: ExportMenuProps) {
  const { exportingCsv, exportingPdf, handleExportCsv, handleExportPdf } = exporter;
  const busy = exportingCsv || exportingPdf;
  usePdfPrewarm(isOpen, exporter);

  const run = async (action: () => Promise<void>) => {
    await action();
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Export"
      subtitle="Choose a format for this group's ledger."
    >
      <div className="p-4 space-y-3">
        <ExportOption
          icon="description"
          title="PDF statement"
          description={
            isTouchDevice()
              ? "Branded summary: who owes whom, balances, spending by category and every expense. Opens the share sheet so you can send it on WhatsApp."
              : "Branded summary: who owes whom, balances, spending by category and every expense."
          }
          busy={exportingPdf}
          disabled={busy}
          onClick={() => void run(handleExportPdf)}
        />
        <ExportOption
          icon="table_chart"
          title="Spreadsheet (CSV)"
          description="Every expense and payment with a column per member. Opens in Excel or Google Sheets."
          busy={exportingCsv}
          disabled={busy}
          onClick={() => void run(handleExportCsv)}
        />
      </div>
    </BottomSheet>
  );
}
