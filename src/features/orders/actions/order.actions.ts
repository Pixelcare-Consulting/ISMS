"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  orderService,
  type OrderApprovalLineAdjustment,
} from "@/features/orders/services/order.service";
import {
  readOrderWarehouseStock,
  readRequestWarehouseStock,
  type OrderWarehouseStock,
} from "@/features/orders/services/order-warehouse-stock.service";
import { suggestionApplyService } from "@/features/orders/services/suggestion-apply.service";
import { orderAttachmentService } from "@/features/orders/services/order-attachment.service";
import {
  buildPendingOrderAttachmentPath,
  isOrderAttachmentFile,
} from "@/features/orders/utils/order-attachment-paths";
import { SALE_PROOF_MAX_FILES } from "@/features/sales/utils/sale-proof";
import { getObjectStorage } from "@/lib/storage";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import type {
  OrderListSort,
  OrderListSortDir,
} from "@/features/orders/repositories/order.repository";
import { branchService } from "@/features/branches/services/branch.service";
import { branchRepository } from "@/features/branches/repositories/branch.repository";
import { dealerRepository } from "@/features/dealers/repositories/dealer.repository";
import { masterDataRepository } from "@/features/master-data/repositories/master-data.repository";
import { orderingPolicyService } from "@/features/ordering/services/ordering-policy.service";
import { canEditPastMaxQty } from "@/features/orders/lib/edit-order-lines";
import { readLinePoNumber } from "@/features/orders/lib/line-po-number";
import { SapOrderPostRejectedError } from "@/features/orders/lib/sap-order-rejection";
import { checkOrderingAllowed } from "@/features/orders/utils/order-window";
import type { OpenBranchBrandOrder } from "@/features/orders/lib/open-branch-brand-order";
import {
  anyOrderTypePermissions,
  hasAnyOrderPermission,
  BRANCH_ORDER_TYPES,
  canForceCancelOrderType,
  hasOrderPermission,
  ORDER_TYPE_ROUTE,
  orderPermissionCandidates,
  orderTypeAccessPermissions,
} from "@/features/orders/constants/order-permissions";
import {
  bypassesCompanyOrderLocks,
  orderStepPermission,
} from "@/features/orders/constants/order-step-permissions";
import {
  manualSpecialHistoryScopes,
  manualSpecialQueueScopes,
  type ManualSpecialTypeFilter,
} from "@/features/orders/lib/manual-special-order-scope";
import {
  canApproveOrder,
  canCancelApprovedOrder,
  canEditOrderLines,
  getOrderQueueStatuses,
} from "@/features/orders/constants/order-workflow";
import {
  hasPermission,
  requireAnyPermission,
  requireAuth,
} from "@/lib/auth/permissions";
import { getUserBranchIds } from "@/lib/aor/scope";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { parseListSearch } from "@/lib/shared/pagination";
import { parseKpiStatusParam } from "@/lib/kpi-cards/status-filter";
import { resolveActiveOrderPrice } from "@/features/master-data/utils/resolve-active-order-price";
import { resolveOrderModeOfPayment } from "@/features/orders/constants/order-sap-doc-type";
import type { OrderHistoryRow } from "@/features/orders/types/order-analytics";
import { toClientOrderListItem } from "@/features/orders/utils/to-client-order-list";
import type { BranchOrderType, Prisma } from "@prisma/client";

function hasFullOrderAccess(permissions: string[] | undefined) {
  return (
    hasAnyOrderPermission(permissions, "approve") ||
    hasPermission(permissions, "branches.manage")
  );
}

/** AOR branch ids for scoped users; `null` means unrestricted (full access or no AOR rows). */
async function resolveOrderBranchScope(
  tenantId: string,
  userId: string,
  permissions: string[] | undefined,
): Promise<string[] | null> {
  if (hasFullOrderAccess(permissions)) return null;
  return getUserBranchIds(tenantId, userId);
}

function revalidateOrderPaths(orderType?: BranchOrderType) {
  revalidatePath("/orders");
  if (orderType) {
    revalidatePath(ORDER_TYPE_ROUTE[orderType]);
  } else {
    revalidatePath("/orders/manual");
    revalidatePath("/orders/special");
    revalidatePath("/orders/auto-replenish");
  }
}

async function requireOrderTypePermission(
  orderType: BranchOrderType,
  action: "view" | "create" | "approve",
) {
  return requireAnyPermission(orderPermissionCandidates(orderType, action));
}

