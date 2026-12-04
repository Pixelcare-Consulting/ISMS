"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { ReportDateRangeFieldset } from "@/app/(app)/reports/_components/report-date-range-fieldset";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableMultiSelect } from "@/components/ui/searchable-multi-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { exportPulloutReportCsvAction } from "@/features/reports/actions/pullout-csv.actions";
import { listPulloutReportFilterOptionsAction } from "@/features/reports/actions/reports.actions";
import {
  PULLOUT_REPORT_CONDITION_LABELS,
  PULLOUT_REPORT_CONDITIONS,
  PULLOUT_REPORT_DEFAULT_STATUS_GROUPS,
  PULLOUT_REPORT_SAP_STATUS_LABELS,
  PULLOUT_REPORT_SAP_STATUSES,
  PULLOUT_REPORT_STATUS_GROUPS,
  PULLOUT_REPORT_STATUS_LABELS,
  type PulloutReportCondition,
  type PulloutReportSapStatus,
  type PulloutReportStatusGroup,
} from "@/features/reports/constants/pullout-report";
import { resolveReportRange, type OrderSummaryRangePreset } from "@/features/reports/lib/order-summary-range";
import { ReportPreview } from "@/features/reporting/components/report-preview";
import { describeDateRange } from "@/features/reporting/lib/filter-summary";
import type { DatasetParams } from "@/features/reporting/schemas/dataset-params.schema";
import { downloadCsvFile } from "@/lib/shared/download-csv";

type FilterOptions = Awaited<ReturnType<typeof listPulloutReportFilterOptionsAction>>;
type LoadState = "LOADING" | "READY" | "ERROR";

const ANY_SAP_STATUS = "ANY";

/** "All <noun>" when nothing or everything is ticked, else the ticked labels. */
function choiceSummary<T extends string>(
  chosen: readonly T[],
  all: readonly T[],
  labels: Record<T, string>,
  allLabel: string,
): string {
  if (chosen.length === 0 || chosen.length === all.length) return allLabel;
  return chosen.map((value) => labels[value]).join(", ");
}

