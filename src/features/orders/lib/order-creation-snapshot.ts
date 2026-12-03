/**
 * Copy of the review figures for each order line. Submit and edit save a line the first
 * time it joins the order and do not refresh it. Supply Planning's final approval replaces
 * that copy with the worksheet used to approve, and marks it as the approval record.
 * Quantities, remarks and approvals stay on the order lines, and CBM follows the model,
 * so neither is copied here. Pure functions only: the service loads the worksheet and saves
 * the result.
 */

import type { SkuStatus } from "@prisma/client";

import {
  quotaQuantity,
  quotaTargetDii,
  worksheetDii,
  type WorksheetPlanningFigures,
} from "@/features/orders/lib/order-worksheet";
import type { ProjectedWorksheetLine } from "@/features/orders/lib/order-worksheet-rows";
import type {
  OrderInventoryStatusCount,
  OrderWorksheetBrandQuota,
  OrderWorksheetInventory,
  OrderWorksheetLine,
  OrderWorksheetModelOrigin,
  OrderWorksheetPayload,
} from "@/features/orders/types/order-analytics";

export const ORDER_CREATION_SNAPSHOT_KIND = "order-creation-snapshot" as const;

/** One order line as the worksheet showed it. CBM and the brand-filter flag are left out. */
export interface OrderCreationSnapshotLine
  extends Omit<OrderWorksheetLine, "cbm" | "matchesBrandFilter"> {
  capturedAt: string;
}

/**
 * Brand totals over every worksheet model, not only the order lines, so the saved
 * inventory amount, DII and rate match what the review showed. Brand id "" is no brand.
 */
export interface OrderCreationSnapshotBrand {
  brandId: string;
  brandName: string | null;
  inventoryAmount: number;
  /** Null when the sales query failed for any model of this brand. */
  salesAmount: number | null;
  salesQty: number | null;
}

export interface OrderCreationSnapshot {
  kind: typeof ORDER_CREATION_SNAPSHOT_KIND;
  version: 1;
  capturedAt: string;
  /**
   * True only when Supply Planning's final approval replaced this copy.
   * Absent on the first save, and on orders approved before that replacement existed.
   * Those keep the copy they have; nothing here rebuilds an approval after the fact.
   */
  approvalRecord?: boolean;
  inventoryAsOf: string;
  salesPeriodLabel: string;
  daysElapsed: number;
  deliveryFrequencyCode: string | null;
  brandQuotas: OrderWorksheetBrandQuota[];
  brands: OrderCreationSnapshotBrand[];
  lines: OrderCreationSnapshotLine[];
}

const SKU_STATUSES: ReadonlySet<string> = new Set<SkuStatus>(["active", "hold", "retired"]);
const ORIGINS: ReadonlySet<string> = new Set<OrderWorksheetModelOrigin>([
  "planogram",
  "historical_order_line",
]);

/** Model ids on the order that the snapshot does not cover yet. */
export function modelIdsMissingFromSnapshot(
  snapshot: OrderCreationSnapshot | null,
  orderModelIds: readonly string[],
): string[] {
  const saved = new Set(snapshot?.lines.map((line) => line.modelId) ?? []);
  return [...new Set(orderModelIds)].filter((modelId) => !saved.has(modelId));
}

function brandTotals(payload: OrderWorksheetPayload): OrderCreationSnapshotBrand[] {
  const byBrand = new Map<string, OrderCreationSnapshotBrand & { salesBroken: boolean }>();
  for (const line of payload.lines) {
    const key = line.brandId ?? "";
    const current = byBrand.get(key) ?? {
      brandId: key,
      brandName: line.brandName,
      inventoryAmount: 0,
      salesAmount: 0,
      salesQty: 0,
      salesBroken: false,
    };
    const onHand = Number.isFinite(line.inventory.onHandQty) ? line.inventory.onHandQty : 0;
    const price = Number.isFinite(line.srp) ? line.srp : 0;
    current.inventoryAmount += onHand * price;
    if (line.salesUnavailable || line.salesAmount == null || line.salesQty == null) {
      current.salesBroken = true;
    } else {
      current.salesAmount = (current.salesAmount ?? 0) + line.salesAmount;
      current.salesQty = (current.salesQty ?? 0) + line.salesQty;
    }
    current.brandName ??= line.brandName;
    byBrand.set(key, current);
  }
  return [...byBrand.values()].map(({ salesBroken, ...brand }) => ({
    ...brand,
    salesAmount: salesBroken ? null : brand.salesAmount,
    salesQty: salesBroken ? null : brand.salesQty,
  }));
}

