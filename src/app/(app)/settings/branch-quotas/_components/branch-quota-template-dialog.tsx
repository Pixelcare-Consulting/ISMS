"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { downloadBranchQuotaImportTemplateAction } from "@/features/branch-quotas/actions/branch-quota-import.actions";
import { listBranchQuotaFormOptionsAction } from "@/features/branch-quotas/actions/branch-quota.actions";
import type { BranchQuotaTemplateFilterInput } from "@/features/branch-quotas/schemas/branch-quota-import.schema";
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
const TEMPLATE_FILENAME = "branch-quotas-import-template.xlsx";

type FilterOptions = Awaited<ReturnType<typeof listBranchQuotaFormOptionsAction>>;

function currentMonth(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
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
 * Picks which quotas go into the import template. Opens on top of the import
 * dialog, so content, overlay and popovers sit one layer higher.
 */
export function BranchQuotaTemplateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [brandIds, setBrandIds] = useState<string[]>([]);
  const [monthFrom, setMonthFrom] = useState(currentMonth);
  const [monthTo, setMonthTo] = useState("");
  const [pending, startTransition] = useTransition();

  // Options load the first time the dialog opens; a failed load retries on the next open.
  useEffect(() => {
    if (!open || options) return;
    let cancelled = false;
    listBranchQuotaFormOptionsAction()
      .then((loaded) => {
        if (cancelled) return;
        setOptions(loaded);
        setOptionsError(null);
      })
      .catch(() => {
        if (!cancelled) setOptionsError("Could not load branches and brands.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, options]);

  const branchOptions = useMemo(
    () =>
      options?.branches.map((branch) => ({
        id: branch.id,
        label: branch.name,
        description: branch.sapCode,
      })) ?? [],
    [options],
  );
  const brandOptions = useMemo(
    () => options?.brands.map((brand) => ({ id: brand.id, label: brand.name })) ?? [],
    [options],
  );

  const rangeInvalid = Boolean(monthFrom && monthTo && monthFrom > monthTo);
  const loadingOptions = open && !options && !optionsError;

  function handleOpenChange(next: boolean) {
    if (pending) return;
    onOpenChange(next);
  }

  function handleDownload() {
    if (rangeInvalid) return;
    const filter: BranchQuotaTemplateFilterInput = { branchIds, brandIds, monthFrom, monthTo };
    startTransition(async () => {
      try {
        const result = await downloadBranchQuotaImportTemplateAction(filter);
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
            Choose which quotas the template lists. Leave a field empty to include all.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SearchableMultiSelect
            label="Branches"
            options={branchOptions}
            selectedIds={branchIds}
            onChange={setBranchIds}
            placeholder={loadingOptions ? "Loading…" : "All branches"}
            searchPlaceholder="Search branches…"
            emptyMessage={optionsError ?? "No active branches."}
            disabled={loadingOptions || pending}
            showSelectedBadges={false}
            popoverClassName="z-70"
          />
          <SearchableMultiSelect
            label="Brands"
            options={brandOptions}
            selectedIds={brandIds}
            onChange={setBrandIds}
            placeholder={loadingOptions ? "Loading…" : "All brands"}
            searchPlaceholder="Search brands…"
            emptyMessage={optionsError ?? "No brands."}
            disabled={loadingOptions || pending}
            showSelectedBadges={false}
            popoverClassName="z-70"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="quota-template-month-from">Month from</Label>
              <Input
                id="quota-template-month-from"
                type="month"
                value={monthFrom}
                onChange={(event) => setMonthFrom(event.target.value)}
                disabled={pending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="quota-template-month-to">Month to</Label>
              <Input
                id="quota-template-month-to"
                type="month"
                value={monthTo}
                min={monthFrom || undefined}
                onChange={(event) => setMonthTo(event.target.value)}
                disabled={pending}
                aria-invalid={rangeInvalid}
                aria-describedby={rangeInvalid ? "quota-template-month-error" : undefined}
              />
            </div>
          </div>
          {rangeInvalid ? (
            <p id="quota-template-month-error" className="text-destructive text-sm">
              Month from must be on or before Month to.
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm">
            If nothing matches, the template has one example row to replace.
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
