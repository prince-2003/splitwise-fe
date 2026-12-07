import { useState } from "react";
import { exportGroupCsv, printGroupLedger } from "@/core/exportLedger";
import { useAppStore } from "@/core/store";
import type { Expense, Group, Person, Settlement } from "@/core/types";

export interface LedgerExporter {
  exportingCsv: boolean;
  preparingPrint: boolean;
  handleExportCsv: () => Promise<void>;
  handlePrintPdf: () => Promise<void>;
}

interface LedgerExportInput {
  activeGroup: Group | null;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  currentUserId: string;
  hasMoreExpensesByGroup: Record<string, boolean>;
  hasMoreSettlementsByGroup: Record<string, boolean>;
}

/** CSV export and print/PDF preparation for the active group. */
export function useLedgerExport({
  activeGroup,
  people,
  expenses,
  settlements,
  currentUserId,
  hasMoreExpensesByGroup,
  hasMoreSettlementsByGroup,
}: LedgerExportInput): LedgerExporter {
  const { pushToast } = useAppStore();
  const [exportingCsv, setExportingCsv] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);

  const handleExportCsv = async () => {
    if (!activeGroup || exportingCsv) return;
    setExportingCsv(true);
    try {
      await exportGroupCsv({
        group: activeGroup,
        people,
        expenses,
        settlements,
        currentUserId,
        hasMoreExpenses: Boolean(hasMoreExpensesByGroup[activeGroup.id]),
        hasMoreSettlements: Boolean(hasMoreSettlementsByGroup[activeGroup.id]),
      });
      pushToast("CSV exported", "success");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not export CSV",
        "error"
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handlePrintPdf = async () => {
    if (!activeGroup || preparingPrint) return;
    setPreparingPrint(true);
    try {
      await printGroupLedger(
        activeGroup.id,
        Boolean(hasMoreExpensesByGroup[activeGroup.id]),
        Boolean(hasMoreSettlementsByGroup[activeGroup.id])
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not prepare print view",
        "error"
      );
    } finally {
      setPreparingPrint(false);
    }
  };

  return { exportingCsv, preparingPrint, handleExportCsv, handlePrintPdf };
}
