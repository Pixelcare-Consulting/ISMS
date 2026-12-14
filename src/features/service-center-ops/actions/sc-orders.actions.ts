"use server";

import { BranchOrderStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  SC_ORDERS_ACCESS,
  SC_ORDERS_APPROVE_SP,
  canApproveScOrders,
  SC_ORDER_APPROVER_ONLY,
  SC_ORDERS_CREATE,
} from "@/features/service-center-ops/constants/sc-permissions";
import { isAtrOdrfDownloadable } from "@/features/sales/constants/process-return";
import { scAtrOdrfDownloadUrl } from "@/features/service-center-ops/constants/sc-service-returns";
import { scOpsRepository } from "@/features/service-center-ops/repositories/sc-ops.repository";
import {
  SAP_CODE_MAX,
  SC_ORDER_PO_NUMBER_MAX,
  SC_ORDER_WAREHOUSE_REQUIRED,
  isScOrderApprovable,
} from "@/features/service-center-ordering/constants";
import { loadScOrderWorksheet } from "@/features/service-center-ordering/services/sc-order-worksheet";
import { scOrderingSettingsService } from "@/features/service-center-ordering/services/sc-ordering-settings.service";
import { scOrderService } from "@/features/service-center-ordering/services/sc-order.service";
import { releaseReturnFromRejectedOrder } from "@/features/service-center-ops/services/sc-service-return.service";
import { notifyScSpecialOrderOutcome } from "@/features/service-center-ops/services/sc-service-return-notify";
import {
  assertScInScope,
  resolveScIdsForUser,
} from "@/features/service-center-ops/services/sc-scope";
import { requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";
import { orderSapDocNumberText } from "@/features/orders/constants/order-sap-doc-type";

function revalidateScOrders() {
  revalidatePath("/service-centers/orders");
  revalidatePath("/service-centers/deliveries");
}

export async function listScOrdersAction(input?: {
  /** Status card filter. Unknown codes are ignored. */
  status?: string;
}) {
  const session = await requireAnyPermission([...SC_ORDERS_ACCESS]);
  const scopedIds = await resolveScIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
  const status = Object.values(BranchOrderStatus).find((code) => code === input?.status);
  const [orders, statusGroups] = await Promise.all([
    scOpsRepository.listOrders(session.user.tenantId, scopedIds, status),
    scOpsRepository.countOrdersByStatus(session.user.tenantId, scopedIds),
  ]);
  return {
    statusCounts: statusGroups.map((group) => ({ status: group.status, count: group._count.id })),
    // The storage path stays on the server; the client gets the download route only.
    items: orders.map(({ scReturnRequest, ...order }) => ({
      ...order,
      atrOdrfUrl:
        scReturnRequest && isAtrOdrfDownloadable(scReturnRequest)
          ? scAtrOdrfDownloadUrl(scReturnRequest.id)
          : null,
    })),
  };
}

const createOrderSchema = z.object({
  serviceCenterId: z.string().min(1),
  serviceCenterLocationId: z.string().min(1).optional().nullable(),
  cardCode: z.string().trim().max(SAP_CODE_MAX).optional().nullable(),
  warehouseCode: z.string().trim().min(1, SC_ORDER_WAREHOUSE_REQUIRED).max(SAP_CODE_MAX),
  poNumber: z.string().trim().max(SC_ORDER_PO_NUMBER_MAX).optional().nullable(),
  projectCode: z.string().trim().max(SAP_CODE_MAX).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  lines: z
    .array(
      z.object({
        modelId: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

export async function createScOrderAction(input: unknown) {
  const session = await requirePermission(SC_ORDERS_CREATE);
  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const scopedIds = await resolveScIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
  try {
    assertScInScope(parsed.data.serviceCenterId, scopedIds);
    const order = await scOrderService.create(session.user.tenantId, session.user.id, parsed.data);
    revalidateScOrders();
    return { success: true as const, id: order.id, orderNumber: order.orderNumber };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to create order" };
  }
}

export async function approveScOrderAction(orderId: string) {
  const session = await requirePermission(SC_ORDERS_APPROVE_SP);
  if (!canApproveScOrders(session.user.permissions)) {
    return { error: SC_ORDER_APPROVER_ONLY };
  }
  const order = await prisma.serviceCenterOrder.findFirst({
    where: { id: orderId, tenantId: session.user.tenantId },
    select: { id: true, orderNumber: true, status: true, serviceCenterId: true },
  });
  if (!order) return { error: "Order not found" as const };
  if (!isScOrderApprovable(order.status)) {
    return { error: "Order is not pending approval" as const };
  }

  const scopedIds = await resolveScIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
  try {
    assertScInScope(order.serviceCenterId, scopedIds);
    await scOrderService.approve(session.user.tenantId, session.user.id, order);
  } catch (e) {
    revalidateScOrders();
    return { error: e instanceof Error ? e.message : "Failed to approve order" };
  }

  revalidateScOrders();
  const posted = await prisma.serviceCenterOrder.findFirst({
    where: { id: order.id, tenantId: session.user.tenantId },
    select: { sapDocNum: true, sapDocNums: true },
  });
  return { success: true as const, sapSoNum: posted ? orderSapDocNumberText(posted) : null };
}

export async function rejectScOrderAction(orderId: string, comment?: string) {
  const session = await requirePermission(SC_ORDERS_APPROVE_SP);
  if (!canApproveScOrders(session.user.permissions)) {
    return { error: SC_ORDER_APPROVER_ONLY };
  }
  const order = await prisma.serviceCenterOrder.findFirst({
    where: { id: orderId, tenantId: session.user.tenantId },
  });
  if (!order) return { error: "Order not found" as const };
  if (!isScOrderApprovable(order.status)) {
    return { error: "Order cannot be rejected" as const };
  }

  const released = await prisma.$transaction(async (tx) => {
    await tx.serviceCenterOrder.update({
      where: { id: orderId },
      data: { status: "rejected" },
    });
    await tx.serviceCenterOrderApprovalLevel.updateMany({
      where: { orderId, approvedAt: null, rejectedAt: null },
      data: {
        rejectedAt: new Date(),
        approvedById: session.user.id,
        comment: comment?.trim() || null,
      },
    });
    // A special order for a Service Replacement: the request goes back to the service center.
    return releaseReturnFromRejectedOrder(tx, { tenantId: session.user.tenantId, orderId });
  });

  if (released) {
    await notifyScSpecialOrderOutcome({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      returnRequestId: released.returnRequestId,
      serviceCenterId: released.serviceCenterId,
      transactionNo: released.transactionNo,
      orderNumber: order.orderNumber,
      outcome: "REJECTED",
    });
    revalidatePath("/service-centers/returns");
  }

  revalidateScOrders();
  return { success: true as const };
}

/** Supply Planning cancels an approved SC order: its SO is closed in SAP, the order becomes Cancelled. */
export async function cancelApprovedScOrderAction(orderId: string) {
  const session = await requirePermission(SC_ORDERS_APPROVE_SP);
  if (!canApproveScOrders(session.user.permissions)) {
    return { error: SC_ORDER_APPROVER_ONLY };
  }
  const order = await prisma.serviceCenterOrder.findFirst({
    where: { id: orderId, tenantId: session.user.tenantId },
    select: { id: true, serviceCenterId: true },
  });
  if (!order) return { error: "Order not found" as const };

  const scopedIds = await resolveScIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
  let result;
  try {
    assertScInScope(order.serviceCenterId, scopedIds);
    result = await scOrderService.cancelApproved(session.user.tenantId, session.user.id, order.id, (tx) =>
      // A special order for a Service Replacement: the request goes back to the service center.
      releaseReturnFromRejectedOrder(tx, { tenantId: session.user.tenantId, orderId: order.id }),
    );
  } catch (e) {
    revalidateScOrders();
    return { error: e instanceof Error ? e.message : "Failed to cancel the order" };
  }

  if (result.after) {
    await notifyScSpecialOrderOutcome({
      tenantId: session.user.tenantId,
      actorUserId: session.user.id,
      returnRequestId: result.after.returnRequestId,
      serviceCenterId: result.after.serviceCenterId,
      transactionNo: result.after.transactionNo,
      orderNumber: result.orderNumber,
      outcome: "CANCELLED",
    });
    revalidatePath("/service-centers/returns");
  }
  revalidateScOrders();
  return { success: true as const, sapSoNum: result.sapSoNum };
}

export async function listModelsForScOrderAction(query?: string) {
  const session = await requirePermission(SC_ORDERS_CREATE);
  const q = query?.trim() ?? "";
  return prisma.productModel.findMany({
    where: {
      tenantId: session.user.tenantId,
      ...(q
        ? {
            OR: [
              { skuCode: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: { id: true, skuCode: true, name: true },
    orderBy: { skuCode: "asc" },
    take: 40,
  });
}

/**
 * The models the service-center order form lists: what SAP has available in the chosen
 * source warehouse, which must be a listed one.
 */
export async function getScOrderWorksheetAction(warehouseCode: unknown) {
  const session = await requirePermission(SC_ORDERS_CREATE);
  const parsed = z.string().trim().max(SAP_CODE_MAX).safeParse(warehouseCode ?? "");
  if (!parsed.success) return { error: "Invalid warehouse code" };
  if (!parsed.data) return { error: SC_ORDER_WAREHOUSE_REQUIRED };
  try {
    const code = await scOrderingSettingsService.resolveWarehouseCode(
      session.user.tenantId,
      parsed.data,
    );
    return { success: true as const, data: await loadScOrderWorksheet(session.user.tenantId, code) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to load warehouse stock" };
  }
}