function CheckboxGroup<T extends string>({
  legend,
  values,
  labels,
  chosen,
  onChange,
  hint,
}: {
  legend: string;
  values: readonly T[];
  labels: Record<T, string>;
  chosen: readonly T[];
  onChange: (next: T[]) => void;
  hint: string;
}) {
  function toggle(value: T, checked: boolean) {
    onChange(checked ? [...chosen, value] : chosen.filter((item) => item !== value));
  }
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {values.map((value) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <Checkbox
              checked={chosen.includes(value)}
              onCheckedChange={(checked) => toggle(value, checked === true)}
            />
            {labels[value]}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </fieldset>
  );
}

/**
 * Branch pull-outs in a date range by status date (Manila), each with its units under it.
 * Opens on today's in-transit pull-outs. The preview prints and exports (PDF, Excel).
 */
export function PullOutReportPanel() {
  const [pending, startTransition] = useTransition();
  const [preset, setPreset] = useState<OrderSummaryRangePreset>("TODAY");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [statuses, setStatuses] = useState<PulloutReportStatusGroup[]>([...PULLOUT_REPORT_DEFAULT_STATUS_GROUPS]);
  const [conditions, setConditions] = useState<PulloutReportCondition[]>([]);
  const [branchId, setBranchId] = useState("");
  const [reasonIds, setReasonIds] = useState<string[]>([]);
  const [sapStatus, setSapStatus] = useState<PulloutReportSapStatus | typeof ANY_SAP_STATUS>(ANY_SAP_STATUS);
  const [options, setOptions] = useState<FilterOptions>({ branches: [], reasons: [] });
  const [loadState, setLoadState] = useState<LoadState>("LOADING");
  const [attempt, setAttempt] = useState(0);
  const [previewParams, setPreviewParams] = useState<DatasetParams | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPulloutReportFilterOptionsAction()
      .then((loaded) => {
        if (cancelled) return;
        setOptions(loaded);
        setLoadState("READY");
      })
      .catch(() => {
        if (!cancelled) setLoadState("ERROR");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function retryOptions() {
    setLoadState("LOADING");
    setAttempt((current) => current + 1);
  }

  function currentParams(): DatasetParams | null {
    const dates = resolveReportRange(preset, customFrom, customTo);
    if (!dates) {
      setError("Pick a start date, and an end date on or after it.");
      return null;
    }
    setError(null);
    return {
      from: dates.from,
      to: dates.to,
      ...(statuses.length > 0 ? { pulloutStatuses: statuses } : {}),
      ...(conditions.length > 0 ? { pulloutConditions: conditions } : {}),
      ...(branchId ? { branchId } : {}),
      ...(reasonIds.length > 0 ? { pulloutReasonIds: reasonIds } : {}),
      ...(sapStatus !== ANY_SAP_STATUS ? { pulloutSapStatus: sapStatus } : {}),
    };
  }

  function preview() {
    const params = currentParams();
    if (params) setPreviewParams(params);
  }

  function downloadCsv() {
    const params = currentParams();
    if (!params) return;
    startTransition(async () => {
      try {
        const result = await exportPulloutReportCsvAction(params);
        if ("error" in result && result.error) {
          toast.error(result.error);
          return;
        }
        if (!("success" in result) || !result.success) {
          toast.error("Export failed");
          return;
        }
        downloadCsvFile(result.csv, result.filename);
        toast.success("Pull-out CSV downloaded");
      } catch {
        toast.error("Export failed");
      }
    });
  }

  function summary(params: DatasetParams): string {
    const branch = options.branches.find((row) => row.id === params.branchId)?.name;
    const reasons = options.reasons
      .filter((row) => params.pulloutReasonIds?.includes(row.id))
      .map((row) => row.name);
    return [
      describeDateRange(params.from, params.to),
      choiceSummary(params.pulloutStatuses ?? [], PULLOUT_REPORT_STATUS_GROUPS, PULLOUT_REPORT_STATUS_LABELS, "All statuses"),
      branch ?? "All branches",
      choiceSummary(params.pulloutConditions ?? [], PULLOUT_REPORT_CONDITIONS, PULLOUT_REPORT_CONDITION_LABELS, "STK and DEF"),
      reasons.length > 0 ? reasons.join(", ") : null,
      params.pulloutSapStatus ? PULLOUT_REPORT_SAP_STATUS_LABELS[params.pulloutSapStatus] : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const ready = loadState === "READY";

  return (
    <div className="space-y-4">
      <div className="max-w-2xl space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <p className="text-sm text-muted-foreground">
          Branch pull-outs in the chosen dates (Philippine time), each with its units listed under it. Print or
          export from the preview, or download the same rows as CSV. Limited to your assigned branches.
        </p>

        <ReportDateRangeFieldset
          idPrefix="pull-out-report"
          preset={preset}
          customFrom={customFrom}
          customTo={customTo}
          onPresetChange={setPreset}
          onCustomFromChange={setCustomFrom}
          onCustomToChange={setCustomTo}
        />

        <CheckboxGroup
          legend="Status"
          values={PULLOUT_REPORT_STATUS_GROUPS}
          labels={PULLOUT_REPORT_STATUS_LABELS}
          chosen={statuses}
          onChange={setStatuses}
          hint="Reserve pull-outs are listed by request date; the rest by the date they were approved, sent, pulled out in SAP, or cancelled. Leave all unticked for every status."
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <SearchableSelect
            id="pull-out-report-branch"
            label="Branch"
            options={options.branches.map((branch) => ({ id: branch.id, label: branch.name }))}
            value={branchId}
            onChange={setBranchId}
            placeholder={ready ? "All assigned branches" : "Loading…"}
            searchPlaceholder="Search branch…"
            emptyMessage="No branches in your area."
            allowClear
            disabled={!ready}
          />
          <SearchableMultiSelect
            label="Reason"
            options={options.reasons.map((reason) => ({
              id: reason.id,
              label: reason.code === reason.name ? reason.name : `${reason.name} (${reason.code})`,
            }))}
            selectedIds={reasonIds}
            onChange={setReasonIds}
            placeholder={ready ? "All reasons" : "Loading…"}
            searchPlaceholder="Search reason…"
            emptyMessage="No pull-out reasons."
            disabled={!ready}
          />
        </div>
        {loadState === "ERROR" ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
            Branches and reasons could not load.
            <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={retryOptions}>
              Try again
            </Button>
          </p>
        ) : null}

        <CheckboxGroup
          legend="Condition"
          values={PULLOUT_REPORT_CONDITIONS}
          labels={PULLOUT_REPORT_CONDITION_LABELS}
          chosen={conditions}
          onChange={setConditions}
          hint="The unit's status when it joined the pull-out. Leave both unticked for every unit."
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">SAP</legend>
          <div className="flex flex-wrap gap-2" role="group" aria-label="SAP status">
            {[ANY_SAP_STATUS, ...PULLOUT_REPORT_SAP_STATUSES].map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={sapStatus === value ? "default" : "outline"}
                aria-pressed={sapStatus === value}
                className="max-sm:h-11"
                onClick={() => setSapStatus(value as typeof sapStatus)}
              >
                {value === ANY_SAP_STATUS ? "Any" : PULLOUT_REPORT_SAP_STATUS_LABELS[value as PulloutReportSapStatus]}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            In SAP: Check SAP found the unit&apos;s IT or Return. The unit filters keep a pull-out when any of its
            units match, and list only those units.
          </p>
        </fieldset>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="max-sm:h-11" onClick={preview}>
            Preview report
          </Button>
          <Button type="button" variant="outline" className="max-sm:h-11" disabled={pending} onClick={downloadCsv}>
            {pending ? "Downloading…" : "Download CSV"}
          </Button>
        </div>
      </div>
      <ReportPreview
        reportKey="pullouts"
        params={previewParams}
        filterSummary={previewParams ? summary(previewParams) : ""}
        onClose={() => setPreviewParams(null)}
      />
    </div>
  );
}
