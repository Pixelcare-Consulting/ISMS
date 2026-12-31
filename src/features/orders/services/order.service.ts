import type { BranchOrderStatus, BranchOrderType, Prisma } from "@prisma/client";

import { aorRepository } from "@/features/aors/repositories/aor.repository";
import { auditService } from "@/features/audit/services/audit.service";
import { canForceCancelOrderType } from "@/features/orders/constants/order-permissions";
import { orderSapDocEntries, type OrderSapDocType } from "@/features/orders/constants/order-sap-doc-type";
import {
  BRANCH_ORDER_STATUS_LABELS,
  BRANCH_ORDER_TYPE_LABELS,
} from "@/features/orders/constants/order-status";
import { DELIVERY_WORKFLOW_CODE } from "@/features/logistics/constants/workflow-codes";
import { closeOrderSapDocument } from "@/features/orders/services/order-sap-close";
import { checksWarehouseStock } from "@/features/orders/lib/order-warehouse-stock";
import {
  assertApprovalInStock,
  assertRequestInStock,
} from "@/features/orders/services/order-warehouse-stock.service";
import { captureOrderCreationSnapshot } from "@/features/orders/services/order-creation-snapshot.service";
import {
  canAdminForceCancelOrder,
  canApproveOrder,
  canCancelApprovedOrder,
  canDeleteDraftOrder,
  declineOrderStatus,
  getApprovalLevelForStatus,
  getInitialOrderStatus,
  getOrderApprovalChain,
  canPersistSpRemarks,
  getRoleSlugForApproval,
  isOrderEditable,
  isSupplyPlanningApprovalStep,
  nextStatusAfterApprove,
} from "@/features/orders/constants/order-workflow";
import { listUserIdsWithPermission } from "@/lib/auth/permission-holders";
import { SapOrderPostRejectedError } from "@/features/orders/lib/sap-order-rejection";
import {
  SAP_CUSTOMER_REF_NO_MAX,
  SAP_LINE_PO_NUMBER_MAX,
  SAP_LINE_SPECIAL_INSTRUCTIONS_MAX,
} from "@/features/sap/constants/sap-line-fields";
import { notificationService } from "@/features/notifications/services/notification.service";
import {
  ORDER_CHANGED_MESSAGE,
  orderRepository,
} from "@/features/orders/repositories/order.repository";
import { suggestionApplyService } from "@/features/orders/services/suggestion-apply.service";
import { readSapPostResult, type SapPostRead } from "@/features/sap/services/sap-post-result";
import {
  noBranchBpCode,
  orderSourceWarehouse,
  resolveOrderSapRouting,
} from "@/features/orders/services/order-sap-routing";
import {
  anyLineOverMaxQty,
  validateOrderLines,
} from "@/features/orders/services/order-line-validation";
import type {
  OrderListSort,
  OrderListSortDir,
  TeamLeaderQueueScope,
} from "@/features/orders/repositories/order.repository";
import { manualSpecialQueueStatusKeys } from "@/features/orders/lib/manual-special-order-scope";
import {
  MISSING_ORDER_BRAND_MESSAGE,
  MIXED_ORDER_BRAND_MESSAGE,
  resolveOrderBrandId,
  openBranchBrandOrderMessage,
} from "@/features/orders/lib/open-branch-brand-order";
import {
  isClosedOrderStatus,
  refreshSpecialOrderNote,
  resolveSavedOrderType,
} from "@/features/orders/lib/special-order-classification";
import {
  hasQueryableTypeScopes,
  type OrderTypeScope,
} from "@/features/orders/lib/order-scope-where";
import { SAP_REFERENCE_TYPES } from "@/features/sap/constants/sap-job-types";
import { sapService } from "@/features/sap/services/sap.service";
import { branchQuotaService } from "@/features/branch-quotas/services/branch-quota.service";
import { planogramRepository } from "@/features/planogram/repositories/planogram.repository";
import { masterDataRepository } from "@/features/master-data/repositories/master-data.repository";
import { resolveActiveOrderPrice } from "@/features/master-data/utils/resolve-active-order-price";
import { getUserBranchIds } from "@/lib/aor/scope";
import { resolvePagination, toPaginatedResult } from "@/lib/shared/pagination";
import { resolveDeliveryDueDate } from "@/features/orders/utils/delivery-schedule";
import { normalizeCreateOrderAttachments } from "@/features/orders/utils/order-attachment-paths";
import { assertOrderingAllowed } from "@/features/orders/utils/order-window";
import { listOrderEdits } from "@/features/orders/services/order-edit-history.service";
import { branchRepository } from "@/features/branches/repositories/branch.repository";
import { orderingPolicyService } from "@/features/ordering/services/ordering-policy.service";
import { sendWorkflowEmail } from "@/lib/notifications/workflow-email";

export interface OrderStatusKpi {
  code: string;
  name: string;
  count: number;
  /** Requested amount (stored line amounts) of the orders in this status. */
  amount: number;
}

export interface OrderKpis {
  totalOrders: number;
  /** Requested amount of every order the cards cover. */
  totalAmount: number;
  statuses: OrderStatusKpi[];
}

/**
 * One line of an approval: an order line by `detailId`, or (final Supply Planning step only)
 * a model approved without a request by `modelId`, saved as a new line with requested 0.
 */
export type OrderApprovalLineAdjustment =
  | ({ detailId: string } & ApprovalLineChange)
  | ({ modelId: string } & ApprovalLineChange);

interface ApprovalLineChange {
  approvedQty: number;
  spRemarks?: string | null;
  poNumber?: string | null;
  specialInstructions?: string | null;
}

interface IndexedApprovalLines {
  byDetailId: Map<string, ApprovalLineChange>;
  /** Models approved without a request, with a quantity of at least 1. */
  added: (ApprovalLineChange & { modelId: string })[];
}

/** Guards a typo (an extra digit) without limiting real orders. */
const MAX_APPROVED_QTY = 100_000;

function isWholeApprovedQuantity(qty: unknown): qty is number {
  return typeof qty === "number" && Number.isInteger(qty) && qty >= 0 && qty <= MAX_APPROVED_QTY;
}

/**
 * Optional text for a SAP field. Blank becomes null.
 * Longer than the SAP limit is rejected, not cut down.
 */
function normalizeSapField(
  value: string | null | undefined,
  label: string,
  max: number,
): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (trimmed.length > max) throw new Error(`${label} must be ${max} characters or fewer.`);
  return trimmed || null;
}

export function normalizeLinePoNumber(value: string | null | undefined): string | null {
  return normalizeSapField(value, "PO number", SAP_LINE_PO_NUMBER_MAX);
}

function parseExpectedUpdatedAt(value: Date | string | null | undefined): Date | undefined {
  if (value == null || value === "") return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(ORDER_CHANGED_MESSAGE);
  }
  return date;
}

/**
 * Every order line sent must belong to the order. On the final step the approved quantity
 * is any whole number from 0 (0 drops the line), and models not on the order may be added.
 * SP remarks are rejected outside pending SP. The final approval must approve something.
 */