/** The edit dialog's loaders: Create (drafts) or Edit while Pending SP. */
async function requireOrderLineEditor(orderType: BranchOrderType) {
  return requireAnyPermission([
    ...orderPermissionCandidates(orderType, "create"),
    orderStepPermission(orderType, "edit_pending"),
  ]);
}

async function requireOrderTypePageAccess(orderType: BranchOrderType) {
  return requireAnyPermission(orderTypeAccessPermissions(orderType));
}

async function requireManualSpecialListAccess() {
  return requireAnyPermission([
    ...orderTypeAccessPermissions("manual"),
    ...orderTypeAccessPermissions("special"),
  ]);
}

const ORDER_SORT_FIELDS = new Set<OrderListSort>([
  "orderNumber",
  "branch",
  "orderType",
  "status",
  "createdAt",
]);

function parseOrderSort(value?: string): OrderListSort | undefined {
  if (value && ORDER_SORT_FIELDS.has(value as OrderListSort)) {
    return value as OrderListSort;
  }
  return undefined;
}

function parseOrderSortDir(value?: string): OrderListSortDir | undefined {
  if (value === "asc" || value === "desc") return value;
  return undefined;
}

function resolveOrderQueueStatuses(
  orderType: BranchOrderType | undefined,
  permissions: string[] | undefined,
) {
  if (!orderType) return undefined;
  return getOrderQueueStatuses(orderType, permissions, {
    includeDraft: hasOrderPermission(permissions, orderType, "create"),
  });
}

export async function listOrdersAction(input?: {
  page?: number;
  limit?: number;
  orderType?: BranchOrderType;
  /**
   * Manual and Special in one query. When set, `orderType` is ignored so a
   * client cannot widen the filter past the viewer's permissions.
   */
  listFilter?: ManualSpecialTypeFilter;
  sort?: string;
  sortDir?: string;
  /** Team Leader user id: only orders from that TL's AOR branches. */
  teamLeaderId?: string;
  /** Brand id: only orders with at least one line of that brand. */
  brandId?: string;
  /** Status KPI card filter (`?status=`). */
  status?: string;
  /** Order number, branch, status, creator, team leader, or mode of payment. */
  q?: string;
}) {
  const session = input?.listFilter
    ? await requireManualSpecialListAccess()
    : input?.orderType
      ? await requireOrderTypePageAccess(input.orderType)
      : await requireAnyPermission(anyOrderTypePermissions("view"));
  const limit = parseTablePageSize(input?.limit);
  const typeScopes = input?.listFilter
    ? manualSpecialQueueScopes(
        session.user.permissions,
        input.listFilter,
        session.user.id,
      )
    : undefined;
  const queueStatuses = typeScopes
    ? undefined
    : resolveOrderQueueStatuses(input?.orderType, session.user.permissions);
  const result = await orderService.list(
    session.user.tenantId,
    session.user.id,
    hasFullOrderAccess(session.user.permissions),
    {
      page: input?.page,
      limit,
      orderType: typeScopes ? undefined : input?.orderType,
      statuses: queueStatuses,
      typeScopes,
      teamLeaderId: input?.teamLeaderId?.trim() || undefined,
      brandId: typeof input?.brandId === "string" ? input.brandId.trim() || undefined : undefined,
      status: parseKpiStatusParam(input?.status),
      q: parseListSearch(input?.q),
    },
    { field: parseOrderSort(input?.sort), dir: parseOrderSortDir(input?.sortDir) },
  );
  return {
    ...result,
    items: result.items.map((order) => toClientOrderListItem(order)),
  };
}

/** Brands for the order list filter. */
export async function listOrderBrandOptionsAction(orderType?: BranchOrderType) {
  const session = orderType
    ? await requireOrderTypePageAccess(orderType)
    : await requireAnyPermission(anyOrderTypePermissions("view"));
  const brands = await masterDataRepository.listBrands(session.user.tenantId);
  return brands.map((brand) => ({ id: brand.id, name: brand.name }));
}

/** Team Leaders of branches that have an order in this type's queue. */
export async function listOrderTeamLeadersAction(orderType?: BranchOrderType) {
  const session = orderType
    ? await requireOrderTypePageAccess(orderType)
    : await requireAnyPermission(anyOrderTypePermissions("view"));
  const queueStatuses = resolveOrderQueueStatuses(orderType, session.user.permissions);
  return orderService.listTeamLeaderOptions(session.user.tenantId, {
    orderType,
    statuses: queueStatuses,
  });
}

