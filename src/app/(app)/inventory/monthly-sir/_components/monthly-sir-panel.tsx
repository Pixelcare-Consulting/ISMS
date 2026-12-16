"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { Trash2, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import {
  DEFAULT_TABLE_PAGE_SIZE,
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LoadingModal } from "@/components/ui/loading-modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import {
  applyMonthlySirUploadAction,
  buildMonthlySirTemplateFromScansAction,
  createMonthlySirRequestAction,
  downloadMonthlySirTemplateAction,
  generateMonthlySirVarianceAction,
  getPcountUploadAllowanceAction,
  previewMonthlySirUploadAction,
  reviewMonthlySirRequestAction,
  validateMonthlySirScansAction,
} from "@/features/monthly-sir/actions/monthly-sir.actions";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import {
  EMPTY_MONTHLY_SIR_SUMMARY,
  type MonthlySirStageFilter,
  type MonthlySirSummary,
  type OpenPcountBlockerSummary,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import {
  PCOUNT_EXTRA_COUNT_MESSAGE,
  PCOUNT_UPLOAD_KIND_LABEL,
  PS_PCOUNT_UPLOAD_CLOSED_MESSAGE,
  type PcountUploadAllowance,
  type PcountUploadKind,
  type PcountUploadKindAccess,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";

import { MonthlySirDetailsSheet } from "./monthly-sir-details-sheet";
import { MonthlySirHeader } from "./monthly-sir-header";
import { MonthlySirKpiCards } from "./monthly-sir-kpi-cards";
import {
  buildMonthlySirMonthOptions,
  resolveMonthlySirQuickTarget,
  type MonthlySirListPage,
  type MonthlySirRow,
} from "./monthly-sir-model";
import { MonthlySirQuickActions } from "./monthly-sir-quick-actions";
import { MonthlySirRequestFilters } from "./monthly-sir-request-filters";
import { MonthlySirRequestTable } from "./monthly-sir-request-table";

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const scanColumn = createColumnHelper<DataTableFeatures, ScannedSerial>();

interface MonthlySirPanelProps {
  requests: MonthlySirListPage;
  branches: { id: string; name: string; sapCode: string }[];
  branchId: string;
  capabilities: MonthlySirCapabilities;
  /** Which Upload P-COUNT buttons show: Scheduled (promodiser) and Not Scheduled (TL). */
  uploadKinds?: PcountUploadKindAccess;
  /** Scheduled upload is closed on this Manila calendar day. */
  scheduledUploadClosed?: boolean;
  initialAllowance?: PcountUploadAllowance | null;
  initialAllowanceBranchId?: string;
  initialOpenPcountBlocker?: OpenPcountBlockerSummary | null;
  /** AOR summary for the selected branch and month. Search and stage do not change it. */
  summary?: MonthlySirSummary;
  /** Applied `YYYY-MM` filter. Empty means all periods. */
  month?: string;
  /** Applied search. Empty means no text filter. */
  q?: string;
  stage?: MonthlySirStageFilter;
  /** `reports.view`. Hides the reports link when false. */
  canViewReports?: boolean;
}

interface UploadPreview {
  rowCount: number;
  counts: { status: string; count: number }[];
  invalidSerials: string[];
  invalidStatuses: string[];
}

type DownloadKind = "template" | "scans-excel" | "variance" | null;
type ScanStatus = "validating" | "valid" | "invalid" | "duplicate";

interface ScannedSerial {
  id: number;
  serialNo: string;
  status: ScanStatus;
}

interface MonthlySirHref {
  branch?: string;
  page?: number;
  limit?: number;
  month?: string;
  q?: string;
  stage?: MonthlySirStageFilter;
}

function downloadWorkbook(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function MonthlySirPanel({
  requests,
  branches,
  branchId,
  capabilities,
  uploadKinds = { scheduled: true, nonScheduled: false },
  scheduledUploadClosed = false,
  initialAllowance = null,
  initialAllowanceBranchId = "",
  initialOpenPcountBlocker = null,
  summary: summaryProp,
  month = "",
  q = "",
  stage = "all",
  canViewReports = false,
}: MonthlySirPanelProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [requestOpen, setRequestOpen] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState(
    () => branchId || branches[0]?.id || "",
  );
  const [purpose, setPurpose] = useState("");
  const [allowance, setAllowance] = useState<PcountUploadAllowance | null>(
    () => initialAllowance,
  );
  const [allowanceBranchId, setAllowanceBranchId] = useState(
    () => initialAllowanceBranchId,
  );
  const [allowanceMonth, setAllowanceMonth] = useState(() => month);
  const [openPcountBlocker, setOpenPcountBlocker] =
    useState<OpenPcountBlockerSummary | null>(() => initialOpenPcountBlocker);
  const [detailRow, setDetailRow] = useState<MonthlySirRow | null>(null);
  const [reviewRow, setReviewRow] = useState<MonthlySirRow | null>(null);
  const [remarks, setRemarks] = useState("");
  const [uploadRow, setUploadRow] = useState<MonthlySirRow | null>(null);
  const [uploadKind, setUploadKind] = useState<PcountUploadKind>("scheduled");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<UploadPreview | null>(null);
  const [downloadKind, setDownloadKind] = useState<DownloadKind>(null);
  const [scanRow, setScanRow] = useState<MonthlySirRow | null>(null);
  const [scanInput, setScanInput] = useState("");
  const [scans, setScans] = useState<ScannedSerial[]>([]);
  const nextScanId = useRef(1);
  const allowanceMatchesScope = Boolean(
    selectedBranchId &&
      allowanceBranchId === selectedBranchId &&
      allowanceMonth === month,
  );
  const allowanceForBranch = allowanceMatchesScope ? allowance : null;
  const openPcountBlockerForBranch = allowanceMatchesScope
    ? openPcountBlocker
    : null;
  const allowanceLoading = Boolean(selectedBranchId && !allowanceMatchesScope);
  const startBlocked = Boolean(openPcountBlockerForBranch?.blocked);
  const { canUpload } = capabilities;
  const canDirectUpload = allowanceForBranch?.canDirectUpload ?? false;
  const startMode = canDirectUpload ? "direct" : "request";
  const summary = summaryProp ?? requests.summary ?? EMPTY_MONTHLY_SIR_SUMMARY;
  const openRow = detailRow
    ? requests.items.find((item) => item.id === detailRow.id) ?? detailRow
    : null;
  const quickTarget = resolveMonthlySirQuickTarget(requests.items, branchId, openRow);
  const monthOptions = useMemo(() => buildMonthlySirMonthOptions(month), [month]);

  useEffect(() => {
    if (
      !selectedBranchId ||
      (allowanceBranchId === selectedBranchId && allowanceMonth === month)
    ) {
      return;
    }

    const branchIdForLoad = selectedBranchId;
    const monthForLoad = month;
    let cancelled = false;
    void getPcountUploadAllowanceAction({
      branchId: branchIdForLoad,
      month: monthForLoad || undefined,
    }).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setAllowance(null);
        setOpenPcountBlocker(null);
        setAllowanceBranchId(branchIdForLoad);
        setAllowanceMonth(monthForLoad);
        return;
      }
      setAllowance(result.allowance);
      setOpenPcountBlocker(result.openPcountBlocker ?? null);
      setAllowanceBranchId(branchIdForLoad);
      setAllowanceMonth(monthForLoad);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedBranchId, allowanceBranchId, month, allowanceMonth]);

  function href(next: MonthlySirHref) {
    const params = new URLSearchParams();
    const nextBranch = next.branch === undefined ? branchId : next.branch;
    const nextLimit = next.limit ?? requests.limit;
    const nextMonth = next.month === undefined ? month : next.month;
    const nextQ = next.q === undefined ? q : next.q;
    const nextStage = next.stage === undefined ? stage : next.stage;
    if (nextBranch) params.set("branch", nextBranch);
    if ((next.page ?? 1) > 1) params.set("page", String(next.page));
    if (nextLimit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(nextLimit));
    if (nextMonth) params.set("month", nextMonth);
    if (nextQ) params.set("q", nextQ);
    if (nextStage !== "all") params.set("stage", nextStage);
    const query = params.toString();
    return query ? `/inventory/monthly-sir?${query}` : "/inventory/monthly-sir";
  }

  function go(next: MonthlySirHref) {
    startTransition(() => {
      router.push(href(next));
    });
  }

  function submitStart() {
    if (startBlocked && openPcountBlockerForBranch?.message) {
      toast.error(openPcountBlockerForBranch.message);
      return;
    }
    startTransition(async () => {
      const result = await createMonthlySirRequestAction({
        branchId: selectedBranchId,
        purpose,
        mode: startMode,
        month: month || undefined,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(
        startMode === "direct"
          ? "P-COUNT upload started — scan or upload when ready"
          : "Monthly SIR request submitted",
      );
      setPurpose("");
      setRequestOpen(false);
      if (selectedBranchId) {
        const next = await getPcountUploadAllowanceAction({
          branchId: selectedBranchId,
          month: month || undefined,
        });
        if (!("error" in next)) {
          setAllowance(next.allowance);
          setOpenPcountBlocker(next.openPcountBlocker ?? null);
          setAllowanceBranchId(selectedBranchId);
          setAllowanceMonth(month);
        }
      }
      router.refresh();
    });
  }

  function review(decision: "approve" | "reject") {
    if (!reviewRow) return;
    startTransition(async () => {
      const result = await reviewMonthlySirRequestAction({
        requestId: reviewRow.id,
        decision,
        remarks,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(decision === "approve" ? "Request approved" : "Request disapproved");
      setReviewRow(null);
      setRemarks("");
      router.refresh();
    });
  }

  async function downloadTemplate(row: MonthlySirRow) {
    setDownloadKind("template");
    try {
      const result = await downloadMonthlySirTemplateAction(row.id);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      downloadWorkbook(result.base64, result.filename);
    } catch {
      toast.error("Failed to prepare the P-COUNT template");
    } finally {
      setDownloadKind(null);
    }
  }

  async function generateVariance(row: MonthlySirRow) {
    setDownloadKind("variance");
    try {
      const result = await generateMonthlySirVarianceAction(row.id);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      downloadWorkbook(result.base64, result.filename);
    } catch {
      toast.error("Failed to prepare the variance workbook");
    } finally {
      setDownloadKind(null);
    }
  }

  function openScan(row: MonthlySirRow) {
    setScans([]);
    setScanInput("");
    setScanRow(row);
  }

  async function addScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scanRow) return;
    const serialNo = scanInput.trim();
    if (!serialNo) return;
    setScanInput("");

    const duplicate = scans.some(
      (scan) => scan.serialNo.toUpperCase() === serialNo.toUpperCase(),
    );
    const id = nextScanId.current;
    nextScanId.current += 1;
    setScans((current) => [
      ...current,
      { id, serialNo, status: duplicate ? "duplicate" : "validating" },
    ]);
    if (duplicate) return;

    let result;
    try {
      result = await validateMonthlySirScansAction({
        requestId: scanRow.id,
        serialNos: [serialNo],
      });
    } catch {
      toast.error("Failed to validate the scanned serial");
      setScans((current) =>
        current.map((scan) =>
          scan.id === id ? { ...scan, status: "invalid" } : scan,
        ),
      );
      return;
    }
    if ("error" in result) {
      toast.error(result.error);
      setScans((current) =>
        current.map((scan) =>
          scan.id === id ? { ...scan, status: "invalid" } : scan,
        ),
      );
      return;
    }
    const validated = result.results[0];
    setScans((current) =>
      current.map((scan) =>
        scan.id === id
          ? {
              ...scan,
              serialNo: validated?.serialNo ?? scan.serialNo,
              status: validated?.valid ? "valid" : "invalid",
            }
          : scan,
      ),
    );
  }

  async function buildExcelFromScans() {
    if (!scanRow) return;
    const serialNos = scans
      .filter((scan) => scan.status !== "duplicate")
      .map((scan) => scan.serialNo);
    if (serialNos.length === 0) {
      toast.error("Scan at least one serial number");
      return;
    }
    setDownloadKind("scans-excel");
    try {
      const result = await buildMonthlySirTemplateFromScansAction({
        requestId: scanRow.id,
        serialNos,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      downloadWorkbook(result.base64, result.filename);
      toast.success("Filled P-COUNT Excel is ready. Upload it when reviewed.");
    } catch {
      toast.error("Failed to build the P-COUNT Excel file");
    } finally {
      setDownloadKind(null);
    }
  }

  function previewUpload() {
    if (!uploadRow || !uploadFile) return toast.error("Select a spreadsheet file");
    startTransition(async () => {
      const formData = new FormData();
      formData.set("requestId", uploadRow.id);
      formData.set("kind", uploadKind);
      formData.set("file", uploadFile);
      const result = await previewMonthlySirUploadAction(formData);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setPreview(result);
    });
  }

  function applyUpload() {
    if (!uploadRow || !uploadFile || !preview) return;
    if (preview.invalidSerials.length || preview.invalidStatuses.length) {
      toast.error("Resolve invalid rows before uploading");
      return;
    }
    startTransition(async () => {
      const formData = new FormData();
      formData.set("requestId", uploadRow.id);
      formData.set("kind", uploadKind);
      formData.set("file", uploadFile);
      const result = await applyMonthlySirUploadAction(formData);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`Applied ${result.rowCount} P-COUNT rows and generated variances`);
      setUploadRow(null);
      setUploadFile(null);
      setPreview(null);
      router.refresh();
    });
  }

  function openUpload(row: MonthlySirRow, kind: PcountUploadKind) {
    setUploadKind(kind);
    setUploadFile(null);
    setPreview(null);
    setUploadRow(row);
  }

  const pageSize = parseTablePageSize(requests.limit);

  function handlePageSizeChange(limit: TablePageSize) {
    go({ page: 1, limit });
  }

  const scanColumns = useMemo(() => {
    const cols: DataTableColumn<ScannedSerial>[] = [
      scanColumn.accessor("serialNo", {
        header: "Serial number",
        enableSorting: false,
        meta: { className: "font-mono text-sm" },
      }),
      scanColumn.display({
        id: "result",
        header: "Result",
        enableSorting: false,
        cell: ({ row }) => (
          <Badge variant={row.original.status === "invalid" ? "destructive" : "outline"}>
            {row.original.status === "validating"
              ? "Checking"
              : row.original.status === "valid"
                ? "OK"
                : row.original.status === "invalid"
                  ? "Not in catalog"
                  : "Duplicate"}
          </Badge>
        ),
      }),
      scanColumn.display({
        id: "remove",
        header: () => <span className="sr-only">Remove</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Remove ${row.original.serialNo}`}
            onClick={() =>
              setScans((current) => current.filter((item) => item.id !== row.original.id))
            }
          >
            <Trash2 className="size-4" />
          </Button>
        ),
      }),
    ];
    return cols;
  }, []);

  return (
    <div className="min-w-0 space-y-4">
      <MonthlySirHeader
        month={month}
        monthOptions={monthOptions}
        onMonthChange={(nextMonth) => go({ month: nextMonth, page: 1 })}
        allowance={allowanceForBranch}
        canUpload={canUpload}
        canDirectUpload={canDirectUpload}
        startDisabled={!selectedBranchId || allowanceLoading}
        onStart={() => setRequestOpen(true)}
        quickActions={
          <MonthlySirQuickActions
            target={quickTarget}
            capabilities={capabilities}
            canViewReports={canViewReports}
            uploadKinds={uploadKinds}
            scheduledUploadClosed={scheduledUploadClosed}
            uploadClosedMessage={PS_PCOUNT_UPLOAD_CLOSED_MESSAGE}
            downloadKind={downloadKind}
            onDownloadTemplate={downloadTemplate}
            onScan={openScan}
            onUpload={openUpload}
          />
        }
      />
      <MonthlySirKpiCards
        summary={summary}
        stage={stage}
        hrefFor={(nextStage) => href({ stage: nextStage, page: 1 })}
      />
      <Card className="min-w-0 shadow-sm">
        <CardHeader className="p-4 pb-3">
          <CardTitle className="text-base">Requests</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4 pt-0">
          <MonthlySirRequestFilters
            q={q}
            stage={stage}
            summary={summary}
            branches={branches}
            branchId={branchId}
            onSearch={(nextQ) => go({ q: nextQ, page: 1 })}
            onStage={(nextStage) => go({ stage: nextStage, page: 1 })}
            onBranch={(value) => {
              if (value) setSelectedBranchId(value);
              go({ branch: value, page: 1 });
            }}
          />
          <MonthlySirRequestTable
            requests={requests}
            onView={setDetailRow}
            onPageSizeChange={handlePageSizeChange}
            buildPageHref={(page) => href({ page, limit: pageSize })}
          />
        </CardContent>
      </Card>

      <MonthlySirDetailsSheet
        row={openRow}
        capabilities={capabilities}
        uploadKinds={uploadKinds}
        scheduledUploadClosed={scheduledUploadClosed}
        uploadClosedMessage={PS_PCOUNT_UPLOAD_CLOSED_MESSAGE}
        downloadKind={downloadKind}
        onOpenChange={(open) => {
          if (!open) setDetailRow(null);
        }}
        onReview={setReviewRow}
        onDownloadTemplate={downloadTemplate}
        onScan={openScan}
        onUpload={openUpload}
        onGenerateVariance={generateVariance}
      />

      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {canDirectUpload ? "Upload P-COUNT" : "Request Monthly SIR"}
            </DialogTitle>
            <DialogDescription>
              {allowanceForBranch?.message === PCOUNT_EXTRA_COUNT_MESSAGE
                ? allowanceForBranch.message
                : allowanceForBranch?.role === "ps"
                  ? canDirectUpload
                    ? "Start a P-COUNT for this branch. Upload is open today."
                    : "Submit a request for approval. The file can only be uploaded on an open day."
                  : canDirectUpload
                    ? "Start a free P-COUNT for this branch. Starting uses one free slot right away."
                    : "Submit a branch P-COUNT request for inventory approval."}
            </DialogDescription>
          </DialogHeader>
          <SearchableSelect
            options={branches.map((branch) => ({
              id: branch.id,
              label: `${branch.name} (${branch.sapCode})`,
            }))}
            value={selectedBranchId}
            onChange={setSelectedBranchId}
            placeholder="Select branch"
            searchPlaceholder="Search branches…"
            emptyMessage="No assigned branches."
          />
          {openPcountBlockerForBranch?.blocked && openPcountBlockerForBranch.message ? (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>Open P-Counts in {openPcountBlockerForBranch.periodLabel}</AlertTitle>
              <AlertDescription>{openPcountBlockerForBranch.message}</AlertDescription>
            </Alert>
          ) : null}
          {allowanceForBranch && !allowanceForBranch.unlimited ? (
            <div className="space-y-1.5 rounded-lg border bg-muted/30 px-3 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {allowanceForBranch.role === "ps" ? "Upload days" : "Slots"}
              </p>
              {allowanceForBranch.role === "ps" ? (
                <p className="text-sm font-medium text-foreground">
                  {allowanceForBranch.canDirectUpload
                    ? "Upload open today"
                    : allowanceForBranch.message === PCOUNT_EXTRA_COUNT_MESSAGE
                      ? "Waiting for Accounting"
                      : "Upload closed today"}
                </p>
              ) : (
                <p className="text-sm font-medium text-foreground">
                  {(allowanceForBranch.slotsRemainingToday ?? 0) > 0
                    ? `${allowanceForBranch.slotsRemainingToday} remaining`
                    : "No free slots left today"}
                </p>
              )}
              {allowanceForBranch.role === "ps" ? (
                <p className="text-xs text-muted-foreground">
                  {allowanceForBranch.message}
                </p>
              ) : null}
              {allowanceForBranch.role === "tl" ? (
                <p className="text-xs text-muted-foreground">
                  {allowanceForBranch.slotsTotalMonth} free per month for this
                  branch
                </p>
              ) : null}
              {allowanceForBranch.role !== "ps" && allowanceForBranch.mustRequest ? (
                <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                  Extra upload needs approval first
                </p>
              ) : null}
            </div>
          ) : null}
          <Textarea
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            placeholder="Purpose of this monthly count"
            maxLength={500}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestOpen(false)}>Cancel</Button>
            <Button
              disabled={
                pending ||
                allowanceLoading ||
                !selectedBranchId ||
                startBlocked ||
                purpose.trim().length < 3
              }
              onClick={submitStart}
            >
              {canDirectUpload ? "Start upload" : "Submit request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reviewRow)} onOpenChange={(open) => !open && setReviewRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Monthly SIR request</DialogTitle>
            <DialogDescription>
              Approval creates and starts a linked P-Count session.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
            placeholder="Review remarks (optional)"
            maxLength={1000}
          />
          <DialogFooter>
            <Button variant="destructive" disabled={pending} onClick={() => review("reject")}>
              Disapprove
            </Button>
            <Button disabled={pending} onClick={() => review("approve")}>Approve</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(uploadRow)}
        onOpenChange={(open) => {
          if (!open) {
            setUploadRow(null);
            setUploadFile(null);
            setPreview(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{PCOUNT_UPLOAD_KIND_LABEL[uploadKind]}</DialogTitle>
            <DialogDescription>
              {uploadKind === "scheduled"
                ? "Saved as the promodiser count (P.COUNT/SIR columns in the inventory report). "
                : "Saved as the Team Leader count (TL P.COUNT/SIR columns in the inventory report). "}
              Preview checks that each P-Count is an inventory status. For Transfer is saved as FTR. Excel and CSV files are accepted. Serials that are not in the system yet are still accepted.
            </DialogDescription>
          </DialogHeader>
          <Input
            type="file"
            accept=".xls,.xlsx,.xlsm,.csv"
            onChange={(event) => {
              setUploadFile(event.target.files?.[0] ?? null);
              setPreview(null);
            }}
          />
          {preview ? (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <p className="font-medium">{preview.rowCount} rows ready</p>
              <p>{preview.counts.map((item) => `${item.status}: ${item.count}`).join(" · ")}</p>
              {preview.invalidSerials.length ? (
                <p className="text-destructive">
                  Unknown serials: {preview.invalidSerials.join(", ")}
                </p>
              ) : null}
              {preview.invalidStatuses.length ? (
                <p className="text-destructive">
                  Invalid statuses: {preview.invalidStatuses.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            {!preview ? (
              <Button disabled={pending || !uploadFile} onClick={previewUpload}>Preview</Button>
            ) : (
              <Button
                disabled={
                  pending ||
                  preview.invalidSerials.length > 0 ||
                  preview.invalidStatuses.length > 0
                }
                onClick={applyUpload}
              >
                Confirm upload
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(scanRow)}
        onOpenChange={(open) => {
          if (!open && downloadKind !== "scans-excel") {
            setScanRow(null);
            setScanInput("");
            setScans([]);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Scan serials</DialogTitle>
            <DialogDescription>
              Keep the cursor in the field and scan with a scanner.
              Each Enter adds one serial. Serials that are not in the catalog
              are still included, with a blank model. Build the Excel file,
              review it, then use Upload P-COUNT.
            </DialogDescription>
          </DialogHeader>
          <form className="flex gap-2" onSubmit={addScan}>
            <Input
              autoFocus
              value={scanInput}
              onChange={(event) => setScanInput(event.target.value)}
              placeholder="Scan or enter serial number"
              autoComplete="off"
              aria-label="Serial number"
            />
            <Button type="submit" disabled={!scanInput.trim()}>
              Add
            </Button>
          </form>
          <div className="flex gap-4 text-sm">
            <span>
              Scanned: <strong>{scans.length}</strong>
            </span>
            <span>
              Unique valid:{" "}
              <strong>{scans.filter((scan) => scan.status === "valid").length}</strong>
            </span>
          </div>
          <DataTable
            chrome="plain"
            className="max-h-72 overflow-auto"
            data={scans}
            columns={scanColumns}
            getRowId={(row) => String(row.id)}
            stickyHeader
            empty={scans.length === 0}
            emptyMessage="No serials scanned yet."
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={downloadKind === "scans-excel"}
              onClick={() => setScanRow(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                downloadKind === "scans-excel" ||
                scans.some((scan) => scan.status === "validating") ||
                !scans.some(
                  (scan) => scan.status === "valid" || scan.status === "invalid",
                )
              }
              onClick={buildExcelFromScans}
            >
              Build Excel from scans
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LoadingModal
        open={downloadKind !== null}
        variant="minimal"
        title="Preparing download"
        description="Please wait while we build your Excel file."
      />
    </div>
  );
}
