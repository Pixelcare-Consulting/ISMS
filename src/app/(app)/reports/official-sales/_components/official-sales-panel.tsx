"use client";

import { createColumnHelper } from "@tanstack/react-table";
import {
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  deleteOfficialSalesRowsAction,
  downloadOfficialSalesTemplateAction,
  exportOfficialSalesReportAction,
  processOfficialSalesAction,
  uploadOfficialSalesAction,
} from "@/features/official-sales/actions/official-sales.actions";
import {
  DeleteConfirmDialog,
  TableSelectionBadge,
  TableStatusBadge,
  uniqueSearchSuggestions,
  useClientTablePagination,
  useTableSelection,
} from "@/components/data-table";
import { TableDateRangeFilter } from "@/components/data-table/table-date-range-filter";
import { useUrlFilterParams } from "@/components/data-table/use-url-filter-params";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { DateRangeFilter } from "@/utils/date-range-filter";
import {
  ActionProgressDialog,
  runWithActionProgress,
  type ActionProgressState,
} from "@/components/ui/action-progress-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePersistedBoolean } from "@/hooks/use-persisted-boolean";
import {
  DataTable,
  useClientTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/utils/cn";
import { matchesTableSearch } from "@/utils/match-table-search";

type WriteBusyAction = "upload" | "process" | "delete";

export interface OfficialSalesStagingRow {
  id: string;
  serial: string;
  drDate: string | null;
  drNo: string | null;
  siDate: string | null;
  siNo: string | null;
  branchSold: string | null;
  action: string | null;
  dealer: string | null;
  brand: string | null;
  itemModel: string | null;
  saleAmount: string | null;
  packageName: string | null;
  result: string | null;
  status: "pending" | "success" | "error";
  processedAt: string | null;
  batchFileName: string | null;
  createdAt: string;
}

interface OfficialSalesPanelProps {
  rows: OfficialSalesStagingRow[];
  canManage: boolean;
  /** Status KPI card filter from `?status=`. */
  statusFilter?: OfficialSalesStagingRow["status"];
  /** Sale date range from `?from=&to=`, applied on the server. */
  dateRange: DateRangeFilter;
  /** Dealer from `?dealer=`, applied on the server. */
  dealer?: string;
  /** Every dealer in the staged rows, for the dealer filter. */
  dealers: string[];
}

const salesColumn = createColumnHelper<DataTableFeatures, OfficialSalesStagingRow>();

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type DeleteTarget =
  | { mode: "single"; row: OfficialSalesStagingRow }
  | { mode: "bulk"; rowIds: string[] };

const STATUS_VARIANT_MAP = {
  pending: "secondary",
  success: "default",
  error: "destructive",
} as const;

/** Sticky left freeze — checkbox → # → Serial (manage mode). */
const stickyHeadCheckbox =
  "sticky left-0 top-[var(--sticky-toolbar-height,0px)] z-40 w-12 min-w-12 max-w-12 pl-3 pr-2 border-r border-border/60 bg-muted";
const stickyHeadIndexManage =
  "sticky left-12 z-40 w-12 min-w-12 border-r border-border/60 bg-muted text-center";
const stickyHeadSerialManage =
  "sticky left-24 z-40 min-w-[9rem] border-r border-border/60 bg-muted shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]";
const stickyHeadIndexSolo =
  "sticky left-0 z-40 w-12 min-w-12 border-r border-border/60 bg-muted text-center";
const stickyHeadSerialSolo =
  "sticky left-12 z-40 min-w-[9rem] border-r border-border/60 bg-muted shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]";

const stickyCellCheckbox =
  "sticky left-0 z-10 w-12 min-w-12 max-w-12 overflow-hidden border-r border-border/60 bg-card pl-3 pr-2";
const stickyCellIndexManage =
  "sticky left-12 z-10 w-12 min-w-12 max-w-12 overflow-hidden border-r border-border/60 bg-card";
const stickyCellSerialManage =
  "sticky left-24 z-10 min-w-[9rem] max-w-[11rem] overflow-hidden border-r border-border/60 bg-card shadow-[4px_0_8px_-4px_rgba(0,0,0,0.06)]";
const stickyCellIndexSolo =
  "sticky left-0 z-10 w-12 min-w-12 max-w-12 overflow-hidden border-r border-border/60 bg-card";
const stickyCellSerialSolo =
  "sticky left-12 z-10 min-w-[9rem] max-w-[11rem] overflow-hidden border-r border-border/60 bg-card shadow-[4px_0_8px_-4px_rgba(0,0,0,0.06)]";

/** Turn the base64 workbook from the server action into a file download. */
function downloadWorkbook(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function canDeleteStatus(status: OfficialSalesStagingRow["status"]): boolean {
  return status === "pending" || status === "error";
}

function cellText(value: string | null | undefined): string {
  return value && value.length > 0 ? value : "—";
}

function joinDetailParts(parts: Array<string | null | undefined>): string {
  return parts.map((p) => p?.trim()).filter((p): p is string => Boolean(p)).join(" · ");
}

function DetailField({
  label,
  value,
  mono,
  className,
  children,
}: {
  label: string;
  value?: string;
  mono?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <dt className="shrink-0 pt-0.5 text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "min-w-0 text-right wrap-break-word",
          mono && "font-mono text-xs sm:text-sm",
        )}
      >
        {children ?? value}
      </dd>
    </div>
  );
}