export async function getOrdersKpisAction(
  orderType?: BranchOrderType,
  listFilter?: ManualSpecialTypeFilter,
) {
  const session = listFilter
    ? await requireManualSpecialListAccess()
    : orderType
      ? await requireOrderTypePageAccess(orderType)
      : await requireAnyPermission(anyOrderTypePermissions("view"));
  if (listFilter) {
    const typeScopes = manualSpecialQueueScopes(
      session.user.permissions,
      listFilter,
      session.user.id,
    );
    return orderService.getKpis(
      session.user.tenantId,
      session.user.id,
      hasFullOrderAccess(session.user.permissions),
      undefined,
      undefined,
      typeScopes,
    );
  }
  const queueStatuses = resolveOrderQueueStatuses(orderType, session.user.permissions);
  return orderService.getKpis(
    session.user.tenantId,
    session.user.id,
    hasFullOrderAccess(session.user.permissions),
    orderType,
    queueStatuses,
  );
}

/** Team Leaders of branches that have an order on the combined Manual and Special list. */
export async function listManualSpecialTeamLeadersAction(
  listFilter: ManualSpecialTypeFilter = "all",
) {
  const session = await requireManualSpecialListAccess();
  const typeScopes = manualSpecialQueueScopes(
    session.user.permissions,
    listFilter,
    session.user.id,
  );
  return orderService.listTeamLeaderOptions(session.user.tenantId, { typeScopes });
}

export async function listActiveDealersForOrderAction(orderType?: BranchOrderType) {
  const session = orderType
    ? await requireOrderTypePermission(orderType, "create")
    : await requireAnyPermission(anyOrderTypePermissions("create"));
  const dealers = await dealerRepository.listActiveByTenant(session.user.tenantId);
  const branchScope = await resolveOrderBranchScope(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );

  // Scoped user with no AOR branches cannot create for any dealer.
  if (branchScope !== null && branchScope.length === 0) {
    return [];
  }

  if (branchScope === null) {
    return dealers.map((d) => ({
      id: d.id,
      name: d.sapCode ? `${d.name} (${d.sapCode})` : d.name,
      modeOfPaymentId: d.modeOfPaymentId,
    }));
  }

  const allowedBranches = await branchService.listActiveBranches(session.user.tenantId);
  const allowedDealerIds = new Set(
    allowedBranches
      .filter((b) => branchScope.includes(b.id) && b.dealerId)
      .map((b) => b.dealerId as string),
  );

  return dealers
    .filter((d) => allowedDealerIds.has(d.id))
    .map((d) => ({
      id: d.id,
      name: d.sapCode ? `${d.name} (${d.sapCode})` : d.name,
      modeOfPaymentId: d.modeOfPaymentId,
    }));
}

/** Modes of payment an order can use: master data entries that have a type. */
export async function listModesOfPaymentForOrderAction(orderType?: BranchOrderType) {
  const session = orderType
    ? await requireOrderTypePermission(orderType, "create")
    : await requireAnyPermission(anyOrderTypePermissions("create"));
  return orderRepository.listModesOfPaymentForOrder(session.user.tenantId);
}

export async function listBranchesForOrderAction(
  dealerId?: string,
  orderType?: BranchOrderType,
) {
  const session = orderType
    ? await requireOrderTypePermission(orderType, "create")
    : await requireAnyPermission(anyOrderTypePermissions("create"));
  const branches = await branchService.listActiveBranches(
    session.user.tenantId,
    dealerId || null,
  );
  const branchScope = await resolveOrderBranchScope(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );

  if (branchScope !== null && branchScope.length === 0) {
    return [];
  }

  const allowed = branchScope === null ? null : new Set(branchScope);
  const visible = branches.filter((b) => (allowed ? allowed.has(b.id) : true));
  const schedules = await branchRepository.listDeliverySchedulesForBranches(
    session.user.tenantId,
    visible.map((b) => b.id),
  );
  const scheduleByBranch = new Map(schedules.map((row) => [row.branchId, row]));

  return visible.map((b) => {
    const schedule = scheduleByBranch.get(b.id);
    return {
      id: b.id,
      name: b.name,
      sapCode: b.sapCode,
      bpCode: b.bpCode,
      dealerId: b.dealerId,
      frequencyCode: schedule?.frequencyCode.code ?? null,
      deliveryDays: schedule?.deliveryDays ?? [],
    };
  });
}

