import type { Prisma } from "@prisma/client";

import {
  mergeOrderCreationSnapshot,
  modelIdsMissingFromSnapshot,
  readOrderCreationSnapshot,
  replaceOrderCreationSnapshot,
} from "@/features/orders/lib/order-creation-snapshot";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import { loadOrderWorksheet } from "@/features/orders/services/order-worksheet.loader";

/** One retry covers another save of the same snapshot landing between the read and the write. */
const MAX_SAVE_ATTEMPTS = 2;

/**
 * Saves the review figures of order lines the snapshot does not cover yet: every line on
 * create or submit, then lines added by an edit. Saved lines are not refreshed.
 *
 * `replace` is only for a successful final Supply Planning approval, after the approved
 * quantities are saved. It overwrites the first copy with the worksheet at approval time
 * (this order left out of open-order quantity) and marks that copy as the approval record.
 * Rejected and cancelled orders are left as they are. Drafts and SAP-imported orders are skipped.
 *
 * Never throws: the order is already saved, and a missing copy only means Order History
 * shows current figures for those lines. Failures are logged with the order id.
 */
export async function captureOrderCreationSnapshot(
  tenantId: string,
  orderId: string,
  options?: { replace?: boolean },
): Promise<void> {
  const replace = options?.replace === true;
  try {
    for (let attempt = 1; attempt <= MAX_SAVE_ATTEMPTS; attempt += 1) {
      const order = await orderRepository.findCreationSnapshotSource(tenantId, orderId);
      if (!order || order.status === "draft" || order.source !== "ISMS") return;
      if (order.status === "rejected" || order.status === "cancelled") return;

      const existing = readOrderCreationSnapshot(order.creationSnapshot?.snapshot);
      const orderModelIds = order.details.map((detail) => detail.modelId);
      if (replace) {
        if (order.status !== "approved") return;
      } else if (modelIdsMissingFromSnapshot(existing, orderModelIds).length === 0) {
        return;
      }

      // Same worksheet the Review modal loads, with this order left out of open-order qty.
      const payload = await loadOrderWorksheet(tenantId, {
        branchId: order.branchId,
        orderType: order.orderType,
        existingModelIds: orderModelIds,
        excludeOrderId: order.id,
      });
      const capturedAt = new Date();
      const snapshot = replace
        ? replaceOrderCreationSnapshot({ payload, modelIds: orderModelIds, capturedAt })
        : mergeOrderCreationSnapshot({
            existing,
            payload,
            modelIds: orderModelIds,
            capturedAt,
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
      replace
        ? "[orders] approval snapshot not saved for order %s: another save kept winning"
        : "[orders] creation snapshot not saved for order %s: another save kept winning",
      orderId,
    );
  } catch (error) {
    console.error(
      replace
        ? "[orders] approval snapshot failed for order %s"
        : "[orders] creation snapshot failed for order %s",
      orderId,
      error,
    );
  }
}
