"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  ReportBranchSelect,
  useReportBranchOptions,
} from "@/app/(app)/reports/_components/report-branch-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { exportDailyStockCsvAction } from "@/features/reports/actions/reports.actions";
import { ReportPreview } from "@/features/reporting/components/report-preview";
import type { DatasetParams } from "@/features/reporting/schemas/dataset-params.schema";
import { downloadCsvFile } from "@/lib/shared/download-csv";

type StockRangeMode = "day" | "range";

export function DailyStockReportPanel() {
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<StockRangeMode>("day");
  const [date, setDate] = useState(() => manilaTodayIso());
  const [from, setFrom] = useState(() => manilaTodayIso());
  const [to, setTo] = useState(() => manilaTodayIso());
  const [branchId, setBranchId] = useState("");
  const branchOptions = useReportBranchOptions();
  const [previewParams, setPreviewParams] = useState<DatasetParams | null>(null);

  const previewDate = mode === "day" ? date : from;
  const rangeInvalid = mode === "range" && Boolean(from) && Boolean(to) && from > to;
  const canExport = mode === "day" ? Boolean(date) : Boolean(from) && Boolean(to) && !rangeInvalid;

  function handleExport() {
    startTransition(async () => {
      const branch = branchId ? { branchId } : {};
      const result = await exportDailyStockCsvAction(
        mode === "day" ? { date, ...branch } : { from, to, ...branch },
      );
      if (!("success" in result) || !result.success) {
        toast.error("error" in result ? result.error : "Export failed");
        return;
      }
      downloadCsvFile(result.csv, result.filename);
      toast.success("Daily stock CSV downloaded");
    });
  }

  return (
    <div className="space-y-4">
      <div className="max-w-xl space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <p className="text-sm text-muted-foreground">
          Planogram models for your branches, or one branch. One day uses the models as columns, with an on-hand
          row and a sold row. A date range lists each model twice, with the dates as columns.
          On-hand is today&apos;s stock only. Earlier days leave on-hand blank and are not counted
          as out of stock. Sold is filled for every day.
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Date choice">
          <Button
            type="button"
            size="sm"
            variant={mode === "day" ? "default" : "outline"}
            aria-pressed={mode === "day"}
            onClick={() => setMode("day")}
          >
            One day
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "range" ? "default" : "outline"}
            aria-pressed={mode === "range"}
            onClick={() => setMode("range")}
          >
            Date range
          </Button>
        </div>
        {mode === "day" ? (
          <div className="space-y-2">
            <Label htmlFor="stock-date">Date</Label>
            <Input
              id="stock-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="stock-from">From</Label>
              <Input
                id="stock-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="stock-to">To</Label>
              <Input
                id="stock-to"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
        )}
        <ReportBranchSelect
          id="stock-branch"
          value={branchId}
          onChange={setBranchId}
          options={branchOptions}
        />
        {rangeInvalid ? (
          <p className="text-sm text-destructive">From date must be on or before the to date.</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || !canExport} onClick={handleExport}>
            {pending ? "Exporting…" : "Download CSV"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!previewDate}
            onClick={() => setPreviewParams({ date: previewDate, ...(branchId ? { branchId } : {}) })}
          >
            Preview report
          </Button>
        </div>
      </div>
      <ReportPreview
        reportKey="daily-stock"
        params={previewParams}
        filterSummary={
          previewParams ? `${previewParams.date ?? ""} · ${branchOptions.branchLabel(previewParams.branchId)}` : ""
        }
        onClose={() => setPreviewParams(null)}
      />
    </div>
  );
}