export async function listModelsForOrderAction(
  branchId: string,
  orderType: BranchOrderType = "manual",
  /** The order's brand: only its models are offered. Saving checks the brand again. */
  brandId?: string | null,
) {
  const session = await requireOrderLineEditor(orderType);
  return orderService.listModelsForOrder(
    session.user.tenantId,
    branchId,
    orderType,
    typeof brandId === "string" ? brandId : null,
  );
}

export async function checkOrderWindowAction(branchId: string, orderType: BranchOrderType) {
  const session = await requireOrderLineEditor(orderType);
  const [policy, ctx] = await Promise.all([
    orderingPolicyService.getPolicy(session.user.tenantId),
    branchRepository.findScheduleContext(session.user.tenantId, branchId),
  ]);
  const reason = checkOrderingAllowed({
    action: "create",
    orderType,
    bypassCompanyLocks: bypassesCompanyOrderLocks(session.user.permissions),
    policy,
    branchName: ctx?.name,
    schedule: ctx?.deliveryScheduleConfig
      ? { orderDays: ctx.deliveryScheduleConfig.orderDays }
      : null,
  });
  return { blocked: reason !== null, reason };
}

/** Open order for this branch and brand, if one would block a new Manual or Special order. */
export async function findOpenBranchBrandOrderAction(input: {
  branchId: string;
  brandId: string;
  orderType: "manual" | "special";
}): Promise<{ success: true; order: OpenBranchBrandOrder | null } | { error: string }> {
  const session = await requireOrderTypePermission(input.orderType, "create");
  const branchId = input.branchId.trim();
  const brandId = input.brandId.trim();
  if (!branchId || !brandId) return { success: true, order: null };
  try {
    const order = await orderRepository.findOpenOrderForBranchBrand(
      session.user.tenantId,
      branchId,
      brandId,
    );
    return { success: true, order };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not check open orders" };
  }
}

export async function listOrderSuggestionsAction(input: {
  branchId: string;
  orderType: BranchOrderType;
}) {
  const session = await requireOrderTypePermission(input.orderType, "create");
  if (!input.branchId) {
    return { error: "Choose a branch to see suggestions." };
  }
  try {
    const data = await suggestionApplyService.list(
      {
        tenantId: session.user.tenantId,
        userId: session.user.id,
        hasFullAccess: hasFullOrderAccess(session.user.permissions),
      },
      input,
    );
    return { success: true as const, data };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to load suggestions" };
  }
}

export async function applyOrderSuggestionsAction(input: {
  branchId: string;
  orderType: BranchOrderType;
  lines: { modelId: string; quantity: number }[];
}) {
  const session = await requireOrderTypePermission(input.orderType, "create");
  try {
    const data = await suggestionApplyService.apply(
      {
        tenantId: session.user.tenantId,
        userId: session.user.id,
        hasFullAccess: hasFullOrderAccess(session.user.permissions),
      },
      input,
    );
    revalidateOrderPaths(input.orderType);
    return { success: true as const, ...data };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to add suggestions to the draft" };
  }
}

