import { DELIVERY_WORKFLOW_CODE } from "@/features/logistics/constants/workflow-codes";
import { lockDeliveryRow, txWorkflowCodeId } from "@/features/logistics/services/delivery-settle";
import { prisma } from "@/lib/database/client";
import { resolvePagination, toPaginatedResult } from "@/lib/shared/pagination";
import {
  getInitialOrderStatus,
  getOrderApprovalChain,
} from "@/features/orders/constants/order-workflow";
import { orderStepPermission } from "@/features/orders/constants/order-step-permissions";
import {
  hasQueryableTypeScopes,
  orderScopeWhere,
  type OrderTypeScope,
} from "@/features/orders/lib/order-scope-where";
import {
  isSalesOrderNumberConflict,
  MAX_SALES_ORDER_NUMBER_ATTEMPTS,
  nextSalesOrderNumber,
  orderModeOfPaymentKind,
  orderNumberPrefix,
  SALES_ORDER_NUMBER_EXHAUSTED_MESSAGE,
} from "@/features/orders/utils/next-sales-order-number";
import {
  openBranchBrandOrderWhere,
  type OpenBranchBrandOrder,
} from "@/features/orders/lib/open-branch-brand-order";
import { planogramRepository } from "@/features/planogram/repositories/planogram.repository";
import { BRANCH_ORDER_STATUS_LABELS } from "@/features/orders/constants/order-status";
import {
  MODE_OF_PAYMENT_KIND_LABELS,
  MODE_OF_PAYMENT_KINDS,
} from "@/features/lookups/constants/mode-of-payment-kind";
import type {
  BranchOrderStatus,
  BranchOrderType,
  ModeOfPaymentKind,
  Prisma,
  SapOrderDocType,
} from "@prisma/client";

/** Shown when approval is attempted against a row that changed after it was opened. */
export const ORDER_CHANGED_MESSAGE = "This order changed. Refresh and review again.";

