import { BottomSheet } from "@/components/BottomSheet";
import { ExportOption } from "@/features/group/groupLedger/ExportOption";
import { isTouchDevice } from "@/features/group/groupLedger/isTouchDevice";
import { usePdfPrewarm, type LedgerExporter } from "@/features/group/groupLedger/useLedgerExport";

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
    >
      <div className="p-2 pb-4">
        <ExportOption
          icon="description"
          title="PDF statement"
          description={
            isTouchDevice()
              ? "Balances and every expense, ready to share"
              : "Balances and every expense"
          }
          busy={exportingPdf}
          disabled={busy}
          onClick={() => void run(handleExportPdf)}
        />
        <ExportOption
          icon="table_chart"
          title="Spreadsheet (CSV)"
          description="Every expense and payment"
          busy={exportingCsv}
          disabled={busy}
          onClick={() => void run(handleExportCsv)}
        />
      </div>
    </BottomSheet>
  );
}
