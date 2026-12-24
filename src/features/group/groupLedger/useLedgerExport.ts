import { useEffect, useRef, useState } from "react";
import {
  deliverStatementFile,
  exportGroupCsv,
  prepareGroupStatementPdf,
} from "@/domain/exportLedger";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";
import { haptic } from "@/components/haptics";

export interface LedgerExporter {
  exportingCsv: boolean;
  exportingPdf: boolean;
  handleExportCsv: () => Promise<void>;
  handleExportPdf: () => Promise<void>;
  /** Starts building the PDF in the background (call when an export menu opens). */
  prewarmPdf: () => void;
  /** Drops any prewarmed PDF (call when the menu closes). */
  discardPrewarmedPdf: () => void;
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

interface Prewarm {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  simplify: boolean;
  settled: boolean;
  promise: Promise<File>;
}

/**
 * Prewarms the PDF while an export surface (menu or sheet) is open and drops
 * it on close, so tapping "PDF statement" can go straight to share/download.
 */
export function usePdfPrewarm(isOpen: boolean, exporter: LedgerExporter): void {
  const latest = useRef(exporter);
  useEffect(() => {
    latest.current = exporter;
  });
  useEffect(() => {
    if (!isOpen) return;
    latest.current.prewarmPdf();
    return () => latest.current.discardPrewarmedPdf();
  }, [isOpen]);
}

/** CSV and PDF statement export for the active group. */
export function useLedgerExport({
  activeGroup,
  people,
  expenses,
  settlements,
  currentUserId,
  hasMoreExpensesByGroup,
  hasMoreSettlementsByGroup,
}: LedgerExportInput): LedgerExporter {
  const { pushToast, simplifyDebts } = useAppStore();
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const exportingPdfRef = useRef(false);
  const prewarm = useRef<Prewarm | null>(null);

  const exportOptions = (group: Group) => ({
    group,
    people,
    expenses,
    settlements,
    currentUserId,
    simplify: simplifyDebts,
    hasMoreExpenses: Boolean(hasMoreExpensesByGroup[group.id]),
    hasMoreSettlements: Boolean(hasMoreSettlementsByGroup[group.id]),
  });

  /** The prewarmed file, if it was built from exactly the current data. */
  const matchingPrewarm = (group: Group): Prewarm | null => {
    const p = prewarm.current;
    if (
      p &&
      p.group === group &&
      p.people === people &&
      p.expenses === expenses &&
      p.settlements === settlements &&
      p.simplify === simplifyDebts
    ) {
      return p;
    }
    prewarm.current = null;
    return null;
  };

  const prewarmPdf = () => {
    if (!activeGroup || matchingPrewarm(activeGroup)) return;
    const entry: Prewarm = {
      group: activeGroup,
      people,
      expenses,
      settlements,
      simplify: simplifyDebts,
      settled: false,
      promise: prepareGroupStatementPdf(exportOptions(activeGroup)),
    };
    // Prewarm failures are silent; the tap path retries and reports errors.
    entry.promise.then(
      () => {
        entry.settled = true;
      },
      () => {
        entry.settled = true;
        if (prewarm.current === entry) prewarm.current = null;
      }
    );
    prewarm.current = entry;
  };

  const discardPrewarmedPdf = () => {
    prewarm.current = null;
  };

  const handleExportCsv = async () => {
    if (!activeGroup || exportingCsv) return;
    setExportingCsv(true);
    try {
      const complete = await exportGroupCsv(exportOptions(activeGroup));
      haptic(complete ? "success" : "error");
      if (complete) pushToast("CSV exported", "success");
      else pushToast("CSV exported, but the ledger is partial. Check the first line.", "error");
    } catch (err) {
      haptic("error");
      pushToast(
        err instanceof Error ? err.message : "Could not export CSV",
        "error"
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportPdf = async () => {
    if (!activeGroup || exportingPdfRef.current) return;
    exportingPdfRef.current = true;
    const warm = matchingPrewarm(activeGroup);
    // "Preparing..." only shows when the file is not ready yet.
    if (!warm?.settled) setExportingPdf(true);
    try {
      let file: File;
      try {
        file = warm ? await warm.promise : await prepareGroupStatementPdf(exportOptions(activeGroup));
      } catch (err) {
        if (!warm) throw err;
        file = await prepareGroupStatementPdf(exportOptions(activeGroup));
      }
      const result = await deliverStatementFile(file, activeGroup);
      if (result === "downloaded") {
        haptic("success");
        pushToast("Statement ready", "success");
      } else if (result === "shared") {
        haptic("success");
        pushToast("Statement shared", "success");
      }
    } catch (err) {
      haptic("error");
      pushToast(
        err instanceof Error ? err.message : "Could not create the statement",
        "error"
      );
    } finally {
      exportingPdfRef.current = false;
      setExportingPdf(false);
    }
  };

  return {
    exportingCsv,
    exportingPdf,
    handleExportCsv,
    handleExportPdf,
    prewarmPdf,
    discardPrewarmedPdf,
  };
}