function indexApprovalLines(
  details: { id: string; quantity: number; modelId: string }[],
  adjustments: readonly OrderApprovalLineAdjustment[],
  opts: { validateApprovedQty: boolean; mayWriteSpRemarks: boolean },
): IndexedApprovalLines {
  const requestedById = new Map(details.map((detail) => [detail.id, detail.quantity]));
  const modelsOnOrder = new Set(details.map((detail) => detail.modelId));
  const byDetailId = new Map<string, ApprovalLineChange>();
  const added: IndexedApprovalLines["added"] = [];
  const addedModels = new Set<string>();

  for (const line of adjustments) {
    if (line.spRemarks !== undefined && !opts.mayWriteSpRemarks) {
      throw new Error(
        "Only Supply Planning can save line remarks while the order is pending Supply Planning.",
      );
    }
    if (line.poNumber !== undefined && !opts.mayWriteSpRemarks) {
      throw new Error(
        "Only Supply Planning can save a PO number while the order is pending Supply Planning.",
      );
    }
    if (line.specialInstructions !== undefined && !opts.mayWriteSpRemarks) {
      throw new Error(
        "Only Supply Planning can save special instructions while the order is pending Supply Planning.",
      );
    }
    if (opts.validateApprovedQty && !isWholeApprovedQuantity(line.approvedQty)) {
      throw new Error(
        `Approved quantity must be a whole number from 0 through ${MAX_APPROVED_QTY.toLocaleString()}.`,
      );
    }
    const change: ApprovalLineChange = {
      approvedQty: line.approvedQty,
      ...(line.spRemarks !== undefined ? { spRemarks: line.spRemarks } : {}),
      ...(line.poNumber !== undefined ? { poNumber: normalizeLinePoNumber(line.poNumber) } : {}),
      ...(line.specialInstructions !== undefined
        ? {
            specialInstructions: normalizeSapField(
              line.specialInstructions,
              "Special instructions",
              SAP_LINE_SPECIAL_INSTRUCTIONS_MAX,
            ),
          }
        : {}),
    };
    if ("detailId" in line && typeof line.detailId === "string") {
      if (!requestedById.has(line.detailId)) {
        throw new Error("One or more lines do not belong to this order.");
      }
      byDetailId.set(line.detailId, change);
      continue;
    }
    if (!("modelId" in line) || typeof line.modelId !== "string" || !line.modelId) {
      throw new Error("Each approved line needs an order line or a model.");
    }
    if (!opts.validateApprovedQty) {
      throw new Error("Only the final Supply Planning approval can add models to an order.");
    }
    if (modelsOnOrder.has(line.modelId) || addedModels.has(line.modelId)) {
      throw new Error("A model was approved twice. Refresh the order and try again.");
    }
    addedModels.add(line.modelId);
    if (line.approvedQty > 0) added.push({ modelId: line.modelId, ...change });
  }

  if (opts.validateApprovedQty) {
    const onOrder = details.reduce(
      (sum, detail) => sum + (byDetailId.get(detail.id)?.approvedQty ?? detail.quantity),
      0,
    );
    const extra = added.reduce((sum, line) => sum + line.approvedQty, 0);
    if (onOrder + extra < 1) {
      throw new Error("Approve at least one unit, or cancel the request instead.");
    }
  }

  return { byDetailId, added };
}

/**
 * A Team Leader's branch and dealer-AOR branches, narrowed to the viewer's scope
 * (null = unrestricted). Unlike `getUserBranchIds`, a TL with no coverage yields
 * no branches, never "all".
 */
async function teamLeaderBranchScope(
  tenantId: string,
  teamLeaderId: string,
  viewerBranchIds: string[] | null,
): Promise<string[]> {
  const tlBranchIds = await aorRepository.listOrderCoverageBranchIds(tenantId, teamLeaderId);
  if (viewerBranchIds === null) return tlBranchIds;
  const inScope = new Set(viewerBranchIds);
  return tlBranchIds.filter((id) => inScope.has(id));
}

const ORDER_STATUS_ORDER = Object.keys(
  BRANCH_ORDER_STATUS_LABELS,
) as BranchOrderStatus[];

function buildLinesSummary(
  details: { quantity: number; model: { skuCode: string } }[],
): string {
  return details.map((d) => `${d.model.skuCode}×${d.quantity}`).join(", ");
}

function orderAuditMetadata(order: {
  orderNumber: string;
  orderType: BranchOrderType;
  branch: { name: string };
  details: { quantity: number; model: { skuCode: string } }[];
  status?: BranchOrderStatus;
}) {
  return {
    orderNumber: order.orderNumber,
    orderType: order.orderType,
    orderTypeLabel: BRANCH_ORDER_TYPE_LABELS[order.orderType],
    branchName: order.branch.name,
    linesSummary: buildLinesSummary(order.details),
    ...(order.status ? { status: order.status } : {}),
  };
}

const ORDER_LIST_HREF: Record<BranchOrderType, string> = {
  manual: "/orders/manual",
  special: "/orders/special",
  auto_replenish: "/orders/auto-replenish",
};

type OrderBellOrder = {
  id: string;
  orderNumber: string;
  orderType: BranchOrderType;
  createdById: string;
  branch: { name: string };
};

function orderBellTitle(order: Pick<OrderBellOrder, "orderNumber" | "branch">): string {
  return `${order.orderNumber} · ${order.branch.name}`;
}

/**
 * In-app bell for the next person: the order's creator (`USER`), or everyone holding the
 * next step's checkbox (`STEP`). Never notifies the actor.
 */
async function notifyOrderStep(input: {
  tenantId: string;
  actorUserId: string;
  order: OrderBellOrder;
  audience: "STEP" | "USER";
  /** Checkbox of the step that acts next. Required for `STEP`. */
  stepPermission?: string | null;
  body: string;
}) {
  const recipients =
    input.audience === "USER"
      ? [input.order.createdById].filter((id): id is string => Boolean(id))
      : input.stepPermission
        ? await listUserIdsWithPermission(input.tenantId, input.stepPermission)
        : [];

  await Promise.all(
    recipients
      .filter((userId) => userId !== input.actorUserId)
      .map((userId) =>
        notificationService.createNotification({
          tenantId: input.tenantId,
          actorUserId: input.actorUserId,
          data: {
            audience: "USER",
            roleSlug: null,
            userId,
            type: "order",
            title: orderBellTitle(input.order),
            body: input.body,
            href: ORDER_LIST_HREF[input.order.orderType],
            metadata: { orderId: input.order.id },
          },
        }),
      ),
  );
}

function isManualOrSpecialOrder(orderType: BranchOrderType): boolean {
  switch (orderType) {
    case "manual":
    case "special":
      return true;
    case "auto_replenish":
      return false;
    default: {
      const _exhaustive: never = orderType;
      return _exhaustive;
    }
  }
}

/** Manual and Special are one brand, and cannot start while that brand already has an open order. */
async function assertManualSpecialCreateBrand(
  tenantId: string,
  data: {
    orderType: BranchOrderType;
    branchId: string;
    brandId?: string | null;
    details: { modelId: string }[];
  },
): Promise<void> {
  if (!isManualOrSpecialOrder(data.orderType)) return;

  const brandId = data.brandId?.trim() ?? "";
  if (!brandId) throw new Error(MISSING_ORDER_BRAND_MESSAGE);

  for (const line of data.details) {
    const model = await masterDataRepository.findModel(tenantId, line.modelId);
    if (!model) throw new Error(`Model not found: ${line.modelId}`);
    if (model.brandId !== brandId) throw new Error(MIXED_ORDER_BRAND_MESSAGE);
  }

  const open = await orderRepository.findOpenOrderForBranchBrand(
    tenantId,
    data.branchId,
    brandId,
  );
  if (open) throw new Error(openBranchBrandOrderMessage(open));
}

/**
 * A Manual or Special order is for one brand. A line added by an edit must be that brand,
 * so a Team Leader editing a Sonique order cannot add a Devant SKU. Lines already on the
 * order are left alone. No check when the order has no single brand (older mixed orders).
 */
async function assertEditKeepsOrderBrand(
  tenantId: string,
  order: {
    orderType: BranchOrderType;
    brandId: string | null;
    details: { modelId: string; model: { brandId: string | null } }[];
  },
  nextLines: readonly { modelId: string }[],
): Promise<void> {
  if (!isManualOrSpecialOrder(order.orderType)) return;
  const orderBrandId = resolveOrderBrandId(
    order.brandId,
    order.details.map((detail) => detail.model.brandId),
  );
  if (!orderBrandId) return;

  const savedModelIds = new Set(order.details.map((detail) => detail.modelId));
  const addedModelIds = [
    ...new Set(nextLines.map((line) => line.modelId).filter((id) => !savedModelIds.has(id))),
  ];
  for (const modelId of addedModelIds) {
    const model = await masterDataRepository.findModel(tenantId, modelId);
    if (!model) throw new Error(`Model not found: ${modelId}`);
    if (model.brandId !== orderBrandId) throw new Error(MIXED_ORDER_BRAND_MESSAGE);
  }
}

