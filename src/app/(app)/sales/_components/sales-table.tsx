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
import { SalesTableFilters } from "@/app/(app)/sales/_components/sales-table-filters";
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
import { useSalesSource } from "@/app/(app)/sales/_components/sales-source";
import {
  approveReturnAction,
  cancelReturnAction,
  completeReturnRestoreAction,
  evaluateReturnAction,
  rejectReturnAction,
  type SaleStatusCodeRef,
} from "@/features/sales/actions/sales.actions";
import {
  SALES_LIST_DEFAULT_SORT,
  SALES_LIST_DEFAULT_SORT_DIR,
} from "@/features/sales/constants/sales-list-sort";
import { TO_FOLLOW_SERIAL_LABEL } from "@/features/sales/constants/to-follow-serial";
import { capturesDeliveryReceipt } from "@/features/sales/utils/delivery-method";
import {
  canEditSaleHeaderForLines,
  isOfficialSoldStatusCode,
} from "@/features/sales/utils/sale-header-edit";
import { parseSalesListFilters } from "@/features/sales/utils/sales-list-filters";
import { buildSalesPageHref } from "@/features/sales/utils/sales-page-href";
import type { SalesActionCapabilities } from "@/features/sales/constants/sales-permissions";
import { uniqueSearchSuggestions } from "@/components/data-table";
import {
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
import { DataTable, nextTableSort, type DataTableColumn, type DataTableFeatures } from "@/lib/data-table";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import { cn } from "@/utils/cn";
import { formatPeso } from "@/utils/format-currency";

const saleColumn = createColumnHelper<DataTableFeatures, SaleRow>();

/** One table row = one transaction detail (serial / TO-FOLLOW line). */
interface SaleRow {
  id: string;
  detailId: string;
  saleId: string;
  transactionNo: string;
  transactionDate: string | null;
  customerName: string | null;
  packageName: string | null;
  brandName: string | null;
  modelLabel: string | null;
  saleAmount: string;
  modelPrice: string | null;
  atrStatus: string;
  statusCode: SaleStatusCodeRef | null;
  branchId: string;
  branch: { id: string; name: string };
  /** Stock-source branch. Matches the sold branch when no alternate was set. */
  alternateBranch: { id: string; name: string };
  serialNumberId: string | null;
  serialNumber: { id: string; serialNo: string } | null;
  returnRequest: { id: string; status: string } | null;
  /** Set when this line was replaced on the same invoice. */
  wasReplacedLine: string | null;
  /** When the unit on this line was issued as a replacement. */
  replacedAt: string | null;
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
  /** Sale is reserved, so the serial picker cannot go back to TO-FOLLOW. */
  reserved: boolean;
};

type SalesSortField =
  | "transactionNo"
  | "date"
  | "branch"
  | "customer"
  | "amount"
  | "atrStatus"
  | "returnStatus";
type SalesSortDir = "asc" | "desc";

interface SalesTableProps {
  result: {
    items: SaleRow[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  capabilities: SalesActionCapabilities;
  initialSort?: string;
  initialSortDir?: string;
  /** Committed `?q=` value. The box stays local until the address updates. */
  searchQuery?: string;
  /** Branch filter choices; null hides it (Service Center tab). */
  branchOptions?: ReadonlyArray<{ id: string; name: string }> | null;
}

const SEARCH_DEBOUNCE_MS = 300;

function saleTransactionLabel(sale: SaleRow): string {
  return sale.transactionNo || sale.saleId.slice(-8);
}

/** Null serial means TO-FOLLOW was encoded (placeholder pending a real unit). */
function saleSerialLabel(sale: SaleRow): string {
  return sale.serialNumber?.serialNo ?? TO_FOLLOW_SERIAL_LABEL;
}

/** TRN no.; on phones the transaction date sits under it (the DATE column is hidden there). */
function TrnDetailCell({
  row,
  className,
}: {
  row: SaleRow;
  className?: string;
}) {
  const primary = saleTransactionLabel(row);

  return (
    <div className={cn("min-w-0", className)}>
      <div
        className="font-mono text-sm font-semibold whitespace-normal wrap-break-word md:truncate"
        title={primary}
      >
        {primary}
      </div>
      <div className="text-xs tabular-nums text-muted-foreground md:hidden">
        <SaleDateText row={row} />
      </div>
    </div>
  );
}

/** Transaction date, with the replacement date under it for a replacement unit. */
function SaleDateText({ row }: { row: SaleRow }) {
  return (
    <>
      <span className="block">{formatSaleDate(row.transactionDate)}</span>
      {row.replacedAt ? (
        <span className="block text-xs whitespace-nowrap text-muted-foreground">
          Replaced {formatSaleDate(row.replacedAt)}
        </span>
      ) : null}
    </>
  );
}

function SaleStatusBadge({ status }: { status: SaleStatusCodeRef | null }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  return <StatusCodeBadge code={status.code} name={status.name} color={status.color} />;
}

/** Serial; on phones the line status sits under it (the STATUS column is hidden there). */
function SerialCell({ row }: { row: SaleRow }) {
  return (
    <div className="min-w-0">
      <div className="min-w-0 font-mono whitespace-normal wrap-break-word md:whitespace-nowrap">
        {saleSerialLabel(row)}
      </div>
      <div className="mt-1 md:hidden">
        <SaleStatusBadge status={row.statusCode} />
      </div>
    </div>
  );
}

function formatSaleDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

/** Shared numeric ID per sale on this page (sibling serial lines reuse the same ID). */
function buildSaleIdMap(rows: SaleRow[]): Map<string, number> {
  const map = new Map<string, number>();
  let next = 1;
  for (const row of rows) {
    if (!map.has(row.saleId)) {
      map.set(row.saleId, next);
      next += 1;
    }
  }
  return map;
}

/**
 * Sticky left freeze (ID → TRN NO.) and sticky actions, from `md` up. On phones the
 * row is TRN / date, SN / status, and the row-details toggle holds the rest.
 */
const stickyHeadId =
  "md:sticky md:left-0 md:z-40 w-12 min-w-12 max-w-12 border-r border-border/60 bg-card";
const stickyHeadTrn =
  "md:sticky md:left-12 md:z-40 md:min-w-[11rem] md:max-w-[11rem] overflow-hidden md:border-r border-border/60 bg-card md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)] max-md:min-w-0 max-md:flex-1 max-md:basis-0";
const stickyCellId =
  "md:sticky md:left-0 md:z-20 w-12 min-w-12 max-w-12 overflow-hidden border-r border-border/60 bg-card";
const stickyCellTrn =
  "md:sticky md:left-12 md:z-20 md:min-w-[11rem] md:max-w-[11rem] overflow-hidden md:border-r border-border/60 bg-card md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.06)] max-md:min-w-0 max-md:flex-1 max-md:basis-0";
/**
 * Phone rows leave table layout so hidden columns cannot squeeze the serial
 * into one character per line. TRN and SN share the row; the details chevron stays narrow.
 */
const PHONE_SALES_TABLE_CLASS =
  "w-full max-md:block max-md:[&_thead]:block max-md:[&_thead]:w-full max-md:[&_tbody]:block max-md:[&_tbody]:w-full max-md:[&_tr]:flex max-md:[&_tr]:w-full max-md:[&_tr]:items-start";
const stickyHeadActions =
  "md:sticky md:right-0 md:z-40 border-l border-border/60 bg-card md:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]";
const stickyCellActions =
  "md:sticky md:right-0 md:z-20 border-l border-border/60 bg-card md:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]";
/** Shown in another cell on phones, so neither a column nor a row detail there. */
const desktopOnlyColumn = "hidden md:table-cell";

export function SalesTable({
  result,
  capabilities,
  initialSort = SALES_LIST_DEFAULT_SORT,
  initialSortDir = SALES_LIST_DEFAULT_SORT_DIR,
  searchQuery = "",
  branchOptions = null,
}: SalesTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const source = useSalesSource();
  const { getSaleDetails } = source;
  const committedQuery = searchQuery.trim();
  const [query, setQuery] = useState(committedQuery);
  const urlQueryRef = useRef(committedQuery);
  const [pending, startTransition] = useTransition();
  const [editingLine, setEditingLine] = useState<EditingLine | null>(null);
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
  const pageSize = parseTablePageSize(result.limit);
  const urlSort = searchParams.get("sort");
  const sort = urlSort || initialSort || SALES_LIST_DEFAULT_SORT;
  const sortDir = (
    ((urlSort ? searchParams.get("dir") : null) ?? initialSortDir) === "asc"
      ? "asc"
      : "desc"
  ) as SalesSortDir;
  const status = searchParams.get("status")?.trim() || undefined;
  const filterBranch = searchParams.get("branch");
  const filterFrom = searchParams.get("from");
  const filterTo = searchParams.get("to");
  const listFilters = useMemo(
    () => parseSalesListFilters({ branch: filterBranch, from: filterFrom, to: filterTo }),
    [filterBranch, filterFrom, filterTo],
  );

  useEffect(() => {
    const previous = urlQueryRef.current;
    urlQueryRef.current = committedQuery;
    setQuery((value) =>
      value.trim() === previous.trim() ? committedQuery : value,
    );
  }, [committedQuery]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = query.trim();
      if (next === committedQuery) return;
      router.push(
        buildSalesPageHref({
          ...listFilters,
          basePath: source.listHref,
          tab: source.listTab,
          page: 1,
          limit: pageSize,
          sort: sort || undefined,
          sortDir: sort ? sortDir : undefined,
          status,
          q: next || undefined,
        }),
        { scroll: false },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [
    committedQuery,
    listFilters,
    pageSize,
    query,
    router,
    sort,
    sortDir,
    status,
    source.listHref,
    source.listTab,
  ]);

  function salesHref(
    page: number,
    limit: number,
    nextSort?: string,
    nextSortDir?: string,
  ) {
    return buildSalesPageHref({
      ...listFilters,
      basePath: source.listHref,
      tab: source.listTab,
      page,
      limit,
      sort: nextSort,
      sortDir: nextSort && nextSortDir ? nextSortDir : undefined,
      status,
      q: committedQuery || undefined,
    });
  }

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(salesHref(1, limit, sort, sort ? sortDir : undefined));
  }

  function toggleSort(field: SalesSortField) {
    const next = nextTableSort(field, sort, sortDir);
    router.push(salesHref(1, pageSize, next.sort, next.dir));
  }
  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        result.items.map((sale) => sale.transactionNo),
        result.items.map((sale) => sale.branch.name),
        result.items.map((sale) => sale.alternateBranch.name),
        result.items.map((sale) => sale.customerName ?? ""),
        result.items.map((sale) => saleSerialLabel(sale)),
        result.items.map((sale) => sale.modelLabel ?? ""),
        result.items.map((sale) => sale.statusCode?.name ?? ""),
        result.items.map((sale) => sale.statusCode?.code ?? ""),
      ),
    [result.items],
  );
  const saleIdMap = useMemo(() => buildSaleIdMap(result.items), [result.items]);

  const columns = useMemo(() => {
    const cols: DataTableColumn<SaleRow>[] = [
      saleColumn.display({
        id: "id",
        header: "ID",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => saleIdMap.get(row.original.saleId) ?? "—",
        meta: {
          mobile: "detail",
          headClassName: stickyHeadId,
          className: cn(stickyCellId, "tabular-nums text-muted-foreground"),
        },
      }),
      saleColumn.display({
        id: "transactionNo",
        header: "TRN NO.",
        enableSorting: true,
        cell: ({ row }) => <TrnDetailCell row={row.original} />,
        meta: {
          headClassName: stickyHeadTrn,
          className: stickyCellTrn,
        },
      }),
      saleColumn.display({
        id: "date",
        header: "DATE",
        enableSorting: true,
        cell: ({ row }) => <SaleDateText row={row.original} />,
        meta: { className: cn(desktopOnlyColumn, "tabular-nums") },
      }),
      saleColumn.accessor((row) => row.branch.name, {
        id: "branch",
        header: source.copy.soldColumn,
        enableSorting: true,
        meta: { mobile: "detail" },
      }),
      saleColumn.accessor((row) => row.alternateBranch.name, {
        id: "alternateBranch",
        header: source.copy.stockSourceColumn,
        enableSorting: false,
        meta: { mobile: "detail" },
      }),
      saleColumn.display({
        id: "customer",
        header: "CUSTOMER",
        enableSorting: true,
        cell: ({ row }) => row.original.customerName?.trim() || "—",
        meta: { mobile: "detail", detailFullWidth: true },
      }),
      saleColumn.display({
        id: "package",
        header: "PACKAGE",
        enableSorting: false,
        cell: ({ row }) => row.original.packageName ?? "—",
        meta: { mobile: "detail" },
      }),
      saleColumn.display({
        id: "brand",
        header: "BRAND",
        enableSorting: false,
        cell: ({ row }) => row.original.brandName ?? "—",
        meta: { mobile: "detail" },
      }),
      saleColumn.display({
        id: "model",
        header: "MODEL",
        enableSorting: false,
        cell: ({ row }) => {
          const wasLine = row.original.wasReplacedLine;
          return (
            <div className="min-w-0">
              <p className="font-mono">{row.original.modelLabel ?? "—"}</p>
              {wasLine ? (
                <p className="mt-0.5 text-xs font-sans text-muted-foreground">{wasLine}</p>
              ) : null}
            </div>
          );
        },
        meta: { mobile: "detail" },
      }),
      saleColumn.display({
        id: "serial",
        header: "SN",
        enableSorting: false,
        cell: ({ row }) => <SerialCell row={row.original} />,
        // Shares the phone row with TRN. Normal wrapping only — not one character per line.
        meta: {
          wrap: true,
          className: "min-w-0 max-md:flex-1 max-md:basis-0 md:whitespace-nowrap",
        },
      }),
      saleColumn.display({
        id: "amount",
        header: "SALE",
        enableSorting: true,
        cell: ({ row }) => formatPeso(Number(row.original.saleAmount)),
        meta: { mobile: "detail", align: "end", className: "font-mono" },
      }),
      saleColumn.display({
        id: "modelPrice",
        header: "MODEL PRICE",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.modelPrice != null
            ? formatPeso(Number(row.original.modelPrice))
            : "—",
        meta: { mobile: "detail", align: "end", className: "font-mono" },
      }),
      saleColumn.display({
        id: "status",
        header: "STATUS",
        enableSorting: false,
        cell: ({ row }) => <SaleStatusBadge status={row.original.statusCode} />,
        meta: { className: desktopOnlyColumn },
      }),
      saleColumn.display({
        id: "actions",
        header: "ACTIONS",
        enableSorting: false,
        enableHiding: false,
        meta: {
          mobile: "detail",
          detailFullWidth: true,
          headClassName: stickyHeadActions,
          className: stickyCellActions,
        },
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="max-md:h-11"
              disabled={pending}
              onClick={() => openSaleDetails(row.original.saleId)}
            >
              View details
            </Button>
            {capabilities.canUpdateSaleHeader &&
            saleSerialLabel(row.original) === TO_FOLLOW_SERIAL_LABEL &&
            !isOfficialSoldStatusCode(row.original.statusCode?.code) ? (
              <Button
                size="sm"
                variant="outline"
                className="max-md:h-11"
                disabled={pending}
                onClick={() => openHeaderEdit(row.original.saleId)}
              >
                Edit
              </Button>
            ) : null}
          </div>
        ),
      }),
    ];

    return cols;
  }, [
    capabilities.canUpdateSaleHeader,
    pending,
    saleIdMap,
    source.copy.soldColumn,
    source.copy.stockSourceColumn,
  ]);

  function refreshSaleDetails(saleId: string) {
    startTransition(async () => {
      const res = await getSaleDetails(saleId);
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

  function openHeaderEdit(saleId: string) {
    startTransition(async () => {
      const res = await getSaleDetails(saleId);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      if (!canEditSaleHeaderForLines(res.lines)) {
        toast.error("Official Sold sales cannot have their header edited");
        return;
      }
      setHeaderEditSale(res);
    });
  }

  function handleReturnAction(
    action: SaleReturnConfirmAction,
    detailId?: string,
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
      if (!saleDetails.returnRequest?.id) return;
      setReplacementTarget({
        returnRequestId: saleDetails.returnRequest.id,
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
      returnRequestId: saleDetails.returnRequest?.id,
      transactionNo: saleDetails.transactionNo,
      branchName: saleDetails.branch.name,
      action,
    });
  }

  function confirmPendingAction() {
    if (!pendingConfirm) return;
    const { action, returnRequestId, successMessage } = {
      ...pendingConfirm,
      successMessage: SALE_RETURN_CONFIRM_COPY[pendingConfirm.action].successMessage,
    };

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
        const refreshed = await getSaleDetails(detailsSaleId);
        if ("error" in refreshed) {
          setDetailsSaleId(null);
          setSaleDetails(null);
        } else {
          setSaleDetails(refreshed);
        }
      }
    });
  }

  const copy = pendingConfirm
    ? SALE_RETURN_CONFIRM_COPY[pendingConfirm.action]
    : null;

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
          onSort: (columnId) => toggleSort(columnId as SalesSortField),
        }}
        stickyHeader
        tableClassName={PHONE_SALES_TABLE_CLASS}
        search={{
          value: query,
          onChange: setQuery,
          placeholder: "Search sales…",
          suggestions,
        }}
        searchTrailing={<SalesTableFilters filters={listFilters} branches={branchOptions} />}
        pagination={{
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          itemLabel: "sale line",
          buildHref: (page) =>
            salesHref(page, pageSize, sort, sort ? sortDir : undefined),
        }}
        pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
        empty={result.items.length === 0}
        emptyMessage="No results match your search."
      />

      {detailsSaleId && saleDetails ? (
        <SaleDetailsDialog
          sale={saleDetails}
          open
          capabilities={capabilities}
          pending={pending}
          onEditLine={handleEditLine}
          onEditHeader={() => setHeaderEditSale(saleDetails)}
          onReturnAction={handleReturnAction}
          onCancelReturn={() => {
            const request = saleDetails.returnRequest;
            if (!request) return;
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
