"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  ReportBranchSelect,
  useReportBranchOptions,
} from "@/app/(app)/reports/_components/report-branch-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  exportSalesReportCsvAction,
  listSalesReportBranchOptionsAction,
} from "@/features/reports/actions/reports.actions";
import { ReportPreview } from "@/features/reporting/components/report-preview";
import { describeDateRange } from "@/features/reporting/lib/filter-summary";
import type { DatasetParams } from "@/features/reporting/schemas/dataset-params.schema";
import { downloadCsvFile } from "@/lib/shared/download-csv";

export function SalesReportPanel() {
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dealerId, setDealerId] = useState("");
  const [branchId, setBranchId] = useState("");
  const branchOptions = useReportBranchOptions(listSalesReportBranchOptionsAction);
  const [previewParams, setPreviewParams] = useState<DatasetParams | null>(null);

  const dealers = useMemo(() => {
    const byId = new Map<string, string>();
    for (const branch of branchOptions.branches) {
      if (branch.dealerId && branch.dealerName && !byId.has(branch.dealerId)) {
        byId.set(branch.dealerId, branch.dealerName);
      }
    }
    return [...byId.entries()]
      .map(([id, name]) => ({ id, label: name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [branchOptions.branches]);

  const dealerBranchOptions = {
    ...branchOptions,
    branches: dealerId
      ? branchOptions.branches.filter((branch) => branch.dealerId === dealerId)
      : branchOptions.branches,
  };

  function handleDealerChange(nextDealerId: string) {
    setDealerId(nextDealerId);
    const branch = branchOptions.branches.find((row) => row.id === branchId);
    if (nextDealerId && branch && branch.dealerId !== nextDealerId) setBranchId("");
  }

  function dealerLabel(id: string | undefined): string {
    return dealers.find((dealer) => dealer.id === id)?.label ?? "All dealers";
  }

  function handleExport() {
    startTransition(async () => {
      const result = await exportSalesReportCsvAction({
        from: from || undefined,
        to: to || undefined,
        dealerId: dealerId || undefined,
        branchId: branchId || undefined,
      });
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }
      if (!("success" in result) || !result.success) {
        toast.error("Export failed");
        return;
      }
      downloadCsvFile(result.csv, result.filename);
      toast.success("Sales report CSV downloaded");
    });
  }

  const summary = previewParams
    ? [
        describeDateRange(previewParams.from, previewParams.to),
        dealerLabel(previewParams.dealerId),
        branchOptions.branchLabel(previewParams.branchId),
      ].join(" · ")
    : "";

  return (
    <div className="space-y-4">
      <div className="max-w-xl space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <p className="text-sm text-muted-foreground">
          One row per sale line. Leave the dealer and branch on all, or pick one of each. The preview
          and the CSV use the same sale columns. The CSV also includes dealer, delivery, and area
          details.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sales-from">From date</Label>
            <Input id="sales-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sales-to">To date</Label>
            <Input id="sales-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SearchableSelect
            id="sales-dealer"
            label="Dealer"
            options={dealers}
            value={dealerId}
            onChange={handleDealerChange}
            placeholder={branchOptions.loadState === "READY" ? "All dealers" : "Loading…"}
            searchPlaceholder="Search dealer…"
            emptyMessage="No dealers in your area."
            allowClear
            disabled={branchOptions.loadState !== "READY"}
          />
          <ReportBranchSelect
            id="sales-branch"
            value={branchId}
            onChange={setBranchId}
            options={dealerBranchOptions}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending} onClick={handleExport}>
            {pending ? "Exporting…" : "Download CSV"}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              setPreviewParams({
                from: from || undefined,
                to: to || undefined,
                ...(dealerId ? { dealerId } : {}),
                ...(branchId ? { branchId } : {}),
              })
            }
          >
            Preview report
          </Button>
        </div>
      </div>
      <ReportPreview
        reportKey="sales"
        params={previewParams}
        filterSummary={summary}
        onClose={() => setPreviewParams(null)}
      />
    </div>
  );
}