/** SKUs on the lines being saved that are not on this branch's shelf plan. */
async function offPlanogramLines(
  tenantId: string,
  branchId: string,
  details: { modelId: string }[],
): Promise<{ hasOffPlanogramLine: boolean; skus: string[] }> {
  if (details.length === 0) return { hasOffPlanogramLine: false, skus: [] };
  const onPlanogram = await planogramRepository.findOnPlanogramPairs(
    tenantId,
    details.map((line) => ({ branchId, modelId: line.modelId })),
  );
  const skus: string[] = [];
  const seen = new Set<string>();
  let hasOffPlanogramLine = false;
  for (const line of details) {
    if (onPlanogram.has(`${branchId}:${line.modelId}`)) continue;
    hasOffPlanogramLine = true;
    const model = await masterDataRepository.findModel(tenantId, line.modelId);
    const sku = model?.skuCode?.trim();
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    skus.push(sku);
  }
  return { hasOffPlanogramLine, skus };
}

function pendingApprovalEmail(status: BranchOrderStatus, orderType: BranchOrderType) {
  if (orderType === "special" && status === "pending_sp") {
    return "Special order submitted — pending Supply Planning approval.";
  }
  if (status === "pending_ps") return "Manual order is still with the product specialist.";
  if (orderType === "manual" && status === "pending_sp") {
    return "Manual order submitted — pending Supply Planning approval.";
  }
  if (status === "pending_tl") return "Order pending Team Leader review.";
  if (status === "pending_sp") return "Order pending Supply Planning approval.";
  return `Order is pending approval (${status}).`;
}

async function priceOrderDetails<T extends { modelId: string; quantity: number }>(
  tenantId: string,
  details: T[],
): Promise<(T & { amount: number })[]> {
  const modelIds = [...new Set(details.map((line) => line.modelId))];
  const sources = await masterDataRepository.listModelsForOrderPricing(tenantId, modelIds);
  const byId = new Map(sources.map((model) => [model.id, model]));
  return details.map((line) => {
    const model = byId.get(line.modelId);
    const srp = model ? resolveActiveOrderPrice(model.priceLists, model.srp) : 0;
    return { ...line, amount: line.quantity * srp };
  });
}

/** Post this order's existing SAP job. Success is a completed document. */
/** The ITR or SO a Supply Planning approval posted to SAP. */
export interface ApprovedOrderSapDocument {
  type: OrderSapDocType;
  /** Several when the order was split at 30 units. */
  docNums: number[];
}

/** Reads `SO-101` or, for a split order, `SO-101, 102`. */
function parseOrderSapDocRef(sapDocRef: string): ApprovedOrderSapDocument | null {
  const match = /^(ITR|SO)-(\d+(?:, \d+)*)$/.exec(sapDocRef.trim());
  return match ? { type: match[1] as OrderSapDocType, docNums: match[2].split(", ").map(Number) } : null;
}

async function postSupplyPlanningOrder(
  tenantId: string,
  userId: string,
  order: {
    id: string;
    orderNumber: string;
    branchId: string;
    branch: { sapCode: string };
    sapDocType: string | null;
    processedAt: Date | null;
    details: { model: { skuCode: string }; approvedQty: number | null; quantity: number }[];
  },
): Promise<SapPostRead> {
  try {
    await sapService.emitApprovedOrder(tenantId, {
      id: order.id,
      orderNumber: order.orderNumber,
      branchId: order.branchId,
      branchSapCode: order.branch.sapCode,
      docType: order.sapDocType,
      processedAt: order.processedAt,
      lines: order.details.map((d) => ({
        skuCode: d.model.skuCode,
        approvedQty: d.approvedQty,
        quantity: d.quantity,
      })),
    });
    const results = await sapService.processPendingJobs(tenantId, userId, 1, {
      referenceType: SAP_REFERENCE_TYPES.BranchOrder,
      referenceId: order.id,
    });
    return readSapPostResult(results);
  } catch (e) {
    const message = e instanceof Error ? e.message.trim() : "";
    return { ok: false, sapMessage: message || null };
  }
}