export async function createOrderAction(input: {
  branchId: string;
  orderType: "auto_replenish" | "manual" | "special";
  notes?: string;
  attachments?: string[];
  brandId?: string | null;
  modeOfPaymentId?: string | null;
  details: {
    modelId: string;
    quantity: number;
    remarks?: string | null;
    poNumber?: string | null;
    additionalItem?: boolean;
  }[];
  /** An Additional item is on the sheet, even one at quantity 0 that is not saved as a line. */
  additionalItemOnSheet?: boolean;
}) {
  const session = await requireOrderTypePermission(input.orderType, "create");
  // Additional item makes the order Special, so it counts only for someone who can create one.
  const canCreateSpecial = hasOrderPermission(session.user.permissions, "special", "create");
  try {
    const order = await orderService.create(session.user.tenantId, session.user.id, {
      ...input,
      details: input.details.map((line) => ({
        ...line,
        additionalItem: canCreateSpecial && line.additionalItem === true,
      })),
      additionalItemOnSheet: canCreateSpecial && input.additionalItemOnSheet === true,
      hasFullAccess: hasFullOrderAccess(session.user.permissions),
      canCreateManual: hasOrderPermission(session.user.permissions, "manual", "create"),
      bypassCompanyLocks: bypassesCompanyOrderLocks(session.user.permissions),
    });
    revalidateOrderPaths(input.orderType);
    if (order.orderType !== input.orderType) revalidateOrderPaths(order.orderType);
    return { success: true as const, orderId: order.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to create order" };
  }
}

/**
 * Uploads images or PDFs before the order exists.
 * Same count as sale proofs. Create order then stores the returned paths.
 */
export async function uploadCreateOrderAttachmentsAction(formData: FormData) {
  const session = await requireAnyPermission(anyOrderTypePermissions("create"));
  try {
    const files = formData
      .getAll("attachment")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    if (files.length === 0) return { error: "No file selected" as const };
    if (files.length > SALE_PROOF_MAX_FILES) {
      return { error: `You can attach up to ${SALE_PROOF_MAX_FILES} files` as const };
    }
    const refused = files.find((file) => !isOrderAttachmentFile(file));
    if (refused) {
      return { error: `${refused.name} must be an image or PDF` as const };
    }

    const storage = getObjectStorage();
    const paths: string[] = [];
    for (const file of files) {
      const storagePath = buildPendingOrderAttachmentPath({
        tenantId: session.user.tenantId,
        fileId: crypto.randomUUID(),
        fileName: file.name,
      });
      await storage.upload({
        path: storagePath,
        body: Buffer.from(await file.arrayBuffer()),
        contentType: file.type || "application/octet-stream",
      });
      paths.push(storagePath);
    }
    return { success: true as const, paths };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to upload attachment",
    };
  }
}

/** One file per call: each request stays under the function body limit. */
export async function uploadOrderAttachmentAction(formData: FormData) {
  const session = await requireAnyPermission(anyOrderTypePermissions("create"));
  const orderId = formData.get("orderId");
  const file = formData.get("file");
  if (typeof orderId !== "string" || !orderId) return { error: "Missing order reference" };
  if (!(file instanceof File)) return { error: "No file selected" };
  try {
    const { orderType } = await orderAttachmentService.add(
      { tenantId: session.user.tenantId, userId: session.user.id },
      orderId,
      file,
    );
    revalidateOrderPaths(orderType);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to attach the file" };
  }
}

/**
 * Order lines from the client: model, whole quantity, and an optional trimmed note.
 * Additional item counts only for someone who can create a Special order.
 */
function editedOrderLines(
  details: readonly {
    modelId: string;
    quantity: number;
    remarks?: string | null;
    poNumber?: string | null;
    additionalItem?: boolean;
  }[],
  canCreateSpecial: boolean,
): {
  modelId: string;
  quantity: number;
  remarks?: string | null;
  poNumber?: string | null;
  additionalItem: boolean;
}[] {
  return details.map((line) => ({
    modelId: String(line.modelId),
    quantity: Number(line.quantity),
    ...(line.remarks === undefined
      ? {}
      : { remarks: typeof line.remarks === "string" && line.remarks.trim() ? line.remarks.trim() : null }),
    ...(line.poNumber === undefined ? {} : { poNumber: line.poNumber }),
    additionalItem: canCreateSpecial && line.additionalItem === true,
  }));
}

export async function updateOrderAction(
  orderId: string,
  input: {
    details: {
      modelId: string;
      quantity: number;
      remarks?: string | null;
      poNumber?: string | null;
      /** Added or put back through Additional item on Edit Order. */
      additionalItem?: boolean;
    }[];
    /** An extra item is on the sheet, even one at quantity 0 that is not saved as a line. */
    additionalItemOnSheet?: boolean;
  },
) {
  const session = await requireAuth();
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) {
    return { error: "Order not found" };
  }
  const hasCreatePermission = hasOrderPermission(
    session.user.permissions,
    existing.orderType,
    "create",
  );
  if (
    !canEditOrderLines({
      status: existing.status,
      orderType: existing.orderType,
      permissions: session.user.permissions,
      hasCreatePermission,
    })
  ) {
    redirect("/dashboard?error=forbidden");
  }
  const canCreateSpecial = hasOrderPermission(session.user.permissions, "special", "create");
  try {
    const updated = await orderService.updateLines(session.user.tenantId, session.user.id, orderId, {
      hasFullAccess: hasFullOrderAccess(session.user.permissions),
      canCreateManual: hasOrderPermission(session.user.permissions, "manual", "create"),
      details: editedOrderLines(input.details, canCreateSpecial),
      additionalItemOnSheet: canCreateSpecial && input.additionalItemOnSheet === true,
      allowOverMaxQty: canEditPastMaxQty({ status: existing.status, canCreateSpecial }),
      bypassCompanyLocks: bypassesCompanyOrderLocks(session.user.permissions),
    });
    revalidateOrderPaths(existing.orderType);
    if (updated.orderType !== existing.orderType) revalidateOrderPaths(updated.orderType);
    return { success: true as const, orderType: updated.orderType };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update order" };
  }
}

