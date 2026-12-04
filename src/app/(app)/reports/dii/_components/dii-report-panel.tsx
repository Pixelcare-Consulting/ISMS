"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  exportDiiReportCsvAction,
  listDiiReportBrandsAction,
} from "@/features/reports/actions/workbook-report.actions";
import { downloadCsvFile } from "@/lib/shared/download-csv";

type BrandOption = { id: string; name: string };

export function DiiReportPanel() {
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [brandId, setBrandId] = useState("");
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [brandsLoaded, setBrandsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listDiiReportBrandsAction();
        if (!cancelled) setBrands(rows);
      } catch {
        if (!cancelled) toast.error("Could not load brands.");
      } finally {
        if (!cancelled) setBrandsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleExport() {
    startTransition(async () => {
      const result = await exportDiiReportCsvAction({
        from: from || undefined,
        to: to || undefined,
        brandId: brandId || undefined,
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
      toast.success("DII report downloaded");
    });
  }

  return (
    <div className="max-w-xl space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <p className="text-sm text-muted-foreground">
        Days of inventory by branch for the sales period. From and to are required.
        Ending inventory is current branch stock. Brand is optional.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="dii-from">From date</Label>
          <Input id="dii-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="dii-to">To date</Label>
          <Input id="dii-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <SearchableSelect
        id="dii-brand"
        label="Brand (optional)"
        options={brands.map((brand) => ({ id: brand.id, label: brand.name }))}
        value={brandId}
        onChange={setBrandId}
        placeholder={brandsLoaded ? "All brands" : "Loading…"}
        searchPlaceholder="Search brand…"
        emptyMessage="No brands."
        allowClear
        disabled={!brandsLoaded}
      />
      <Button disabled={pending} onClick={handleExport}>
        {pending ? "Exporting…" : "Download CSV"}
      </Button>
    </div>
  );
}
