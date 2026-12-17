import { auditService } from "@/features/audit/services/audit.service";
import {
  ORDER_EDIT_AUDIT_ACTIONS,
  orderEditsFromAudit,
  type OrderEditAuditRow,
  type OrderEditEvent,
} from "@/features/orders/lib/order-edit-history";
import { logger } from "@/lib/shared/logger";

/**
 * Pending-order edits per order id, from the audit log. Orders with no edit are absent.
 * A failed read returns no edits so the order still opens; the history just lacks them.
 */
export async function listOrderEdits(
  tenantId: string,
  orderIds: readonly string[],
): Promise<Map<string, OrderEditEvent[]>> {
  const result = new Map<string, OrderEditEvent[]>();
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) return result;

  let rows: Awaited<ReturnType<typeof auditService.listForEntities>>;
  try {
    rows = await auditService.listForEntities({
      tenantId,
      entityType: "BranchOrder",
      entityIds: ids,
      actions: ORDER_EDIT_AUDIT_ACTIONS,
    });
  } catch (error) {
    logger.error({ err: error, tenantId, orderCount: ids.length }, "orders: edit history read failed");
    return result;
  }

  const byOrder = new Map<string, OrderEditAuditRow[]>();
  for (const row of rows) {
    if (!row.entityId) continue;
    const list = byOrder.get(row.entityId) ?? [];
    list.push(row);
    byOrder.set(row.entityId, list);
  }
  for (const [orderId, orderRows] of byOrder) {
    const edits = orderEditsFromAudit(orderRows);
    if (edits.length > 0) result.set(orderId, edits);
  }
  return result;
}