export async function submitDraftOrderAction(orderId: string) {
  const session = await requireAuth();
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) {
    return { error: "Order not found" };
  }
  if (!hasOrderPermission(session.user.permissions, existing.orderType, "create")) {
    redirect("/dashboard?error=forbidden");
  }
  try {
    await orderService.submitDraft(session.user.tenantId, session.user.id, orderId, {
      hasFullAccess: hasFullOrderAccess(session.user.permissions),
      bypassCompanyLocks: bypassesCompanyOrderLocks(session.user.permissions),
    });
    revalidateOrderPaths(existing.orderType);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to submit order for review" };
  }
}

export async function deleteDraftOrderAction(orderId: string) {
  const session = await requireAuth();
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) {
    return { error: "Order not found" };
  }
  if (!hasOrderPermission(session.user.permissions, existing.orderType, "create")) {
    redirect("/dashboard?error=forbidden");
  }
  try {
    await orderService.deleteDraft(session.user.tenantId, session.user.id, orderId, {
      hasFullAccess: hasFullOrderAccess(session.user.permissions),
    });
    revalidateOrderPaths(existing.orderType);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to delete draft order" };
  }
}

export async function adminBulkCancelOrdersAction(orderIds: string[]) {
  const session = await requireAuth();
  if (!BRANCH_ORDER_TYPES.some((type) => canForceCancelOrderType(session.user.permissions, type))) {
    return { error: "You are not allowed to cancel selected orders." };
  }

  const uniqueIds = [...new Set(orderIds.filter(Boolean))];
  if (uniqueIds.length === 0) {
    return { error: "Select at least one order." };
  }

  try {
    const result = await orderService.adminBulkCancelOrDiscard(
      session.user.tenantId,
      session.user.id,
      uniqueIds,
      { permissions: session.user.permissions },
    );
    revalidateOrderPaths();
    return { success: true as const, ...result };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to cancel or discard selected orders",
    };
  }
}

/** Source warehouse choices for the Supply Planning approver of this order. */
export async function listOrderSourceWarehousesAction(orderId: string) {
  const session = await requireAuth();
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) return { error: "Order not found" };
  if (!canApproveOrder(existing.status, existing.orderType, session.user.permissions)) {
    return { error: "You are not allowed to approve this order at its current step." };
  }
  try {
    return {
      success: true as const,
      ...(await orderService.getSourceWarehouseChoices(session.user.tenantId, orderId)),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to load source warehouses" };
  }
}

/**
 * Which SKUs the request's source warehouse has in stock, for Create and Edit Order.
 * Quantities are left out on purpose: requesters must not see warehouse stock.
 */
export async function listInStockSkusForOrderAction(input: {
  branchId: string;
  orderType: BranchOrderType;
  /** On Edit Order, uses the warehouse already saved on the order. */
  orderId?: string;
}): Promise<
  { status: "READ"; skus: string[] } | Exclude<OrderWarehouseStock, { status: "READ" }>
> {
  const session = await requireOrderLineEditor(input.orderType);
  const { tenantId, id: userId, permissions } = session.user;
  const branchScope = await resolveOrderBranchScope(tenantId, userId, permissions);
  if (branchScope !== null && !branchScope.includes(input.branchId)) {
    return { status: "UNREADABLE" };
  }
  const stock = await readRequestWarehouseStock(tenantId, input.branchId, input.orderId);
  if (stock.status !== "READ") return stock;
  return { status: "READ", skus: Object.keys(stock.availableBySku) };
}

