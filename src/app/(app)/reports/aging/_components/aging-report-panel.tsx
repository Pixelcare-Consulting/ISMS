"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exportAgingReportXlsxAction } from "@/features/reports/actions/workbook-report.actions";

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

export function AgingReportPanel() {
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  function handleExport() {
    startTransition(async () => {
      const result = await exportAgingReportXlsxAction({
        from: from || undefined,
        to: to || undefined,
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
      toast.success("Ageing report downloaded");
    });
  }

  return (
    <div className="max-w-xl space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <p className="text-sm text-muted-foreground">
        Concession stock only. Age is counted to the To date, or to today when To is empty.
        Price is today&apos;s price list.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="aging-from">From date</Label>
          <Input id="aging-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="aging-to">To date</Label>
          <Input id="aging-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <Button disabled={pending} onClick={handleExport}>
        {pending ? "Exporting…" : "Download Excel"}
      </Button>
    </div>
  );
}
