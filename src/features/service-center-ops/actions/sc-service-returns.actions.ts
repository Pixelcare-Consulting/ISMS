"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseTablePageSize } from "@/components/data-table/table-page-size";
import {
  isAtrOdrfDownloadable,
  returnInventoryTypeLabel,
} from "@/features/sales/constants/process-return";
import {
  loadProcessReturnLookups,
  processReturnPayloadSchema,
} from "@/features/sales/services/process-return-input";
import {
  SC_RETURN_REQUEST,
  SC_RETURNS_PROCESS,
} from "@/features/service-center-ops/constants/sc-permissions";
import {
  scAtrOdrfDownloadUrl,
  type ScServiceReturnStatus,
} from "@/features/service-center-ops/constants/sc-service-returns";
import {
  parseScServiceReturnFilter,
  scServiceReturnsRepository,
  type ScServiceReturnDetailRow,
  type ScServiceReturnListRow,
} from "@/features/service-center-ops/repositories/sc-service-returns.repository";
import { resolveScIdsForUser } from "@/features/service-center-ops/services/sc-scope";
import {
  scServiceReturnService,
  type ScServiceReturnActor,
} from "@/features/service-center-ops/services/sc-service-return.service";
import { SC_ORDER_PO_NUMBER_MAX } from "@/features/service-center-ordering/constants";
import { RETURNS_CANCEL } from "@/features/returns/constants/returns-permissions";
import { loadReturnTeamLeaderNames } from "@/features/returns/services/return-team-leaders";
import { isScServiceOpenReturnStatus } from "@/features/sales/constants/return-history-status";
import {
  cancelReturnInputSchema,
  cancelSuccessMessage,
} from "@/features/sales/services/return-cancel";
import { hasPermission, requirePermission } from "@/lib/auth/permissions";
import { orderSapDocNumberText } from "@/features/orders/constants/order-sap-doc-type";

/**
 * Service center lane of a Service Return / Replacement (Process V-b). The CSR requests it
 * on a branch sale (Sales → View details); the service center it was sent to finishes it here.
 */

async function requireActor(): Promise<ScServiceReturnActor> {
  return actorFor(await requirePermission(SC_RETURNS_PROCESS));
}

async function actorFor(session: Awaited<ReturnType<typeof requirePermission>>): Promise<ScServiceReturnActor> {
  return {
    tenantId: session.user.tenantId,
    userId: session.user.id,
    scopedServiceCenterIds: await resolveScIdsForUser(
      session.user.tenantId,
      session.user.id,
      session.user.permissions,
    ),
  };
}

/** CSR on the Sales → Service Center tab, requesting a return on an open SC sale. */
async function requireRequester() {
  const session = await requirePermission(SC_RETURN_REQUEST);
  const actor: ScServiceReturnActor = {
    tenantId: session.user.tenantId,
    userId: session.user.id,
    scopedServiceCenterIds: await resolveScIdsForUser(
      session.user.tenantId,
      session.user.id,
      session.user.permissions,
    ),
  };
  return { actor, requesterName: session.user.name?.trim() || session.user.email || "—" };
}