/** Available quantity per SKU in the warehouse the Supply Planning approver picked. */
export async function getOrderWarehouseStockAction(
  orderId: string,
  warehouseId: string,
): Promise<OrderWarehouseStock> {
  const session = await requireAuth();
  const { tenantId, permissions } = session.user;
  const existing = await orderRepository.findById(tenantId, orderId);
  if (!existing || !canApproveOrder(existing.status, existing.orderType, permissions)) {
    return { status: "UNREADABLE" };
  }
  const warehouse = await orderService.resolvePickedSourceWarehouse(tenantId, warehouseId);
  if (!warehouse) return { status: "UNREADABLE" };
  return readOrderWarehouseStock(tenantId, warehouse.code, existing.orderNumber);
}

export async function approveOrderAction(
  orderId: string,
  input?: {
    comment?: string;
    lineAdjustments?: OrderApprovalLineAdjustment[];
    deliveryDueDate?: string;
    expectedUpdatedAt?: string;
    reviewSnapshot?: Prisma.InputJsonValue | null;
    sourceWarehouseId?: string | null;
    customerRefNo?: string | null;
  },
) {
  const session = await requireAuth();
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) {
    return { error: "Order not found" };
  }
  if (
    !canApproveOrder(existing.status, existing.orderType, session.user.permissions)
  ) {
    return { error: "You are not allowed to approve this order at its current step." };
  }
  try {
    const { sapDocument } = await orderService.approve(
      session.user.tenantId,
      session.user.id,
      orderId,
      session.user.permissions,
      input
        ? {
            comment: input.comment,
            lineAdjustments: input.lineAdjustments,
            deliveryDueDate: input.deliveryDueDate
              ? new Date(input.deliveryDueDate)
              : undefined,
            expectedUpdatedAt: input.expectedUpdatedAt,
            reviewSnapshot: input.reviewSnapshot,
            sourceWarehouseId: input.sourceWarehouseId,
            customerRefNo: input.customerRefNo,
          }
        : undefined,
    );
    revalidateOrderPaths(existing.orderType);
    revalidatePath("/logistics/deliveries");
    revalidatePath("/operations");
    return { success: true as const, sapDocument };
  } catch (e) {
    if (e instanceof SapOrderPostRejectedError) {
      revalidateOrderPaths(existing.orderType);
      return {
        error: e.message,
        sapRejected: true as const,
        sapMessage: e.sapMessage,
        updatedAt: e.updatedAt,
      };
    }
    return { error: e instanceof Error ? e.message : "Failed to approve order" };
  }
}

export async function rejectOrderAction(orderId: string, comment?: string) {
  const session = await requireAuth();
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) {
    return { error: "Order not found" };
  }
  if (
    !canApproveOrder(existing.status, existing.orderType, session.user.permissions)
  ) {
    return { error: "You are not allowed to reject this order at its current step." };
  }
  try {
    await orderService.reject(
      session.user.tenantId,
      session.user.id,
      orderId,
      session.user.permissions,
      comment,
    );
    revalidateOrderPaths(existing.orderType);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to reject order" };
  }
}

/** Supply Planning cancels an approved order: SAP's ITR/SO is closed, the order becomes Cancelled. */
export async function cancelApprovedOrderAction(orderId: string) {
  const session = await requireAuth();
  if (!orderId) return { error: "Choose an order" };
  const existing = await orderRepository.findById(session.user.tenantId, orderId);
  if (!existing) {
    return { error: "Order not found" };
  }
  if (!canCancelApprovedOrder(existing, session.user.permissions)) {
    return { error: "You are not allowed to cancel this order." };
  }
  try {
    const { sapDocument } = await orderService.cancelApproved(
      session.user.tenantId,
      session.user.id,
      orderId,
      session.user.permissions,
    );
    revalidateOrderPaths(existing.orderType);
    revalidatePath("/logistics/deliveries");
    return { success: true as const, sapDocument };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to cancel the order" };
  }
}

function lastUpdatedByName(order: {
  createdBy: { name: string | null; email: string };
  approvalLevels: {
    approvedAt: Date | null;
    rejectedAt: Date | null;
    approvedBy: { name: string | null; email: string } | null;
  }[];
}): string {
  const actors = order.approvalLevels
    .map((level) => {
      const at = level.approvedAt ?? level.rejectedAt;
      return at && level.approvedBy
        ? { at, person: level.approvedBy }
        : null;
    })
    .filter((row): row is { at: Date; person: { name: string | null; email: string } } =>
      row !== null,
    )
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const person = actors[0]?.person ?? order.createdBy;
  return person.name?.trim() || person.email;
}

