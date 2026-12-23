"use client";

import type { BranchOrderType } from "@prisma/client";
import type { ReactNode } from "react";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { BRANCH_ORDER_TYPE_LABELS } from "@/features/orders/constants/order-status";
import type { OrderAnalyticsBrand, OrderWorksheetLine } from "@/features/orders/types/order-analytics";

const REQUEST_AT = new Intl.DateTimeFormat("en-PH", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

/**
 * Left rail of the Supply Planning review: order facts, brand filter, and the source
 * warehouse. Target DII is beside Computed DII in the figures, so it is not repeated here.
 */
export function SupplyPlanningRail({
  orderNumber,
  createdAt,
  orderType,
  branchName,
  brands,
  brandId,
  onBrandIdChange,
  brandLocked = false,
  frequencyCode,
  sourceWarehouse,
}: {
  orderNumber: string;
  createdAt: string | Date | null | undefined;
  orderType: BranchOrderType;
  branchName: string;
  brands: OrderAnalyticsBrand[];
  brandId: string;
  onBrandIdChange: (brandId: string) => void;
  /** The order is for one brand: it cannot be cleared or switched. */
  brandLocked?: boolean;
  frequencyCode: string | null;
  /** Source Warehouse picker (approval) or its saved name. Omitted hides the row. */
  sourceWarehouse?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      <RailFact label="Order number">{orderNumber}</RailFact>
      <RailFact label="Request date">{formatRequestAt(createdAt)}</RailFact>
      <RailFact label="Order type">{BRANCH_ORDER_TYPE_LABELS[orderType] ?? orderType}</RailFact>
      <RailFact label="Branch">{branchName}</RailFact>
      <RailField label="Brand" htmlFor="review-brand">
        <SearchableSelect
          id="review-brand"
          ariaLabel="Brand"
          className="w-full"
          popoverClassName="z-[100]"
          options={brands.map((brand) => ({ id: brand.id, label: brand.name }))}
          value={brandId}
          onChange={onBrandIdChange}
          allowClear={!brandLocked}
          disabled={brands.length === 0 || brandLocked}
          placeholder="All brands"
          searchPlaceholder="Search brands…"
          emptyMessage="No brands on this order."
        />
      </RailField>
      <RailFact label="Delivery frequency">{frequencyCode?.trim() ? frequencyCode : "—"}</RailFact>
      {sourceWarehouse}
    </div>
  );
}

/** A rail row with a control (a picker), labelled like the read-only rows around it. */
export function RailField({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs text-muted-foreground">
        {label}
      </label>
      {children}
      {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function RailFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="min-w-0 break-words text-sm">{children}</div>
    </div>
  );
}

export function reviewBrandOptions(
  brands: readonly OrderAnalyticsBrand[],
  lines: readonly Pick<OrderWorksheetLine, "brandId" | "brandName">[],
): OrderAnalyticsBrand[] {
  const byId = new Map(brands.map((brand) => [brand.id, brand]));
  for (const line of lines) {
    if (!line.brandId || byId.has(line.brandId)) continue;
    const name = line.brandName?.trim();
    byId.set(line.brandId, { id: line.brandId, name: name && name.length > 0 ? name : "Brand" });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The brand to preselect in the SP view: the order's only brand, so the figures (quota,
 * Target DII, stock) are that brand's rather than a sum across brands. "" when the order
 * mixes brands or none is known.
 */
export function defaultReviewBrandId(
  lines: readonly Pick<OrderWorksheetLine, "brandId">[],
): string {
  const ids = new Set<string>();
  for (const line of lines) if (line.brandId) ids.add(line.brandId);
  return ids.size === 1 ? [...ids][0] : "";
}

export function formatRequestAt(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return REQUEST_AT.format(date);
}