/** SC decisions also move the branch sale they came from (Sales, Returns, branch stock). */
function revalidateScServiceReturns() {
  revalidatePath("/service-centers/returns");
  revalidatePath("/service-centers/inventory");
  revalidatePath("/service-centers/orders");
  revalidatePath("/sales");
  revalidatePath("/returns");
  revalidatePath("/inventory");
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function modelLabel(model: { skuCode: string; name: string } | null | undefined): string | null {
  if (!model) return null;
  return model.skuCode ? `${model.skuCode} · ${model.name}` : model.name;
}

function personLabel(user: { name: string; email: string } | null | undefined): string | null {
  if (!user) return null;
  return user.name.trim() || user.email;
}

function asStatus(status: string): ScServiceReturnStatus {
  switch (status) {
    case "pending_sc":
    case "awaiting_stock":
    case "completed":
    case "rejected":
    case "cancelled":
      return status;
    default:
      // Listing only returns these; anything else reads as finished.
      return "completed";
  }
}

function unitOf(row: Pick<ScServiceReturnListRow, "saleDetail">) {
  const line = row.saleDetail;
  return {
    serialNo: line?.serialNumber?.serialNo ?? null,
    modelLabel: modelLabel(line?.model),
  };
}

function toListDto(row: ScServiceReturnListRow) {
  const unit = unitOf(row);
  return {
    id: row.id,
    status: asStatus(row.status),
    actionType: row.actionType === "replacement" ? ("replacement" as const) : ("return" as const),
    stockStatusCode: row.stockStatusCode === "DEF" ? ("DEF" as const) : ("STK" as const),
    documentTypeName: row.documentType?.name ?? null,
    problemDescriptionText: row.problemDescriptionText,
    transactionNo: row.sale.transactionNo,
    transactionDate: row.sale.transactionDate?.toISOString() ?? null,
    // The customer the CSR entered in Process Return; older requests fall back to the sale's.
    customerName: row.customerDealerBranch?.trim() || row.sale.customerName,
    serviceCenterName: row.sale.serviceCenter.sapCode
      ? `${row.sale.serviceCenter.sapCode} · ${row.sale.serviceCenter.name}`
      : row.sale.serviceCenter.name,
    serialNo: unit.serialNo,
    modelLabel: unit.modelLabel,
    replacementSerialNo: row.replacementSerialNumber?.serialNo ?? null,
    replacementModelLabel: modelLabel(row.replacementSerialNumber?.model),
    specialOrderNumber: row.specialOrder?.orderNumber ?? null,
    atrOdrfUrl: isAtrOdrfDownloadable(row) ? scAtrOdrfDownloadUrl(row.id) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export type ScServiceReturnListItem = ReturnType<typeof toListDto> & {
  /** Team Leaders of the branch the sale came from; empty for sales without one. */
  teamLeaderNames: string[];
};

function toDetailDto(row: ScServiceReturnDetailRow, canCancelReturn: boolean) {
  const line = row.saleDetail;
  return {
    ...toListDto(row),
    /** Returns → Cancel checkbox, and the request is still open. */
    canCancel: canCancelReturn && isScServiceOpenReturnStatus(row.status),
    contactNo: row.sale.contactNo,
    modelId: line?.model?.id ?? null,
    classification: row.classification,
    inventoryTypeLabel: returnInventoryTypeLabel(row.inventoryType),
    natureOfTransaction: row.natureOfTransaction,
    refContactPo: row.refContactPo,
    customerDealerBranch: row.customerDealerBranch,
    /** Replacement model the CSR picked in Process Return; the drawer starts on it. */
    serviceModelId: row.serviceModelId,
    serviceModelLabel: modelLabel(row.serviceModel),
    requestedByName: personLabel(row.requestedBy),
    inspectedByName: personLabel(row.inspectedBy),
    inspectedAt: row.inspectedAt?.toISOString() ?? null,
    rejectReason: row.status === "rejected" ? row.evaluationNotes : null,
    cancelReason: row.status === "cancelled" ? row.cancelReason : null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelledByName: personLabel(row.cancelledBy),
    receivedAt: row.serviceCenterLocation
      ? `${row.serviceCenterLocation.code} · ${row.serviceCenterLocation.name}`
      : null,
    heldSerialNo: row.heldSerialNumber?.serialNo ?? null,
    specialOrder: row.specialOrder
      ? {
          orderNumber: row.specialOrder.orderNumber,
          status: row.specialOrder.status,
          sapSoNum: orderSapDocNumberText(row.specialOrder),
        }
      : null,
    locations: row.sale.serviceCenter.locations.map((location) => ({
      id: location.id,
      name: `${location.code} · ${location.name}`,
    })),
  };
}

export type ScServiceReturnDetail = ReturnType<typeof toDetailDto>;

export async function listScServiceReturnsAction(input?: {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
}) {
  const actor = await requireActor();
  const filter = parseScServiceReturnFilter(input?.status);
  const [result, open] = await Promise.all([
    scServiceReturnsRepository.list(actor.tenantId, actor.scopedServiceCenterIds, {
      page: Number(input?.page) || 1,
      limit: parseTablePageSize(input?.limit),
      q: input?.q?.slice(0, 100) ?? "",
      filter,
    }),
    scServiceReturnsRepository.countOpenByStatus(actor.tenantId, actor.scopedServiceCenterIds),
  ]);
  const teamLeadersByBranch = await loadReturnTeamLeaderNames(
    actor.tenantId,
    result.items.map((row) => row.sale.sourceBranchSale?.branchId),
  );
  const items: ScServiceReturnListItem[] = result.items.map((row) => {
    const branchId = row.sale.sourceBranchSale?.branchId;
    return {
      ...toListDto(row),
      teamLeaderNames: branchId ? (teamLeadersByBranch.get(branchId) ?? []) : [],
    };
  });
  return { ...result, filter, open, items };
}

export async function getScServiceReturnAction(returnRequestId: string) {
  const session = await requirePermission(SC_RETURNS_PROCESS);
  const actor = await actorFor(session);
  if (!returnRequestId) return { error: "Service return not found" as const };
  const row = await scServiceReturnsRepository.findDetail(
    actor.tenantId,
    actor.scopedServiceCenterIds,
    returnRequestId,
  );
  if (!row) return { error: "Service return not found" as const };
  return {
    success: true as const,
    data: toDetailDto(row, hasPermission(session.user.permissions, RETURNS_CANCEL)),
  };
}

const stockSchema = z.object({
  returnRequestId: z.string().min(1),
  modelId: z.string().min(1).optional().nullable(),
});

export async function listScServiceReplacementStockAction(input: unknown) {
  const actor = await requireActor();
  const parsed = stockSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid request" as const };
  try {
    return {
      success: true as const,
      data: await scServiceReturnService.listReplacementStock(actor, parsed.data),
    };
  } catch (e) {
    return { error: errorMessage(e, "Could not load service center stock") };
  }
}

const submitReturnSchema = z.object({
  returnRequestId: z.string().min(1),
  serviceCenterLocationId: z.string().min(1, "Choose the location that receives the unit"),
});

export async function submitScServiceReturnAction(input: unknown) {
  const actor = await requireActor();
  const parsed = submitReturnSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await scServiceReturnService.submitReturn(actor, parsed.data);
  } catch (e) {
    return { error: errorMessage(e, "Could not submit the return") };
  }
  revalidateScServiceReturns();
  return { success: true as const };
}

const replacementSchema = z.object({
  returnRequestId: z.string().min(1),
  serviceCenterLocationId: z.string().min(1, "Choose the location that receives the returned unit"),
  modelId: z.string().min(1, "Choose the replacement model"),
  replacementSerialNumberId: z.string().min(1, "Choose the replacement serial"),
});

export async function completeScServiceReplacementAction(input: unknown) {
  const actor = await requireActor();
  const parsed = replacementSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await scServiceReturnService.completeReplacement(actor, parsed.data);
  } catch (e) {
    return { error: errorMessage(e, "Could not complete the replacement") };
  }
  revalidateScServiceReturns();
  return { success: true as const };
}

const specialOrderSchema = z.object({
  returnRequestId: z.string().min(1),
  modelId: z.string().min(1, "Choose the model to order"),
  serviceCenterLocationId: z.string().min(1).optional().nullable(),
  poNumber: z.string().trim().max(SC_ORDER_PO_NUMBER_MAX).optional().nullable(),
});

export async function raiseScServiceSpecialOrderAction(input: unknown) {
  const actor = await requireActor();
  const parsed = specialOrderSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const order = await scServiceReturnService.raiseSpecialOrder(actor, parsed.data);
    revalidateScServiceReturns();
    return { success: true as const, orderNumber: order.orderNumber };
  } catch (e) {
    return { error: errorMessage(e, "Could not raise the special order") };
  }
}