export const orderService = {
  async list(
    tenantId: string,
    userId: string,
    hasFullAccess: boolean,
    pagination?: {
      page?: number;
      limit?: number;
      orderType?: BranchOrderType;
      statuses?: BranchOrderStatus[];
      /** One query across types. Replaces orderType + statuses. */
      typeScopes?: OrderTypeScope[];
      /** Only orders from branches in this Team Leader's AOR. */
      teamLeaderId?: string;
      /** Only orders with at least one line of this brand. */
      brandId?: string;
      /** Status KPI card filter. Unknown codes are ignored. */
      status?: string;
      /** Order number, branch, status, creator, team leader, or mode of payment. */
      q?: string;
    },
    sort?: { field?: OrderListSort; dir?: OrderListSortDir },
  ) {
    const viewerBranchIds = hasFullAccess ? null : await getUserBranchIds(tenantId, userId);
    const branchIds = pagination?.teamLeaderId
      ? await teamLeaderBranchScope(tenantId, pagination.teamLeaderId, viewerBranchIds)
      : viewerBranchIds;
    // The repository reads an empty list as unrestricted, so "no branches" stops here.
    if (branchIds !== null && branchIds.length === 0) {
      const { limit, page } = resolvePagination(pagination);
      return toPaginatedResult([], 0, page, limit);
    }
    const status = ORDER_STATUS_ORDER.find((code) => code === pagination?.status);
    const result = await orderRepository.listForTenant(
      tenantId,
      branchIds,
      { ...pagination, status },
      sort,
    );
    const [leadersByBranch, editsByOrder] = await Promise.all([
      orderRepository.listTeamLeadersByBranch(
        tenantId,
        result.items.map((order) => order.branchId),
      ),
      listOrderEdits(
        tenantId,
        result.items.map((order) => order.id),
      ),
    ]);
    const selectedLeaderId = pagination?.teamLeaderId;
    return {
      ...result,
      items: result.items.map((order) => {
        const leaders = leadersByBranch.get(order.branchId) ?? [];
        // With a TL picked, the row names only that TL, never the branch's other TLs.
        return {
          ...order,
          teamLeaders: selectedLeaderId
            ? leaders.filter((leader) => leader.id === selectedLeaderId)
            : leaders,
          edits: editsByOrder.get(order.id) ?? [],
        };
      }),
    };
  },

  /** Team Leaders who cover a branch with an order in this queue. */
  async listTeamLeaderOptions(tenantId: string, scope: TeamLeaderQueueScope) {
    const users = await orderRepository.listTeamLeaderOptions(tenantId, scope);
    return users.map((user) => ({ id: user.id, name: user.name.trim() || user.email }));
  },

  async getKpis(
    tenantId: string,
    userId: string,
    hasFullAccess: boolean,
    orderType?: BranchOrderType,
    statuses?: BranchOrderStatus[],
    typeScopes?: OrderTypeScope[],
  ): Promise<OrderKpis> {
    // History scopes carry no status list, so their cards cover every status.
    const statusKeys = typeScopes?.every((scope) => scope.statuses)
      ? manualSpecialQueueStatusKeys(typeScopes, ORDER_STATUS_ORDER)
      : (statuses ?? ORDER_STATUS_ORDER);
    const emptyStatuses = statusKeys.map((status) => ({
      code: status,
      name: BRANCH_ORDER_STATUS_LABELS[status],
      count: 0,
      amount: 0,
    }));
    const emptyKpis: OrderKpis = { totalOrders: 0, totalAmount: 0, statuses: emptyStatuses };

    const branchIds = hasFullAccess ? null : await getUserBranchIds(tenantId, userId);
    // null = unrestricted; [] = scoped with no branches → empty KPIs.
    if (!hasFullAccess && branchIds !== null && branchIds.length === 0) return emptyKpis;
    if (typeScopes && !hasQueryableTypeScopes(typeScopes)) return emptyKpis;

    const [statusGroups, totalOrders, amounts] = await Promise.all([
      typeScopes
        ? orderRepository.countByStatus(tenantId, branchIds, undefined, undefined, typeScopes)
        : orderRepository.countByStatus(tenantId, branchIds, orderType, statuses),
      typeScopes
        ? orderRepository.countAll(tenantId, branchIds, undefined, undefined, typeScopes)
        : orderRepository.countAll(tenantId, branchIds, orderType, statuses),
      typeScopes
        ? orderRepository.sumAmountByStatus(
            tenantId,
            branchIds,
            statusKeys,
            undefined,
            undefined,
            typeScopes,
          )
        : orderRepository.sumAmountByStatus(tenantId, branchIds, statusKeys, orderType, statuses),
    ]);

    const countByStatus = new Map(
      statusGroups.map((g) => [g.status, g._count.id]),
    );

    return {
      totalOrders,
      totalAmount: amounts.total,
      statuses: statusKeys.map((status) => ({
        code: status,
        name: BRANCH_ORDER_STATUS_LABELS[status],
        count: countByStatus.get(status) ?? 0,
        amount: amounts.byStatus.get(status) ?? 0,
      })),
    };
  },

  async listModelsForOrder(
    tenantId: string,
    branchId: string,
    orderType: BranchOrderType,
    /** The order's brand. Set, only that brand's models are offered. */
    brandId?: string | null,
  ) {
    const brand = brandId?.trim() || undefined;
    if (orderType === "special") {
      const models = await masterDataRepository.listModels(tenantId, brand);
      return models
        .filter((m) => m.status === "active")
        .map((m) => ({
          id: m.id,
          skuCode: m.skuCode,
          name: m.name,
          maxQty: null as number | null,
          onPlanogram: false,
        }));
    }

    const entries = await planogramRepository.listPlanogramModelsForOrder(
      tenantId,
      branchId,
      brand,
    );
    const stockCounts = await planogramRepository.countStockByBranchModels(
      tenantId,
      branchId,
      entries.map((e) => e.model.id),
    );
    return entries.map((e) => {
      const stockCount = stockCounts.get(e.model.id) ?? 0;
      const remainingCapacity = Math.max(0, e.maxQty - stockCount);
      return {
        id: e.model.id,
        skuCode: e.model.skuCode,
        name: e.model.name,
        maxQty: e.maxQty,
        stockCount,
        remainingCapacity,
        onPlanogram: true,
      };
    });
  },

  async create(
    tenantId: string,
    userId: string,
    data: {
      branchId: string;
      orderType: BranchOrderType;
      notes?: string;
      /** Storage paths from the create-order upload. Omitted means none. */
      attachments?: string[];
      brandId?: string | null;
      /** Mode of payment picked for this order; kept only when it differs from the dealer's. */
      modeOfPaymentId?: string | null;
      details: {
        modelId: string;
        quantity: number;
        remarks?: string | null;
        /** Optional purchase order number for the SAP line. Supply Planning can still change it. */
        poNumber?: string | null;
        /** Added through Additional item: the order is Special and Max Qty is not checked. */
        additionalItem?: boolean;
      }[];
      /**
       * An Additional item is on the sheet, even one at quantity 0 that is not saved as a
       * line: the order is Special. The action passes it only for someone who can create one.
       */
      additionalItemOnSheet?: boolean;
      /** When false, branch must be in the user's AOR (same scope as list). */
      hasFullAccess?: boolean;
      /**
       * False when this person cannot create a Manual order.
       * Omitted keeps the requested type when every line is on the shelf plan.
       */
      canCreateManual?: boolean;
      /** Supply Planning: company ordering locks do not apply. */
      bypassCompanyLocks?: boolean;
    },
  ) {
    if (!data.hasFullAccess) {
      // null = unrestricted (no AOR rows); an explicit list must include the branch.
      const branchIds = await getUserBranchIds(tenantId, userId);
      if (branchIds && !branchIds.includes(data.branchId)) {
        throw new Error(
          "You can only create orders for branches in your area of responsibility.",
        );
      }
    }

    await assertManualSpecialCreateBrand(tenantId, data);

    let orderType = data.orderType;
    let notes: string | null | undefined = data.notes;
    let offPlanogramSkus: string[] = [];
    if (data.orderType !== "auto_replenish") {
      const marked = await offPlanogramLines(tenantId, data.branchId, data.details);
      orderType = resolveSavedOrderType({
        orderType: data.orderType,
        hasSpecialLine:
          marked.hasOffPlanogramLine ||
          data.additionalItemOnSheet === true ||
          data.details.some((line) => line.additionalItem),
        canCreateManual: data.canCreateManual ?? data.orderType === "manual",
      });
      notes = refreshSpecialOrderNote(data.notes, marked.skus);
      offPlanogramSkus = marked.skus;
    }

    const [policy, scheduleCtx] = await Promise.all([
      orderingPolicyService.getPolicy(tenantId),
      branchRepository.findScheduleContext(tenantId, data.branchId),
    ]);
    assertOrderingAllowed({
      action: "create",
      bypassCompanyLocks: data.bypassCompanyLocks,
      orderType,
      policy,
      branchName: scheduleCtx?.name,
      schedule: scheduleCtx?.deliveryScheduleConfig
        ? { orderDays: scheduleCtx.deliveryScheduleConfig.orderDays }
        : null,
    });

    await validateOrderLines(tenantId, data.branchId, orderType, data.details);
    if (checksWarehouseStock(orderType)) {
      await assertRequestInStock(tenantId, {
        branchId: data.branchId,
        lines: data.details,
      });
    }
    await branchQuotaService.assertWithinQuota(tenantId, data.branchId, data.details);

    const details = await priceOrderDetails(
      tenantId,
      data.details.map((line) => ({
        modelId: line.modelId,
        quantity: line.quantity,
        remarks: line.remarks ?? null,
        poNumber: normalizeLinePoNumber(line.poNumber),
        additionalItem: line.additionalItem === true,
      })),
    );

    let modeOfPaymentOverride: string | null = null;
    const choice = await orderRepository.findModeOfPaymentChoice(
      tenantId,
      data.branchId,
      data.modeOfPaymentId || null,
    );
    if (!choice.branch) throw new Error("Branch not found");
    if (data.modeOfPaymentId) {
      if (!choice.modeOfPayment) throw new Error("That mode of payment is not available.");
      if (!choice.modeOfPayment.kind) {
        throw new Error(
          `Mode of payment ${choice.modeOfPayment.name} has no type. Set it to Consignment or Outright in Settings → Master data → Modes of payment.`,
        );
      }
      // Same as the dealer's: store nothing, so the order keeps following the dealer.
      if (choice.modeOfPayment.id !== choice.dealerModeOfPaymentId) {
        modeOfPaymentOverride = choice.modeOfPayment.id;
      }
    }
    // Outright bills the branch's BP Code: catch a missing one now, not at final approval.
    const kind = choice.modeOfPayment?.kind ?? choice.dealerModeOfPaymentKind;
    if (kind === "OUTRIGHT" && !choice.branch.bpCode) {
      throw new Error(noBranchBpCode(choice.branch));
    }

    const attachments = normalizeCreateOrderAttachments(tenantId, data.attachments);

    const order = await orderRepository.create(tenantId, {
      branchId: data.branchId,
      orderType,
      brandId: data.brandId,
      modeOfPaymentId: modeOfPaymentOverride,
      notes,
      attachments,
      details,
      createdById: userId,
    });
    await captureOrderCreationSnapshot(tenantId, order.id);

    await auditService.log({
      tenantId,
      userId,
      action: "order.created",
      entityType: "BranchOrder",
      entityId: order.id,
      metadata: {
        ...orderAuditMetadata(order),
        offPlanogram: offPlanogramSkus,
        attachmentCount: attachments.length,
      },
    });

    await sendWorkflowEmail({
      subject: `Branch order ${order.id.slice(-8)} submitted`,
      body: pendingApprovalEmail(getInitialOrderStatus(orderType), orderType),
    });

    return order;
  },

  async updateLines(
    tenantId: string,
    userId: string,
    orderId: string,
    opts: {
      hasFullAccess: boolean;
      /**
       * `remarks` or `poNumber` undefined leaves that line's value as it is. `additionalItem` marks a model
       * added (or put back) through Additional item on this edit: the order is Special and
       * Max Qty is not checked for it.
       */
      details: {
        modelId: string;
        quantity: number;
        remarks?: string | null;
        poNumber?: string | null;
        additionalItem?: boolean;
      }[];
      /** An extra item is on the Edit Order sheet, even at quantity 0: the order is Special. */
      additionalItemOnSheet?: boolean;
      /**
       * This editor may take a planogram line past Max Qty − STK, which makes the order
       * Special. Otherwise Manual keeps its Max Qty check.
       */
      allowOverMaxQty?: boolean;
      /**
       * False when this person cannot create a Manual order.
       * They stay on Special when every saved line is on the shelf plan.
       */
      canCreateManual?: boolean;
      /** Supply Planning: company ordering locks do not apply. */
      bypassCompanyLocks?: boolean;
    },
  ) {
    const order = await orderRepository.findById(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    if (!isOrderEditable(order.status)) {
      throw new Error("This order can no longer be edited.");
    }

    if (!opts.hasFullAccess) {
      // null = unrestricted (no AOR scope); an explicit list must include the branch.
      const branchIds = await getUserBranchIds(tenantId, userId);
      if (branchIds && !branchIds.includes(order.branchId)) {
        throw new Error("You can only edit orders for your own branch.");
      }
    }

    await assertEditKeepsOrderBrand(tenantId, order, opts.details);

    const reclassify =
      isManualOrSpecialOrder(order.orderType) && !isClosedOrderStatus(order.status);
    let orderType = order.orderType;
    let notes: string | null | undefined;
    if (reclassify) {
      const marked = await offPlanogramLines(tenantId, order.branchId, opts.details);
      // Additional item is set on create only; a line keeps it while its model stays on the order.
      const additionalModelIds = new Set(
        order.details.filter((detail) => detail.additionalItem).map((detail) => detail.modelId),
      );
      const hasMarkedLine =
        marked.hasOffPlanogramLine ||
        opts.additionalItemOnSheet === true ||
        opts.details.some(
          (line) => line.additionalItem === true || additionalModelIds.has(line.modelId),
        );
      orderType = resolveSavedOrderType({
        orderType: order.orderType,
        status: order.status,
        hasSpecialLine:
          hasMarkedLine ||
          (opts.allowOverMaxQty === true &&
            (await anyLineOverMaxQty(tenantId, order.branchId, opts.details))),
        canCreateManual: opts.canCreateManual ?? false,
      });
      notes = refreshSpecialOrderNote(order.notes, marked.skus);
    }

    // Editing is only allowed within the branch's ordering window (same day-lock
    // as creating). On a locked day this throws with the lock reason.
    const [policy, scheduleCtx] = await Promise.all([
      orderingPolicyService.getPolicy(tenantId),
      branchRepository.findScheduleContext(tenantId, order.branchId),
    ]);
    assertOrderingAllowed({
      action: "create",
      bypassCompanyLocks: opts.bypassCompanyLocks,
      orderType,
      policy,
      branchName: scheduleCtx?.name,
      schedule: scheduleCtx?.deliveryScheduleConfig
        ? { orderDays: scheduleCtx.deliveryScheduleConfig.orderDays }
        : null,
    });

    await validateOrderLines(tenantId, order.branchId, orderType, opts.details);
    if (checksWarehouseStock(orderType)) {
      // A pending order keeps lines it already asked for, even if stock has since run out.
      // Saving a draft submits it, so every draft line is a new request.
      const askedQty = new Map(
        order.status === "draft"
          ? []
          : order.details.map((detail) => [detail.modelId, detail.quantity]),
      );
      await assertRequestInStock(tenantId, {
        branchId: order.branchId,
        orderId,
        lines: opts.details,
        askedQty,
      });
    }

    const details = await priceOrderDetails(
      tenantId,
      opts.details.map((line) =>
        line.poNumber === undefined
          ? line
          : { ...line, poNumber: normalizeLinePoNumber(line.poNumber) },
      ),
    );
    const updated = await orderRepository.updateLines(
      tenantId,
      orderId,
      {
        orderType,
        fromStatus: order.status,
        ...(reclassify ? { notes } : {}),
        // Keep the first type it had, so the Manual list and its creator still find it.
        ...(orderType !== order.orderType && !order.convertedFromType
          ? { convertedFromType: order.orderType }
          : {}),
        details,
      },
      {
        syncAllocations: (tx) =>
          suggestionApplyService.allocationEditsForLineChange(tx, {
            tenantId,
            orderId,
            branchId: order.branchId,
            orderType,
            nextLines: opts.details,
          }),
      },
    );
    await captureOrderCreationSnapshot(tenantId, orderId);

    await auditService.log({
      tenantId,
      userId,
      action: "order.updated",
      entityType: "BranchOrder",
      entityId: orderId,
      metadata: {
        ...orderAuditMetadata(updated),
        // Read back by the approval history to show what an edit changed.
        fromType: order.orderType,
        from: order.status,
        to: updated.status,
      },
    });

    return updated;
  },

  async submitDraft(
    tenantId: string,
    userId: string,
    orderId: string,
    opts: { hasFullAccess: boolean; bypassCompanyLocks?: boolean },
  ) {
    const order = await orderRepository.findById(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    if (order.status !== "draft") {
      throw new Error("Only draft orders can be submitted for review.");
    }
    if (order.details.length === 0) {
      throw new Error("Add at least one line before submitting for review.");
    }

    if (!opts.hasFullAccess) {
      const branchIds = await getUserBranchIds(tenantId, userId);
      if (branchIds && !branchIds.includes(order.branchId)) {
        throw new Error("You can only submit orders for your own branch.");
      }
    }

    const [policy, scheduleCtx] = await Promise.all([
      orderingPolicyService.getPolicy(tenantId),
      branchRepository.findScheduleContext(tenantId, order.branchId),
    ]);
    assertOrderingAllowed({
      action: "create",
      bypassCompanyLocks: opts.bypassCompanyLocks,
      orderType: order.orderType,
      policy,
      branchName: scheduleCtx?.name,
      schedule: scheduleCtx?.deliveryScheduleConfig
        ? { orderDays: scheduleCtx.deliveryScheduleConfig.orderDays }
        : null,
    });

    await validateOrderLines(
      tenantId,
      order.branchId,
      order.orderType,
      order.details.map((detail) => ({ modelId: detail.modelId, quantity: detail.quantity })),
    );
    if (checksWarehouseStock(order.orderType)) {
      await assertRequestInStock(tenantId, {
        branchId: order.branchId,
        orderId,
        lines: order.details,
      });
    }

    const nextStatus = getInitialOrderStatus(order.orderType);
    const updated = await orderRepository.submitDraft(tenantId, orderId, order.orderType, {
      beforeStatusChange: (tx) =>
        suggestionApplyService.assertSubmittable(tx, {
          tenantId,
          branchId: order.branchId,
          orderType: order.orderType,
          details: order.details.map((detail) => ({
            id: detail.id,
            modelId: detail.modelId,
            quantity: detail.quantity,
            skuCode: detail.model.skuCode,
          })),
        }),
    });
    await captureOrderCreationSnapshot(tenantId, orderId);

    await auditService.log({
      tenantId,
      userId,
      action: "order.submitted",
      entityType: "BranchOrder",
      entityId: orderId,
      metadata: {
        ...orderAuditMetadata(updated),
        from: order.status,
        to: nextStatus,
      },
    });

    await sendWorkflowEmail({
      subject: `Branch order ${order.orderNumber} submitted for review`,
      body: pendingApprovalEmail(nextStatus, order.orderType),
    });

    const firstStepPermission = getOrderApprovalChain(order.orderType)[0]?.permission ?? null;
    await notifyOrderStep({
      tenantId,
      actorUserId: userId,
      order: {
        id: updated.id,
        orderNumber: updated.orderNumber,
        orderType: updated.orderType,
        createdById: updated.createdById,
        branch: { name: updated.branch.name },
      },
      audience: "STEP",
      stepPermission: firstStepPermission,
      body: "Submitted for review.",
    });

    return updated;
  },

  async deleteDraft(
    tenantId: string,
    userId: string,
    orderId: string,
    opts: { hasFullAccess: boolean },
  ) {
    const order = await orderRepository.findById(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    if (!canDeleteDraftOrder({ status: order.status })) {
      throw new Error("Only unsubmitted draft orders can be deleted.");
    }

    if (!opts.hasFullAccess) {
      const branchIds = await getUserBranchIds(tenantId, userId);
      if (branchIds && !branchIds.includes(order.branchId)) {
        throw new Error("You can only delete draft orders for your own branch.");
      }
    }

    if (order.processedAt || order.sapDocRef) {
      throw new Error("This draft is linked or processed and cannot be deleted.");
    }

    const auditMetadata = orderAuditMetadata(order);
    const result = await orderRepository.deleteDraft(tenantId, orderId);
    if (result.count === 0) {
      throw new Error(
        "This draft was already submitted for review, removed, or cannot be deleted.",
      );
    }

    await auditService.log({
      tenantId,
      userId,
      action: "order.draft_deleted",
      entityType: "BranchOrder",
      entityId: orderId,
      metadata: {
        ...auditMetadata,
        status: order.status,
      },
    });
  },

  async adminBulkCancelOrDiscard(
    tenantId: string,
    userId: string,
    orderIds: string[],
    opts: { permissions: string[] | undefined },
  ) {

    const uniqueIds = [...new Set(orderIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      throw new Error("Select at least one order.");
    }

    const orders = await orderRepository.findManyByIds(tenantId, uniqueIds);
    const byId = new Map(orders.map((order) => [order.id, order]));

    let discarded = 0;
    let cancelled = 0;
    const skipped: { id: string; orderNumber: string; reason: string }[] = [];

    const adminCancelComment = "Cancelled from the Orders list";

    for (const id of uniqueIds) {
      const order = byId.get(id);
      if (!order) {
        skipped.push({ id, orderNumber: id, reason: "Order not found" });
        continue;
      }
      if (!canForceCancelOrderType(opts.permissions, order.orderType)) {
        skipped.push({
          id: order.id,
          orderNumber: order.orderNumber,
          reason: "You cannot cancel this order type",
        });
        continue;
      }

      const linked = Boolean(
        order.processedAt || order.sapDocRef || order.deliveries.length > 0,
      );
      if (linked) {
        skipped.push({
          id: order.id,
          orderNumber: order.orderNumber,
          reason: "Linked to a delivery or SAP",
        });
        continue;
      }

      if (canDeleteDraftOrder({ status: order.status })) {
        try {
          await this.deleteDraft(tenantId, userId, order.id, { hasFullAccess: true });
          discarded += 1;
        } catch (error) {
          skipped.push({
            id: order.id,
            orderNumber: order.orderNumber,
            reason: error instanceof Error ? error.message : "Could not discard draft",
          });
        }
        continue;
      }

      if (!canAdminForceCancelOrder({ status: order.status })) {
        skipped.push({
          id: order.id,
          orderNumber: order.orderNumber,
          reason: "Already approved, rejected, or cancelled",
        });
        continue;
      }

      const fromStatus = order.status;
      const update = await orderRepository.forceCancelFromPending(
        tenantId,
        order.id,
        fromStatus,
      );
      if (update.count === 0) {
        skipped.push({
          id: order.id,
          orderNumber: order.orderNumber,
          reason: "Already processed or status changed",
        });
        continue;
      }

      const level = getApprovalLevelForStatus(fromStatus, order.orderType);
      const roleSlug = getRoleSlugForApproval(fromStatus, order.orderType);
      await orderRepository.addRejection(order.id, {
        level,
        roleSlug,
        approvedById: userId,
        comment: adminCancelComment,
      });

      await auditService.log({
        tenantId,
        userId,
        action: "order.admin_cancelled",
        entityType: "BranchOrder",
        entityId: order.id,
        metadata: {
          ...orderAuditMetadata(order),
          from: fromStatus,
          to: "cancelled",
          comment: adminCancelComment,
        },
      });

      await notifyOrderStep({
        tenantId,
        actorUserId: userId,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          orderType: order.orderType,
          createdById: order.createdById,
          branch: { name: order.branch.name },
        },
        audience: "USER",
        body: "Cancelled.",
      });

      cancelled += 1;
    }

    if (discarded === 0 && cancelled === 0) {
      throw new Error(
        skipped.length > 0
          ? "No orders were cancelled or discarded. Check the skipped reasons."
          : "No orders were cancelled or discarded.",
      );
    }

    return { discarded, cancelled, skipped };
  },

  /** A warehouse Supply Planning picked, checked against this tenant's active warehouses. */
  async resolvePickedSourceWarehouse(
    tenantId: string,
    warehouseId: string | null | undefined,
  ): Promise<{ id: string; code: string } | null> {
    const id = warehouseId?.trim();
    if (!id) return null;
    const warehouses = await orderRepository.listSourceWarehouses(tenantId);
    const picked = warehouses.find((warehouse) => warehouse.id === id);
    if (!picked) throw new Error("That source warehouse is no longer available. Pick another one.");
    return { id: picked.id, code: picked.code };
  },

  /**
   * Source warehouse choices for Supply Planning, and the one used when nobody picks:
   * the order's saved pick, else the branch's primary warehouse, else the main warehouse.
   */
  async getSourceWarehouseChoices(tenantId: string, orderId: string) {
    const order = await orderRepository.findById(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    const [warehouses, context] = await Promise.all([
      orderRepository.listSourceWarehouses(tenantId),
      orderRepository.findSapRoutingContext(tenantId, order.branchId, order.id),
    ]);
    const fallback = context.branch
      ? orderSourceWarehouse({
          branch: context.branch,
          mainWarehouse: context.mainWarehouse,
          orderSourceWarehouse: context.orderSourceWarehouse,
        })
      : context.mainWarehouse;
    // The branch's own warehouse from master data, marked Default in the list.
    const branchDefault = context.branch
      ? orderSourceWarehouse({ branch: context.branch, mainWarehouse: context.mainWarehouse })
      : context.mainWarehouse;
    return {
      options: warehouses.map((warehouse) => ({
        id: warehouse.id,
        code: warehouse.code,
        name: warehouse.name,
      })),
      defaultId: fallback?.id ?? null,
      branchDefaultId: branchDefault?.id ?? null,
    };
  },

  async approve(
    tenantId: string,
    userId: string,
    orderId: string,
    permissions: string[] | undefined,
    input?: {
      comment?: string;
      lineAdjustments?: OrderApprovalLineAdjustment[];
      deliveryDueDate?: Date;
      expectedUpdatedAt?: Date | string;
      reviewSnapshot?: Prisma.InputJsonValue | null;
      /** Supply Planning's source warehouse. Omitted keeps the branch's default. */
      sourceWarehouseId?: string | null;
      /** SAP Customer Ref. No. Final Supply Planning step only. Omitted keeps the saved one. */
      customerRefNo?: string | null;
    },
  ) {
    const order = await orderRepository.findById(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    if (!canApproveOrder(order.status, order.orderType, permissions)) {
      throw new Error("Not authorized for this approval step");
    }

    const policy = await orderingPolicyService.getPolicy(tenantId);
    assertOrderingAllowed({
      action: "approve",
      orderType: order.orderType,
      policy,
      branchName: order.branch.name,
      schedule: null,
    });

    const roleSlug = getRoleSlugForApproval(order.status, order.orderType);
    const level = getApprovalLevelForStatus(order.status, order.orderType);
    const comment = input?.comment;

    const nextStatus = nextStatusAfterApprove(order.status, order.orderType);
    const isFinal = nextStatus === "approved";
    const mayWriteSpFields = canPersistSpRemarks(order.status, order.orderType, permissions);
    const approvalLines = indexApprovalLines(order.details, input?.lineAdjustments ?? [], {
      validateApprovedQty: isFinal,
      mayWriteSpRemarks: mayWriteSpFields,
    });
    if (input?.customerRefNo !== undefined && !mayWriteSpFields) {
      throw new Error(
        "Only Supply Planning can save a customer ref. no. while the order is pending Supply Planning.",
      );
    }
    const customerRefNo =
      input?.customerRefNo === undefined
        ? undefined
        : normalizeSapField(input.customerRefNo, "Customer ref. no.", SAP_CUSTOMER_REF_NO_MAX);
    const expectedUpdatedAt = parseExpectedUpdatedAt(input?.expectedUpdatedAt);
    if (expectedUpdatedAt && order.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new Error(ORDER_CHANGED_MESSAGE);
    }

    const deliveryResolution =
      isFinal && input?.deliveryDueDate
        ? resolveDeliveryDueDate(
            input.deliveryDueDate.toISOString().slice(0, 10),
            order.branch.deliverySchedule,
          )
        : { dueDate: null as Date | null, rescheduled: false, rescheduledFrom: undefined as string | undefined };

    let sapDocument: ApprovedOrderSapDocument | null = null;
    if (isFinal) {
      // Decide ITR or SO and block before anything is written, so the order stays at its step.
      const routingContext = await orderRepository.findSapRoutingContext(
        tenantId,
        order.branchId,
        order.id,
      );
      if (!routingContext.branch) throw new Error("Branch not found");
      const pickedWarehouse = await this.resolvePickedSourceWarehouse(
        tenantId,
        input?.sourceWarehouseId,
      );
      const routing = resolveOrderSapRouting({
        branch: routingContext.branch,
        mainWarehouse: routingContext.mainWarehouse,
        dealer: routingContext.branch.dealer,
        orderModeOfPayment: routingContext.orderModeOfPayment,
        orderSourceWarehouse: pickedWarehouse ?? routingContext.orderSourceWarehouse,
      });
      if (!routing.ok) throw new Error(routing.error);

      const lines = order.details.map((line) => {
        const adjustment = approvalLines.byDetailId.get(line.id);
        return {
          detailId: line.id,
          approvedQty: adjustment?.approvedQty ?? line.quantity,
          ...(adjustment && adjustment.spRemarks !== undefined
            ? { spRemarks: adjustment.spRemarks }
            : {}),
          ...(adjustment && adjustment.poNumber !== undefined
            ? { poNumber: adjustment.poNumber }
            : {}),
          ...(adjustment && adjustment.specialInstructions !== undefined
            ? { specialInstructions: adjustment.specialInstructions }
            : {}),
        };
      });

      const addedModels =
        approvalLines.added.length > 0
          ? await orderRepository.findOrderableModels(
              tenantId,
              approvalLines.added.map((line) => line.modelId),
            )
          : [];
      if (addedModels.length !== approvalLines.added.length) {
        throw new Error("One or more approved models no longer exist. Refresh the order and try again.");
      }
      // An order is for one brand: Supply Planning may not add a model from another brand.
      const orderBrandId = resolveOrderBrandId(
        order.brandId,
        order.details.map((d) => d.model.brandId),
      );
      if (orderBrandId && addedModels.some((model) => model.brandId !== orderBrandId)) {
        throw new Error(MIXED_ORDER_BRAND_MESSAGE);
      }
      // Lines Supply Planning approved with no request, or dropped to 0, do not set the brand.
      const brandIds = [
        ...order.details
          .filter((d) => (approvalLines.byDetailId.get(d.id)?.approvedQty ?? d.quantity) > 0)
          .map((d) => d.model.brandId),
        ...addedModels.map((model) => model.brandId),
      ].filter((id): id is string => Boolean(id));
      const brandId =
        brandIds.length > 0
          ? [...new Set(brandIds)].length === 1
            ? brandIds[0]
            : null
          : null;

      if (
        checksWarehouseStock(order.orderType) &&
        isSupplyPlanningApprovalStep(order.status, order.orderType)
      ) {
        // Re-read SAP: stock may have moved since the review opened.
        const addedQty = new Map(
          approvalLines.added.map((line) => [line.modelId, line.approvedQty]),
        );
        await assertApprovalInStock(tenantId, {
          warehouseCode: routing.sourceWhsCode,
          orderNumber: order.orderNumber,
          lines: [
            ...order.details.map((d) => ({
              skuCode: d.model.skuCode,
              quantity: approvalLines.byDetailId.get(d.id)?.approvedQty ?? d.quantity,
            })),
            ...addedModels.map((model) => ({
              skuCode: model.skuCode,
              quantity: addedQty.get(model.id) ?? 0,
            })),
          ],
          hint: "Lower the approved quantity or pick another source warehouse.",
        });
      }

      await orderRepository.finalizeApproved(tenantId, orderId, {
        fromStatus: order.status,
        expectedUpdatedAt,
        level,
        approvedById: userId,
        comment,
        spaRemarks: comment,
        deliveryDueDate: deliveryResolution.dueDate ?? undefined,
        brandId,
        sapDocType: routing.docType,
        sapCardCode: routing.cardCode,
        ...(pickedWarehouse ? { sourceWarehouseId: pickedWarehouse.id } : {}),
        ...(customerRefNo !== undefined ? { customerRefNo } : {}),
        reviewSnapshot: input?.reviewSnapshot,
        lines,
        addedLines: approvalLines.added,
      });

      const refreshed = await orderRepository.findById(tenantId, orderId);
      if (isSupplyPlanningApprovalStep(order.status, order.orderType)) {
        const post = refreshed
          ? await postSupplyPlanningOrder(tenantId, userId, refreshed)
          : { ok: false as const, sapMessage: null };
        if (!post.ok) {
          let updatedAt: Date | null = null;
          try {
            const reverted = await orderRepository.revertSupplyPlanningApproval(
              tenantId,
              orderId,
              level,
            );
            updatedAt = reverted.updatedAt;
          } catch (rollbackError) {
            await auditService.log({
              tenantId,
              userId,
              action: "order.sap_emit_failed",
              entityType: "BranchOrder",
              entityId: orderId,
              metadata: {
                error: post.sapMessage ?? "SAP did not complete",
                rollback:
                  rollbackError instanceof Error ? rollbackError.message : "unknown",
              },
            });
            throw new Error(
              "SAP did not accept this order, and it could not be returned to Pending Supply Planning. Refresh and check the order before approving again.",
            );
          }
          await auditService.log({
            tenantId,
            userId,
            action: "order.sap_emit_failed",
            entityType: "BranchOrder",
            entityId: orderId,
            metadata: { error: post.sapMessage ?? "SAP did not complete" },
          });
          throw new SapOrderPostRejectedError(post.sapMessage, updatedAt);
        }
        sapDocument = parseOrderSapDocRef(post.sapDocRef);
      } else if (refreshed) {
        // Older logistics final steps still post SAP without blocking the step.
        try {
          await sapService.emitApprovedOrder(tenantId, {
            id: refreshed.id,
            orderNumber: refreshed.orderNumber,
            branchId: refreshed.branchId,
            branchSapCode: refreshed.branch.sapCode,
            docType: refreshed.sapDocType,
            processedAt: refreshed.processedAt,
            lines: refreshed.details.map((d) => ({
              skuCode: d.model.skuCode,
              approvedQty: d.approvedQty,
              quantity: d.quantity,
            })),
          });
          await sapService.processPendingJobs(tenantId, userId, 1, {
            referenceType: SAP_REFERENCE_TYPES.BranchOrder,
            referenceId: orderId,
          });
        } catch (e) {
          await auditService.log({
            tenantId,
            userId,
            action: "order.sap_emit_failed",
            entityType: "BranchOrder",
            entityId: orderId,
            metadata: { error: e instanceof Error ? e.message : "unknown" },
          });
        }
      }
    } else {
      await orderRepository.addApproval(orderId, {
        level,
        roleSlug,
        approvedById: userId,
        comment,
      });
      await orderRepository.updateStatus(tenantId, orderId, nextStatus);
    }
    // Supply Planning's final approval overwrites the saved figures with the approval record.
    // Models approved without a request are on the order by now, so that copy includes them.
    // Any other final step only fills lines the snapshot does not cover yet.
    if (isFinal && isSupplyPlanningApprovalStep(order.status, order.orderType)) {
      await captureOrderCreationSnapshot(tenantId, orderId, { replace: true });
    } else if (isFinal) {
      await captureOrderCreationSnapshot(tenantId, orderId);
    }

    await auditService.log({
      tenantId,
      userId,
      action: isFinal ? "order.approved" : "order.approval_step",
      entityType: "BranchOrder",
      entityId: orderId,
      metadata: {
        ...orderAuditMetadata(order),
        from: order.status,
        to: nextStatus,
        roleSlug,
        ...(isFinal && input?.deliveryDueDate
          ? {
              deliveryDueDateRequested: input.deliveryDueDate.toISOString().slice(0, 10),
              deliveryDueDateRescheduled: deliveryResolution.rescheduled,
              ...(deliveryResolution.rescheduledFrom
                ? { deliveryDueDateRescheduledFrom: deliveryResolution.rescheduledFrom }
                : {}),
              ...(deliveryResolution.dueDate
                ? { deliveryDueDateFinal: deliveryResolution.dueDate.toISOString().slice(0, 10) }
                : {}),
            }
          : {}),
      },
    });

    await sendWorkflowEmail({
      subject: `Branch order — ${isFinal ? "approved" : "next approval"}`,
      body: isFinal
        ? "Order approved. A branch delivery has been queued for logistics fulfillment."
        : `Order status is now ${nextStatus}.`,
    });

    const bellOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      createdById: order.createdById,
      branch: { name: order.branch.name },
    };
    if (isFinal) {
      await notifyOrderStep({
        tenantId,
        actorUserId: userId,
        order: bellOrder,
        audience: "USER",
        body: "Approved.",
      });
    } else if (order.orderType === "auto_replenish" && order.status === "pending_tl") {
      await notifyOrderStep({
        tenantId,
        actorUserId: userId,
        order: bellOrder,
        audience: "STEP",
        stepPermission: getOrderApprovalChain(order.orderType).find((s) => s.roleSlug === "sp")
          ?.permission,
        body: "Approved by the team leader. Waiting for supply planning.",
      });
    }
    return { sapDocument };
  },

  async reject(
    tenantId: string,
    userId: string,
    orderId: string,
    permissions: string[] | undefined,
    comment?: string,
  ) {
    const order = await orderRepository.findById(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    if (!canApproveOrder(order.status, order.orderType, permissions)) {
      throw new Error("Not authorized to reject at this approval step");
    }

    const level = getApprovalLevelForStatus(order.status, order.orderType);
    const roleSlug = getRoleSlugForApproval(order.status, order.orderType);
    const nextStatus = declineOrderStatus(order.status, order.orderType);

    await orderRepository.updateStatus(tenantId, orderId, nextStatus);
    await orderRepository.addRejection(orderId, {
      level,
      roleSlug,
      approvedById: userId,
      comment,
    });

    await auditService.log({
      tenantId,
      userId,
      action: nextStatus === "cancelled" ? "order.cancelled" : "order.rejected",
      entityType: "BranchOrder",
      entityId: orderId,
      metadata: {
        ...orderAuditMetadata(order),
        from: order.status,
        to: nextStatus,
        ...(comment ? { comment } : {}),
      },
    });

    await notifyOrderStep({
      tenantId,
      actorUserId: userId,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        orderType: order.orderType,
        createdById: order.createdById,
        branch: { name: order.branch.name },
      },
      audience: "USER",
      body: nextStatus === "cancelled" ? "Cancelled." : "Rejected.",
    });
  },

  /**
   * Supply Planning cancels an order it already approved. SAP's ITR/SO is closed first
   * (refused once anything was copied from it); then the order becomes Cancelled and its
   * delivery, which must still be empty, Rejected. A retry after a failed save is safe:
   * SAP reports the document as already closed and only the ISMS side is written.
   */
  async cancelApproved(
    tenantId: string,
    userId: string,
    orderId: string,
    permissions: string[] | undefined,
  ) {
    const order = await orderRepository.findApprovedCancelContext(tenantId, orderId);
    if (!order) throw new Error("Order not found");
    if (!canCancelApprovedOrder(order, permissions)) {
      throw new Error("Only Supply Planning can cancel an approved order that ISMS posted to SAP.");
    }
    if (order.sapDocType == null || order.sapDocEntry == null) {
      throw new Error("This order has no SAP document to close.");
    }
    const delivery = order.deliveries[0] ?? null;
    if (delivery && (delivery._count.lines > 0 || delivery._count.sapDocuments > 0)) {
      throw new Error(
        `Delivery ${delivery.deliveryNo} already received SAP documents or units, so the order cannot be cancelled.`,
      );
    }
    if (delivery && delivery.statusCode.code !== DELIVERY_WORKFLOW_CODE.approved) {
      throw new Error(`Delivery ${delivery.deliveryNo} has already started, so the order cannot be cancelled.`);
    }

    const sap = await closeOrderSapDocument(tenantId, {
      type: order.sapDocType,
      docEntries: orderSapDocEntries(order),
      orderNumber: order.orderNumber,
    });
    const sapDocNumbers = sap.docNums.join(", ");
    const sapLabel = `${order.sapDocType} ${sapDocNumbers}`;
    try {
      await orderRepository.cancelApproved(tenantId, orderId, {
        deliveryId: delivery?.id ?? null,
        userId,
        audit: {
          orderNumber: order.orderNumber,
          orderType: order.orderType,
          orderTypeLabel: BRANCH_ORDER_TYPE_LABELS[order.orderType],
          branchName: order.branch.name,
          from: "approved",
          to: "cancelled",
          sapDocType: order.sapDocType,
          sapDocNum: sapDocNumbers,
          sapClosedNow: sap.closedNow,
          deliveryNo: delivery?.deliveryNo ?? null,
        },
      });
    } catch (error) {
      // SAP is closed but ISMS is not: say so, so the user retries instead of re-approving.
      const reason = error instanceof Error ? error.message : "unknown error";
      throw new Error(`${sapLabel} is closed in SAP, but the order could not be cancelled in ISMS (${reason}). Try again.`);
    }

    await notifyOrderStep({
      tenantId,
      actorUserId: userId,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        orderType: order.orderType,
        createdById: order.createdById,
        branch: { name: order.branch.name },
      },
      audience: "USER",
      body: `Cancelled by Supply Planning after approval. ${sapLabel} is closed in SAP.`,
    });
    return { sapDocument: { type: order.sapDocType, docNums: sap.docNums } satisfies ApprovedOrderSapDocument };
  },

  countPendingApprovals(tenantId: string) {
    return orderRepository.countPendingByStatus(tenantId, [
      "pending_ps",
      "pending_tl",
      "pending_sp",
      "pending_logistics",
    ]);
  },

  /** Sidebar: orders at approval steps this user can act on (AOR-scoped when not full access). */
  async countActionableQueue(
    tenantId: string,
    userId: string,
    hasFullAccess: boolean,
    orderType: BranchOrderType,
    statuses: BranchOrderStatus[],
  ): Promise<number> {
    if (statuses.length === 0) return 0;
    const branchIds = hasFullAccess ? null : await getUserBranchIds(tenantId, userId);
    if (!hasFullAccess && branchIds !== null && branchIds.length === 0) {
      return 0;
    }
    return orderRepository.countAll(tenantId, branchIds, orderType, statuses);
  },
};
