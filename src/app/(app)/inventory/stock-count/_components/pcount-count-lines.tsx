"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Download, Eye, Filter, Search } from "lucide-react";
import { createColumnHelper, type RowSelectionState } from "@tanstack/react-table";

import { isInTransitLine } from "@/features/stock-audit/lib/in-transit-line";
import { isReservedLine } from "@/features/stock-audit/lib/reserved-line";
import type { StockCountSessionDetailDto } from "@/features/stock-audit/services/stock-count-session-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/cn";
import {
  DataTable,
  useClientTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";

import { PCOUNT_SCANNED_LINE_STATUSES, csvCell, formatManilaDateTime } from "./pcount-display";

type CountLineRow = StockCountSessionDetailDto["lines"][number];
type LineTab = "all" | "scanned" | "pending";
type StatusFilter = "all" | "in_transit" | "reserved" | "pending" | "counted" | "variance" | "resolved";

const lineColumn = createColumnHelper<DataTableFeatures, CountLineRow>();
const HEAD_CLASS = "normal-case tracking-normal text-xs font-medium text-slate-500";

const LINE_TABS: { id: LineTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "scanned", label: "Scanned" },
  { id: "pending", label: "Pending" },
];

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All statuses" },
  { id: "pending", label: "Pending" },
  { id: "in_transit", label: "DIT (in transit)" },
  { id: "reserved", label: "RSV (reserved)" },
  { id: "counted", label: "Scanned" },
  { id: "variance", label: "Variance" },
  { id: "resolved", label: "Resolved" },
];

interface PcountCountLinesProps {
  sessionNo: string;
  sessionStatus: StockCountSessionDetailDto["status"];
  lines: CountLineRow[];
  pending: boolean;
  scan: ReactNode;
  toolbar: ReactNode;
  onMarkCounted: (lineId: string) => void;
}

/** Uncounted in-transit units show as DIT and reserved units as RSV, apart from pending lines. */
function displayStatus(line: CountLineRow): string {
  if (isInTransitLine(line)) return "in_transit";
  return isReservedLine(line) ? "reserved" : line.status;
}