/** Named fields only, so a new live-only worksheet field never lands in saved JSON by accident. */
function snapshotLine(line: OrderWorksheetLine, capturedAt: string): OrderCreationSnapshotLine {
  return {
    modelId: line.modelId,
    skuCode: line.skuCode,
    name: line.name,
    brandId: line.brandId,
    brandName: line.brandName,
    modelStatus: line.modelStatus,
    origin: line.origin,
    newlyOrderable: line.newlyOrderable,
    onPlanogram: line.onPlanogram,
    shelfMax: line.shelfMax,
    srp: line.srp,
    inventory: line.inventory,
    salesQty: line.salesQty,
    salesAmount: line.salesAmount,
    salesUnavailable: line.salesUnavailable,
    sugQty: line.sugQty,
    suggestionUnavailableReason: line.suggestionUnavailableReason,
    milDays: line.milDays,
    incomingQty: line.incomingQty,
    outstandingOrderQty: line.outstandingOrderQty,
    capturedAt,
  };
}

/**
 * Adds the given models to the snapshot, or starts one. Lines and brand totals already
 * saved keep their first values; only models and brands not yet covered are added.
 */
export function mergeOrderCreationSnapshot(input: {
  existing: OrderCreationSnapshot | null;
  payload: OrderWorksheetPayload;
  modelIds: readonly string[];
  capturedAt: Date;
}): OrderCreationSnapshot {
  const capturedAt = input.capturedAt.toISOString();
  const wanted = new Set(modelIdsMissingFromSnapshot(input.existing, input.modelIds));
  const added = input.payload.lines
    .filter((line) => wanted.has(line.modelId))
    .map((line) => snapshotLine(line, capturedAt));
  const existing = input.existing;
  if (!existing) {
    return {
      kind: ORDER_CREATION_SNAPSHOT_KIND,
      version: 1,
      capturedAt,
      inventoryAsOf: input.payload.summary.inventoryAsOf,
      salesPeriodLabel: input.payload.summary.salesPeriodLabel,
      daysElapsed: input.payload.summary.daysElapsed,
      deliveryFrequencyCode: input.payload.deliveryFrequencyCode,
      brandQuotas: input.payload.brandQuotas,
      brands: brandTotals(input.payload),
      lines: added,
    };
  }
  const savedBrands = new Set(existing.brands.map((brand) => brand.brandId));
  const addedBrandIds = new Set(added.map((line) => line.brandId ?? ""));
  const newBrands = brandTotals(input.payload).filter(
    (brand) => addedBrandIds.has(brand.brandId) && !savedBrands.has(brand.brandId),
  );
  const savedQuotaBrands = new Set(existing.brandQuotas.map((quota) => quota.brandId));
  const newQuotas = input.payload.brandQuotas.filter(
    (quota) => addedBrandIds.has(quota.brandId) && !savedQuotaBrands.has(quota.brandId),
  );
  return {
    ...existing,
    brands: [...existing.brands, ...newBrands],
    brandQuotas: [...existing.brandQuotas, ...newQuotas],
    lines: [...existing.lines, ...added],
  };
}

/**
 * Approval record. Replaces the saved lines and the brand totals with the worksheet
 * loaded at approval. Inventory amount is on-hand times price for every model on that
 * worksheet, not only the ordered lines. An older on-hand, price, sale or suggestion
 * on an order line does not carry forward.
 */
