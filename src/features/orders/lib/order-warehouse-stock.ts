import type { BranchOrderType } from "@prisma/client";

import type { OrderWorksheetLine } from "@/features/orders/types/order-analytics";

/** Manual and Special only. Auto-replenish follows the released plan and is not checked. */
export function checksWarehouseStock(orderType: BranchOrderType): boolean {
  return orderType === "manual" || orderType === "special";
}

/**
 * Create and Edit Order: locks the quantity of models the source warehouse has none of.
 * The requester never gets the warehouse quantity, only which SKUs are in stock.
 * `savedQty` keeps what an order already asked for, so an edit does not drop that line.
 * Null `inStockSkus` (not loaded, or SAP could not be read) locks nothing.
 */
export function withRequestStock(
  lines: OrderWorksheetLine[],
  inStockSkus: ReadonlySet<string> | null,
  savedQty?: ReadonlyMap<string, number>,
): OrderWorksheetLine[] {
  if (!inStockSkus) return lines;
  return lines.map((line) =>
    inStockSkus.has(line.skuCode)
      ? line
      : { ...line, outOfStock: true, lockedQty: savedQty?.get(line.modelId) ?? 0 },
  );
}

/**
 * Supply Planning review: puts the picked warehouse's available quantity on each line. A SKU
 * missing from a successful read has none. Null means unknown and locks nothing.
 */
export function withWarehouseQty(
  lines: OrderWorksheetLine[],
  availableBySku: Readonly<Record<string, number>> | null,
): OrderWorksheetLine[] {
  if (!availableBySku) return lines;
  return lines.map((line) => {
    const warehouseQty = availableBySku[line.skuCode] ?? 0;
    return { ...line, warehouseQty, outOfStock: warehouseQty < 1 };
  });
}
