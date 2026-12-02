"use server";

import { revalidatePath } from "next/cache";

import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { auditService } from "@/features/audit/services/audit.service";
import {
  recordReturnApproved,
  recordReturnCancelled,
  recordReturnEvaluated,
  recordReturnRejected,
  type ReturnApprovalRef,
} from "@/features/inventory-approvals/services/return-approvals";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import {
  RETURNS_APPROVE,
  RETURNS_APPROVALS_VIEW_PERMISSIONS,
  RETURNS_CANCEL,
  RETURNS_COMPLETE,
  RETURNS_EVALUATE,
  RETURNS_SERVICE_VIEW_PERMISSIONS,
  returnsRejectPermissions,
} from "@/features/returns/constants/returns-permissions";
import {
  cancelReturnInputSchema,
  cancelSuccessMessage,
} from "@/features/sales/services/return-cancel";
import { returnCancelledHistoryDetails } from "@/features/serial-activity/lib/serial-history-log";
import { scSalesRepository } from "@/features/service-center-ops/repositories/sc-sales.repository";
import { scServiceReturnService } from "@/features/service-center-ops/services/sc-service-return.service";
import { resolveScIdsForUser } from "@/features/service-center-ops/services/sc-scope";
import { placeServiceCenterUnit } from "@/features/service-center-ops/services/service-center-placement";
import { hasPermission, requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";

/**
 * Existing SC walk-in return steps (evaluate → approve → restore to STK), kept so open
 * requests can finish. SC Sales no longer starts new ones: SC returns and replacements
 * get their own process.
 */

function revalidateScReturns() {
  revalidatePath("/sales");
  revalidatePath("/service-centers/inventory");
  revalidatePath("/returns");
}

const saleSerialsSelect = {
  transactionNo: true,
  details: {
    orderBy: { createdAt: "asc" as const },
    select: { serialNumberId: true },
  },
} as const;

function scReturnApproval(
  tenantId: string,
  request: {
    id: string;
    sale: { transactionNo: string; details: Array<{ serialNumberId: string | null }> };
  },
): ReturnApprovalRef {
  return {
    tenantId,
    sourceType: "SC_RETURN",
    sourceId: request.id,
    sourceNo: request.sale.transactionNo,
    serialNumberId:
      request.sale.details.find((detail) => detail.serialNumberId)?.serialNumberId ?? null,
  };
}

export async function listScReturnsAction(input?: {
  page?: number;
  limit?: number;
  statusIn?: Array<"pending_cs" | "pending_tl" | "approved" | "rejected" | "cancelled" | "completed">;
}) {
  const forApprovalsQueue = Boolean(input?.statusIn?.length);
  const session = await requireAnyPermission(
    forApprovalsQueue
      ? [...RETURNS_APPROVALS_VIEW_PERMISSIONS]
      : [...RETURNS_SERVICE_VIEW_PERMISSIONS],
  );
  const scopedIds = await resolveScIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
  return scSalesRepository.listReturnSales(
    session.user.tenantId,
    scopedIds,
    { page: input?.page, limit: parseTablePageSize(input?.limit) },
    { statusIn: input?.statusIn },
  );
}

export async function evaluateScReturnAction(returnRequestId: string, notes?: string) {
  const session = await requirePermission(RETURNS_EVALUATE);
  const row = await prisma.serviceCenterReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    include: { sale: { select: saleSerialsSelect } },
  });
  if (!row || row.status !== "pending_cs") {
    return { error: "Return request not found or not pending CS evaluation" as const };
  }

  await prisma.$transaction(async (tx) => {
    await tx.serviceCenterReturnRequest.update({
      where: { id: returnRequestId },
      data: {
        status: "pending_tl",
        evaluatedById: session.user.id,
        evaluatedAt: new Date(),
        evaluationNotes: notes,
      },
    });
    await recordReturnEvaluated(tx, scReturnApproval(session.user.tenantId, row), {
      decidedById: session.user.id,
      remarks: notes,
      needsTl: true,
    });
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sc_return.evaluated",
    entityType: "ServiceCenterReturnRequest",
    entityId: returnRequestId,
  });

  revalidateScReturns();
  return { success: true as const };
}

