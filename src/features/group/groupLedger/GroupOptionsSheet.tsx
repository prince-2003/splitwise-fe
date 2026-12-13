import { BottomSheet } from "@/ui/BottomSheet";
import { ExportOption } from "./ExportOption";
import { isTouchDevice } from "./isTouchDevice";
import { usePdfPrewarm, type LedgerExporter } from "./useLedgerExport";

interface GroupOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  exporter: LedgerExporter;
  /** Present only when the viewer may open group settings. */
  onGroupSettings?: () => void;
  /** Export rows need write access. */
  canExport: boolean;
}

/** Phone overflow sheet: group settings plus the export formats. */
export function GroupOptionsSheet({
  isOpen,
  onClose,
  exporter,
  onGroupSettings,
  canExport,
}: GroupOptionsSheetProps) {
  const { exportingCsv, exportingPdf, handleExportCsv, handleExportPdf } = exporter;
  const busy = exportingCsv || exportingPdf;
  usePdfPrewarm(isOpen && canExport, exporter);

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
      title="Group options"
    >
      <div className="p-4 space-y-3">
        {onGroupSettings && (
          <ExportOption
            icon="settings"
            title="Group settings"
            description="Rename the group, change its category and more."
            disabled={busy}
            onClick={() => {
              onClose();
              onGroupSettings();
            }}
          />
        )}
        {canExport && (
          <>
            <ExportOption
              icon="description"
              title="PDF statement"
              description={
                isTouchDevice()
                  ? "Who owes whom, balances and every expense. Opens the share sheet so you can send it on WhatsApp."
                  : "Who owes whom, balances and every expense."
              }
              busy={exportingPdf}
              disabled={busy}
              onClick={() => void run(handleExportPdf)}
            />
            <ExportOption
              icon="table_chart"
              title="Spreadsheet (CSV)"
              description="Every expense and payment with a column per member."
              busy={exportingCsv}
              disabled={busy}
              onClick={() => void run(handleExportCsv)}
            />
          </>
        )}
      </div>
    </BottomSheet>
  );
}
