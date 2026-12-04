"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  exportVarianceReportXlsxAction,
  listVarianceReportBranchesAction,
} from "@/features/reports/actions/workbook-report.actions";

type BranchOption = { id: string; name: string };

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
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchesLoaded, setBranchesLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listVarianceReportBranchesAction();
        if (!cancelled) setBranches(rows);
      } catch {
        if (!cancelled) toast.error("Could not load branches.");
      } finally {
        if (!cancelled) setBranchesLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleExport() {
    startTransition(async () => {
      const result = await exportVarianceReportXlsxAction({
        branchId: branchId || undefined,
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
        The latest closed stock count for one branch, including units that matched.
        Leave the branch empty to use the newest closed count you can see.
      </p>
      <SearchableSelect
        id="variance-branch"
        label="Branch (optional)"
        options={branches.map((branch) => ({ id: branch.id, label: branch.name }))}
        value={branchId}
        onChange={setBranchId}
        placeholder={branchesLoaded ? "Latest closed count" : "Loading…"}
        searchPlaceholder="Search branch…"
        emptyMessage="No branches in your area."
        allowClear
        disabled={!branchesLoaded}
      />
      <Button disabled={pending} onClick={handleExport}>
        {pending ? "Exporting…" : "Download Excel"}
      </Button>
    </div>
  );
}