export async function approveScReturnAction(returnRequestId: string) {
  const session = await requirePermission(RETURNS_APPROVE);
  const row = await prisma.serviceCenterReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    include: { sale: { select: saleSerialsSelect } },
  });
  if (!row || row.status !== "pending_tl") {
    return { error: "Return request not found or not pending TL approval" as const };
  }

  await prisma.$transaction(async (tx) => {
    await tx.serviceCenterReturnRequest.update({
      where: { id: returnRequestId },
      data: {
        status: "approved",
        approvedById: session.user.id,
        approvedAt: new Date(),
      },
    });
    await recordReturnApproved(tx, scReturnApproval(session.user.tenantId, row), session.user.id);
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sc_return.approved",
    entityType: "ServiceCenterReturnRequest",
    entityId: returnRequestId,
  });

  revalidateScReturns();
  return { success: true as const };
}

export async function rejectScReturnAction(returnRequestId: string, notes?: string) {
  const session = await requireAnyPermission([RETURNS_EVALUATE, RETURNS_APPROVE]);
  const row = await prisma.serviceCenterReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    include: { sale: { select: saleSerialsSelect } },
  });
  if (!row || !["pending_cs", "pending_tl"].includes(row.status)) {
    return { error: "Return request cannot be rejected" as const };
  }

  const allowed = returnsRejectPermissions(row.status);
  if (!allowed.some((slug) => hasPermission(session.user.permissions, slug))) {
    return { error: "You do not have permission to reject this return" as const };
  }

  await prisma.$transaction(async (tx) => {
    await tx.serviceCenterReturnRequest.update({
      where: { id: returnRequestId },
      data: { status: "rejected", evaluationNotes: notes ?? row.evaluationNotes },
    });
    await tx.serviceCenterSalesTransaction.update({
      where: { id: row.saleId },
      data: { atrStatus: "open" },
    });
    await recordReturnRejected(tx, scReturnApproval(session.user.tenantId, row), {
      fromStatus: row.status,
      decidedById: session.user.id,
      remarks: notes,
    });
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sc_return.rejected",
    entityType: "ServiceCenterReturnRequest",
    entityId: returnRequestId,
  });

  revalidateScReturns();
  return { success: true as const };
}

/**
 * Cancel an SC return before it is completed (Returns → Cancel checkbox only). These walk-in
 * requests never held the unit, so only the request and the sale change. A Service Return /
 * Replacement listed here is cancelled through its own process.
 */
