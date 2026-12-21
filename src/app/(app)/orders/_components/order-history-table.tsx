"use client";

import { createColumnHelper } from "@tanstack/react-table";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  DEFAULT_TABLE_PAGE_SIZE,
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import { CheckSapNowButton } from "@/app/(app)/logistics/_components/check-sap-now-button";
import { uniqueSearchSuggestions } from "@/components/data-table/table-search-bar";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import { OrderSourceBadge } from "@/features/orders/components/order-source-badge";
import { OrderTypeBadge } from "@/features/orders/components/order-type-badge";
import { ORDER_TYPE_ROUTE } from "@/features/orders/constants/order-type-route";
import { BRANCH_ORDER_STATUS_LABELS } from "@/features/orders/constants/order-status";
import type { OrderHistoryRow } from "@/features/orders/types/order-analytics";
import { ModeOfPaymentBadge } from "@/features/orders/components/mode-of-payment-badge";
import {
  DataTable,
  nextTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { Button } from "@/components/ui/button";
import { formatPeso } from "@/utils/format-currency";
import { KPI_STATUS_PARAM } from "@/lib/kpi-cards";
import type { BranchOrderStatus } from "@prisma/client";

const SEARCH_DEBOUNCE_MS = 350;

const historyColumn = createColumnHelper<DataTableFeatures, OrderHistoryRow>();

type HistorySortField = "orderNumber" | "branch" | "orderType" | "status" | "createdAt";
type HistorySortDir = "asc" | "desc";

interface OrderHistoryTableProps {
  result: {
    items: OrderHistoryRow[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  basePath: string;
  /** Offers "Check SAP now": Sales Orders made in SAP land here, already approved. */
  canCheckSap?: boolean;
  initialSort?: string;
  initialSortDir?: string;
  /** Search term from the URL. The server filters on it, across every page. */
  initialQuery?: string;
}

function buildHistoryHref(
  basePath: string,
  page: number,
  limit: number,
  sort?: string,
  sortDir?: string,
  typeFilter?: string | null,
  status?: string | null,
  q?: string | null,
): string {
  const params = new URLSearchParams();
  params.set("tab", "history");
  if (q?.trim()) params.set("q", q.trim());
  if (status) params.set(KPI_STATUS_PARAM, status);
  if (typeFilter === "manual" || typeFilter === "special") params.set("type", typeFilter);
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  if (sort) params.set("sort", sort);
  if (sort && sortDir) params.set("dir", sortDir);
  return `${basePath}?${params.toString()}`;
}

function formatHistoryDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function OrderHistoryTable({
  result,
  basePath,
  canCheckSap = false,
  initialSort = "createdAt",
  initialSortDir = "desc",
  initialQuery = "",
}: OrderHistoryTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(initialQuery);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageSize = parseTablePageSize(result.limit);
  const sort = (searchParams.get("sort") ?? initialSort) || "createdAt";
  const sortDir = (
    (searchParams.get("dir") ?? initialSortDir) === "asc" ? "asc" : "desc"
  ) as HistorySortDir;
  const urlType = searchParams.get("type");
  const preservedType = urlType === "manual" || urlType === "special" ? urlType : null;
  const status = searchParams.get(KPI_STATUS_PARAM);

  function historyHref(page: number, limit: number, nextSort?: string, nextDir?: string) {
    return buildHistoryHref(basePath, page, limit, nextSort, nextDir, preservedType, status, query);
  }

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  /** Searches every page on the server, so a branch on another page is still found. */
  function handleSearch(value: string) {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      router.replace(
        buildHistoryHref(basePath, 1, pageSize, sort, sort ? sortDir : undefined, preservedType, status, value),
      );
    }, SEARCH_DEBOUNCE_MS);
  }

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(historyHref(1, limit, sort, sort ? sortDir : undefined));
  }

  function toggleSort(field: HistorySortField) {
    const next = nextTableSort(field, sort, sortDir);
    router.push(historyHref(1, pageSize, next.sort, next.dir));
  }

  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        result.items.map((row) => row.orderNumber),
        result.items.map((row) => row.branchName),
        result.items.map((row) => row.lastUpdatedBy),
      ),
    [result.items],
  );

  const columns = useMemo(() => {
    const cols: DataTableColumn<OrderHistoryRow>[] = [
      historyColumn.accessor((row) => row.orderNumber, {
        id: "orderNumber",
        header: "Order #",
        enableSorting: true,
        meta: { className: "font-mono" },
      }),
      historyColumn.display({
        id: "orderType",
        header: "Type",
        enableSorting: true,
        cell: ({ row }) => <OrderTypeBadge orderType={row.original.orderType} />,
        meta: { mobile: "detail" },
      }),
      historyColumn.display({
        id: "source",
        header: "Source",
        enableSorting: false,
        cell: ({ row }) => <OrderSourceBadge source={row.original.source} />,
        meta: { mobile: "detail" },
      }),
      historyColumn.display({
        id: "modeOfPayment",
        header: "Mode of payment",
        enableSorting: false,
        cell: ({ row }) => <ModeOfPaymentBadge modeOfPayment={row.original.modeOfPayment} />,
        meta: { mobile: "detail" },
      }),
      historyColumn.accessor((row) => row.branchName, {
        id: "branch",
        header: "Branch",
        enableSorting: true,
        meta: { mobile: "detail" },
      }),
      historyColumn.accessor((row) => row.orderQty, {
        id: "orderQty",
        header: "Order Qty",
        enableSorting: false,
        meta: { mobile: "detail", className: "tabular-nums" },
      }),
      historyColumn.display({
        id: "totalAmt",
        header: "Total Amt",
        enableSorting: false,
        cell: ({ row }) => formatPeso(row.original.totalAmt),
        meta: { mobile: "detail", align: "end", className: "font-mono" },
      }),
      historyColumn.accessor((row) => row.appQty, {
        id: "appQty",
        header: "App Qty",
        enableSorting: false,
        meta: { mobile: "detail", className: "tabular-nums" },
      }),
      historyColumn.display({
        id: "appAmt",
        header: "App Amt",
        enableSorting: false,
        cell: ({ row }) => formatPeso(row.original.appAmt),
        meta: { mobile: "detail", align: "end", className: "font-mono" },
      }),
      historyColumn.display({
        id: "createdAt",
        header: "Date",
        enableSorting: true,
        cell: ({ row }) => (
          <div>
            <p>{formatHistoryDate(row.original.createdAt)}</p>
            <p className="text-xs text-muted-foreground">
              Updated {formatHistoryDate(row.original.updatedAt)}
            </p>
          </div>
        ),
        meta: { mobile: "detail" },
      }),
      historyColumn.accessor((row) => row.lastUpdatedBy, {
        id: "lastUpdatedBy",
        header: "Last updated by",
        enableSorting: false,
        meta: { mobile: "detail" },
      }),
      historyColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => (
          <StatusCodeBadge
            code={row.original.status}
            name={
              BRANCH_ORDER_STATUS_LABELS[row.original.status as BranchOrderStatus] ??
              row.original.status
            }
          />
        ),
      }),
      historyColumn.display({
        id: "view",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <Button size="sm" variant="outline" asChild>
            <Link href={`${ORDER_TYPE_ROUTE[row.original.orderType]}/${row.original.id}`}>View</Link>
          </Button>
        ),
        // Phones open it from the row details so Order # and Status fit without sideways scroll.
        meta: { mobile: "detail", align: "end" },
      }),
    ];
    return cols;
  }, [basePath]);

  return (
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
        onSort: (columnId) => toggleSort(columnId as HistorySortField),
      }}
      stickyHeader
      search={{
        value: query,
        onChange: handleSearch,
        placeholder: "Search history…",
        suggestions,
      }}
      pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
      toolbarActions={canCheckSap ? <CheckSapNowButton size="default" /> : undefined}
      pagination={{
        total: result.total,
        page: result.page,
        totalPages: result.totalPages,
        itemLabel: "order",
        buildHref: (page) => historyHref(page, pageSize, sort, sort ? sortDir : undefined),
      }}
      empty={result.items.length === 0}
      emptyMessage={
        query.trim()
          ? "No results match your search."
          : status
            ? "No orders with this status."
            : "No order history."
      }
    />
  );
}