function SerialDetailCell({
  row,
  showAllColumns,
  className,
}: {
  row: OfficialSalesStagingRow;
  showAllColumns: boolean;
  className?: string;
}) {
  const primaryDetail = joinDetailParts([row.dealer, row.brand, row.itemModel]);
  const amountPackage = joinDetailParts([row.saleAmount, row.packageName]);
  const condensed = joinDetailParts([primaryDetail || null, amountPackage || null]);

  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate font-mono text-sm font-medium" title={row.serial}>
        {row.serial}
      </div>
      {!showAllColumns && condensed ? (
        <p
          className="mt-0.5 max-w-40 truncate text-xs text-muted-foreground sm:max-w-56"
          title={condensed}
        >
          {condensed}
        </p>
      ) : null}
    </div>
  );
}

function ResultCell({ result }: { result: string | null }) {
  const full = result && result.length > 0 ? result : null;

  if (!full) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="block max-w-36 cursor-default truncate text-sm text-muted-foreground sm:max-w-48"
          title={full}
        >
          {full}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-sm whitespace-pre-wrap">
        {full}
      </TooltipContent>
    </Tooltip>
  );
}

function StagingRowDetailsDialog({
  row,
  open,
  processBusy,
  deleteBusy,
  onOpenChange,
  onProcess,
  onDelete,
}: {
  row: OfficialSalesStagingRow | null;
  open: boolean;
  processBusy: boolean;
  deleteBusy: boolean;
  onOpenChange: (open: boolean) => void;
  onProcess: (rowId: string) => void;
  onDelete: (row: OfficialSalesStagingRow) => void;
}) {
  if (!row) return null;

  const deletable = canDeleteStatus(row.status);
  const canProcess = row.status === "pending";
  const resultText = row.result?.trim() ? row.result : null;
  const actionsLocked = processBusy || deleteBusy;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90svh] w-[min(calc(100vw-2rem),36rem)] max-w-xl flex-col overflow-hidden">
        <DialogHeader className="shrink-0 pr-8 text-left">
          <DialogTitle>Staging details</DialogTitle>
          <DialogDescription>
            Review sale fields for serial{" "}
            <span className="font-mono text-foreground">{row.serial}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <dl className="grid shrink-0 grid-cols-1 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
            <DetailField label="Serial" value={row.serial} mono />
            <DetailField label="Branch" value={cellText(row.branchSold)} />
            <DetailField label="Date" value={cellText(row.siDate)} />
            <DetailField label="SI/Trans No." value={cellText(row.siNo)} mono />
            <DetailField label="DR Date" value={cellText(row.drDate)} />
            <DetailField label="DR No." value={cellText(row.drNo)} mono />
            <DetailField
              label="Action"
              value={cellText(row.action).toUpperCase()}
            />
            <DetailField label="Status">
              <TableStatusBadge
                status={row.status}
                variantMap={STATUS_VARIANT_MAP}
                className="capitalize"
              />
            </DetailField>
            <DetailField label="Dealer" value={cellText(row.dealer)} />
            <DetailField label="Brand" value={cellText(row.brand)} />
            <DetailField label="Item/Model" value={cellText(row.itemModel)} />
            <DetailField label="Sale Amount" value={cellText(row.saleAmount)} />
            <DetailField label="Package" value={cellText(row.packageName)} />
          </dl>

          <div className="shrink-0 space-y-1.5">
            <p className="text-sm text-muted-foreground">Result</p>
            <p
              className={cn(
                "rounded-md border bg-muted/30 px-3 py-2 text-sm whitespace-pre-wrap wrap-break-word",
                !resultText && "text-muted-foreground",
              )}
            >
              {resultText ?? "No result yet."}
            </p>
          </div>
        </div>

        <DialogFooter className="mt-1 shrink-0 gap-2 border-t pt-3 sm:justify-end">
          {canProcess ? (
            <Button
              type="button"
              size="sm"
              className="min-w-26"
              disabled={actionsLocked}
              onClick={() => onProcess(row.id)}
            >
              {processBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Processing…
                </>
              ) : (
                "Process"
              )}
            </Button>
          ) : null}
          {deletable ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={actionsLocked}
              onClick={() => onDelete(row)}
            >
              Delete
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={actionsLocked}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function OfficialSalesPanel({
  rows,
  canManage,
  statusFilter,
  dateRange,
  dealer,
  dealers,
}: OfficialSalesPanelProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const { apply: applyFilters, pending: filtering } = useUrlFilterParams();
  const [query, setQuery] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [showAllColumns, setShowAllColumns] = usePersistedBoolean(
    "isms.official-sales.showAllColumns",
  );
  const [detailRow, setDetailRow] = useState<OfficialSalesStagingRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [processConfirm, setProcessConfirm] = useState<{
    rowIds?: string[];
  } | null>(null);
  /** Download busy is independent so it never clears/blocks write actions. */
  const [isDownloading, setIsDownloading] = useState(false);
  /** Per write-action busy — avoids one global pending that freezes selection. */
  const [writeAction, setWriteAction] = useState<WriteBusyAction | null>(null);
  const [actionProgress, setActionProgress] =
    useState<ActionProgressState | null>(null);

  const isUploading = writeAction === "upload";
  const isProcessing = writeAction === "process";
  const isDeleting = writeAction === "delete";
  const writeBusy = writeAction !== null;
  const progressOpen = actionProgress !== null;

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!statusFilter || row.status === statusFilter) &&
          matchesTableSearch(query, [
          row.dealer ?? "",
          row.brand ?? "",
          row.branchSold ?? "",
          row.drDate ?? "",
          row.drNo ?? "",
          row.siDate ?? "",
          row.siNo ?? "",
          row.itemModel ?? "",
          row.serial,
          row.saleAmount ?? "",
          row.packageName ?? "",
          row.action ?? "",
          row.result ?? "",
          row.status,
        ]),
      ),
    [rows, query, statusFilter],
  );

  const selectableIds = useMemo(
    () => filtered.filter((row) => canDeleteStatus(row.status)).map((row) => row.id),
    [filtered],
  );
  const selectableIdSet = useMemo(() => new Set(selectableIds), [selectableIds]);
  const selection = useTableSelection(selectableIds);

  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        rows.map((r) => r.serial),
        rows.map((r) => r.siNo),
        rows.map((r) => r.drNo),
        rows.map((r) => r.branchSold),
        rows.map((r) => r.dealer),
        rows.map((r) => r.brand),
      ),
    [rows],
  );

  const rowSort = useClientTableSort(filtered, {
    dealer: (r) => r.dealer,
    brand: (r) => r.brand,
    branchSold: (r) => r.branchSold,
    drDate: (r) => r.drDate,
    drNo: (r) => r.drNo,
    siDate: (r) => r.siDate,
    siNo: (r) => r.siNo,
    itemModel: (r) => r.itemModel,
    serial: (r) => r.serial,
    saleAmount: (r) => r.saleAmount,
    packageName: (r) => r.packageName,
    action: (r) => r.action,
    status: (r) => r.status,
    result: (r) => r.result,
  });

  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    total,
    totalPages,
    pageItems,
    indexOffset,
  } = useClientTablePagination(rowSort.sorted, {
    resetKey: `${query}:${rowSort.sortKey}:${rowSort.sortDir}`,
  });

  const selectedDeletableIds = useMemo(
    () => selection.selectedIds.filter((id) => selectableIdSet.has(id)),
    [selection.selectedIds, selectableIdSet],
  );

  const pendingRowCount = useMemo(
    () => rows.filter((row) => row.status === "pending").length,
    [rows],
  );

  async function onUpload(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file || writeBusy || progressOpen) return;
    const formData = new FormData();
    formData.set("file", file);
    setWriteAction("upload");
    const outcome = await runWithActionProgress(setActionProgress, {
      title: "Uploading sales",
      description: "Staging your file. Steps update while the upload runs.",
      steps: [
        {
          id: "read",
          label: "Reading file",
          hint: "Sending the workbook to the server…",
        },
        {
          id: "validate",
          label: "Validating rows",
          hint: "Checking required columns and values…",
        },
        {
          id: "save",
          label: "Saving to staging",
          hint: "Writing validated rows…",
        },
        { id: "done", label: "Done" },
      ],
      run: () => uploadOfficialSalesAction(formData),
      getError: (result) =>
        "error" in result && result.error ? result.error : null,
      getSuccessSummary: (result) =>
        "rowCount" in result ? `Uploaded ${result.rowCount} row(s)` : "Uploaded",
      mapSuccessSteps: (steps, result) =>
        "rowCount" in result
          ? steps.map((step) =>
              step.id === "save"
                ? {
                    ...step,
                    label: `Saving to staging (${result.rowCount} row${result.rowCount === 1 ? "" : "s"})`,
                  }
                : step.id === "done"
                  ? { ...step, label: "Done" }
                  : step,
            )
          : steps,
    });
    setWriteAction(null);
    if (!outcome.ok) return;
    if (!("rowCount" in outcome.result)) return;
    if (fileRef.current) fileRef.current.value = "";
    toast.success(`Uploaded ${outcome.result.rowCount} row(s)`);
    router.refresh();
  }

  async function onDownloadReport() {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const result = await exportOfficialSalesReportAction({
        ...dateRange,
        dealer,
        status: statusFilter,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      downloadWorkbook(result.base64, result.filename);
      toast.success(`Report downloaded (${result.rowCount} row${result.rowCount === 1 ? "" : "s"})`);
    } catch {
      toast.error("Report download failed");
    } finally {
      setIsExporting(false);
    }
  }

  async function onDownloadTemplate() {
    if (isDownloading || writeBusy || progressOpen) return;
    setIsDownloading(true);
    const outcome = await runWithActionProgress(setActionProgress, {
      title: "Downloading template",
      description: "Preparing the dealer sales template.",
      stepIntervalMs: 500,
      autoCloseMs: 900,
      steps: [
        {
          id: "build",
          label: "Building workbook",
          hint: "Generating the Excel template…",
        },
        {
          id: "prepare",
          label: "Preparing download",
          hint: "Getting the file ready…",
        },
        { id: "done", label: "Done" },
      ],
      run: async () => {
        const base64 = await downloadOfficialSalesTemplateAction();
        downloadWorkbook(base64, "official-sales-template.xlsx");
        return true;
      },
      getSuccessSummary: () => "Template ready",
    });
    setIsDownloading(false);
    if (!outcome.ok) return;
    toast.success("Template downloaded");
  }

  async function onProcess(rowIds?: string[]) {
    if (writeBusy || progressOpen) return;
    const targetCount = rowIds?.length ?? pendingRowCount;
    const processingLabel =
      targetCount > 0
        ? targetCount === 1
          ? "Processing 1 row"
          : `Processing ${targetCount} rows`
        : "Processing pending rows";
    setWriteAction("process");
    const outcome = await runWithActionProgress(setActionProgress, {
      title: "Processing pending",
      description:
        targetCount > 0
          ? `Working through ${targetCount} staged row${targetCount === 1 ? "" : "s"}.`
          : "Working through pending staged rows.",
      steps: [
        {
          id: "prepare",
          label: "Preparing",
          hint: "Gathering pending staging rows…",
        },
        {
          id: "process",
          label: processingLabel,
          hint: "Applying sales updates…",
        },
        {
          id: "statuses",
          label: "Updating statuses",
          hint: "Saving success and failure results…",
        },
        { id: "done", label: "Done" },
      ],
      // The action processes a bounded batch and reports whether more is pending;
      // processed rows leave the pending queue, so repeating the call walks it.
      run: async () => {
        const input = rowIds?.length ? { rowIds } : undefined;
        let processed = 0;
        let successCount = 0;
        let errorCount = 0;
        const messages: string[] = [];

        for (;;) {
          const batch = await processOfficialSalesAction(input);
          if ("error" in batch) {
            // Earlier batches are already committed — surface what got through.
            if (processed === 0) return batch;
            return {
              ...batch,
              error: `${batch.error} Stopped after ${processed} row${processed === 1 ? "" : "s"}.`,
            };
          }

          processed += batch.processed;
          successCount += batch.successCount;
          errorCount += batch.errorCount;
          // Keep only the batch messages that name failed serials — the counts are
          // re-derived from the running totals below.
          if (batch.message?.includes("Failed:")) {
            messages.push(batch.message.slice(batch.message.indexOf("Failed:")));
          }

          if (!batch.remaining) {
            const summary = `Processed ${processed}: ${successCount} ok, ${errorCount} failed`;
            return {
              ...batch,
              processed,
              successCount,
              errorCount,
              message:
                messages.length > 0 ? `${summary}. ${messages.join(" ")}` : summary,
            };
          }
        }
      },
      getError: (result) =>
        "error" in result && result.error ? result.error : null,
      getSuccessSummary: (result) =>
        "message" in result && typeof result.message === "string" && result.message
          ? result.message
          : "processed" in result && "successCount" in result
            ? `${result.successCount} ok, ${result.errorCount} failed`
            : "Processed",
      mapSuccessSteps: (steps, result) => {
        if (!("processed" in result) || !("successCount" in result)) {
          return steps;
        }
        return steps.map((step) => {
          if (step.id === "process") {
            return {
              ...step,
              label:
                result.processed === 1
                  ? "Processed 1 row"
                  : `Processed ${result.processed} rows`,
            };
          }
          if (step.id === "statuses") {
            return {
              ...step,
              label: `Updating statuses (${result.successCount} ok, ${result.errorCount} failed)`,
            };
          }
          if (step.id === "done") return { ...step, label: "Done" };
          return step;
        });
      },
    });
    setWriteAction(null);
    if (!outcome.ok) return;
    if (
      !("processed" in outcome.result) ||
      !("successCount" in outcome.result)
    ) {
      return;
    }
    setDetailRow(null);
    const processMessage =
      "message" in outcome.result &&
      typeof outcome.result.message === "string" &&
      outcome.result.message
        ? outcome.result.message
        : `Processed ${outcome.result.processed}: ${outcome.result.successCount} ok, ${outcome.result.errorCount} failed`;
    if (outcome.result.errorCount > 0) {
      toast.warning(processMessage);
    } else {
      toast.success(processMessage);
    }
    router.refresh();
  }

  function requestProcess(rowIds?: string[]) {
    if (writeBusy || progressOpen) return;
    if (rowIds !== undefined && rowIds.length === 0) return;
    if (rowIds === undefined && pendingRowCount === 0) return;
    setProcessConfirm({ rowIds });
  }

  function confirmProcess() {
    const target = processConfirm;
    if (!target || writeBusy || progressOpen) return;
    setProcessConfirm(null);
    void onProcess(target.rowIds);
  }

  async function onDeleteConfirm() {
    if (!deleteTarget || writeBusy) return;
    const rowIds =
      deleteTarget.mode === "single" ? [deleteTarget.row.id] : deleteTarget.rowIds;
    if (rowIds.length === 0) return;

    setWriteAction("delete");
    try {
      const result = await deleteOfficialSalesRowsAction({ rowIds });
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }
      if (!("deleted" in result)) return;
      setDeleteTarget(null);
      setDetailRow(null);
      selection.clearSelection();
      toast.success(`Deleted ${result.deleted} row(s)`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setWriteAction(null);
    }
  }

  const deleteDescription =
    deleteTarget?.mode === "single"
      ? `Delete staging row for serial ${deleteTarget.row.serial}? This only removes rows that have not been successfully processed.`
      : deleteTarget?.mode === "bulk"
        ? `Delete ${deleteTarget.rowIds.length} selected staging row${deleteTarget.rowIds.length === 1 ? "" : "s"}? Only pending and failed rows can be removed — successfully processed rows stay protected.`
        : "";

  const stickyIndexHead = canManage ? stickyHeadIndexManage : stickyHeadIndexSolo;
  const stickySerialHead = canManage ? stickyHeadSerialManage : stickyHeadSerialSolo;
  const stickyIndexCell = canManage ? stickyCellIndexManage : stickyCellIndexSolo;
  const stickySerialCell = canManage ? stickyCellSerialManage : stickyCellSerialSolo;

  const columns = useMemo(() => {
    const cols: DataTableColumn<OfficialSalesStagingRow>[] = [];
    if (canManage) {
      cols.push(
        salesColumn.display({
          id: "select",
          header: () => (
            <Checkbox
              checked={
                selection.isAllSelected ||
                (selection.isPartiallySelected ? "indeterminate" : false)
              }
              onCheckedChange={(checked) => selection.toggleAll(checked === true)}
              aria-label="Select all deletable staging rows"
            />
          ),
          enableSorting: false,
          enableHiding: false,
          cell: ({ row }) => {
            const deletable = canDeleteStatus(row.original.status);
            return (
              <Checkbox
                checked={selection.isRowSelected(row.original.id)}
                disabled={!deletable}
                onCheckedChange={(checked) => {
                  if (!deletable) return;
                  selection.toggleRow(row.original.id, checked === true);
                }}
                aria-label={
                  deletable
                    ? `Select staging row ${row.original.serial}`
                    : `Processed row ${row.original.serial} cannot be selected`
                }
              />
            );
          },
          meta: {
            headClassName: stickyHeadCheckbox,
            className: cn(stickyCellCheckbox, "bg-card"),
          },
        }),
      );
    }
    cols.push(
      salesColumn.display({
        id: "index",
        header: "#",
        enableSorting: false,
        cell: ({ row }) => indexOffset + row.index + 1,
        meta: {
          headClassName: stickyIndexHead,
          className: cn(stickyIndexCell, "bg-card text-center tabular-nums text-muted-foreground"),
        },
      }),
      salesColumn.display({
        id: "serial",
        header: "Serial",
        enableSorting: true,
        cell: ({ row }) => (
          <SerialDetailCell row={row.original} showAllColumns={showAllColumns} />
        ),
        meta: {
          headClassName: stickySerialHead,
          className: cn(stickySerialCell, "bg-card"),
        },
      }),
    );
    if (showAllColumns) {
      cols.push(
        salesColumn.display({
          id: "dealer",
          header: "Dealer",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.dealer),
        }),
        salesColumn.display({
          id: "brand",
          header: "Brand",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.brand),
        }),
      );
    }
    cols.push(
      salesColumn.display({
        id: "branchSold",
        header: "Branch",
        enableSorting: true,
        cell: ({ row }) => cellText(row.original.branchSold),
      }),
      salesColumn.display({
        id: "siDate",
        header: "Date",
        enableSorting: true,
        cell: ({ row }) => cellText(row.original.siDate),
        meta: { className: "tabular-nums" },
      }),
      salesColumn.display({
        id: "siNo",
        header: "SI/Trans No.",
        enableSorting: true,
        cell: ({ row }) => cellText(row.original.siNo),
      }),
    );
    if (showAllColumns) {
      cols.push(
        salesColumn.display({
          id: "drDate",
          header: "DR Date",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.drDate),
          meta: { className: "tabular-nums" },
        }),
        salesColumn.display({
          id: "drNo",
          header: "DR No.",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.drNo),
        }),
        salesColumn.display({
          id: "itemModel",
          header: "Item/Model",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.itemModel),
        }),
        salesColumn.display({
          id: "saleAmount",
          header: "Sale Amount",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.saleAmount),
          meta: { className: "tabular-nums" },
        }),
        salesColumn.display({
          id: "packageName",
          header: "Package",
          enableSorting: true,
          cell: ({ row }) => cellText(row.original.packageName),
        }),
      );
    }
    cols.push(
      salesColumn.display({
        id: "action",
        header: "Action",
        enableSorting: true,
        cell: ({ row }) => cellText(row.original.action),
        meta: { className: "text-xs uppercase" },
      }),
      salesColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => (
          <TableStatusBadge
            status={row.original.status}
            variantMap={STATUS_VARIANT_MAP}
            className="capitalize"
          />
        ),
      }),
      salesColumn.display({
        id: "result",
        header: "Result",
        enableSorting: true,
        cell: ({ row }) => <ResultCell result={row.original.result} />,
      }),
    );
    if (canManage) {
      cols.push(
        salesColumn.display({
          id: "actions",
          header: "Actions",
          enableSorting: false,
          enableHiding: false,
          cell: ({ row }) => (
            <div className="text-right">
              <Button size="sm" variant="outline" onClick={() => setDetailRow(row.original)}>
                View
              </Button>
            </div>
          ),
        }),
      );
    }
    return cols;
  }, [
    canManage,
    indexOffset,
    selection,
    showAllColumns,
    stickyIndexCell,
    stickyIndexHead,
    stickySerialCell,
    stickySerialHead,
  ]);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="mb-3 flex flex-wrap items-center gap-2" aria-busy={filtering}>
            <TableDateRangeFilter
              label="Sale date"
              idPrefix="official-sales-date"
              value={dateRange}
              onChange={(range) => applyFilters({ from: range.from, to: range.to })}
              disabled={filtering}
            />
            <SearchableSelect
              id="official-sales-dealer-filter"
              ariaLabel="Dealer"
              options={dealers.map((name) => ({ id: name, label: name }))}
              value={dealer ?? ""}
              onChange={(name) => applyFilters({ dealer: name || undefined })}
              placeholder="All dealers"
              searchPlaceholder="Search dealer…"
              emptyMessage="No dealer matches."
              allowClear
              disabled={filtering}
              side="bottom"
              align="start"
              className="min-w-0 flex-1 basis-36 sm:w-56 sm:flex-none"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-w-38"
              disabled={isExporting}
              onClick={() => void onDownloadReport()}
            >
              {isExporting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Downloading…
                </>
              ) : (
                "Download report"
              )}
            </Button>
            {canManage ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-w-38"
                disabled={isDownloading || writeBusy || progressOpen}
                onClick={() => void onDownloadTemplate()}
              >
                {isDownloading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Downloading…
                  </>
                ) : (
                  "Download Template"
                )}
              </Button>
            ) : null}
      </div>
      <DataTable
        data={rows.length === 0 ? [] : pageItems}
        columns={columns}
        getRowId={(row) => row.id}
        manualSorting
        manualPagination
        enableSorting
        sorting={{
          sortKey: rowSort.sortKey,
          sortDir: rowSort.sortDir,
          onSort: rowSort.toggleSort,
        }}
        stickyHeader
        className="min-w-0"
        search={{
          value: query,
          onChange: setQuery,
          placeholder: "Search staging rows…",
          suggestions,
        }}
        toolbarLeading={
          canManage ? (
            <TableSelectionBadge
              count={selection.selectedCount}
              onClear={selection.clearSelection}
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-w-30 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={writeBusy || selectedDeletableIds.length === 0}
                  onClick={() =>
                    setDeleteTarget({ mode: "bulk", rowIds: selectedDeletableIds })
                  }
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Deleting…
                    </>
                  ) : (
                    "Delete selected"
                  )}
                </Button>
              }
            />
          ) : null
        }
        toolbarActions={
          <>
            {rows.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowAllColumns((v) => !v)}
              >
                {showAllColumns ? "Fewer columns" : "Show all columns"}
              </Button>
            ) : null}
            {canManage ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={writeBusy || progressOpen}
                  onChange={(e) => void onUpload(e.target.files)}
                />
                <Button
                  type="button"
                  className="min-w-34"
                  disabled={writeBusy || progressOpen}
                  onClick={() => fileRef.current?.click()}
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Uploading…
                    </>
                  ) : (
                    "Upload sales"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-w-36"
                  disabled={writeBusy || progressOpen || pendingRowCount === 0}
                  onClick={() => requestProcess()}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Processing…
                    </>
                  ) : (
                    "Process pending"
                  )}
                </Button>
              </>
            ) : null}
          </>
        }
        pageSize={{ value: pageSize, onChange: setPageSize }}
        pagination={
          rows.length > 0
            ? {
                total,
                page,
                totalPages,
                itemLabel: "row",
                onPageChange: setPage,
              }
            : undefined
        }
        empty={pageItems.length === 0}
        emptyMessage={
          rows.length === 0
            ? "No staged rows yet. Download the template, then upload an Excel or CSV file to stage sales."
            : "No results match your search."
        }
      />

      <StagingRowDetailsDialog
        row={detailRow}
        open={detailRow !== null}
        processBusy={isProcessing}
        deleteBusy={isDeleting}
        onOpenChange={(open) => {
          if (!open && !isProcessing && !isDeleting) setDetailRow(null);
        }}
        onProcess={(rowId) => requestProcess([rowId])}
        onDelete={(row) => {
          setDetailRow(null);
          setDeleteTarget({ mode: "single", row });
        }}
      />

      <AlertDialog
        open={processConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !isProcessing) setProcessConfirm(null);
        }}
      >
        <AlertDialogContent className="z-60" overlayClassName="z-60">
          <AlertDialogHeader>
            <AlertDialogTitle>Process these rows?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to process these rows?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <AlertDialogAction onClick={confirmProcess}>Yes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeleteConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.mode === "bulk"
            ? "Delete selected staging rows?"
            : "Delete staging row?"
        }
        description={deleteDescription}
        pending={isDeleting}
        onConfirm={() => void onDeleteConfirm()}
      />

      <ActionProgressDialog
        state={actionProgress}
        onClose={() => setActionProgress(null)}
      />
    </TooltipProvider>
  );
}
