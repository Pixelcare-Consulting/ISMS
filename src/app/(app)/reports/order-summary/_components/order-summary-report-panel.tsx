"use client";

import { useState } from "react";

import {
  ReportBranchSelect,
  useReportBranchOptions,
} from "@/app/(app)/reports/_components/report-branch-select";
import { ReportDateRangeFieldset } from "@/app/(app)/reports/_components/report-date-range-fieldset";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ORDER_SUMMARY_STATUS_GROUPS,
  ORDER_SUMMARY_STATUS_LABELS,
  type OrderSummaryStatusGroup,
} from "@/features/reports/constants/order-summary";
import {
  resolveReportRange,
  type OrderSummaryRangePreset,
} from "@/features/reports/lib/order-summary-range";
import { ReportPreview } from "@/features/reporting/components/report-preview";
import { describeDateRange } from "@/features/reporting/lib/filter-summary";
import type { DatasetParams } from "@/features/reporting/schemas/dataset-params.schema";

function statusSummary(groups: readonly OrderSummaryStatusGroup[]): string {
  if (groups.length === 0 || groups.length === ORDER_SUMMARY_STATUS_GROUPS.length) return "All statuses";
  return groups.map((group) => ORDER_SUMMARY_STATUS_LABELS[group]).join(", ");
}

/**
 * Every order request in a date range, by status date (Manila), optionally narrowed by
 * branch and status. The preview prints and exports (PDF, Excel) from the Stimulsoft viewer.
 */
export function OrderSummaryReportPanel() {
  const [preset, setPreset] = useState<OrderSummaryRangePreset>("TODAY");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [statuses, setStatuses] = useState<OrderSummaryStatusGroup[]>([]);
  const [branchId, setBranchId] = useState("");
  const branchOptions = useReportBranchOptions();
  const [previewParams, setPreviewParams] = useState<DatasetParams | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggleStatus(group: OrderSummaryStatusGroup, checked: boolean) {
    setStatuses((current) =>
      checked ? [...current, group] : current.filter((value) => value !== group),
    );
  }

  function preview() {
    const dates = resolveReportRange(preset, customFrom, customTo);
    if (!dates) {
      setError("Pick a start date, and an end date on or after it.");
      return;
    }
    setError(null);
    setPreviewParams({
      from: dates.from,
      to: dates.to,
      ...(branchId ? { branchId } : {}),
      ...(statuses.length > 0 ? { orderStatuses: statuses } : {}),
    });
  }

  const summary = previewParams
    ? [
        describeDateRange(previewParams.from, previewParams.to),
        branchOptions.branchLabel(previewParams.branchId),
        statusSummary(previewParams.orderStatuses ?? []),
      ].join(" · ")
    : "";

  return (
    <div className="space-y-4">
      <div className="max-w-2xl space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <p className="text-sm text-muted-foreground">
          Order requests in the chosen dates (Philippine time), one row per order, with requested and approved
          quantities, amounts, and CBM. Print or export from the preview. Limited to your assigned branches.
        </p>

        <ReportDateRangeFieldset
          idPrefix="order-summary"
          preset={preset}
          customFrom={customFrom}
          customTo={customTo}
          onPresetChange={setPreset}
          onCustomFromChange={setCustomFrom}
          onCustomToChange={setCustomTo}
        />

        <div className="sm:max-w-sm">
          <ReportBranchSelect
            id="order-summary-branch"
            value={branchId}
            onChange={setBranchId}
            options={branchOptions}
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Status</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {ORDER_SUMMARY_STATUS_GROUPS.map((group) => (
              <label key={group} className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox
                  checked={statuses.includes(group)}
                  onCheckedChange={(value) => toggleStatus(group, value === true)}
                />
                {ORDER_SUMMARY_STATUS_LABELS[group]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Pending orders are listed by created date, approved orders by approval date, and rejected or cancelled
            orders by the date that happened. Leave all unticked for every status. Drafts are never listed.
          </p>
        </fieldset>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="button" className="max-sm:h-11" onClick={preview}>
          Preview report
        </Button>
      </div>
      <ReportPreview
        reportKey="order-summary"
        params={previewParams}
        filterSummary={summary}
        onClose={() => setPreviewParams(null)}
      />
    </div>
  );
}
