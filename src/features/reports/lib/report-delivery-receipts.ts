import {
  inventoryRepository,
  type LatestDeliveryReceipt,
} from "@/features/inventory/repositories/inventory.repository";

export type { LatestDeliveryReceipt };

const DELIVERY_LOOKUP_CHUNK = 500;

/**
 * Latest delivery receipt per serial, using the inventory report's lookup.
 * The date is `BranchDelivery.drDate`, then acceptedAt, then createdAt.
 * An accepted transfer replaces the DR number only; the date stays the original receipt.
 * When the map has no row, or `deliveryDate` is null, ageing falls back to
 * `BranchInventory.createdAt` via `reportAgeingAnchor`.
 */
export async function findLatestDeliveryReceiptsForSerials(
  tenantId: string,
  serialNumberIds: readonly string[],
): Promise<Map<string, LatestDeliveryReceipt>> {
  const unique = [...new Set(serialNumberIds.filter((id) => id.length > 0))];
  const bySerial = new Map<string, LatestDeliveryReceipt>();
  if (unique.length === 0) return bySerial;

  for (let offset = 0; offset < unique.length; offset += DELIVERY_LOOKUP_CHUNK) {
    const chunk = unique.slice(offset, offset + DELIVERY_LOOKUP_CHUNK);
    const part = await inventoryRepository.findLatestDeliveryReceipts(tenantId, chunk);
    for (const row of part) bySerial.set(row.serialNumberId, row);
  }

  return bySerial;
}
