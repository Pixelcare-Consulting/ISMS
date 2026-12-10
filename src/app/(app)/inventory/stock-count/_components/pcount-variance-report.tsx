"use client";

import { useMemo, useState } from "react";
import type { StockVarianceStatus } from "@prisma/client";
import { createColumnHelper, type RowSelectionState } from "@tanstack/react-table";

import {
  STOCK_VARIANCE_STATUS_LABELS,
  VARIANCE_TYPES,
} from "@/features/stock-audit/constants/stock-count-workflow";
import type { StockCountSessionDetailDto } from "@/features/stock-audit/services/stock-count-session-detail";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/utils/cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  DataTable,
  useClientTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";

import { PCOUNT_RECOUNT_SESSION_STATUSES } from "./pcount-display";

type VarianceRow = StockCountSessionDetailDto["variances"][number];

const varianceColumn = createColumnHelper<DataTableFeatures, VarianceRow>();

interface PcountVarianceReportProps {
  variances: VarianceRow[];
  sessionStatus: StockCountSessionDetailDto["status"];
  pending: boolean;
  canRecount: boolean;
  onInvestigate: (varianceId: string, notes: string) => void;
  onReject: (varianceId: string, notes: string | undefined) => void;
  onRecount: (lineId: string) => void;
}

function VarianceNotesField({
  varianceId,
  lineId,
  status,
  savedNotes,
  pending,
  recountAllowed,
  canRecount,
  onInvestigate,
  onReject,
  onRecount,
}: {
  varianceId: string;
  lineId: string | null;
  status: VarianceRow["status"];
  savedNotes: string | null;
  pending: boolean;
  recountAllowed: boolean;
  canRecount: boolean;
  onInvestigate: (varianceId: string, notes: string) => void;
  onReject: (varianceId: string, notes: string | undefined) => void;
  onRecount: (lineId: string) => void;
}) {
  const [notes, setNotes] = useState("");
  const canAct = status === "open" || status === "investigating";

  return (
    <div className="flex flex-col gap-2">
      {canAct ? (
        <>
          <Input
            placeholder="Investigation notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
          {status === "open" ? (
            <Button
              size="sm"
              disabled={pending}
              onClick={() => onInvestigate(varianceId, notes)}
            >
              Start investigation
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => onReject(varianceId, notes.length > 0 ? notes : undefined)}
          >
            Reject
          </Button>
          {lineId && recountAllowed && canRecount ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => onRecount(lineId)}
            >
              Recount
            </Button>
          ) : null}
        </>
      ) : null}
      {savedNotes ? (
        <p className="text-xs text-muted-foreground">{savedNotes}</p>
      ) : null}
    </div>
  );
}

const NEUTRAL_BADGE = "border-slate-200 bg-slate-50 text-slate-600";

function varianceTypePresentation(varianceType: string): { label: string; className: string } {
  switch (varianceType) {
    case VARIANCE_TYPES.missing:
      return {
        label: "Missing",
        className: "border-rose-200 bg-rose-50 text-rose-800",
      };
    case VARIANCE_TYPES.surplus:
      return {
        label: "Surplus",
        className: "border-white-200 bg-white-50 text-white-800",
      };
    case VARIANCE_TYPES.status_mismatch:
      return {
        label: "Status mismatch",
        className: "border-violet-200 bg-violet-50 text-violet-800",
      };
    default:
      return {
        label: varianceType.trim() || "Unknown",
        className: NEUTRAL_BADGE,
      };
  }
}

