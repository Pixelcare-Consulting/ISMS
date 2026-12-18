"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";

import {
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { cn } from "@/utils/cn";

import {
  formatMonthlySirPeriod,
  monthlySirPersonLabel,
  monthlySirRequestNumber,
  monthlySirWorkflowBadgeClass,
  monthlySirWorkflowLabel,
  resolveMonthlySirRowStage,
  type MonthlySirListPage,
  type MonthlySirRow,
} from "./monthly-sir-model";

const sirColumn = createColumnHelper<DataTableFeatures, MonthlySirRow>();

interface MonthlySirRequestTableProps {
  requests: MonthlySirListPage;
  onView: (row: MonthlySirRow) => void;
  onPageSizeChange: (limit: TablePageSize) => void;
  buildPageHref: (page: number) => string;
}

function MonthlySirProgress({
  progress,
}: {
  progress: MonthlySirRow["progress"];
}) {
  if (!progress) return <span className="text-muted-foreground">—</span>;
  const percent = Math.min(100, Math.round(progress.ratio * 100));
  return (
    <div className="flex min-w-28 items-center gap-2">
      <div
        className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.expected}
        aria-valuenow={progress.counted}
        aria-label="Expected lines counted"
      >
        <div
          className="h-full rounded-full bg-emerald-600"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">
        {progress.counted}/{progress.expected}
      </span>
    </div>
  );
}

export function MonthlySirRequestTable({
  requests,
  onView,
  onPageSizeChange,
  buildPageHref,
}: MonthlySirRequestTableProps) {
  const pageSize = parseTablePageSize(requests.limit);
  const columns = useMemo(() => {
    const cols: DataTableColumn<MonthlySirRow>[] = [
      sirColumn.display({
        id: "branch",
        header: "Branch",
        cell: ({ row }) => (
          <span className="font-medium">{row.original.branch.name}</span>
        ),
      }),
      sirColumn.display({
        id: "branchCode",
        header: "Branch code",
        cell: ({ row }) => (
          <span className="tabular-nums text-muted-foreground">
            {row.original.branch.sapCode}
          </span>
        ),
      }),
      sirColumn.display({
        id: "requestNo",
        header: "Request #",
        cell: ({ row }) => (
          <span className="font-medium tabular-nums">
            {monthlySirRequestNumber(row.original)}
          </span>
        ),
      }),
      sirColumn.display({
        id: "period",
        header: "Period",
        cell: ({ row }) => formatMonthlySirPeriod(row.original.createdAt),
      }),
      sirColumn.display({
        id: "createdBy",
        header: "Created by",
        cell: ({ row }) => monthlySirPersonLabel(row.original.requestedBy) ?? "\u2014",
      }),
      sirColumn.display({
        id: "status",
        header: "Status",
        cell: ({ row }) => {
          const stage = resolveMonthlySirRowStage(row.original);
          return (
            <Badge
              variant="outline"
              className={cn("font-normal", monthlySirWorkflowBadgeClass(stage))}
            >
              {monthlySirWorkflowLabel(stage)}
            </Badge>
          );
        },
      }),
      sirColumn.display({
        id: "progress",
        header: "Progress",
        cell: ({ row }) => <MonthlySirProgress progress={row.original.progress} />,
      }),
      sirColumn.display({
        id: "view",
        header: "Details",
        enableHiding: false,
        cell: ({ row }) => (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onView(row.original)}
          >
            View details
          </Button>
        ),
      }),
    ];
    return cols;
  }, [onView]);

  return (
    <div className="min-w-0 overflow-x-auto">
      <DataTable
        data={requests.items}
        columns={columns}
        getRowId={(row) => row.id}
        manualPagination
        stickyHeader
        chrome="plain"
        tableClassName="text-sm"
        pageSize={{ value: pageSize, onChange: onPageSizeChange }}
        pagination={{
          total: requests.total,
          page: requests.page,
          totalPages: requests.totalPages,
          itemLabel: "request",
          buildHref: buildPageHref,
        }}
        empty={requests.items.length === 0}
        emptyMessage="No Monthly SIR requests found."
      />
    </div>
  );
}
