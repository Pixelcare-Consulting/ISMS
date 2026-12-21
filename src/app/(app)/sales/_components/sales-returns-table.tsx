"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  CancelReturnDialog,
  type CancelReturnTarget,
} from "@/app/(app)/sales/_components/cancel-return-dialog";
import { EditSaleHeaderDialog } from "@/app/(app)/sales/_components/edit-sale-header-dialog";
import { EditSaleSerialDialog } from "@/app/(app)/sales/_components/edit-sale-serial-dialog";
import { ProcessReturnDialog } from "@/app/(app)/sales/_components/process-return-dialog";
import {
  ReplacementFlowDialogs,
  type ReplacementFlowTarget,
} from "@/app/(app)/sales/_components/replacement-flow-dialogs";
import {
  SaleDetailsDialog,
  type SaleDetailsLine,
  type SaleDetailsPayload,
  type SaleReturnConfirmAction,
} from "@/app/(app)/sales/_components/sale-details-dialog";
import {
  SALE_RETURN_CONFIRM_COPY,
  type SaleReturnPendingConfirm,
} from "@/app/(app)/sales/_components/sale-return-confirm";
import {
  approveReturnAction,
  cancelReturnAction,
  completeReturnRestoreAction,
  evaluateReturnAction,
  getSaleDetailsAction,
  rejectReturnAction,
  type SaleStatusCodeRef,
} from "@/features/sales/actions/sales.actions";
import type { SalesActionCapabilities } from "@/features/sales/constants/sales-permissions";
import { atrOdrfDownloadUrl } from "@/features/sales/constants/process-return";
import { TO_FOLLOW_SERIAL_LABEL } from "@/features/sales/constants/to-follow-serial";
import { capturesDeliveryReceipt } from "@/features/sales/utils/delivery-method";
import { uniqueSearchSuggestions } from "@/components/data-table";
import {
  DEFAULT_TABLE_PAGE_SIZE,
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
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
import { usePersistedBoolean } from "@/hooks/use-persisted-boolean";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import { TeamLeaderNamesCell } from "@/features/returns/components/team-leader-names-cell";
import {
  DataTable,
  nextTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { formatPeso } from "@/utils/format-currency";

const SEARCH_DEBOUNCE_MS = 350;

interface ReturnRow {
  id: string;
  returnRequestId: string;
  saleId: string;
  transactionNo: string;
  transactionDate: string | null;
  customerName: string | null;
  teamLeaderNames: string[];
  amount: string;
  atrStatus: string;
  atrStatusCode: SaleStatusCodeRef;
  returnStatus: string;
  returnStatusCode: SaleStatusCodeRef;
  actionType: "return" | "replacement";
  stockStatusCode: "STK" | "DEF";
  documentTypeName: string | null;
  requestNotes: string | null;
  problemDescriptionText: string | null;
  dealerRsNo: string | null;
  actualDateReturned: string | null;
  hasAtrOdrfPdf: boolean;
  origModelLabel: string | null;
  origSerialNo: string | null;
  newModelLabel: string | null;
  newSerialNo: string | null;
  origPrice: string;
  replSerialNo: string | null;
  replBranchName: string | null;
  replAmount: string | null;
  replInvoiceNo: string | null;
  createdAt: string;
  branch: { id: string; name: string };
}

type ReturnsSortField =
  | "transactionNo"
  | "date"
  | "branch"
  | "customer"
  | "amount"
  | "atrStatus"
  | "returnStatus"
  | "createdAt";
type ReturnsSortDir = "asc" | "desc";

interface SalesReturnsTableProps {
  result: {
    items: ReturnRow[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  capabilities: Pick<
    SalesActionCapabilities,
    | "canUpdateSaleHeader"
    | "canCreateSale"
    | "canRequestReturn"
    | "canEvaluateReturn"
    | "canApproveReturn"
    | "canCompleteReturn"
    | "canCancelReturn"
  >;
  initialSort?: string;
  initialSortDir?: string;
  listTab?: "branch" | "approvals";
  /** Search term from the URL. The server filters on it, across every page. */
  initialQuery?: string;
}

type EditingLine = {
  saleId: string;
  detailId: string;
  transactionNo: string;
  branchId: string;
  modelId: string | null;
  serialNumberId: string | null;
  serialNo: string;
  deliveryNo: string | null;
  deliveryDate: string | null;
  showDelivery: boolean;
  reserved: boolean;
};

const returnColumn = createColumnHelper<DataTableFeatures, ReturnRow>();

/** Sticky right freeze — View details stays on screen while the other columns scroll. */
const stickyHeadActions =
  "sticky right-0 z-40 border-l border-border/60 bg-card shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]";
const stickyCellActions =
  "sticky right-0 z-20 border-l border-border/60 bg-card shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]";

function buildReturnsHref(
  page: number,
  limit: number,
  sort?: string,
  sortDir?: string,
  tab: "branch" | "approvals" = "branch",
  /** Status KPI card filter (`?status=`). */
  status?: string | null,
  q?: string | null,
): string {
  const params = new URLSearchParams();
  params.set("tab", tab);
  if (q?.trim()) params.set("q", q.trim());
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  if (sort) params.set("sort", sort);
  if (sort && sortDir) params.set("dir", sortDir);
  return `/returns?${params.toString()}`;
}

function formatSaleDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

function truncateText(value: string | null, max = 48): string {
  const text = value?.trim() ?? "";
  if (!text) return "—";
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function actionTypeLabel(actionType: "return" | "replacement"): string {
  return actionType === "replacement" ? "Replacement" : "Return";
}

export function SalesReturnsTable({
  result,
  capabilities,
  initialSort = "",
  initialSortDir = "desc",
  listTab = "branch",
  initialQuery = "",
}: SalesReturnsTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const statusFilter = searchParams.get("status");
  const [query, setQuery] = useState(initialQuery);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showAllColumns, setShowAllColumns] = usePersistedBoolean(
    "isms.sales.returns.showAllColumns",
  );
  const [pending, startTransition] = useTransition();
  const [detailsSaleId, setDetailsSaleId] = useState<string | null>(null);
  const [saleDetails, setSaleDetails] = useState<SaleDetailsPayload | null>(null);
  const [headerEditSale, setHeaderEditSale] =
    useState<SaleDetailsPayload | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<SaleReturnPendingConfirm | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CancelReturnTarget | null>(null);
  const [processReturnSale, setProcessReturnSale] = useState<{
    sale: SaleDetailsPayload;
    saleDetailId: string;
  } | null>(null);
  const [replacementTarget, setReplacementTarget] =
    useState<ReplacementFlowTarget | null>(null);
  const [editingLine, setEditingLine] = useState<EditingLine | null>(null);
  const pageSize = parseTablePageSize(result.limit);
  const sort = (searchParams.get("sort") ?? initialSort) || "";
  const sortDir = (
    (searchParams.get("dir") ?? initialSortDir) === "asc" ? "asc" : "desc"
  ) as ReturnsSortDir;

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(
      buildReturnsHref(1, limit, sort, sort ? sortDir : undefined, listTab, statusFilter, query),
    );
  }

  function toggleSort(field: ReturnsSortField) {
    const next = nextTableSort(field, sort, sortDir);
    router.push(
      buildReturnsHref(1, pageSize, next.sort, next.dir, listTab, statusFilter, query),
    );
  }

  /** Searches every page on the server, so a branch on another page is still found. */
  function handleSearch(value: string) {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      router.replace(
        buildReturnsHref(1, pageSize, sort, sort ? sortDir : undefined, listTab, statusFilter, value),
      );
    }, SEARCH_DEBOUNCE_MS);
  }

  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        result.items.map((row) => row.transactionNo),
        result.items.map((row) => row.branch.name),
        result.items.map((row) => row.customerName ?? ""),
        result.items.flatMap((row) => row.teamLeaderNames),
        result.items.map((row) => row.returnStatusCode.name),
        result.items.map((row) => row.documentTypeName ?? ""),
        result.items.map((row) => row.origModelLabel ?? ""),
        result.items.map((row) => row.origSerialNo ?? ""),
        result.items.map((row) => row.newModelLabel ?? ""),
        result.items.map((row) => row.newSerialNo ?? ""),
      ),
    [result.items],
  );

  function refreshSaleDetails(saleId: string) {
    startTransition(async () => {
      const res = await getSaleDetailsAction(saleId);
      if ("error" in res) {
        toast.error(res.error);
        setDetailsSaleId(null);
        setSaleDetails(null);
        return;
      }
      setSaleDetails(res);
    });
  }

  function openSaleDetails(saleId: string) {
    setDetailsSaleId(saleId);
    setSaleDetails(null);
    refreshSaleDetails(saleId);
  }

  function handleEditLine(line: SaleDetailsLine) {
    if (!saleDetails) return;
    if (line.serialNumberId || line.serialNo !== TO_FOLLOW_SERIAL_LABEL) {
      toast.error("Only TO-FOLLOW sale lines can be edited");
      return;
    }
    setEditingLine({
      saleId: saleDetails.id,
      detailId: line.detailId,
      transactionNo: saleDetails.transactionNo,
      branchId: saleDetails.stockBranchId,
      modelId: line.modelId,
      serialNumberId: line.serialNumberId,
      serialNo: line.serialNo,
      deliveryNo: line.deliveryNo,
      deliveryDate: line.deliveryDate,
      showDelivery: capturesDeliveryReceipt(
        saleDetails.customerDeliveryMethod?.name,
      ),
      reserved: saleDetails.reserved,
    });
  }

  function handleDetailsReturnAction(
    action: SaleReturnConfirmAction,
    detailId?: string,
    returnRequestId?: string,
  ) {
    if (!saleDetails) return;
    if (action === "request") {
      if (!detailId) {
        toast.error("Select a serial line to request return");
        return;
      }
      setProcessReturnSale({ sale: saleDetails, saleDetailId: detailId });
      return;
    }
    if (action === "complete_replacement") {
      if (!returnRequestId) return;
      setReplacementTarget({
        returnRequestId,
        saleId: saleDetails.id,
        transactionNo: saleDetails.transactionNo,
        transactionDate: saleDetails.transactionDate,
        branchId: saleDetails.branchId,
        branchName: saleDetails.branch.name,
      });
      return;
    }
    setPendingConfirm({
      saleId: saleDetails.id,
      returnRequestId,
      transactionNo: saleDetails.transactionNo,
      branchName: saleDetails.branch.name,
      action,
    });
  }

  function startRowComplete(row: ReturnRow) {
    if (row.returnStatus !== "approved" || !capabilities.canCompleteReturn) {
      return;
    }
    if (row.actionType === "replacement") {
      setReplacementTarget({
        returnRequestId: row.returnRequestId,
        saleId: row.saleId,
        transactionNo: row.transactionNo,
        transactionDate: row.transactionDate,
        branchId: row.branch.id,
        branchName: row.branch.name,
      });
      return;
    }
    setPendingConfirm({
      saleId: row.saleId,
      returnRequestId: row.returnRequestId,
      transactionNo: row.transactionNo,
      branchName: row.branch.name,
      action: "restore",
    });
  }

  function confirmPendingAction() {
    if (!pendingConfirm) return;
    const { action, returnRequestId } = pendingConfirm;
    const successMessage = SALE_RETURN_CONFIRM_COPY[action].successMessage;

    startTransition(async () => {
      let res: { error?: string; success?: boolean };

      switch (action) {
        case "request":
        case "complete_replacement":
          return;
        case "evaluate":
          if (!returnRequestId) return;
          res = await evaluateReturnAction(returnRequestId);
          break;
        case "approve":
          if (!returnRequestId) return;
          res = await approveReturnAction(returnRequestId);
          break;
        case "reject":
          if (!returnRequestId) return;
          res = await rejectReturnAction(returnRequestId);
          break;
        case "restore":
          if (!returnRequestId) return;
          res = await completeReturnRestoreAction(returnRequestId);
          break;
        default: {
          const _exhaustive: never = action;
          void _exhaustive;
          return;
        }
      }

      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(successMessage);
      setPendingConfirm(null);
      router.refresh();
      if (detailsSaleId) {
        const refreshed = await getSaleDetailsAction(detailsSaleId);
        if ("error" in refreshed) {
          setDetailsSaleId(null);
          setSaleDetails(null);
        } else {
          setSaleDetails(refreshed);
        }
      }
    });
  }

  const columns = useMemo(() => {
    const cols: DataTableColumn<ReturnRow>[] = [
      returnColumn.display({
        id: "returnStatus",
        header: "STATUS",
        enableSorting: true,
        cell: ({ row }) => (
          <StatusCodeBadge
            code={row.original.returnStatusCode.code}
            name={row.original.returnStatusCode.name}
            color={row.original.returnStatusCode.color}
          />
        ),
      }),
      returnColumn.display({
        id: "documentType",
        header: "DOC TYPE",
        enableSorting: false,
        cell: ({ row }) => row.original.documentTypeName?.trim() || "—",
      }),
      returnColumn.display({
        id: "type",
        header: "TYPE",
        enableSorting: false,
        cell: ({ row }) => actionTypeLabel(row.original.actionType),
      }),
      returnColumn.accessor((row) => row.branch.name, {
        id: "branch",
        header: "BRANCH SOLD",
        enableSorting: true,
      }),
      returnColumn.display({
        id: "teamLeader",
        header: "TL NAME",
        enableSorting: false,
        cell: ({ row }) => <TeamLeaderNamesCell names={row.original.teamLeaderNames} />,
      }),
      returnColumn.display({
        id: "customer",
        header: "CUSTOMER",
        enableSorting: false,
        cell: ({ row }) => (
          <span
            className="block max-w-44 truncate"
            title={row.original.customerName?.trim() || undefined}
          >
            {row.original.customerName?.trim() || "—"}
          </span>
        ),
      }),
      returnColumn.display({
        id: "origModel",
        header: "ORIG MODEL",
        enableSorting: false,
        cell: ({ row }) => row.original.origModelLabel ?? "—",
      }),
      returnColumn.display({
        id: "origSerial",
        header: "ORIG SN",
        enableSorting: false,
        cell: ({ row }) => row.original.origSerialNo ?? "—",
        meta: { className: "font-mono" },
      }),
      returnColumn.display({
        id: "newModel",
        header: "NEW MODEL",
        enableSorting: false,
        cell: ({ row }) => row.original.newModelLabel ?? "—",
      }),
      returnColumn.display({
        id: "newSerial",
        header: "NEW SN",
        enableSorting: false,
        cell: ({ row }) => row.original.newSerialNo ?? "—",
        meta: { className: "font-mono" },
      }),
      returnColumn.display({
        id: "transactionNo",
        header: "ORIG TRN",
        enableSorting: true,
        cell: ({ row }) =>
          row.original.transactionNo || row.original.saleId.slice(-8),
        meta: { className: "font-mono font-semibold" },
      }),
      returnColumn.display({
        id: "date",
        header: "ORIG DATE",
        enableSorting: true,
        cell: ({ row }) => formatSaleDate(row.original.transactionDate),
        meta: { className: "tabular-nums" },
      }),
    ];

    if (showAllColumns) {
      cols.push(
        returnColumn.display({
          id: "origPrice",
          header: "ORIG PRICE",
          enableSorting: false,
          cell: ({ row }) => formatPeso(Number(row.original.origPrice)),
          meta: { align: "end", className: "font-mono" },
        }),
        returnColumn.display({
          id: "rsNo",
          header: "RS NO",
          enableSorting: false,
          cell: ({ row }) => row.original.dealerRsNo?.trim() || "—",
        }),
        returnColumn.display({
          id: "dateReturned",
          header: "DATE RETURNED",
          enableSorting: false,
          cell: ({ row }) => formatSaleDate(row.original.actualDateReturned),
          meta: { className: "tabular-nums" },
        }),
        returnColumn.display({
          id: "replBranch",
          header: "REPL BRANCH",
          enableSorting: false,
          cell: ({ row }) => row.original.replBranchName ?? "—",
        }),
        returnColumn.display({
          id: "replAmount",
          header: "REPL AMOUNT",
          enableSorting: false,
          cell: ({ row }) =>
            row.original.replAmount != null
              ? formatPeso(Number(row.original.replAmount))
              : "—",
          meta: { align: "end", className: "font-mono" },
        }),
        returnColumn.display({
          id: "replInvoice",
          header: "REPL INVOICE",
          enableSorting: false,
          cell: ({ row }) => row.original.replInvoiceNo ?? "—",
          meta: { className: "font-mono" },
        }),
      );
    }

    cols.push(
      returnColumn.display({
        id: "problem",
        header: "PROBLEM",
        enableSorting: false,
        cell: ({ row }) => {
          const full =
            row.original.problemDescriptionText?.trim() ||
            row.original.requestNotes?.trim() ||
            "";
          return (
            <span
              className="block max-w-44 truncate text-sm text-muted-foreground"
              title={full || undefined}
            >
              {truncateText(
                row.original.problemDescriptionText ?? row.original.requestNotes,
              )}
            </span>
          );
        },
      }),
      returnColumn.display({
        id: "atr",
        header: "ATR/ODRF",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.hasAtrOdrfPdf ? (
            <a
              href={atrOdrfDownloadUrl(row.original.returnRequestId)}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Download
            </a>
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          ),
      }),
    );

    if (showAllColumns) {
      cols.push(
        returnColumn.display({
          id: "createdAt",
          header: "CREATED",
          enableSorting: true,
          cell: ({ row }) => formatSaleDate(row.original.createdAt),
          meta: { className: "tabular-nums" },
        }),
      );
    }

    cols.push(
      returnColumn.display({
        id: "actions",
        header: "ACTIONS",
        enableSorting: false,
        enableHiding: false,
        meta: {
          headClassName: stickyHeadActions,
          className: stickyCellActions,
        },
        cell: ({ row }) => {
          const canCompleteRow =
            row.original.returnStatus === "approved" &&
            capabilities.canCompleteReturn;
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => openSaleDetails(row.original.saleId)}
              >
                View details
              </Button>
              {canCompleteRow ? (
                <Button
                  size="sm"
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                  disabled={pending}
                  onClick={() => startRowComplete(row.original)}
                >
                  {row.original.actionType === "replacement"
                    ? "Replace Stock"
                    : "Return Stock"}
                </Button>
              ) : null}
            </div>
          );
        },
      }),
    );

    return cols;
  }, [capabilities.canCompleteReturn, pending, showAllColumns]);

  const copy = pendingConfirm ? SALE_RETURN_CONFIRM_COPY[pendingConfirm.action] : null;

  return (
    <div className="space-y-4">
      <DataTable
        data={result.items}
        columns={columns}
        getRowId={(row) => row.id}
        manualSorting
        manualPagination
        enableSorting
        sorting={{
          sortKey: sort,
          sortDir,
          onSort: (columnId) => toggleSort(columnId as ReturnsSortField),
        }}
        stickyHeader
        search={{
          value: query,
          onChange: handleSearch,
          placeholder: "Search returns…",
          suggestions,
        }}
        toolbarActions={
          result.items.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowAllColumns((v) => !v)}
            >
              {showAllColumns ? "Fewer columns" : "Show all columns"}
            </Button>
          ) : null
        }
        pagination={{
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          itemLabel: "return",
          buildHref: (page) =>
            buildReturnsHref(
              page,
              pageSize,
              sort,
              sort ? sortDir : undefined,
              listTab,
              statusFilter,
              query,
            ),
        }}
        pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
        empty={result.items.length === 0}
        emptyMessage={
          query.trim()
            ? "No results match your search."
            : "No return requests yet. Start one from Sales → View details → Request return."
        }
      />

      {detailsSaleId && saleDetails ? (
        <SaleDetailsDialog
          sale={saleDetails}
          open
          capabilities={capabilities}
          pending={pending}
          onEditLine={handleEditLine}
          onEditHeader={() => setHeaderEditSale(saleDetails)}
          onReturnAction={handleDetailsReturnAction}
          onCancelReturn={(request) => {
            setCancelTarget({
              returnRequestId: request.id,
              transactionNo: saleDetails.transactionNo,
              status: request.status,
            });
          }}
          onOpenChange={(open) => {
            if (!open) {
              setDetailsSaleId(null);
              setSaleDetails(null);
            }
          }}
        />
      ) : null}

      {headerEditSale ? (
        <EditSaleHeaderDialog
          key={headerEditSale.id}
          sale={headerEditSale}
          open
          onOpenChange={(open) => {
            if (!open) setHeaderEditSale(null);
          }}
          onSaved={() => {
            const saleId = headerEditSale.id;
            setHeaderEditSale(null);
            router.refresh();
            if (detailsSaleId === saleId) {
              refreshSaleDetails(saleId);
            }
          }}
        />
      ) : null}

      {editingLine ? (
        <EditSaleSerialDialog
          key={editingLine.detailId}
          saleId={editingLine.saleId}
          detailId={editingLine.detailId}
          transactionNo={editingLine.transactionNo}
          branchId={editingLine.branchId}
          modelId={editingLine.modelId}
          currentSerialId={editingLine.serialNumberId}
          currentSerialLabel={editingLine.serialNo}
          currentDeliveryNo={editingLine.deliveryNo}
          currentDeliveryDate={editingLine.deliveryDate}
          showDelivery={editingLine.showDelivery}
          reserved={editingLine.reserved}
          onClose={() => {
            const saleId = editingLine.saleId;
            setEditingLine(null);
            router.refresh();
            if (detailsSaleId === saleId) {
              refreshSaleDetails(saleId);
            }
          }}
        />
      ) : null}

      {processReturnSale ? (
        <ProcessReturnDialog
          sale={processReturnSale.sale}
          saleDetailId={processReturnSale.saleDetailId}
          open
          onOpenChange={(open) => {
            if (!open) setProcessReturnSale(null);
          }}
          onSubmitted={() => {
            const saleId = processReturnSale.sale.id;
            setProcessReturnSale(null);
            router.refresh();
            if (detailsSaleId === saleId) {
              refreshSaleDetails(saleId);
            }
          }}
        />
      ) : null}

      <CancelReturnDialog
        target={cancelTarget}
        cancel={cancelReturnAction}
        onClose={() => setCancelTarget(null)}
        onCancelled={() => {
          setCancelTarget(null);
          router.refresh();
          if (detailsSaleId) refreshSaleDetails(detailsSaleId);
        }}
      />

      <ReplacementFlowDialogs
        target={replacementTarget}
        onClose={() => setReplacementTarget(null)}
        onCompleted={() => {
          const saleId = replacementTarget?.saleId;
          setReplacementTarget(null);
          router.refresh();
          if (saleId && detailsSaleId === saleId) {
            refreshSaleDetails(saleId);
          }
        }}
      />

      <AlertDialog
        open={pendingConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !pending) {
            setPendingConfirm(null);
          }
        }}
      >
        <AlertDialogContent className="z-60" overlayClassName="z-60">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {copy?.title ?? "Are you sure?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm && copy ? (
                <>
                  {copy.description} Transaction{" "}
                  <span className="font-medium text-foreground">
                    {pendingConfirm.transactionNo}
                  </span>{" "}
                  at {pendingConfirm.branchName}.
                </>
              ) : (
                "Please confirm this action."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              className={
                pendingConfirm?.action === "approve"
                  ? "bg-amber-600 text-white hover:bg-amber-700"
                  : pendingConfirm?.action === "restore"
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : undefined
              }
              onClick={(event) => {
                event.preventDefault();
                confirmPendingAction();
              }}
            >
              {pending ? "Working…" : (copy?.confirmLabel ?? "Confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