/** Cards on the Order History tab: same scope as the history list. */
export async function getOrderHistoryKpisAction(
  orderType?: BranchOrderType,
  listFilter?: ManualSpecialTypeFilter,
) {
  const session = listFilter
    ? await requireManualSpecialListAccess()
    : orderType
      ? await requireOrderTypePageAccess(orderType)
      : await requireAnyPermission(anyOrderTypePermissions("view"));
  const typeScopes = listFilter
    ? manualSpecialHistoryScopes(session.user.permissions, listFilter, session.user.id)
    : undefined;
  return orderService.getKpis(
    session.user.tenantId,
    session.user.id,
    hasFullOrderAccess(session.user.permissions),
    typeScopes ? undefined : orderType,
    undefined,
    typeScopes,
  );
}

export async function listOrderHistoryAction(input?: {
  page?: number;
  limit?: number;
  orderType?: BranchOrderType;
  /** Manual and Special in one query. Ignores `orderType` when set. */
  listFilter?: ManualSpecialTypeFilter;
  sort?: string;
  sortDir?: string;
  /** Status card filter. Unknown codes are ignored. */
  status?: string;
  /** Order number, branch, status, last updated by, or mode of payment. */
  q?: string;
}) {
  const session = input?.listFilter
    ? await requireManualSpecialListAccess()
    : input?.orderType
      ? await requireOrderTypePageAccess(input.orderType)
      : await requireAnyPermission(anyOrderTypePermissions("view"));
  const limit = parseTablePageSize(input?.limit);
  const typeScopes = input?.listFilter
    ? manualSpecialHistoryScopes(
        session.user.permissions,
        input.listFilter,
        session.user.id,
      )
    : undefined;
  const result = await orderService.list(
    session.user.tenantId,
    session.user.id,
    hasFullOrderAccess(session.user.permissions),
    {
      page: input?.page,
      limit,
      orderType: typeScopes ? undefined : input?.orderType,
      typeScopes,
      status: input?.status,
      q: parseListSearch(input?.q),
    },
    { field: parseOrderSort(input?.sort), dir: parseOrderSortDir(input?.sortDir) },
  );

  const items: OrderHistoryRow[] = result.items.map((order) => {
    let orderQty = 0;
    let appQty = 0;
    let totalAmt = 0;
    let appAmt = 0;
    for (const detail of order.details) {
      const srp = resolveActiveOrderPrice(detail.model.priceLists, detail.model.srp);
      const approved = detail.approvedQty ?? 0;
      orderQty += detail.quantity;
      appQty += approved;
      totalAmt += detail.quantity * srp;
      appAmt += approved * srp;
    }
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      source: order.source,
      status: order.status,
      branchId: order.branchId,
      branchName: order.branch.name,
      brandId: order.brandId,
      notes: order.notes,
      deliveryDueDate: order.deliveryDueDate?.toISOString() ?? null,
      createdByName: order.createdBy.name?.trim() || order.createdBy.email,
      reviewSnapshot: order.reviewSnapshot,
      reviewSnapshotAt: order.reviewSnapshotAt?.toISOString() ?? null,
      sapDocType: order.sapDocType,
      sapDocNum: order.sapDocNum,
      sapDocNums: order.sapDocNums,
      modeOfPayment: resolveOrderModeOfPayment({
        orderModeOfPayment: order.modeOfPayment,
        dealerModeOfPayment: order.branch.dealer?.modeOfPayment,
      }),
      orderQty,
      totalAmt,
      appQty,
      appAmt,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      lastUpdatedBy: lastUpdatedByName(order),
      lines: order.details.map((detail) => ({
        detailId: detail.id,
        modelId: detail.model.id,
        skuCode: detail.model.skuCode,
        name: detail.model.name,
        quantity: detail.quantity,
        approvedQty: detail.approvedQty,
        remarks: detail.remarks,
        spRemarks: detail.spRemarks,
        poNumber: readLinePoNumber(detail),
      })),
      approvalLevels: order.approvalLevels.map((level) => ({
        level: level.level,
        roleSlug: level.roleSlug,
        approvedAt: level.approvedAt?.toISOString() ?? null,
        rejectedAt: level.rejectedAt?.toISOString() ?? null,
        comment: level.comment,
        approvedBy: level.approvedBy
          ? { name: level.approvedBy.name, email: level.approvedBy.email }
          : null,
      })),
    };
  });

  return {
    items,
    total: result.total,
    page: result.page,
    limit: result.limit,
    totalPages: result.totalPages,
  };
}