export async function cancelScReturnAction(input: unknown) {
  const session = await requirePermission(RETURNS_CANCEL);
  const parsed = cancelReturnInputSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { returnRequestId, reason } = parsed.data;
  const scopedIds = await resolveScIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
  const row = await prisma.serviceCenterReturnRequest.findFirst({
    where: {
      id: returnRequestId,
      tenantId: session.user.tenantId,
      ...(scopedIds ? { sale: { serviceCenterId: { in: scopedIds } } } : {}),
    },
    select: {
      id: true,
      status: true,
      saleId: true,
      actionType: true,
      documentTypeId: true,
      sale: { select: saleSerialsSelect },
    },
  });
  if (!row) return { error: "Return request not found" as const };

  if (row.documentTypeId) {
    try {
      const { specialOrder } = await scServiceReturnService.cancel(
        { tenantId: session.user.tenantId, userId: session.user.id, scopedServiceCenterIds: scopedIds },
        { returnRequestId, reason },
      );
      revalidateScReturns();
      revalidatePath("/service-centers/returns");
      revalidatePath("/service-centers/orders");
      return { success: true as const, message: cancelSuccessMessage(specialOrder) };
    } catch (e) {
      revalidateScReturns();
      return { error: e instanceof Error ? e.message : "Could not cancel the return" };
    }
  }

  const fromStatus = row.status;
  if (fromStatus !== "pending_cs" && fromStatus !== "pending_tl" && fromStatus !== "approved") {
    return {
      error:
        fromStatus === "completed"
          ? "This return is already completed, so it cannot be cancelled"
          : "This return is already closed",
    };
  }

  const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.serviceCenterReturnRequest.updateMany({
        where: { id: row.id, status: fromStatus },
        data: { status: "cancelled", cancelledAt: now, cancelledById: session.user.id, cancelReason: reason },
      });
      if (claimed.count !== 1) throw new Error("This return changed. Refresh and try again.");
      await tx.serviceCenterSalesTransaction.update({
        where: { id: row.saleId },
        data: { atrStatus: "open" },
      });
      // The unit's status never changed for these requests, so the log row carries none.
      const isReplacement = row.actionType === "replacement";
      const serialIds = [
        ...new Set(row.sale.details.flatMap((detail) => (detail.serialNumberId ? [detail.serialNumberId] : []))),
      ];
      if (serialIds.length > 0) {
        await tx.serialNumberHistory.createMany({
          data: serialIds.map((serialNumberId) => ({
            tenantId: session.user.tenantId,
            serialNumberId,
            txnType: isReplacement ? ("replacement" as const) : ("return" as const),
            details: returnCancelledHistoryDetails({
              label: isReplacement ? "Replacement" : "Return",
              transactionNo: row.sale.transactionNo,
              reason,
              returnRequestId: row.id,
            }),
            createdById: session.user.id,
            createdAt: now,
          })),
        });
      }
      // These requests always go through TL, so an approved one was approved at that step.
      await recordReturnCancelled(tx, scReturnApproval(session.user.tenantId, row), {
        step: fromStatus === "pending_cs" ? "CS_EVALUATION" : "TL_APPROVAL",
        decidedById: session.user.id,
        remarks: reason,
      });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not cancel the return" };
  }

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sc_return.cancelled",
    entityType: "ServiceCenterReturnRequest",
    entityId: row.id,
    metadata: { transactionNo: row.sale.transactionNo, fromStatus, reason },
  });

  revalidateScReturns();
  return { success: true as const, message: "Return cancelled. The sale is open again." };
}

/** Every real serial on the sale goes back to STK at the sale's SC location. */
export async function completeScReturnRestoreAction(returnRequestId: string) {
  const session = await requirePermission(RETURNS_COMPLETE);
  const row = await prisma.serviceCenterReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    include: {
      sale: {
        select: {
          id: true,
          transactionNo: true,
          serviceCenterId: true,
          serviceCenterLocationId: true,
          details: { select: { serialNumberId: true } },
        },
      },
    },
  });
  if (!row || row.status !== "approved") {
    return { error: "Return must be TL-approved before inventory restore" as const };
  }
  const serialIds = row.sale.details
    .map((detail) => detail.serialNumberId)
    .filter((id): id is string => Boolean(id));
  const locationId = row.sale.serviceCenterLocationId;
  if (serialIds.length === 0 || !locationId) {
    return {
      error: "Cannot restore stock — sale has no linked serial or location",
    } as const;
  }

  const stkCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "STK",
  );

  await prisma.$transaction(async (tx) => {
    for (const serialNumberId of serialIds) {
      await placeServiceCenterUnit(tx, {
        tenantId: session.user.tenantId,
        serviceCenterId: row.sale.serviceCenterId,
        serviceCenterLocationId: locationId,
        serialNumberId,
        statusCodeId: stkCodeId,
      });
    }
    await tx.serviceCenterReturnRequest.update({
      where: { id: returnRequestId },
      data: { status: "completed", completedAt: new Date() },
    });
    await tx.serviceCenterSalesTransaction.update({
      where: { id: row.sale.id },
      data: { atrStatus: "closed" },
    });
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sc_return.completed",
    entityType: "ServiceCenterReturnRequest",
    entityId: returnRequestId,
    metadata: { transactionNo: row.sale.transactionNo, serialCount: serialIds.length },
  });

  revalidateScReturns();
  return { success: true as const };
}