function lineStatusPresentation(status: string): { label: string; className: string } {
  switch (status) {
    case "counted":
      return {
        label: "Scanned",
        className: "border-emerald-200 bg-emerald-50 text-emerald-700",
      };
    case "pending":
      return {
        label: "Pending",
        className: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "in_transit":
      return {
        label: "DIT",
        className: "border-sky-200 bg-sky-50 text-sky-700",
      };
    case "reserved":
      return {
        label: "RSV",
        className: "border-orange-200 bg-orange-50 text-orange-700",
      };
    case "variance":
      return {
        label: "Variance",
        className: "border-rose-200 bg-amber-50 text-rose-700",
      };
    case "resolved":
      return {
        label: "Resolved",
        className: "border-slate-200 bg-slate-100 text-slate-600",
      };
    default:
      return { label: status, className: "border-slate-200 bg-slate-50 text-slate-600" };
  }
}

function exportVisibleLines(sessionNo: string, rows: CountLineRow[]) {
  const header = ["#", "Serial", "SKU", "SKU name", "Status", "Surplus", "P-Count", "Remarks", "Recount"];
  const body = rows.map((line, index) => [
    String(index + 1),
    line.serialNumber.serialNo,
    line.model.skuCode,
    line.model.name,
    isInTransitLine(line) ? "DIT" : isReservedLine(line) ? "RSV" : line.status,
    line.expectedInCount ? "" : "Surplus",
    line.countedStatusCode ?? "",
    line.notes ?? "",
    line.recounted ? ["RECOUNTED", line.recountHistory].filter(Boolean).join(": ") : "",
  ]);
  const csv = [header, ...body].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeName = sessionNo.replace(/[^\w.-]+/g, "-");
  anchor.href = url;
  anchor.download = `pcount-${safeName}-lines.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PcountCountLines({
  sessionNo,
  sessionStatus,
  lines,
  pending,
  scan,
  toolbar,
  onMarkCounted,
}: PcountCountLinesProps) {
  const [tab, setTab] = useState<LineTab>("all");
  const [serialQuery, setSerialQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [pcountFilter, setPcountFilter] = useState("all");
  const [lineSelection, setLineSelection] = useState<RowSelectionState>({});

  const pcountCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const line of lines) {
      const code = line.countedStatusCode?.trim();
      if (code) codes.add(code);
    }
    return [...codes].sort((left, right) => left.localeCompare(right));
  }, [lines]);

  const scannedCount = lines.filter((line) => PCOUNT_SCANNED_LINE_STATUSES.has(line.status)).length;
  const pendingCount = lines.filter((line) => displayStatus(line) === "pending").length;
  const tabCount: Record<LineTab, number> = {
    all: lines.length,
    scanned: scannedCount,
    pending: pendingCount,
  };
  const filtersActive = statusFilter !== "all" || pcountFilter !== "all";

  const filtered = useMemo(() => {
    const query = serialQuery.trim().toLowerCase();
    return lines.filter((line) => {
      if (tab === "pending" && displayStatus(line) !== "pending") return false;
      if (tab === "scanned" && !PCOUNT_SCANNED_LINE_STATUSES.has(line.status)) return false;
      if (statusFilter !== "all" && displayStatus(line) !== statusFilter) return false;
      if (pcountFilter !== "all" && (line.countedStatusCode?.trim() || "") !== pcountFilter) {
        return false;
      }
      if (query && !line.serialNumber.serialNo.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [lines, pcountFilter, serialQuery, statusFilter, tab]);

  const lineSort = useClientTableSort(filtered, {
    serial: (line) => line.serialNumber.serialNo,
    status: displayStatus,
    pcount: (line) => line.countedStatusCode,
  });

  const columns = useMemo(() => {
    const cols: DataTableColumn<CountLineRow>[] = [
      lineColumn.display({
        id: "index",
        header: "#",
        enableSorting: false,
        cell: ({ row }) => row.index + 1,
        meta: { className: "w-12 tabular-nums text-muted-foreground", headClassName: HEAD_CLASS },
      }),
      lineColumn.display({
        id: "serial",
        header: "Serial Number",
        enableSorting: true,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-mono text-sm text-slate-900">{row.original.serialNumber.serialNo}</div>
            <div className="text-xs text-slate-500">
              {row.original.model.skuCode}
              {row.original.model.name ? ` · ${row.original.model.name}` : ""}
            </div>
          </div>
        ),
        meta: { wrap: true, headClassName: HEAD_CLASS },
      }),
      lineColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => {
          const presentation = lineStatusPresentation(displayStatus(row.original));
          return (
            <div className="flex flex-wrap items-center gap-1">
              <Badge variant="outline" className={cn("font-medium", presentation.className)}>
                {presentation.label}
              </Badge>
              {row.original.expectedInCount ? null : (
                <Badge variant="outline" className="font-medium">
                  Surplus
                </Badge>
              )}
              {row.original.recounted ? (
                <Badge
                  variant="outline"
                  className="border-violet-200 bg-violet-50 font-medium text-violet-800"
                >
                  Recounted
                </Badge>
              ) : null}
            </div>
          );
        },
        meta: { headClassName: HEAD_CLASS },
      }),
      lineColumn.display({
        id: "pcount",
        header: "P-Count",
        enableSorting: true,
        cell: ({ row }) => row.original.countedStatusCode?.trim() || "—",
        meta: { className: "font-mono text-sm", headClassName: HEAD_CLASS },
      }),
      lineColumn.display({
        id: "remarks",
        header: "Remarks",
        enableSorting: false,
        cell: ({ row }) => (
          <>
            <div>{row.original.notes?.trim() || "—"}</div>
            {row.original.recountHistory ? (
              <div className="text-xs text-slate-500">
                Before recount: {row.original.recountHistory}
              </div>
            ) : null}
          </>
        ),
        meta: { wrap: true, className: "max-w-56 whitespace-normal text-sm", headClassName: HEAD_CLASS },
      }),
      lineColumn.display({
        id: "action",
        header: "Action",
        enableSorting: false,
        cell: ({ row }) => {
          const line = row.original;
          const countedAt = formatManilaDateTime(line.countedAt);
          const countedBy = line.countedBy?.name?.trim() || line.countedBy?.email || "—";
          return (
            <div className="flex items-center justify-end gap-1">
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-slate-600">
                    <Eye aria-hidden />
                    View
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-2 text-sm">
                  <p className="font-medium text-slate-900">Line details</p>
                  <p className="font-mono text-xs">{line.serialNumber.serialNo}</p>
                  <p className="text-slate-600">
                    {line.model.skuCode}
                    {line.model.name ? ` · ${line.model.name}` : ""}
                  </p>
                  <p className="text-slate-600">Counted by {countedBy}</p>
                  <p className="text-slate-600">Counted at {countedAt ?? "—"}</p>
                </PopoverContent>
              </Popover>
              {sessionStatus === "in_progress" && line.status === "pending" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs font-medium text-slate-600"
                  disabled={pending}
                  onClick={() => onMarkCounted(line.id)}
                >
                  Mark counted
                </Button>
              ) : null}
            </div>
          );
        },
        meta: { align: "end", headClassName: cn(HEAD_CLASS, "text-right") },
      }),
    ];
    return cols;
  }, [onMarkCounted, pending, sessionStatus]);

  return (
    <Card className="min-w-0 rounded-2xl border-slate-200/80 bg-white shadow-sm">
      <CardContent className="space-y-4 p-4 sm:p-5">
        {scan}
        <div className="flex w-full min-w-0 flex-col gap-3 border-b border-slate-200 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div className="flex min-w-0 flex-wrap" role="tablist" aria-label="Count lines">
            {LINE_TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={cn(
                    "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium",
                    active
                      ? "border-emerald-600 text-emerald-700"
                      : "border-transparent text-slate-500 hover:text-slate-800",
                  )}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}{" "}
                  <span className="tabular-nums">({tabCount[item.id].toLocaleString("en-US")})</span>
                </button>
              );
            })}
          </div>
          <div className="mb-2 flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="button"
              variant="outline"
              className="h-10 min-h-10 w-full whitespace-normal focus-visible:ring-emerald-600 sm:w-auto"
              disabled={lineSort.sorted.length === 0}
              onClick={() => exportVisibleLines(sessionNo, lineSort.sorted)}
            >
              <Download aria-hidden />
              Export
            </Button>
            {toolbar}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <Input
              value={serialQuery}
              onChange={(event) => setSerialQuery(event.target.value)}
              placeholder="Search serial number..."
              aria-label="Search serial number"
              className="pl-9 focus-visible:ring-emerald-600"
              autoComplete="off"
            />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-10 min-h-10 shrink-0 focus-visible:ring-emerald-600"
              >
                <Filter aria-hidden />
                Filter
                {filtersActive ? (
                  <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden />
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 space-y-3">
              <label className="block space-y-1 text-sm">
                <span className="text-slate-600">Status</span>
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                >
                  {STATUS_FILTERS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {pcountCodes.length > 0 ? (
                <label className="block space-y-1 text-sm">
                  <span className="text-slate-600">P-Count</span>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                    value={pcountFilter}
                    onChange={(event) => setPcountFilter(event.target.value)}
                  >
                    <option value="all">All P-Count codes</option>
                    {pcountCodes.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {filtersActive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusFilter("all");
                    setPcountFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
        </div>

        <div className="min-w-0 overflow-x-auto">
        <DataTable
          chrome="plain"
          data={lineSort.sorted}
          columns={columns}
          getRowId={(row) => row.id}
          manualSorting
          enableSorting
          sorting={{
            sortKey: lineSort.sortKey,
            sortDir: lineSort.sortDir,
            onSort: lineSort.toggleSort,
          }}
          enableRowSelection
          rowSelection={lineSelection}
          onRowSelectionChange={setLineSelection}
          selectAllLabel="Select all count lines"
          getSelectionLabel={(row) => `Select line ${row.serialNumber.serialNo}`}
          stickyHeader
          empty={lineSort.sorted.length === 0}
          emptyMessage={lines.length === 0 ? "No count lines." : "No lines match this view."}
        />
        </div>
      </CardContent>
    </Card>
  );
}