export function replaceOrderCreationSnapshot(input: {
  payload: OrderWorksheetPayload;
  modelIds: readonly string[];
  capturedAt: Date;
}): OrderCreationSnapshot {
  const capturedAt = input.capturedAt.toISOString();
  const wanted = new Set(input.modelIds);
  const lines = input.payload.lines
    .filter((line) => wanted.has(line.modelId))
    .map((line) => snapshotLine(line, capturedAt));
  return {
    kind: ORDER_CREATION_SNAPSHOT_KIND,
    version: 1,
    capturedAt,
    approvalRecord: true,
    inventoryAsOf: input.payload.summary.inventoryAsOf,
    salesPeriodLabel: input.payload.summary.salesPeriodLabel,
    daysElapsed: input.payload.summary.daysElapsed,
    deliveryFrequencyCode: input.payload.deliveryFrequencyCode,
    brandQuotas: input.payload.brandQuotas,
    brands: brandTotals(input.payload),
    lines,
  };
}

// ---------------------------------------------------------------------------
// Reading: the column is JSON, so every field is checked before it reaches the UI.
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readStatusCounts(value: unknown): OrderInventoryStatusCount[] {
  if (!Array.isArray(value)) return [];
  const counts: OrderInventoryStatusCount[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.code !== "string") continue;
    counts.push({
      code: item.code,
      count: finiteOr(item.count, 0),
      color: stringOrNull(item.color),
    });
  }
  return counts;
}

function readInventory(value: unknown): OrderWorksheetInventory | null {
  if (!isRecord(value)) return null;
  if (typeof value.onHandQty !== "number" || !Number.isFinite(value.onHandQty)) return null;
  return {
    onHandQty: value.onHandQty,
    availableToSellQty: finiteOr(value.availableToSellQty, 0),
    defectiveQty: finiteOr(value.defectiveQty, 0),
    awaitingPulloutQty: finiteOr(value.awaitingPulloutQty, 0),
    transitIncomingQty: finiteOr(value.transitIncomingQty, 0),
    transitOutgoingQty: finiteOr(value.transitOutgoingQty, 0),
    transitUnclassifiedQty: finiteOr(value.transitUnclassifiedQty, 0),
    ditQty: finiteOr(value.ditQty, 0),
    byStatus: readStatusCounts(value.byStatus),
  };
}

function readLine(value: unknown): OrderCreationSnapshotLine | null {
  if (!isRecord(value)) return null;
  if (typeof value.modelId !== "string" || typeof value.skuCode !== "string") return null;
  if (typeof value.srp !== "number" || !Number.isFinite(value.srp)) return null;
  const inventory = readInventory(value.inventory);
  if (!inventory) return null;
  return {
    modelId: value.modelId,
    skuCode: value.skuCode,
    name: typeof value.name === "string" ? value.name : value.skuCode,
    brandId: stringOrNull(value.brandId),
    brandName: stringOrNull(value.brandName),
    modelStatus:
      typeof value.modelStatus === "string" && SKU_STATUSES.has(value.modelStatus)
        ? (value.modelStatus as SkuStatus)
        : "active",
    origin:
      typeof value.origin === "string" && ORIGINS.has(value.origin)
        ? (value.origin as OrderWorksheetModelOrigin)
        : "planogram",
    newlyOrderable: value.newlyOrderable !== false,
    onPlanogram: value.onPlanogram === true,
    shelfMax: finiteOrNull(value.shelfMax),
    srp: value.srp,
    inventory,
    salesQty: finiteOrNull(value.salesQty),
    salesAmount: finiteOrNull(value.salesAmount),
    salesUnavailable: value.salesUnavailable === true,
    sugQty: finiteOrNull(value.sugQty),
    suggestionUnavailableReason: stringOrNull(value.suggestionUnavailableReason),
    milDays: finiteOr(value.milDays, 0),
    incomingQty: finiteOr(value.incomingQty, 0),
    outstandingOrderQty: finiteOr(value.outstandingOrderQty, 0),
    capturedAt: typeof value.capturedAt === "string" ? value.capturedAt : "",
  };
}

function readBrand(value: unknown): OrderCreationSnapshotBrand | null {
  if (!isRecord(value) || typeof value.brandId !== "string") return null;
  return {
    brandId: value.brandId,
    brandName: stringOrNull(value.brandName),
    inventoryAmount: finiteOr(value.inventoryAmount, 0),
    salesAmount: finiteOrNull(value.salesAmount),
    salesQty: finiteOrNull(value.salesQty),
  };
}

function readQuota(value: unknown): OrderWorksheetBrandQuota | null {
  if (!isRecord(value) || typeof value.brandId !== "string") return null;
  return {
    brandId: value.brandId,
    quantity: finiteOr(value.quantity, 0),
    targetDii: finiteOrNull(value.targetDii),
  };
}

