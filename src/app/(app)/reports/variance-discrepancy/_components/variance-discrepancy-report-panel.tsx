"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { ReportDateRangeFieldset } from "@/app/(app)/reports/_components/report-date-range-fieldset";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  exportVarianceReportXlsxAction,
  listVarianceReportDealersAction,
} from "@/features/reports/actions/workbook-report.actions";
import type { OrderSummaryRangePreset } from "@/features/reports/lib/order-summary-range";
import { varianceDateInputs } from "@/features/reports/lib/variance-report-filters";

type DealerOption = { id: string; name: string };

function downloadWorkbook(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function VarianceDiscrepancyReportPanel() {
  const [pending, startTransition] = useTransition();
  const [preset, setPreset] = useState<OrderSummaryRangePreset>("CUSTOM");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [dealerId, setDealerId] = useState("");
  const [dealers, setDealers] = useState<DealerOption[]>([]);
  const [dealersLoaded, setDealersLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listVarianceReportDealersAction();
        if (!cancelled) setDealers(rows);
      } catch {
        if (!cancelled) toast.error("Could not load dealers.");
      } finally {
        if (!cancelled) setDealersLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleExport() {
    const dates = varianceDateInputs(preset, customFrom, customTo);
    if ("error" in dates) {
      toast.error(dates.error);
      return;
    }
    startTransition(async () => {
      const result = await exportVarianceReportXlsxAction({
        from: dates.from,
        to: dates.to,
        dealerId: dealerId || undefined,
      });
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }
      if (!("success" in result) || !result.success || !result.base64) {
        toast.error("Export failed");
        return;
      }
      downloadWorkbook(result.base64, result.filename);
      toast.success("Variance report downloaded");
    });
  }

  return (
    <div className="max-w-xl space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <p className="text-sm text-muted-foreground">
        Closed stock counts for the branches you can see, including units that matched. Pick one
        dealer or leave it on all dealers. Dates follow when the count was closed. On Date range,
        leave both dates empty for every closed count.
      </p>
      <ReportDateRangeFieldset
        idPrefix="variance-discrepancy"
        preset={preset}
        customFrom={customFrom}
        customTo={customTo}
        onPresetChange={setPreset}
        onCustomFromChange={setCustomFrom}
        onCustomToChange={setCustomTo}
      />
      <SearchableSelect
        id="variance-dealer"
        label="Dealer"
        options={dealers.map((dealer) => ({ id: dealer.id, label: dealer.name }))}
        value={dealerId}
        onChange={setDealerId}
        placeholder={dealersLoaded ? "All dealers" : "Loading…"}
        searchPlaceholder="Search dealer…"
        emptyMessage="No dealers in your area."
        allowClear
        disabled={!dealersLoaded}
      />
      <Button disabled={pending} onClick={handleExport}>
        {pending ? "Exporting…" : "Download Excel"}
      </Button>
    </div>
  );
}
