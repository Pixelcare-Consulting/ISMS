"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { createColumnHelper, type RowSelectionState } from "@tanstack/react-table";

import { StockCountSessionBadge } from "@/features/stock-audit/components/stock-count-session-badge";
import { STOCK_COUNT_SESSION_LABELS } from "@/features/stock-audit/constants/stock-count-workflow";
import { buildStockCountHref } from "@/features/stock-audit/utils/stock-count-href";
import {
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import {
  DataTable,
  nextTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { Button } from "@/components/ui/button";

const sessionColumn = createColumnHelper<DataTableFeatures, SessionRow>();

interface SessionRow {
  id: string;
  sessionNo: string;
  status: keyof typeof STOCK_COUNT_SESSION_LABELS;
  branch: { name: string; sapCode: string };
  createdBy: { name: string | null; email: string };
  _count: { lines: number; variances: number };
  createdAt: Date;
}

interface PaginatedList<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface StockCountListPanelProps {
  sessions: PaginatedList<SessionRow>;
  initialSort?: string;
  initialSortDir?: string;
}

type StockCountSortField = "session" | "branch" | "status" | "createdBy";
type StockCountSortDir = "asc" | "desc";


export function StockCountListPanel({
  sessions,
  initialSort = "",
  initialSortDir = "desc",
}: StockCountListPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const statusFilter = searchParams.get("status");
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const indexOffset = (sessions.page - 1) * sessions.limit;
  const pageSize = parseTablePageSize(sessions.limit);
  const sort = (searchParams.get("sort") ?? initialSort) || "";
  const sortDir = (
    (searchParams.get("dir") ?? initialSortDir) === "asc" ? "asc" : "desc"
  ) as StockCountSortDir;

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(buildStockCountHref(1, limit, sort, sort ? sortDir : undefined, statusFilter));
  }

  function toggleSort(field: StockCountSortField) {
    const next = nextTableSort(field, sort, sortDir);
    router.push(buildStockCountHref(1, pageSize, next.sort, next.dir, statusFilter));
  }

  const columns = useMemo(() => {
    const cols: DataTableColumn<SessionRow>[] = [
      sessionColumn.display({
        id: "index",
        header: "#",
        enableSorting: false,
        cell: ({ row }) => indexOffset + row.index + 1,
        meta: { className: "tabular-nums text-muted-foreground" },
      }),
      sessionColumn.display({
        id: "session",
        header: "Session",
        enableSorting: true,
        cell: ({ row }) => (
          <Link href={`/inventory/stock-count/${row.original.id}`} className="font-medium hover:underline">
            {row.original.sessionNo}
          </Link>
        ),
      }),
      sessionColumn.display({
        id: "branch",
        header: "Branch",
        enableSorting: true,
        cell: ({ row }) => (
          <>
            {row.original.branch.name}
            <span className="ml-1 text-xs text-muted-foreground">({row.original.branch.sapCode})</span>
          </>
        ),
      }),
      sessionColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => <StockCountSessionBadge status={row.original.status} />,
      }),
      sessionColumn.display({
        id: "lines",
        header: "Lines",
        enableSorting: false,
        cell: ({ row }) => row.original._count.lines,
        meta: { align: "end" },
      }),
      sessionColumn.display({
        id: "variances",
        header: "Variances",
        enableSorting: false,
        cell: ({ row }) => row.original._count.variances,
        meta: { align: "end" },
      }),
      sessionColumn.display({
        id: "createdBy",
        header: "Created by",
        enableSorting: true,
        cell: ({ row }) => row.original.createdBy.name ?? row.original.createdBy.email,
        meta: { className: "text-sm text-muted-foreground" },
      }),
    ];
    return cols;
  }, [indexOffset]);

  return (
    <DataTable
      data={sessions.items}
      columns={columns}
      getRowId={(row) => row.id}
      manualSorting
      manualPagination
      enableSorting
      sorting={{
        sortKey: sort,
        sortDir,
        onSort: (key) => toggleSort(key as StockCountSortField),
      }}
      enableRowSelection
      rowSelection={rowSelection}
      onRowSelectionChange={setRowSelection}
      selectAllLabel="Select all stock count sessions"
      getSelectionLabel={(row) => `Select session ${row.sessionNo}`}
      stickyHeader
      empty={sessions.items.length === 0}
      emptyMessage="No count sessions yet."
      toolbarActions={
        <Button className="w-full sm:w-auto" asChild>
          <Link href="/inventory/monthly-sir">New count session</Link>
        </Button>
      }
      pagination={{
        total: sessions.total,
        page: sessions.page,
        totalPages: sessions.totalPages,
        itemLabel: "session",
        buildHref: (page) =>
          buildStockCountHref(page, pageSize, sort, sort ? sortDir : undefined, statusFilter),
      }}
      pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
    />
  );
}