function varianceStatusClass(status: StockVarianceStatus, sapDocRef: string | null): string {
  switch (status) {
    case "open":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "investigating":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "approved_adjustment":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "rejected":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "sap_handoff":
      return "border-violet-200 bg-violet-50 text-violet-800";
    case "closed":
      return sapDocRef?.trim()
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : "border-slate-200 bg-slate-100 text-slate-600";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function sapReference(
  variance: VarianceRow,
  sessionStatus: StockCountSessionDetailDto["status"],
): string {
  const documentNo = variance.sapDocRef?.trim();
  if (documentNo) return documentNo;
  if (variance.status === "sap_handoff" || sessionStatus === "adjustment_requested") {
    return "Pending SAP";
  }
  return "—";
}

export function PcountVarianceReport({
  variances,
  sessionStatus,
  pending,
  canRecount,
  onInvestigate,
  onReject,
  onRecount,
}: PcountVarianceReportProps) {
  const [varianceSelection, setVarianceSelection] = useState<RowSelectionState>({});
  const recountAllowed = PCOUNT_RECOUNT_SESSION_STATUSES.includes(
    sessionStatus as (typeof PCOUNT_RECOUNT_SESSION_STATUSES)[number],
  );

  const varianceSort = useClientTableSort(variances, {
    serial: (variance) => variance.line?.serialNumber.serialNo ?? null,
    type: (variance) => variance.varianceType,
    status: (variance) => variance.status,
    sapRef: (variance) => variance.sapDocRef,
  });

  const columns = useMemo(() => {
    const cols: DataTableColumn<VarianceRow>[] = [
      varianceColumn.display({
        id: "serial",
        header: "Serial / SKU",
        enableSorting: true,
        cell: ({ row }) => {
          const variance = row.original;
          if (!variance.line) return "—";
          return (
            <>
              <div className="font-mono text-sm">{variance.line.serialNumber.serialNo}</div>
              <div className="text-xs text-muted-foreground">{variance.line.model.skuCode}</div>
            </>
          );
        },
        meta: { wrap: true },
      }),
      varianceColumn.display({
        id: "type",
        header: "Variance type",
        enableSorting: true,
        cell: ({ row }) => {
          const type = varianceTypePresentation(row.original.varianceType);
          return (
            <Badge variant="outline" className={cn("font-medium", type.className)}>
              {type.label}
            </Badge>
          );
        },
      }),
      varianceColumn.display({
        id: "description",
        header: "Description",
        enableSorting: false,
        cell: ({ row }) => row.original.description?.trim() || "—",
        meta: { wrap: true, className: "max-w-64 whitespace-normal" },
      }),
      varianceColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={cn(
              "font-medium",
              varianceStatusClass(row.original.status, row.original.sapDocRef),
            )}
          >
            {STOCK_VARIANCE_STATUS_LABELS[row.original.status]}
          </Badge>
        ),
      }),
      varianceColumn.display({
        id: "sapRef",
        header: "SAP reference",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {sapReference(row.original, sessionStatus)}
          </span>
        ),
      }),
      varianceColumn.display({
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => {
          const variance = row.original;
          return (
            <VarianceNotesField
              key={variance.id}
              varianceId={variance.id}
              lineId={variance.line?.id ?? null}
              status={variance.status}
              savedNotes={variance.investigationNotes}
              pending={pending}
              recountAllowed={recountAllowed}
              canRecount={canRecount}
              onInvestigate={onInvestigate}
              onReject={onReject}
              onRecount={onRecount}
            />
          );
        },
        meta: { wrap: true },
      }),
    ];
    return cols;
  }, [
    onInvestigate,
    onRecount,
    canRecount,
    onReject,
    pending,
    recountAllowed,
    sessionStatus,
  ]);

  return (
    <Card id="pcount-variance" className="min-w-0 scroll-mt-24 rounded-2xl border-slate-200/80 bg-white shadow-sm">
      <CardHeader>
        <CardTitle>Variance report</CardTitle>
        <CardDescription>
          Investigate or reject differences, then post differences to correct local stock and
          send an inventory posting to SAP when connected.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          chrome="plain"
          data={varianceSort.sorted}
          columns={columns}
          getRowId={(row) => row.id}
          manualSorting
          enableSorting
          sorting={{
            sortKey: varianceSort.sortKey,
            sortDir: varianceSort.sortDir,
            onSort: varianceSort.toggleSort,
          }}
          enableRowSelection
          rowSelection={varianceSelection}
          onRowSelectionChange={setVarianceSelection}
          selectAllLabel="Select all variances"
          getSelectionLabel={(row) => `Select variance ${row.id}`}
          stickyHeader
          empty={varianceSort.sorted.length === 0}
          emptyMessage="No variances yet."
        />
      </CardContent>
    </Card>
  );
}
