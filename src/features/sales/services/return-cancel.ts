import { z } from "zod";

import { auditService } from "@/features/audit/services/audit.service";
import {
  recordReturnCancelled,
  type ReturnApprovalStep,
} from "@/features/inventory-approvals/services/return-approvals";
import { isDealerInitiatedDocumentTypeName } from "@/features/sales/constants/process-return";
import {
  isCancellableReturnStatus,
  isScServiceOpenReturnStatus,
} from "@/features/sales/constants/return-history-status";
import {
  loadReturnReserveCodeIds,
  restoreSerialAfterReturnReject,
  returnReserveFromLabel,
} from "@/features/sales/services/return-unit-hold";
import { returnCancelledHistoryDetails } from "@/features/serial-activity/lib/serial-history-log";
import {
  scServiceReturnService,
  type ScSpecialOrderCancel,
} from "@/features/service-center-ops/services/sc-service-return.service";
import { settleSaleAtrAfterReturn } from "@/features/sales/services/sale-return-requests";
import { prisma } from "@/lib/database/client";

/**
 * Cancel a branch Return / Replacement at any open step. Completed requests are already
 * transacted and stay as they are.
 * - Pending CS, Pending TL, Approved: the unit held RSV gets back its prior status (Sold,
 *   Official Sold or Reserved) and the sale reopens. Nothing was posted to SAP yet.
 * - Pending SC, Awaiting Stock (Service Return / Replacement): the service center request on
 *   the sale's copy is cancelled, which brings the unit back from the service center and
 *   cancels a running special order (closing its SAP SO when approved).
 */

export const CANCEL_REASON_MAX = 500;

export const cancelReturnInputSchema = z.object({
  returnRequestId: z.string().min(1),
  reason: z.string().trim().min(1, "Enter the reason for cancelling").max(CANCEL_REASON_MAX),
});

/** Toast text: what the cancel undid, including a special order and its SAP SO. */
export function cancelSuccessMessage(specialOrder: ScSpecialOrderCancel): string {
  const base = "Cancelled. The unit is back to its status before the request and the sale is open again.";
  switch (specialOrder.kind) {
    case "none":
      return base;
    case "pending":
      return `${base} Special order ${specialOrder.orderNumber} was cancelled.`;
    case "sap_closed":
      return `${base} Special order ${specialOrder.orderNumber} was cancelled and SAP SO ${specialOrder.sapSoNum} closed.`;
    default: {
      const _exhaustive: never = specialOrder;
      return _exhaustive;
    }
  }
}

export interface ReturnCancelActor {
  tenantId: string;
  userId: string;
}

export type BranchReturnCancelResult =
  | { path: "branch"; restoredCode: string | null }
  | { path: "service_center"; specialOrder: ScSpecialOrderCancel };

const STALE_REQUEST = "This return changed while you were cancelling it. Refresh and try again.";

function notCancellableMessage(status: string): string {
  return status === "completed"
    ? "This return is already completed, so it cannot be cancelled"
    : "This return is already closed";
}

/**
 * The approval step the cancel closes: the open one, or for an Approved request the step that
 * approved it. Non-dealer types approved at request time had no step to trace.
 */
function cancelledStep(row: {
  status: string;
  evaluatedAt: Date | null;
  documentType: { name: string } | null;
}): ReturnApprovalStep | null {
  if (row.status === "pending_cs") return "CS_EVALUATION";
  if (row.status === "pending_tl") return "TL_APPROVAL";
  if (isDealerInitiatedDocumentTypeName(row.documentType?.name)) return "TL_APPROVAL";
  return row.evaluatedAt ? "CS_EVALUATION" : null;
}

export async function cancelBranchReturn(
  actor: ReturnCancelActor,
  input: { returnRequestId: string; reason: string },
): Promise<BranchReturnCancelResult> {
  const reason = input.reason.trim();
  if (!reason) throw new Error("Enter the reason for cancelling");

  const row = await prisma.branchReturnRequest.findFirst({
    where: { id: input.returnRequestId, tenantId: actor.tenantId },
    select: {
      id: true,
      status: true,
      saleId: true,
      actionType: true,
      evaluatedAt: true,
      documentType: { select: { name: true } },
      saleDetail: { select: { serialNumberId: true } },
      sale: { select: { transactionNo: true, branchId: true } },
    },
  });
  if (!row) throw new Error("Return request not found");
  if (!isCancellableReturnStatus(row.status)) throw new Error(notCancellableMessage(row.status));

  // Service Return / Replacement at the service center: cancel there; it mirrors back here.
  if (isScServiceOpenReturnStatus(row.status)) {
    const scRequest = await scServiceReturnService.findForBranchSale(actor.tenantId, row.saleId);
    if (!scRequest) throw new Error("The service center request for this sale was not found");
    const { specialOrder } = await scServiceReturnService.cancel(
      { ...actor, scopedServiceCenterIds: null },
      { returnRequestId: scRequest.id, reason },
    );
    return { path: "service_center", specialOrder };
  }

  const fromStatus = row.status;
  const reserveCodes = await loadReturnReserveCodeIds(actor.tenantId);
  const now = new Date();

  const restored = await prisma.$transaction(async (tx) => {
    const claimed = await tx.branchReturnRequest.updateMany({
      where: { id: row.id, tenantId: actor.tenantId, status: fromStatus },
      data: { status: "cancelled", cancelledAt: now, cancelledById: actor.userId, cancelReason: reason },
    });
    if (claimed.count !== 1) throw new Error(STALE_REQUEST);
    await settleSaleAtrAfterReturn(tx, row.saleId);
    const unit = reserveCodes
      ? await restoreSerialAfterReturnReject(tx, {
          tenantId: actor.tenantId,
          userId: actor.userId,
          soldBranchId: row.sale.branchId,
          returnRequestId: row.id,
          codes: reserveCodes,
          holdCode: "RSV",
        })
      : null;
    // Every cancel with a serial is logged; the status is the one put back, if the unit was held.
    const serialNumberId = unit?.serialNumberId ?? row.saleDetail?.serialNumberId ?? null;
    if (serialNumberId) {
      const isReplacement = row.actionType === "replacement";
      await tx.serialNumberHistory.create({
        data: {
          tenantId: actor.tenantId,
          serialNumberId,
          txnType: isReplacement ? "replacement" : "return",
          details: returnCancelledHistoryDetails({
            label: isReplacement ? "Replacement" : "Return",
            transactionNo: row.sale.transactionNo,
            reason,
            returnRequestId: row.id,
          }),
          status: returnReserveFromLabel(unit?.restoredCode),
          createdById: actor.userId,
        },
      });
    }
    await recordReturnCancelled(
      tx,
      {
        tenantId: actor.tenantId,
        sourceType: "SALES_RETURN",
        sourceId: row.id,
        sourceNo: row.sale.transactionNo,
        serialNumberId: row.saleDetail?.serialNumberId ?? null,
      },
      { step: cancelledStep(row), decidedById: actor.userId, remarks: reason },
    );
    return unit;
  });

  await auditService.log({
    tenantId: actor.tenantId,
    userId: actor.userId,
    action: "return.cancelled",
    entityType: "BranchReturnRequest",
    entityId: row.id,
    metadata: {
      transactionNo: row.sale.transactionNo,
      fromStatus,
      reason,
      restoredStatus: restored?.restoredCode ?? null,
    },
  });
  return { path: "branch", restoredCode: restored?.restoredCode ?? null };
}
