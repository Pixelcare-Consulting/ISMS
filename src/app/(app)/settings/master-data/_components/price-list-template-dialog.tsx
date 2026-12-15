"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { downloadPriceListImportTemplateAction } from "@/features/master-data/actions/price-list-import.actions";
import {
  PRICE_LIST_TEMPLATE_NO_PACKAGE_TYPE,
  type PriceListTemplateFilterInput,
} from "@/features/master-data/schemas/price-list-import.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableMultiSelect } from "@/components/ui/searchable-multi-select";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const TEMPLATE_FILENAME = "price-lists-import-template.xlsx";

export interface PriceListTemplateOptions {
  models: { id: string; skuCode: string; name: string }[];
  brands: { id: string; name: string }[];
  packageTypes: { id: string; name: string }[];
}

/** Today as YYYY-MM-DD in the browser's local calendar. */
function todayYmd(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

function downloadWorkbook(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Picks which price rows go into the import template. Opens on top of the import
 * dialog, so content, overlay and popovers sit one layer higher.
 */
export function PriceListTemplateDialog({
  open,
  onOpenChange,
  options,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: PriceListTemplateOptions;
}) {
  const [modelIds, setModelIds] = useState<string[]>([]);
  const [brandIds, setBrandIds] = useState<string[]>([]);
  const [packageTypeIds, setPackageTypeIds] = useState<string[]>([]);
  const [periodFrom, setPeriodFrom] = useState(todayYmd);
  const [periodTo, setPeriodTo] = useState("");
  const [pending, startTransition] = useTransition();

  const modelOptions = useMemo(
    () =>
      options.models.map((model) => ({
        id: model.id,
        label: model.skuCode,
        description: model.name,
      })),
    [options.models],
  );
  const brandOptions = useMemo(
    () => options.brands.map((brand) => ({ id: brand.id, label: brand.name })),
    [options.brands],
  );
  const packageTypeOptions = useMemo(
    () => [
      { id: PRICE_LIST_TEMPLATE_NO_PACKAGE_TYPE, label: "No package type" },
      ...options.packageTypes.map((pkg) => ({ id: pkg.id, label: pkg.name })),
    ],
    [options.packageTypes],
  );

  const rangeInvalid = Boolean(periodFrom && periodTo && periodFrom > periodTo);

  function handleOpenChange(next: boolean) {
    if (pending) return;
    onOpenChange(next);
  }

  function handleDownload() {
    if (rangeInvalid) return;
    const filter: PriceListTemplateFilterInput = {
      modelIds,
      brandIds,
      packageTypeIds,
      periodFrom,
      periodTo,
    };
    startTransition(async () => {
      try {
        const result = await downloadPriceListImportTemplateAction(filter);
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        downloadWorkbook(result.base64, TEMPLATE_FILENAME);
        onOpenChange(false);
      } catch {
        toast.error("Could not build the template. Try again.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="z-60 sm:max-w-lg" overlayClassName="z-60">
        <DialogHeader>
          <DialogTitle>Download template</DialogTitle>
          <DialogDescription>
            Choose which price rows the template lists. Leave a field empty to include all.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SearchableMultiSelect
            label="SKUs"
            options={modelOptions}
            selectedIds={modelIds}
            onChange={setModelIds}
            placeholder="All SKUs"
            searchPlaceholder="Search SKU or model…"
            emptyMessage="No models."
            disabled={pending}
            showSelectedBadges={false}
            popoverClassName="z-70"
          />
          <SearchableMultiSelect
            label="Brands"
            options={brandOptions}
            selectedIds={brandIds}
            onChange={setBrandIds}
            placeholder="All brands"
            searchPlaceholder="Search brands…"
            emptyMessage="No brands."
            disabled={pending}
            showSelectedBadges={false}
            popoverClassName="z-70"
          />
          <SearchableMultiSelect
            label="Package types"
            options={packageTypeOptions}
            selectedIds={packageTypeIds}
            onChange={setPackageTypeIds}
            placeholder="All package types"
            searchPlaceholder="Search package types…"
            emptyMessage="No package types."
            disabled={pending}
            showSelectedBadges={false}
            popoverClassName="z-70"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="price-template-period-from">Period from</Label>
              <Input
                id="price-template-period-from"
                type="date"
                value={periodFrom}
                onChange={(event) => setPeriodFrom(event.target.value)}
                disabled={pending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="price-template-period-to">Period to</Label>
              <Input
                id="price-template-period-to"
                type="date"
                value={periodTo}
                min={periodFrom || undefined}
                onChange={(event) => setPeriodTo(event.target.value)}
                disabled={pending}
                aria-invalid={rangeInvalid}
                aria-describedby={rangeInvalid ? "price-template-period-error" : undefined}
              />
            </div>
          </div>
          {rangeInvalid ? (
            <p id="price-template-period-error" className="text-destructive text-sm">
              Period from must be on or before Period to.
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm">
            Rows whose period overlaps the dates are included. If nothing matches, the template
            has one example row to replace.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={handleDownload} disabled={pending || rangeInvalid}>
            {pending ? "Preparing…" : "Download"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
