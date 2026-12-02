import type { Prisma } from "@prisma/client";

import {
  mergeOrderCreationSnapshot,
  modelIdsMissingFromSnapshot,
  readOrderCreationSnapshot,
} from "@/features/orders/lib/order-creation-snapshot";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import { loadOrderWorksheet } from "@/features/orders/services/order-worksheet.loader";

/** One retry covers another save of the same snapshot landing between the read and the write. */
const MAX_SAVE_ATTEMPTS = 2;

/**
 * Saves the review figures of order lines the snapshot does not cover yet: every line on
 * create or submit, then lines added by an edit or by Supply Planning. Saved lines are
 * never refreshed. Drafts and SAP-imported orders are skipped.
 *
 * Never throws: the order is already saved, and a missing copy only means Order History
 * shows current figures for those lines. Failures are logged with the order id.
 */
export async function captureOrderCreationSnapshot(
  tenantId: string,
  orderId: string,
): Promise<void> {
  try {
    for (let attempt = 1; attempt <= MAX_SAVE_ATTEMPTS; attempt += 1) {
      const order = await orderRepository.findCreationSnapshotSource(tenantId, orderId);
      if (!order || order.status === "draft" || order.source !== "ISMS") return;

      const existing = readOrderCreationSnapshot(order.creationSnapshot?.snapshot);
      const orderModelIds = order.details.map((detail) => detail.modelId);
      if (modelIdsMissingFromSnapshot(existing, orderModelIds).length === 0) return;

      // Same worksheet the Review modal loads, with this order left out of open-order qty.
      const payload = await loadOrderWorksheet(tenantId, {
        branchId: order.branchId,
        orderType: order.orderType,
        existingModelIds: orderModelIds,
        excludeOrderId: order.id,
      });
      const snapshot = mergeOrderCreationSnapshot({
        existing,
        payload,
        modelIds: orderModelIds,
        capturedAt: new Date(),
      });
      const saved = await orderRepository.saveCreationSnapshot(
        order.id,
        order.creationSnapshot?.updatedAt ?? null,
        // Plain JSON (strings, numbers, booleans, arrays); the interface just lacks an index signature.
        snapshot as unknown as Prisma.InputJsonValue,
      );
      if (saved) return;
    }
    // Constant format strings: an id with "%" must not be read as a format directive.
    console.error(
      "[orders] creation snapshot not saved for order %s: another save kept winning",
      orderId,
    );
  } catch (error) {
    console.error("[orders] creation snapshot failed for order %s", orderId, error);
  }
}