const orderListInclude = {
  branch: {
    select: {
      id: true,
      name: true,
      sapCode: true,
      deliverySchedule: true,
      dealer: { select: { name: true, modeOfPayment: { select: { name: true, kind: true } } } },
    },
  },
  modeOfPayment: { select: { name: true, kind: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  details: {
    include: {
      model: {
        select: {
          id: true,
          skuCode: true,
          name: true,
          brandId: true,
          srp: true,
          cbm: true,
          priceLists: {
            select: {
              amount: true,
              periodStart: true,
              periodEnd: true,
              packageTypeId: true,
            },
          },
        },
      },
    },
  },
  approvalLevels: {
    orderBy: { level: "asc" as const },
    include: {
      approvedBy: { select: { id: true, name: true, email: true } },
    },
  },
} satisfies Prisma.BranchOrderInclude;

function singleTypeScopeWhere(
  tenantId: string,
  branchIds: string[] | null,
  orderType?: BranchOrderType,
  statuses?: BranchOrderStatus[],
) {
  return orderScopeWhere(tenantId, branchIds, { orderType, statuses });
}

/** Where clause for the order KPI cards. Null when the scope cannot match any order. */
function kpiScopeWhere(
  tenantId: string,
  branchIds: string[] | null,
  orderType?: BranchOrderType,
  statuses?: BranchOrderStatus[],
  typeScopes?: OrderTypeScope[],
): Prisma.BranchOrderWhereInput | null {
  if (typeScopes) {
    if (!hasQueryableTypeScopes(typeScopes)) return null;
    return orderScopeWhere(tenantId, branchIds, { typeScopes });
  }
  if (statuses && statuses.length === 0) return null;
  return singleTypeScopeWhere(tenantId, branchIds, orderType, statuses);
}

export type OrderListSort =
  | "orderNumber"
  | "branch"
  | "orderType"
  | "status"
  | "createdAt";
export type OrderListSortDir = "asc" | "desc";

/** Same queue slice `listOrdersAction` uses: one type, or Manual/Special scopes. */
export type TeamLeaderQueueScope = {
  orderType?: BranchOrderType;
  statuses?: BranchOrderStatus[];
  typeScopes?: OrderTypeScope[];
};

const TEAM_LEADER_ROLE_SLUG = "tl";

/** The Team Leader review step. Only a TL-type role is given it in Settings → Roles. */
const TEAM_LEADER_STEP_PERMISSION = orderStepPermission("auto_replenish", "approve_tl");

/** Admin roles may hold every permission; holding the TL step does not make them a TL. */
const ADMIN_ROLE_SLUGS = ["super_admin", "tenant_admin"];

/**
 * A Team Leader role in this tenant: the seeded `tl` role, a custom role named
 * "Team Leader", or any non-admin role that grants the Team Leader review step.
 * Tenants rename and clone roles in Settings → Roles, so the slug alone misses them.
 */
export function teamLeaderRoleWhere(tenantId: string): Prisma.RoleWhereInput {
  return {
    tenantId,
    deletedAt: null,
    OR: [
      { slug: TEAM_LEADER_ROLE_SLUG },
      { name: { contains: "team leader", mode: "insensitive" } },
      {
        slug: { notIn: ADMIN_ROLE_SLUGS },
        rolePermissions: { some: { permission: { slug: TEAM_LEADER_STEP_PERMISSION } } },
      },
    ],
  };
}

function teamLeaderQueueOrderWhere(
  tenantId: string,
  scope: TeamLeaderQueueScope,
): Prisma.BranchOrderWhereInput {
  if (scope.typeScopes) {
    return orderScopeWhere(tenantId, null, { typeScopes: scope.typeScopes });
  }
  return orderScopeWhere(tenantId, null, {
    orderType: scope.orderType,
    statuses: scope.statuses,
  });
}

/** Shelf-plan flag for each line on this page. One lookup for the branches and models shown. */
async function withOnPlanogramDetails<
  T extends { branchId: string; details: { modelId: string }[] },
>(tenantId: string, items: T[]) {
  const pairs = items.flatMap((order) =>
    order.details.map((detail) => ({
      branchId: order.branchId,
      modelId: detail.modelId,
    })),
  );
  const onPlanogram = await planogramRepository.findOnPlanogramPairs(tenantId, pairs);
  return items.map((order) => ({
    ...order,
    details: order.details.map((detail) => ({
      ...detail,
      onPlanogram: onPlanogram.has(`${order.branchId}:${detail.modelId}`),
    })),
  }));
}

function textContains(q: string): { contains: string; mode: "insensitive" } {
  return { contains: q, mode: "insensitive" };
}

/** A Team Leader whose name or email matches, covering a branch by AOR. */
function matchingTeamLeader(tenantId: string, q: string): Prisma.UserWhereInput {
  const contains = textContains(q);
  return {
    deletedAt: null,
    disabledAt: null,
    OR: [{ name: contains }, { email: contains }],
    userRoles: { some: { role: teamLeaderRoleWhere(tenantId) } },
  };
}

function matchingOrderStatuses(q: string): BranchOrderStatus[] {
  const needle = q.trim().toLowerCase();
  return (Object.keys(BRANCH_ORDER_STATUS_LABELS) as BranchOrderStatus[]).filter(
    (code) =>
      code.toLowerCase().includes(needle) ||
      code.replaceAll("_", " ").includes(needle) ||
      BRANCH_ORDER_STATUS_LABELS[code].toLowerCase().includes(needle),
  );
}

function matchingPaymentKinds(q: string): ModeOfPaymentKind[] {
  const needle = q.trim().toLowerCase();
  return MODE_OF_PAYMENT_KINDS.filter(
    (kind) =>
      kind.toLowerCase().includes(needle) ||
      MODE_OF_PAYMENT_KIND_LABELS[kind].toLowerCase().includes(needle),
  );
}

/**
 * Order number, branch, status, creator, team leader, mode of payment, or the person
 * who last approved or rejected. Used across every page, like pull-outs.
 */
function orderSearchWhere(tenantId: string, q: string): Prisma.BranchOrderWhereInput {
  const contains = textContains(q);
  const leader = matchingTeamLeader(tenantId, q);
  const statuses = matchingOrderStatuses(q);
  const kinds = matchingPaymentKinds(q);
  const person = { OR: [{ name: contains }, { email: contains }] };
  return {
    OR: [
      { orderNumber: contains },
      { branch: { name: contains } },
      ...(statuses.length > 0 ? [{ status: { in: statuses } }] : []),
      { createdBy: person },
      { approvalLevels: { some: { approvedBy: person } } },
      { branch: { aors: { some: { status: "active", user: leader } } } },
      {
        branch: {
          deletedAt: null,
          status: "active",
          dealer: { aors: { some: { status: "active", user: leader } } },
        },
      },
      { modeOfPayment: { name: contains } },
      { branch: { dealer: { modeOfPayment: { name: contains } } } },
      ...(kinds.length > 0
        ? [
            { modeOfPayment: { kind: { in: kinds } } },
            { branch: { dealer: { modeOfPayment: { kind: { in: kinds } } } } },
          ]
        : []),
    ],
  };
}

function orderPrismaOrderBy(
  field: OrderListSort,
  dir: OrderListSortDir,
): Prisma.BranchOrderOrderByWithRelationInput {
  switch (field) {
    case "orderNumber":
      return { orderNumber: dir };
    case "branch":
      return { branch: { name: dir } };
    case "orderType":
      return { orderType: dir };
    case "status":
      return { status: dir };
    case "createdAt":
      return { createdAt: dir };
    default: {
      const _exhaustive: never = field;
      return _exhaustive;
    }
  }
}

export const orderRepository = {
  /**
   * Team Leaders for this Orders queue: a Team Leader role (see `teamLeaderRoleWhere`), still able to sign in, with an
   * active branch AOR or dealer AOR covering a branch that has an order in the queue.
   */
  listTeamLeaderOptions(tenantId: string, scope: TeamLeaderQueueScope) {
    const orderWhere = teamLeaderQueueOrderWhere(tenantId, scope);
    const branchWithQueueOrder: Prisma.BranchWhereInput = {
      tenantId,
      branchOrders: { some: orderWhere },
    };
    const activeDealerBranchWithQueueOrder: Prisma.BranchWhereInput = {
      ...branchWithQueueOrder,
      deletedAt: null,
      status: "active",
    };
    return prisma.user.findMany({
      where: {
        tenantId,
        deletedAt: null,
        disabledAt: null,
        userRoles: { some: { role: teamLeaderRoleWhere(tenantId) } },
        OR: [
          {
            aors: {
              some: {
                tenantId,
                status: "active",
                branch: branchWithQueueOrder,
              },
            },
          },
          {
            aors: {
              some: {
                tenantId,
                status: "active",
                dealerId: { not: null },
                dealer: { branches: { some: activeDealerBranchWithQueueOrder } },
              },
            },
          },
        ],
      },
      select: { id: true, name: true, email: true },
      orderBy: [{ name: "asc" }, { email: "asc" }],
    });
  },

  /**
   * Team Leaders of each branch, from the same AOR rules as the TL filter: an active
   * branch AOR on the branch, or an active dealer AOR on an active branch's dealer.
   */
  async listTeamLeadersByBranch(
    tenantId: string,
    branchIds: readonly string[],
  ): Promise<Map<string, { id: string; name: string; email: string }[]>> {
    const byBranch = new Map<string, { id: string; name: string; email: string }[]>();
    const ids = [...new Set(branchIds)];
    if (ids.length === 0) return byBranch;

    const branches = await prisma.branch.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, dealerId: true, deletedAt: true, status: true },
    });
    const dealerBranches = new Map<string, string[]>();
    for (const branch of branches) {
      if (!branch.dealerId || branch.deletedAt || branch.status !== "active") continue;
      const list = dealerBranches.get(branch.dealerId) ?? [];
      list.push(branch.id);
      dealerBranches.set(branch.dealerId, list);
    }
    const dealerIds = [...dealerBranches.keys()];

    const users = await prisma.user.findMany({
      where: {
        tenantId,
        deletedAt: null,
        disabledAt: null,
        userRoles: { some: { role: teamLeaderRoleWhere(tenantId) } },
        aors: {
          some: {
            tenantId,
            status: "active",
            OR: [{ branchId: { in: ids } }, { dealerId: { in: dealerIds } }],
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        aors: {
          where: {
            tenantId,
            status: "active",
            OR: [{ branchId: { in: ids } }, { dealerId: { in: dealerIds } }],
          },
          select: { branchId: true, dealerId: true },
        },
      },
      orderBy: [{ name: "asc" }, { email: "asc" }],
    });

    for (const user of users) {
      const leader = { id: user.id, name: user.name.trim() || user.email, email: user.email };
      const covered = new Set<string>();
      for (const aor of user.aors) {
        if (aor.branchId && ids.includes(aor.branchId)) covered.add(aor.branchId);
        if (aor.dealerId) for (const id of dealerBranches.get(aor.dealerId) ?? []) covered.add(id);
      }
      for (const branchId of covered) {
        const list = byBranch.get(branchId) ?? [];
        list.push(leader);
        byBranch.set(branchId, list);
      }
    }
    return byBranch;
  },

  async listForTenant(
    tenantId: string,
    branchIds: string[] | null,
    pagination?: {
      page?: number;
      limit?: number;
      orderType?: BranchOrderType;
      statuses?: BranchOrderStatus[];
      /** One query. Each entry is that type's own status set. Replaces orderType + statuses. */
      typeScopes?: OrderTypeScope[];
      /** Only orders with at least one line of this brand. */
      brandId?: string;
      /** Status KPI card filter. Narrows the queue scope; never widens it. */
      status?: BranchOrderStatus;
      /** Order number, branch, status, creator, team leader, or mode of payment. */
      q?: string;
    },
    sort?: { field?: OrderListSort; dir?: OrderListSortDir },
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    if (pagination?.typeScopes) {
      if (!hasQueryableTypeScopes(pagination.typeScopes)) {
        return toPaginatedResult([], 0, page, limit);
      }
    } else if (pagination?.statuses && pagination.statuses.length === 0) {
      return toPaginatedResult([], 0, page, limit);
    }
    const scopeWhere = pagination?.typeScopes
      ? orderScopeWhere(tenantId, branchIds, { typeScopes: pagination.typeScopes })
      : singleTypeScopeWhere(
          tenantId,
          branchIds,
          pagination?.orderType,
          pagination?.statuses,
        );
    const where: Prisma.BranchOrderWhereInput = {
      AND: [
        scopeWhere,
        pagination?.brandId
          ? { details: { some: { model: { brandId: pagination.brandId } } } }
          : {},
        pagination?.status ? { status: pagination.status } : {},
        pagination?.q ? orderSearchWhere(tenantId, pagination.q) : {},
      ],
    };
    const orderBy = sort?.field
      ? orderPrismaOrderBy(sort.field, sort.dir ?? "desc")
      : { createdAt: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.branchOrder.findMany({
        where,
        include: orderListInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.branchOrder.count({ where }),
    ]);

    return toPaginatedResult(await withOnPlanogramDetails(tenantId, items), total, page, limit);
  },

  countAll(
    tenantId: string,
    branchIds: string[] | null,
    orderType?: BranchOrderType,
    statuses?: BranchOrderStatus[],
    typeScopes?: OrderTypeScope[],
  ) {
    const where = kpiScopeWhere(tenantId, branchIds, orderType, statuses, typeScopes);
    if (!where) return Promise.resolve(0);
    return prisma.branchOrder.count({ where });
  },

  countByStatus(
    tenantId: string,
    branchIds: string[] | null,
    orderType?: BranchOrderType,
    statuses?: BranchOrderStatus[],
    typeScopes?: OrderTypeScope[],
  ) {
    const where = kpiScopeWhere(tenantId, branchIds, orderType, statuses, typeScopes);
    if (!where) return Promise.resolve([]);
    return prisma.branchOrder.groupBy({
      by: ["status"],
      where,
      _count: { id: true },
    });
  },

  /**
   * Sum of the stored line amounts (requested qty × price), in the same scope as the KPI counts.
   * `total` covers the whole scope; `byStatus` has one entry per status asked for.
   * Lines saved without an amount count as 0.
   */
  async sumAmountByStatus(
    tenantId: string,
    branchIds: string[] | null,
    statusKeys: readonly BranchOrderStatus[],
    orderType?: BranchOrderType,
    statuses?: BranchOrderStatus[],
    typeScopes?: OrderTypeScope[],
  ): Promise<{ total: number; byStatus: Map<BranchOrderStatus, number> }> {
    const where = kpiScopeWhere(tenantId, branchIds, orderType, statuses, typeScopes);
    if (!where) return { total: 0, byStatus: new Map() };
    const sumFor = async (orderWhere: Prisma.BranchOrderWhereInput) => {
      const result = await prisma.branchOrderDetail.aggregate({
        where: { order: orderWhere },
        _sum: { amount: true },
      });
      return Number(result._sum.amount ?? 0);
    };
    const [total, ...perStatus] = await Promise.all([
      sumFor(where),
      ...statusKeys.map((status) => sumFor({ AND: [where, { status }] })),
    ]);
    return {
      total,
      byStatus: new Map(statusKeys.map((status, index) => [status, perStatus[index]] as const)),
    };
  },

  findById(tenantId: string, id: string) {
    return prisma.branchOrder.findFirst({
      where: { id, tenantId },
      include: {
        branch: true,
        details: { include: { model: true } },
        approvalLevels: {
          orderBy: { level: "asc" },
          include: {
            approvedBy: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });
  },

  /** Order lines and the saved creation snapshot, for adding new lines to that snapshot. */
  findCreationSnapshotSource(tenantId: string, id: string) {
    return prisma.branchOrder.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        branchId: true,
        orderType: true,
        status: true,
        source: true,
        creationSnapshot: { select: { snapshot: true, updatedAt: true } },
        details: { select: { modelId: true } },
      },
    });
  },

  /** Saved creation snapshot JSON, or null when the order has none. Tenant-checked. */
  async findCreationSnapshot(tenantId: string, orderId: string): Promise<unknown> {
    const row = await prisma.branchOrderCreationSnapshot.findFirst({
      where: { orderId, order: { tenantId } },
      select: { snapshot: true },
    });
    return row?.snapshot ?? null;
  },

  /**
   * Writes the snapshot only if nobody saved one since it was read: `expectedUpdatedAt` null
   * means no row existed. Returns false when another save got there first.
   */
  async saveCreationSnapshot(
    orderId: string,
    expectedUpdatedAt: Date | null,
    snapshot: Prisma.InputJsonValue,
  ): Promise<boolean> {
    if (expectedUpdatedAt === null) {
      const created = await prisma.branchOrderCreationSnapshot.createMany({
        data: [{ orderId, snapshot }],
        skipDuplicates: true,
      });
      return created.count === 1;
    }
    const updated = await prisma.branchOrderCreationSnapshot.updateMany({
      where: { orderId, updatedAt: expectedUpdatedAt },
      data: { snapshot },
    });
    return updated.count === 1;
  },

  /** History page load: same branch scope as the order list, priced like history rows. */
  findScopedById(
    tenantId: string,
    id: string,
    branchIds: string[] | null,
    orderType: BranchOrderType,
  ) {
    return prisma.branchOrder.findFirst({
      where: {
        id,
        tenantId,
        orderType,
        ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
      },
      include: orderListInclude,
    });
  },

  /**
   * Manual or special order for the submitted-order page.
   * Branch scope matches the order list. Line amount is the stored value only.
   */
  findManualOrSpecialById(tenantId: string, id: string, branchIds: string[] | null) {
    return prisma.branchOrder.findFirst({
      where: {
        id,
        tenantId,
        orderType: { in: ["manual", "special"] },
        ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
      },
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        convertedFromType: true,
        status: true,
        branchId: true,
        brandId: true,
        notes: true,
        attachments: true,
        sapDocType: true,
        sapDocNum: true,
        sapDocNums: true,
        reviewSnapshot: true,
        reviewSnapshotAt: true,
        createdAt: true,
        processedAt: true,
        createdById: true,
        createdBy: { select: { name: true, email: true } },
        branch: {
          select: {
            name: true,
            dealer: {
              select: {
                name: true,
                modeOfPayment: { select: { name: true } },
              },
            },
          },
        },
        modeOfPayment: { select: { name: true } },
        details: {
          orderBy: { model: { skuCode: "asc" } },
          select: {
            id: true,
            modelId: true,
            quantity: true,
            amount: true,
            remarks: true,
            spRemarks: true,
            poNumber: true,
            model: { select: { skuCode: true, name: true, cbm: true, brandId: true } },
          },
        },
        approvalLevels: {
          orderBy: { level: "asc" },
          select: {
            level: true,
            approvedAt: true,
            rejectedAt: true,
            approvedBy: { select: { name: true, email: true } },
          },
        },
      },
    });
  },

  /** Branch, dealer mode of payment and main warehouse needed to pick ITR or SO. */
  /** Active modes of payment that have a type, as named in master data. */
  listModesOfPaymentForOrder(tenantId: string) {
    return prisma.modeOfPayment.findMany({
      where: { tenantId, recordStatus: "active", kind: { not: null } },
      select: { id: true, name: true, kind: true },
      orderBy: { name: "asc" },
    });
  },

  /**
   * The chosen mode of payment (active, with a type; null when none was picked), the
   * branch dealer's own, and the branch's BP Code. An order stores an override only when
   * it differs from the dealer's, and an outright order needs the BP Code.
   */
  async findModeOfPaymentChoice(
    tenantId: string,
    branchId: string,
    modeOfPaymentId: string | null,
  ) {
    const [modeOfPayment, branch] = await Promise.all([
      modeOfPaymentId
        ? prisma.modeOfPayment.findFirst({
            where: { id: modeOfPaymentId, tenantId, recordStatus: "active" },
            select: { id: true, name: true, kind: true },
          })
        : Promise.resolve(null),
      prisma.branch.findFirst({
        where: { id: branchId, tenantId },
        select: {
          name: true,
          sapCode: true,
          bpCode: true,
          dealer: {
            select: { modeOfPaymentId: true, modeOfPayment: { select: { kind: true } } },
          },
        },
      }),
    ]);
    return {
      modeOfPayment,
      dealerModeOfPaymentId: branch?.dealer?.modeOfPaymentId ?? null,
      dealerModeOfPaymentKind: branch?.dealer?.modeOfPayment?.kind ?? null,
      branch: branch ? { name: branch.name, sapCode: branch.sapCode, bpCode: branch.bpCode } : null,
    };
  },

  /** Warehouses Supply Planning may ship an order from, A to Z by code. */
  listSourceWarehouses(tenantId: string) {
    return prisma.warehouse.findMany({
      where: { tenantId, deletedAt: null },
      select: { id: true, code: true, name: true, isMain: true },
      orderBy: { code: "asc" },
    });
  },

  /** Pass `orderId` to include that order's own mode of payment (its override of the dealer's). */
  async findSapRoutingContext(tenantId: string, branchId: string, orderId?: string) {
    const [branch, mainWarehouse, order] = await Promise.all([
      prisma.branch.findFirst({
        where: { id: branchId, tenantId },
        select: {
          name: true,
          sapCode: true,
          bpCode: true,
          primaryWarehouse: { select: { id: true, code: true } },
          dealer: {
            select: {
              name: true,
              sapCode: true,
              modeOfPayment: { select: { name: true, kind: true } },
            },
          },
        },
      }),
      prisma.warehouse.findFirst({
        where: { tenantId, isMain: true, deletedAt: null },
        select: { id: true, code: true },
        orderBy: { createdAt: "asc" },
      }),
      orderId
        ? prisma.branchOrder.findFirst({
            where: { id: orderId, tenantId },
            select: {
              sapCardCode: true,
              modeOfPayment: { select: { name: true, kind: true } },
              sourceWarehouse: { select: { id: true, code: true, deletedAt: true } },
            },
          })
        : Promise.resolve(null),
    ]);
    return {
      branch,
      mainWarehouse,
      orderModeOfPayment: order?.modeOfPayment ?? null,
      storedCardCode: order?.sapCardCode ?? null,
      orderSourceWarehouse:
        order?.sourceWarehouse && !order.sourceWarehouse.deletedAt
          ? { id: order.sourceWarehouse.id, code: order.sourceWarehouse.code }
          : null,
    };
  },

  /**
   * Newest in-progress order for this branch and brand.
   * Matches the order's own brand or any line whose model is that brand,
   * so an older order saved without a brand still counts.
   */
  async findOpenOrderForBranchBrand(
    tenantId: string,
    branchId: string,
    brandId: string,
  ): Promise<OpenBranchBrandOrder | null> {
    const order = await prisma.branchOrder.findFirst({
      where: openBranchBrandOrderWhere(tenantId, branchId, brandId),
      orderBy: { createdAt: "desc" },
      select: {
        orderNumber: true,
        orderType: true,
        branch: { select: { name: true } },
        brand: { select: { name: true } },
      },
    });
    if (!order) return null;

    const brandName =
      order.brand?.name ??
      (
        await prisma.brand.findFirst({
          where: { id: brandId, tenantId },
          select: { name: true },
        })
      )?.name ??
      "this brand";

    return {
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      branchName: order.branch.name,
      brandName,
    };
  },

  async create(
    tenantId: string,
    data: {
      branchId: string;
      orderType: BranchOrderType;
      createdById: string;
      notes?: string | null;
      attachments?: string[];
      brandId?: string | null;
      /** Override of the dealer's mode of payment; null follows the dealer. */
      modeOfPaymentId?: string | null;
      details: {
        modelId: string;
        quantity: number;
        remarks?: string | null;
        poNumber?: string | null;
        amount?: number | null;
        additionalItem?: boolean;
      }[];
    },
  ) {
    const approvalChain = getOrderApprovalChain(data.orderType);
    const initialStatus = getInitialOrderStatus(data.orderType);

    for (let attempt = 0; attempt < MAX_SALES_ORDER_NUMBER_ATTEMPTS; attempt += 1) {
      try {
        return await prisma.$transaction(async (tx) => {
          const kind = await orderModeOfPaymentKind(tx, {
            tenantId,
            branchId: data.branchId,
            modeOfPaymentId: data.modeOfPaymentId,
          });
          const orderNumber = await nextSalesOrderNumber(tenantId, {
            db: tx,
            prefix: orderNumberPrefix(kind),
          });
          return tx.branchOrder.create({
            data: {
              tenantId,
              branchId: data.branchId,
              orderType: data.orderType,
              orderNumber,
              status: initialStatus,
              createdById: data.createdById,
              notes: data.notes,
              attachments: data.attachments ?? [],
              brandId: data.brandId ?? null,
              modeOfPaymentId: data.modeOfPaymentId ?? null,
              details: {
                create: data.details.map((line) => ({
                  modelId: line.modelId,
                  quantity: line.quantity,
                  remarks: line.remarks ?? null,
                  poNumber: line.poNumber ?? null,
                  amount: line.amount ?? null,
                  additionalItem: line.additionalItem ?? false,
                })),
              },
              approvalLevels: {
                create: approvalChain.map((step) => ({
                  level: step.level,
                  roleSlug: step.roleSlug,
                })),
              },
            },
            include: {
              branch: { select: { name: true } },
              details: { include: { model: { select: { skuCode: true } } } },
              approvalLevels: true,
            },
          });
        });
      } catch (error) {
        if (!isSalesOrderNumberConflict(error)) throw error;
      }
    }

    throw new Error(SALES_ORDER_NUMBER_EXHAUSTED_MESSAGE);
  },

  /**
   * Replace an order's lines and restart its approval chain from the top.
   * Lines that stay on the same model keep their id so suggestion allocations survive.
   * Existing lines update quantity and amount only, so requester remarks and SP remarks stay.
   * `syncAllocations` runs inside the lock of this transaction and may reject the edit.
   */
  /**
   * Replace an order's lines. A draft moves into its first approval step. A pending
   * order keeps its status and approval history (an Auto-replenish order edited at
   * Pending SP stays there and keeps its Team Leader approval).
   */
  async updateLines(
    tenantId: string,
    orderId: string,
    data: {
      orderType: BranchOrderType;
      /** Status the caller saw; the save fails if the order moved on since. */
      fromStatus: BranchOrderStatus;
      /** Set when Manual or Special lines are reclassified. Omitted leaves the note. */
      notes?: string | null;
      /** Type before this save changed it. Omitted leaves the saved value. */
      convertedFromType?: BranchOrderType;
      /**
       * `remarks` or `poNumber` undefined leaves the line's value as it is. `additionalItem` true marks the
       * line as added through Additional item; false or omitted leaves a saved line's flag.
       */
      details: {
        modelId: string;
        quantity: number;
        amount?: number | null;
        remarks?: string | null;
        poNumber?: string | null;
        additionalItem?: boolean;
      }[];
    },
    hooks?: {
      syncAllocations?: (tx: Prisma.TransactionClient) => Promise<Record<string, number>>;
    },
  ) {
    const approvalChain = getOrderApprovalChain(data.orderType);
    const initialStatus = getInitialOrderStatus(data.orderType);

    return prisma.$transaction(async (tx) => {
      // Locks the row and bumps updatedAt, so an approval opened before this edit
      // fails its updatedAt check instead of approving lines it never saw.
      const claimed = await tx.branchOrder.updateMany({
        where: { id: orderId, tenantId, status: data.fromStatus },
        data: { updatedAt: new Date() },
      });
      if (claimed.count !== 1) throw new Error(ORDER_CHANGED_MESSAGE);

      const allocationQtyByDetailId = hooks?.syncAllocations
        ? await hooks.syncAllocations(tx)
        : {};

      const existing = await tx.branchOrderDetail.findMany({
        where: { orderId },
        select: { id: true, modelId: true },
      });
      const byModel = new Map<string, string>();
      const removeIds = new Set<string>();
      for (const detail of existing) {
        if (byModel.has(detail.modelId)) {
          removeIds.add(detail.id);
          continue;
        }
        byModel.set(detail.modelId, detail.id);
      }

      const nextModelIds = new Set(data.details.map((line) => line.modelId));
      for (const detail of existing) {
        if (!nextModelIds.has(detail.modelId)) removeIds.add(detail.id);
      }
      if (removeIds.size > 0) {
        await tx.branchOrderDetail.deleteMany({ where: { id: { in: [...removeIds] } } });
      }

      for (const line of data.details) {
        const detailId = byModel.get(line.modelId);
        if (detailId && !removeIds.has(detailId)) {
          await tx.branchOrderDetail.update({
            where: { id: detailId },
            data: {
              quantity: line.quantity,
              amount: line.amount ?? null,
              ...(line.remarks !== undefined ? { remarks: line.remarks } : {}),
              ...(line.poNumber !== undefined ? { poNumber: line.poNumber } : {}),
              ...(line.additionalItem === true ? { additionalItem: true } : {}),
            },
          });
          const nextAllocated = allocationQtyByDetailId[detailId];
          if (nextAllocated != null) {
            await tx.orderSuggestionAllocation.update({
              where: { orderDetailId: detailId },
              data: { allocatedQty: nextAllocated },
            });
          }
          continue;
        }

        await tx.branchOrderDetail.create({
          data: {
            orderId,
            modelId: line.modelId,
            quantity: line.quantity,
            amount: line.amount ?? null,
            remarks: line.remarks ?? null,
            poNumber: line.poNumber ?? null,
            additionalItem: line.additionalItem === true,
          },
        });
      }

      const include = {
        branch: { select: { name: true } },
        details: { include: { model: { select: { skuCode: true } } } },
        approvalLevels: true,
      } satisfies Prisma.BranchOrderInclude;

      const classified = {
        orderType: data.orderType,
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.convertedFromType ? { convertedFromType: data.convertedFromType } : {}),
      };

      if (data.fromStatus !== "draft") {
        return tx.branchOrder.update({
          where: { id: orderId, tenantId },
          data: classified,
          include,
        });
      }

      await tx.branchOrderApprovalLevel.deleteMany({ where: { orderId } });

      return tx.branchOrder.update({
        where: { id: orderId, tenantId },
        data: {
          ...classified,
          status: initialStatus,
          approvedById: null,
          processedAt: null,
          spaRemarks: null,
          deliveryDueDate: null,
          approvalLevels: {
            create: approvalChain.map((step) => ({
              level: step.level,
              roleSlug: step.roleSlug,
            })),
          },
        },
        include,
      });
    });
  },

  /** Move a draft into the first approval step without changing lines. */
  async submitDraft(
    tenantId: string,
    orderId: string,
    orderType: BranchOrderType,
    hooks?: {
      beforeStatusChange?: (tx: Prisma.TransactionClient) => Promise<void>;
    },
  ) {
    const approvalChain = getOrderApprovalChain(orderType);
    const initialStatus = getInitialOrderStatus(orderType);

    return prisma.$transaction(async (tx) => {
      if (hooks?.beforeStatusChange) {
        await hooks.beforeStatusChange(tx);
      }
      await tx.branchOrderApprovalLevel.deleteMany({ where: { orderId } });

      return tx.branchOrder.update({
        where: { id: orderId, tenantId, status: "draft" },
        data: {
          status: initialStatus,
          approvedById: null,
          processedAt: null,
          spaRemarks: null,
          deliveryDueDate: null,
          approvalLevels: {
            create: approvalChain.map((step) => ({
              level: step.level,
              roleSlug: step.roleSlug,
            })),
          },
        },
        include: {
          branch: { select: { name: true } },
          details: { include: { model: { select: { skuCode: true } } } },
          approvalLevels: true,
        },
      });
    });
  },

  /** Hard-delete a draft row when it has no logistics/SAP links (race-safe predicate). */
  async deleteDraft(tenantId: string, orderId: string) {
    return prisma.branchOrder.deleteMany({
      where: {
        id: orderId,
        tenantId,
        status: "draft",
        processedAt: null,
        sapDocRef: null,
        deliveries: { none: {} },
      },
    });
  },

  findManyByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.branchOrder.findMany({
      where: { tenantId, id: { in: ids } },
      include: {
        branch: { select: { name: true } },
        details: { include: { model: { select: { skuCode: true } } } },
        deliveries: { select: { id: true }, take: 1 },
      },
    });
  },

  /** Race-safe pending → cancelled when still unlinked (Super Admin bulk cancel). */
  forceCancelFromPending(
    tenantId: string,
    orderId: string,
    fromStatus: BranchOrderStatus,
  ) {
    return prisma.branchOrder.updateMany({
      where: {
        id: orderId,
        tenantId,
        status: fromStatus,
        processedAt: null,
        sapDocRef: null,
        deliveries: { none: {} },
      },
      data: { status: "cancelled" },
    });
  },

  updateStatus(
    tenantId: string,
    id: string,
    status: BranchOrderStatus,
    extra?: { approvedById?: string },
  ) {
    return prisma.branchOrder.update({
      where: { id, tenantId },
      data: { status, ...(extra?.approvedById ? { approvedById: extra.approvedById } : {}) },
    });
  },

  addApproval(
    orderId: string,
    data: { level: number; roleSlug: string; approvedById: string; comment?: string },
  ) {
    return prisma.branchOrderApprovalLevel.update({
      where: { orderId_level: { orderId, level: data.level } },
      data: {
        approvedAt: new Date(),
        approvedById: data.approvedById,
        comment: data.comment ?? null,
      },
    });
  },

  addRejection(
    orderId: string,
    data: { level: number; roleSlug: string; approvedById: string; comment?: string },
  ) {
    return prisma.branchOrderApprovalLevel.update({
      where: { orderId_level: { orderId, level: data.level } },
      data: {
        rejectedAt: new Date(),
        rejectedById: data.approvedById,
        // Order timelines still read the rejector from approvedBy.
        approvedById: data.approvedById,
        comment: data.comment ?? null,
      },
    });
  },

  countPendingByStatus(tenantId: string, statuses: BranchOrderStatus[]) {
    return prisma.branchOrder.count({
      where: { tenantId, status: { in: statuses } },
    });
  },

  /**
   * Final approval in one transaction: level, quantities, SP remarks, snapshot,
   * status, overall remarks, and delivery due date. SAP emission stays outside.
   */
  async finalizeApproved(
    tenantId: string,
    orderId: string,
    data: {
      fromStatus: BranchOrderStatus;
      expectedUpdatedAt?: Date;
      level: number;
      approvedById: string;
      comment?: string;
      spaRemarks?: string;
      deliveryDueDate?: Date;
      brandId?: string | null;
      sapDocType?: SapOrderDocType;
      /** SO customer; stored with `sapDocType`. */
      sapCardCode?: string | null;
      /** Source warehouse Supply Planning picked. Undefined leaves it as it is. */
      sourceWarehouseId?: string | null;
      /** SAP Customer Ref. No. Undefined leaves it as it is. */
      customerRefNo?: string | null;
      reviewSnapshot?: Prisma.InputJsonValue | null;
      lines: {
        detailId: string;
        approvedQty: number;
        spRemarks?: string | null;
        poNumber?: string | null;
        specialInstructions?: string | null;
      }[];
      /** Models Supply Planning approved without a request: new lines with requested 0. */
      addedLines?: {
        modelId: string;
        approvedQty: number;
        spRemarks?: string | null;
        poNumber?: string | null;
        specialInstructions?: string | null;
      }[];
    },
  ) {
    const processedAt = new Date();
    const reviewSnapshot = data.reviewSnapshot;

    await prisma.$transaction(async (tx) => {
      const approved = await tx.branchOrder.updateMany({
        where: {
          id: orderId,
          tenantId,
          status: data.fromStatus,
          ...(data.expectedUpdatedAt ? { updatedAt: data.expectedUpdatedAt } : {}),
        },
        data: {
          status: "approved",
          processedAt,
          spaRemarks: data.spaRemarks ?? null,
          deliveryDueDate: data.deliveryDueDate ?? null,
          ...(reviewSnapshot != null
            ? {
                reviewSnapshot,
                reviewSnapshotAt: processedAt,
              }
            : {}),
        },
      });
      if (approved.count !== 1) {
        throw new Error(ORDER_CHANGED_MESSAGE);
      }

      await tx.branchOrder.update({
        where: { id: orderId },
        data: {
          approvedById: data.approvedById,
          brandId: data.brandId ?? null,
          ...(data.sapDocType ? { sapDocType: data.sapDocType } : {}),
          ...(data.sapDocType ? { sapCardCode: data.sapCardCode ?? null } : {}),
          ...(data.sourceWarehouseId !== undefined
            ? { sourceWarehouseId: data.sourceWarehouseId }
            : {}),
          ...(data.customerRefNo !== undefined ? { customerRefNo: data.customerRefNo } : {}),
        },
      });

      for (const line of data.lines) {
        const lineData: Prisma.BranchOrderDetailUpdateManyMutationInput = {
          approvedQty: line.approvedQty,
        };
        if (line.spRemarks !== undefined) {
          lineData.spRemarks = line.spRemarks;
        }
        if (line.poNumber !== undefined) {
          lineData.poNumber = line.poNumber;
        }
        if (line.specialInstructions !== undefined) {
          lineData.specialInstructions = line.specialInstructions;
        }
        const updated = await tx.branchOrderDetail.updateMany({
          where: { id: line.detailId, orderId },
          data: lineData,
        });
        if (updated.count !== 1) {
          throw new Error("One or more lines do not belong to this order.");
        }
      }

      if (data.addedLines?.length) {
        await tx.branchOrderDetail.createMany({
          data: data.addedLines.map((line) => ({
            orderId,
            modelId: line.modelId,
            quantity: 0,
            approvedQty: line.approvedQty,
            spRemarks: line.spRemarks ?? null,
            poNumber: line.poNumber ?? null,
            specialInstructions: line.specialInstructions ?? null,
          })),
        });
      }

      await tx.branchOrderApprovalLevel.update({
        where: { orderId_level: { orderId, level: data.level } },
        data: {
          approvedAt: processedAt,
          approvedById: data.approvedById,
          comment: data.comment ?? null,
        },
      });
    });
  },

  /** Models an approval may add, by id. */
  findOrderableModels(tenantId: string, modelIds: readonly string[]) {
    return prisma.productModel.findMany({
      where: { tenantId, deletedAt: null, id: { in: [...modelIds] } },
      select: { id: true, brandId: true, skuCode: true },
    });
  },

  /** What cancelling an approved order checks: its SAP document and whether its delivery started. */
  findApprovedCancelContext(tenantId: string, orderId: string) {
    return prisma.branchOrder.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        status: true,
        source: true,
        sapDocType: true,
        sapDocEntry: true,
        sapDocNum: true,
        sapDocEntries: true,
        branchId: true,
        createdById: true,
        branch: { select: { name: true } },
        deliveries: {
          select: {
            id: true,
            deliveryNo: true,
            statusCode: { select: { code: true } },
            _count: { select: { lines: true, sapDocuments: true } },
          },
        },
      },
    });
  },

  /**
   * Approved → Cancelled after SAP closed the order's ITR/SO, and its delivery (still empty)
   * Approved → Rejected, in one transaction. Throws when either changed in the meantime.
   */
  async cancelApproved(
    tenantId: string,
    orderId: string,
    input: { deliveryId: string | null; userId: string; audit: Prisma.InputJsonValue },
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      if (input.deliveryId) {
        await lockDeliveryRow(tx, tenantId, input.deliveryId);
        const units = await tx.branchDeliveryLine.count({ where: { deliveryId: input.deliveryId } });
        if (units > 0) throw new Error("This order's delivery already has units, so it cannot be cancelled.");
        const [approvedId, rejectedId] = await Promise.all([
          txWorkflowCodeId(tx, tenantId, DELIVERY_WORKFLOW_CODE.approved),
          txWorkflowCodeId(tx, tenantId, DELIVERY_WORKFLOW_CODE.rejected),
        ]);
        const closed = await tx.branchDelivery.updateMany({
          where: { id: input.deliveryId, tenantId, statusCodeId: approvedId },
          data: { statusCodeId: rejectedId },
        });
        if (closed.count !== 1) throw new Error(ORDER_CHANGED_MESSAGE);
      }
      const cancelled = await tx.branchOrder.updateMany({
        where: { id: orderId, tenantId, status: "approved" },
        data: { status: "cancelled" },
      });
      if (cancelled.count !== 1) throw new Error(ORDER_CHANGED_MESSAGE);
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: input.userId,
          action: "order.cancelled_after_approval",
          entityType: "BranchOrder",
          entityId: orderId,
          metadata: input.audit,
        },
      });
    });
  },

  /**
   * SAP refused the document after final approval was saved. The order goes
   * back to Pending Supply Planning. The SO#, lines, approved quantities, and
   * SP remarks stay so the same order can be approved again.
   */
  async revertSupplyPlanningApproval(
    tenantId: string,
    orderId: string,
    level: number,
  ): Promise<{ updatedAt: Date }> {
    return prisma.$transaction(async (tx) => {
      const reverted = await tx.branchOrder.updateMany({
        where: { id: orderId, tenantId, status: "approved" },
        data: {
          status: "pending_sp",
          processedAt: null,
          approvedById: null,
        },
      });
      if (reverted.count !== 1) {
        throw new Error("This order could not be returned to Pending Supply Planning.");
      }

      await tx.branchOrderApprovalLevel.update({
        where: { orderId_level: { orderId, level } },
        data: {
          approvedAt: null,
          approvedById: null,
        },
      });

      const row = await tx.branchOrder.findFirst({
        where: { id: orderId, tenantId },
        select: { updatedAt: true },
      });
      if (!row) {
        throw new Error("This order could not be returned to Pending Supply Planning.");
      }
      return { updatedAt: row.updatedAt };
    });
  },
};