function readList<T>(value: unknown, read: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.map(read).filter((item): item is T => item !== null);
}

/** Null when the column is empty or is not a version 1 snapshot. Bad lines are skipped. */
export function readOrderCreationSnapshot(value: unknown): OrderCreationSnapshot | null {
  if (!isRecord(value)) return null;
  if (value.kind !== ORDER_CREATION_SNAPSHOT_KIND || value.version !== 1) return null;
  if (typeof value.capturedAt !== "string") return null;
  return {
    kind: ORDER_CREATION_SNAPSHOT_KIND,
    version: 1,
    capturedAt: value.capturedAt,
    ...(value.approvalRecord === true ? { approvalRecord: true as const } : {}),
    inventoryAsOf: typeof value.inventoryAsOf === "string" ? value.inventoryAsOf : value.capturedAt,
    salesPeriodLabel: typeof value.salesPeriodLabel === "string" ? value.salesPeriodLabel : "",
    daysElapsed: finiteOr(value.daysElapsed, 1),
    deliveryFrequencyCode: stringOrNull(value.deliveryFrequencyCode),
    brandQuotas: readList(value.brandQuotas, readQuota),
    brands: readList(value.brands, readBrand),
    lines: readList(value.lines, readLine),
  };
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

/** Worksheet line from a saved line. CBM is the model's current unit CBM (0 when none). */
export function worksheetLineFromSnapshot(
  line: OrderCreationSnapshotLine,
  unitCbm: number | null,
): OrderWorksheetLine {
  return {
    ...line,
    cbm: unitCbm != null && Number.isFinite(unitCbm) ? unitCbm : 0,
    matchesBrandFilter: true,
  };
}

/** Saved month-to-date sales by brand, for the rate column. */
export function snapshotBrandSalesQty(
  snapshot: OrderCreationSnapshot,
): ReadonlyMap<string, number | null> {
  return new Map(snapshot.brands.map((brand) => [brand.brandId, brand.salesQty]));
}

/**
 * Review figures from the saved brand totals. Approved amount and total CBM follow the
 * order lines (saved price, current CBM). An empty brand id is all brands.
 */
export function snapshotPlanningFigures(input: {
  snapshot: OrderCreationSnapshot;
  rows: readonly Pick<
    ProjectedWorksheetLine,
    "brandId" | "srp" | "cbm" | "requestedQty" | "approvedQty"
  >[];
  brandId: string | null;
}): WorksheetPlanningFigures {
  const brandId = input.brandId?.trim() ? input.brandId.trim() : null;
  const brands = input.snapshot.brands.filter((brand) => !brandId || brand.brandId === brandId);
  let inventoryAmount = 0;
  let salesAmount = 0;
  let salesUnavailable = false;
  for (const brand of brands) {
    inventoryAmount += brand.inventoryAmount;
    if (brand.salesAmount == null) salesUnavailable = true;
    else salesAmount += brand.salesAmount;
  }
  let approvedOrderAmount = 0;
  let totalCbm = 0;
  for (const row of input.rows) {
    if (brandId && row.brandId !== brandId) continue;
    if (row.approvedQty != null && row.approvedQty > 0) {
      approvedOrderAmount += row.approvedQty * row.srp;
    }
    const cbmQty = row.approvedQty ?? row.requestedQty;
    if (cbmQty > 0) totalCbm += cbmQty * row.cbm;
  }
  const dii = worksheetDii({
    inventoryAmount,
    salesAmount: salesUnavailable ? null : salesAmount,
    salesUnavailable,
    daysElapsed: input.snapshot.daysElapsed,
  });
  return {
    quotaQty: quotaQuantity(input.snapshot.brandQuotas, brandId),
    computedDii: dii.computedDii,
    diiUnavailableReason: dii.diiUnavailableReason,
    salesUnavailable,
    inventoryAmount,
    targetDiiDays: quotaTargetDii(input.snapshot.brandQuotas, brandId),
    approvedOrderAmount,
    totalInventoryAmount: inventoryAmount + approvedOrderAmount,
    totalCbm,
  };
}