const rejectSchema = z.object({
  returnRequestId: z.string().min(1),
  reason: z.string().trim().min(1, "Enter the reason for rejecting").max(500),
});

export async function rejectScServiceReturnAction(input: unknown) {
  const actor = await requireActor();
  const parsed = rejectSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await scServiceReturnService.reject(actor, parsed.data);
  } catch (e) {
    return { error: errorMessage(e, "Could not reject the request") };
  }
  revalidateScServiceReturns();
  return { success: true as const };
}

/**
 * Cancel at Pending SC or Awaiting Stock (Returns → Cancel checkbox only). The unit goes back
 * to the branch with its prior status, and a running special order is cancelled (SAP SO closed).
 */
export async function cancelScServiceReturnAction(input: unknown) {
  const actor = await actorFor(await requirePermission(RETURNS_CANCEL));
  const parsed = cancelReturnInputSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const { specialOrder } = await scServiceReturnService.cancel(actor, parsed.data);
    revalidateScServiceReturns();
    return { success: true as const, message: cancelSuccessMessage(specialOrder) };
  } catch (e) {
    // A special order's SO may already be closed in SAP; reload so the screen shows it.
    revalidateScServiceReturns();
    return { error: errorMessage(e, "Could not cancel the request") };
  }
}

export async function listScProcessReturnLookupsAction() {
  const { actor } = await requireRequester();
  return loadProcessReturnLookups(actor.tenantId);
}

/**
 * Service Return / Replacement on an open SC sale (for example the sale a replacement created
 * for the new unit). The service center that holds the sale finishes it in SC Returns.
 */
export async function requestScSaleReturnAction(saleId: string, payload: unknown) {
  const { actor, requesterName } = await requireRequester();
  if (!saleId) return { error: "Sale not found" };
  const parsed = processReturnPayloadSchema.safeParse(payload);
  if (!parsed.success) return { error: "Invalid process return details" };
  try {
    await scServiceReturnService.requestOnScSale(actor, { saleId, payload: parsed.data, requesterName });
  } catch (e) {
    return { error: errorMessage(e, "Could not request the return") };
  }
  revalidateScServiceReturns();
  return { success: true as const };
}
