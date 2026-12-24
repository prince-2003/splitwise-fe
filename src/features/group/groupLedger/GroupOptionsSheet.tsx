import { SimplifySwitch } from "@/features/settlements/SimplifySwitch";
import { BottomSheet } from "@/components/BottomSheet";
import { ExportOption } from "@/features/group/groupLedger/ExportOption";

interface GroupOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Present only when the viewer may open group settings. */
  onGroupSettings?: () => void;
  /** Present only when the viewer may export (needs write access). */
  onExport?: () => void;
}

/** Group "…" menu: Simplify, group settings and export. */
export function GroupOptionsSheet({
  isOpen,
  onClose,
  onGroupSettings,
  onExport,
}: GroupOptionsSheetProps) {
  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Group options"
    >
      <div className="p-2 pb-4 divide-y divide-warm-stone">
        <SimplifySwitch variant="row" />
        {onGroupSettings && (
          <ExportOption
            icon="settings"
            title="Group settings"
            description="Name, category, members and more"
            onClick={() => {
              onClose();
              onGroupSettings();
            }}
          />
        )}
        {onExport && (
          <ExportOption
            icon="download"
            title="Export"
            description="PDF statement or spreadsheet"
            onClick={() => {
              onClose();
              onExport();
            }}
          />
        )}
      </div>
    </BottomSheet>
  );
}
