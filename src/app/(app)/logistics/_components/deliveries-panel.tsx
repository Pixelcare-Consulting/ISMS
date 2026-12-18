"use client";

import { DrNoText } from "@/app/(app)/logistics/_components/dr-no-text";
import { createColumnHelper } from "@tanstack/react-table";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { formatInventoryDrDate } from "@/app/(app)/inventory/_components/inventory-list-format";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import {
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import { uniqueSearchSuggestions } from "@/components/data-table/table-search-bar";
import {
  DataTable,
  nextTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { Button } from "@/components/ui/button";
import {
  DeliveryReturnCell,
  type LatestDeliveryReturn,
} from "@/app/(app)/logistics/_components/delivery-return-dialogs";
import {
  buildLogisticsPageHref,
  LOGISTICS_DELIVERIES_PATH,
} from "@/app/(app)/logistics/_components/logistics-paths";
import { CheckSapNowButton } from "@/app/(app)/logistics/_components/check-sap-now-button";
import { CompactProgressRail } from "@/app/(app)/logistics/_components/compact-progress-rail";
import { buildDeliveryTracker } from "@/app/(app)/logistics/_components/delivery-tracker";
import type { WorkflowStatusOption } from "@/features/logistics/constants/workflow-codes";
import {
  formatSapDocNo,
  DR_DATE_LABEL,
  DR_NO_LABEL,
  SAP_DOC_NO_LABEL,
} from "@/features/logistics/lib/sap-doc-number";
import type { OrderSapDocType } from "@/features/orders/constants/order-sap-doc-type";
import {
  LogisticsListViewSwitch,
  useLogisticsListProgressView,
} from "@/app/(app)/logistics/_components/logistics-list-view-switch";
import { parseDateRangeFilter, type DateRangeFilter } from "@/utils/date-range-filter";
import { TableDateRangeFilter } from "@/components/data-table/table-date-range-filter";
import { useUrlFilterParams } from "@/components/data-table/use-url-filter-params";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { KPI_STATUS_PARAM } from "@/lib/kpi-cards";
import { manilaDateTime } from "@/features/orders/utils/manila-calendar";

interface StatusCodeRef {
  id: string;
  code: string;
  name: string;
  color?: string | null;
}

interface PaginatedList<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface DeliveryRow {
  id: string;
  deliveryNo: string;
  sapDocNo: string | null;
  drNo: string | null;
  drDate: Date | string | null;
  statusCode: StatusCodeRef;
  branch: { name: string };
  order: {
    orderNumber: string;
    sapDocType: OrderSapDocType | null;
    /** Supply Planning's final approval (SO date for orders imported from SAP). */
    processedAt: Date | string | null;
  } | null;
  /** Reject requests, newest first. */
  returnRequests: LatestDeliveryReturn[];
}

interface DeliveriesPanelProps {
  deliveries: PaginatedList<DeliveryRow>;
  workflowStatuses: readonly WorkflowStatusOption[];
  /** Shows "Check SAP now" (dispatch or logistics manage permission). */
  canCheckSap?: boolean;
  initialSort?: string;
  initialSortDir?: string;
  /** Search term from the URL. The server filters on it, across every page. */
  initialQuery?: string;
}

const SEARCH_DEBOUNCE_MS = 350;

const deliveryColumn = createColumnHelper<DataTableFeatures, DeliveryRow>();

function sapDocNo(row: DeliveryRow): string | null {
  return formatSapDocNo(row.sapDocNo, row.order?.sapDocType);
}

/** Manila date and time of the SP approval; "—" for deliveries with no approved order. */
function formatSpApproved(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : manilaDateTime(date).dateTime;
}

type DeliverySortField = "deliveryNo" | "orderNumber" | "spApprovedAt" | "branch" | "status";
type DeliverySortDir = "asc" | "desc";

export function DeliveriesPanel({
  deliveries,
  workflowStatuses,
  canCheckSap = false,
  initialSort = "",
  initialSortDir = "desc",
  initialQuery = "",
}: DeliveriesPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const statusFilter = searchParams.get("status");
  const dateRange = useMemo(
    () => parseDateRangeFilter({ from: searchParams.get("from"), to: searchParams.get("to") }),
    [searchParams],
  );
  const [progressView] = useLogisticsListProgressView();
  const { apply: applyFilters, pending: filtering } = useUrlFilterParams();
  const applySpApproved = useCallback(
    (range: DateRangeFilter) => applyFilters({ from: range.from, to: range.to }),
    [applyFilters],
  );
  const [query, setQuery] = useState(initialQuery);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageSize = parseTablePageSize(deliveries.limit);
  const sort = (searchParams.get("sort") ?? initialSort) || "";
  const sortDir = (
    (searchParams.get("dir") ?? initialSortDir) === "asc" ? "asc" : "desc"
  ) as DeliverySortDir;

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(
      buildLogisticsPageHref(
        LOGISTICS_DELIVERIES_PATH,
        1,
        limit,
        sort,
        sort ? sortDir : undefined,
        query,
        statusFilter,
        dateRange,
      ),
    );
  }

  function toggleSort(field: DeliverySortField) {
    const next = nextTableSort(field, sort, sortDir);
    router.push(
      buildLogisticsPageHref(
        LOGISTICS_DELIVERIES_PATH,
        1,
        pageSize,
        next.sort,
        next.dir,
        query,
        statusFilter,
        dateRange,
      ),
    );
  }

  /** Searches every page on the server, so a branch on another page is still found. */
  function handleSearch(value: string) {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      router.replace(
        buildLogisticsPageHref(
          LOGISTICS_DELIVERIES_PATH,
          1,
          pageSize,
          sort,
          sort ? sortDir : undefined,
          value,
          statusFilter,
          dateRange,
        ),
      );
    }, SEARCH_DEBOUNCE_MS);
  }

  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        deliveries.items.map((d) => d.deliveryNo),
        deliveries.items.map(sapDocNo),
        deliveries.items.map((d) => d.branch.name),
        deliveries.items.map((d) => d.order?.orderNumber),
        deliveries.items.map((d) => d.statusCode.name),
        deliveries.items.map((d) => d.statusCode.code),
      ),
    [deliveries.items],
  );

  const indexOffset = (deliveries.page - 1) * deliveries.limit;
  const columns = useMemo(() => {
    const cols: DataTableColumn<DeliveryRow>[] = [
      deliveryColumn.display({
        id: "index",
        header: "#",
        enableSorting: false,
        cell: ({ row }) => indexOffset + row.index + 1,
        meta: { className: "text-center tabular-nums text-muted-foreground" },
      }),
      deliveryColumn.accessor((row) => row.deliveryNo, {
        id: "deliveryNo",
        header: "No.",
        enableSorting: true,
        cell: ({ row }) => (
          <Link
            href={`/logistics/deliveries/${row.original.id}`}
            className="font-medium hover:underline"
          >
            {row.original.deliveryNo}
          </Link>
        ),
      }),
      deliveryColumn.display({
        id: "progress",
        header: "Progress",
        enableSorting: false,
        cell: ({ row }) => (
          <CompactProgressRail
            ariaLabel={`${row.original.deliveryNo} progress`}
            items={buildDeliveryTracker(
              {
                code: row.original.statusCode.code,
                name: row.original.statusCode.name,
                color: row.original.statusCode.color ?? null,
              },
              [],
              workflowStatuses,
            )}
          />
        ),
        meta: { className: "w-52 min-w-52" },
      }),
      deliveryColumn.accessor((row) => sapDocNo(row) ?? "", {
        id: "sapDocNo",
        header: SAP_DOC_NO_LABEL,
        enableSorting: false,
        cell: ({ row }) => sapDocNo(row.original) ?? "—",
      }),
      deliveryColumn.accessor((row) => row.drNo ?? "", {
        id: "drNo",
        header: DR_NO_LABEL,
        enableSorting: false,
        cell: ({ row }) => <DrNoText value={row.original.drNo} />,
      }),
      deliveryColumn.accessor((row) => row.drDate ?? "", {
        id: "drDate",
        header: DR_DATE_LABEL,
        enableSorting: false,
        cell: ({ row }) => formatInventoryDrDate(row.original.drDate),
      }),
      deliveryColumn.accessor((row) => row.order?.orderNumber ?? "", {
        id: "orderNumber",
        header: "Order",
        enableSorting: true,
        cell: ({ row }) => row.original.order?.orderNumber ?? "—",
      }),
      deliveryColumn.accessor((row) => row.order?.processedAt ?? "", {
        id: "spApprovedAt",
        header: "SP approved",
        enableSorting: true,
        cell: ({ row }) => formatSpApproved(row.original.order?.processedAt),
        meta: { className: "whitespace-nowrap tabular-nums" },
      }),
      deliveryColumn.accessor((row) => row.branch.name, {
        id: "branch",
        header: "Branch",
        enableSorting: true,
      }),
      deliveryColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => (
          <StatusCodeBadge
            code={row.original.statusCode.code}
            name={row.original.statusCode.name}
            color={row.original.statusCode.color}
          />
        ),
      }),
      deliveryColumn.display({
        id: "return",
        header: "Rejected",
        enableSorting: false,
        cell: ({ row }) => <DeliveryReturnCell returns={row.original.returnRequests} />,
      }),
      deliveryColumn.display({
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/logistics/deliveries/${row.original.id}`}>Open</Link>
          </Button>
        ),
      }),
    ];
    if (!progressView) return cols.filter((column) => column.id !== "progress");
    const progressIds = new Set([
      "deliveryNo",
      "progress",
      "orderNumber",
      "spApprovedAt",
      "branch",
      "status",
      "return",
      "actions",
    ]);
    return cols.filter((column) => column.id != null && progressIds.has(column.id));
  }, [indexOffset, progressView, workflowStatuses]);

  return (
    <DataTable
      data={deliveries.items}
      columns={columns}
      getRowId={(row) => row.id}
      manualSorting
      manualPagination
      enableSorting
      sorting={{
        sortKey: sort,
        sortDir,
        onSort: (columnId) => toggleSort(columnId as DeliverySortField),
      }}
      stickyHeader
      search={{ value: query, onChange: handleSearch, placeholder: "Search deliveries…", suggestions }}
      searchTrailing={
        // SP approval date and status narrow the cards and the table together (`?from=&to=&status=`).
        <div
          className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto sm:max-w-none"
          aria-busy={filtering}
        >
          <TableDateRangeFilter
            label="SP approved"
            idPrefix="deliveries-sp-approved"
            value={dateRange}
            onChange={applySpApproved}
            disabled={filtering}
          />
          <SearchableSelect
            id="deliveries-status-filter"
            ariaLabel="Status"
            options={workflowStatuses.map((option) => ({ id: option.code, label: option.name }))}
            value={statusFilter ?? ""}
            onChange={(code) => applyFilters({ [KPI_STATUS_PARAM]: code || undefined })}
            placeholder="All statuses"
            searchPlaceholder="Search status…"
            emptyMessage="No status matches."
            allowClear
            disabled={filtering}
            side="top"
            align="end"
            className="min-w-0 flex-1 basis-36 sm:w-44 sm:flex-none"
          />
        </div>
      }
      toolbarActions={
        <>
          {canCheckSap ? <CheckSapNowButton /> : null}
          <LogisticsListViewSwitch />
        </>
      }
      pagination={{
        total: deliveries.total,
        page: deliveries.page,
        totalPages: deliveries.totalPages,
        itemLabel: "delivery",
        buildHref: (page) =>
          buildLogisticsPageHref(
            LOGISTICS_DELIVERIES_PATH,
            page,
            pageSize,
            sort,
            sort ? sortDir : undefined,
            query,
            statusFilter,
            dateRange,
          ),
      }}
      pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
      empty={deliveries.items.length === 0}
      emptyMessage={query.trim() ? "No results match your search." : "No deliveries."}
    />
  );
}
