import { prisma } from "@/lib/database/client";
import {
  resolvePagination,
  toPaginatedResult,
} from "@/lib/shared/pagination";
import { dateRangeBounds, type DateRangeFilter } from "@/utils/date-range-filter";
import type { Prisma } from "@prisma/client";

/**
 * Every reject request of each delivery, newest first, for the Rejected column and
 * the review / retry actions. A delivery has at most one per unit, so the list stays short.
 */
export const latestReturnInclude = {
  returnRequests: {
    orderBy: { requestedAt: "desc" },
    select: { id: true, requestNo: true, status: true, sapError: true },
  },
} satisfies Prisma.BranchDeliveryInclude;

const deliveryListInclude = {
  branch: { select: { name: true, sapCode: true } },
  order: { select: { id: true, orderNumber: true, sapDocType: true, processedAt: true } },
  statusCode: { select: { id: true, code: true, name: true, color: true } },
  ...latestReturnInclude,
} satisfies Prisma.BranchDeliveryInclude;

const transferListInclude = {
  fromBranch: { select: { id: true, name: true } },
  toBranch: { select: { id: true, name: true } },
  statusCode: { select: { id: true, code: true, name: true, color: true } },
  lines: { select: { serialNumberId: true } },
} satisfies Prisma.BranchTransferInclude;

const pulloutListInclude = {
  branch: { select: { name: true } },
  statusCode: { select: { id: true, code: true, name: true, color: true } },
  reasonStatusCode: { select: { id: true, code: true, name: true, color: true } },
} satisfies Prisma.BranchPulloutInclude;

export type DeliveryListSort =
  | "deliveryNo"
  | "orderNumber"
  | "spApprovedAt"
  | "branch"
  | "status";
export type TransferListSort = "transferNo" | "fromBranch" | "toBranch" | "status";
export type PulloutListSort = "pulloutNo" | "branch" | "reason" | "status";
export type LogisticsListSortDir = "asc" | "desc";

function deliveryPrismaOrderBy(
  field: DeliveryListSort,
  dir: LogisticsListSortDir,
): Prisma.BranchDeliveryOrderByWithRelationInput {
  switch (field) {
    case "deliveryNo":
      return { deliveryNo: dir };
    case "orderNumber":
      return { order: { orderNumber: dir } };
    case "spApprovedAt":
      // Deliveries without an SP approval (pull-out redeliveries) sort last either way.
      return { order: { processedAt: { sort: dir, nulls: "last" } } };
    case "branch":
      return { branch: { name: dir } };
    case "status":
      return { statusCode: { code: dir } };
    default:
      return { createdAt: dir };
  }
}

function transferPrismaOrderBy(
  field: TransferListSort,
  dir: LogisticsListSortDir,
): Prisma.BranchTransferOrderByWithRelationInput {
  switch (field) {
    case "transferNo":
      return { transferNo: dir };
    case "fromBranch":
      return { fromBranch: { name: dir } };
    case "toBranch":
      return { toBranch: { name: dir } };
    case "status":
      return { statusCode: { code: dir } };
    default:
      return { createdAt: dir };
  }
}

function pulloutPrismaOrderBy(
  field: PulloutListSort,
  dir: LogisticsListSortDir,
): Prisma.BranchPulloutOrderByWithRelationInput {
  switch (field) {
    case "pulloutNo":
      return { pulloutNo: dir };
    case "branch":
      return { branch: { name: dir } };
    case "reason":
      return { reasonStatusCode: { name: dir } };
    case "status":
      return { statusCode: { code: dir } };
    default:
      return { createdAt: dir };
  }
}

/**
 * Matches a delivery by its number, SAP or DR number, branch, order, status,
 * or the serial of any unit on it. Used across every page, like pull-outs.
 */
function deliverySearchWhere(q: string): Prisma.BranchDeliveryWhereInput {
  const contains = { contains: q, mode: "insensitive" as const };
  return {
    OR: [
      { deliveryNo: contains },
      { sapDocNo: contains },
      { drNo: contains },
      { branch: { name: contains } },
      { order: { orderNumber: contains } },
      { statusCode: { OR: [{ name: contains }, { code: contains }] } },
      { lines: { some: { serialNumber: { serialNo: contains } } } },
    ],
  };
}

/** Matches a pull-out by its number, branch, reason, status, or the serial of any of its units. */
function pulloutSearchWhere(q: string): Prisma.BranchPulloutWhereInput {
  const contains = { contains: q, mode: "insensitive" as const };
  return {
    OR: [
      { pulloutNo: contains },
      { branch: { name: contains } },
      { reasonStatusCode: { OR: [{ name: contains }, { code: contains }] } },
      { statusCode: { OR: [{ name: contains }, { code: contains }] } },
      { lines: { some: { serialNumber: { serialNo: contains } } } },
    ],
  };
}

function transferSearchWhere(q: string): Prisma.BranchTransferWhereInput {
  const contains = { contains: q, mode: "insensitive" as const };
  return {
    OR: [
      { transferNo: contains },
      { fromBranch: { name: contains } },
      { toBranch: { name: contains } },
      { statusCode: { OR: [{ name: contains }, { code: contains }] } },
      { lines: { some: { serialNumber: { serialNo: contains } } } },
    ],
  };
}

/**
 * SP approval date filter. The order's `processedAt` is stamped at Supply Planning's
 * final approval (the SO date for orders imported from SAP). Deliveries with no order
 * have no SP approval, so a date range leaves them out.
 */
function deliverySpApprovedWhere(
  spApproved: DateRangeFilter | undefined,
): Prisma.BranchDeliveryWhereInput {
  const bounds = dateRangeBounds(spApproved);
  return bounds ? { order: { processedAt: bounds } } : {};
}

export const logisticsRepository = {
  countDeliveriesByStatus(
    tenantId: string,
    spApproved?: DateRangeFilter,
    scope?: Prisma.BranchDeliveryWhereInput,
  ) {
    return prisma.branchDelivery.groupBy({
      by: ["statusCodeId"],
      where: { tenantId, ...scope, ...deliverySpApprovedWhere(spApproved) },
      _count: { id: true },
    });
  },

  countAllDeliveries(
    tenantId: string,
    spApproved?: DateRangeFilter,
    scope?: Prisma.BranchDeliveryWhereInput,
  ) {
    return prisma.branchDelivery.count({
      where: { tenantId, ...scope, ...deliverySpApprovedWhere(spApproved) },
    });
  },

  countTransfersByStatus(tenantId: string, extra?: Prisma.BranchTransferWhereInput) {
    return prisma.branchTransfer.groupBy({
      by: ["statusCodeId"],
      where: { tenantId, ...extra },
      _count: { id: true },
    });
  },

  countAllTransfers(tenantId: string, extra?: Prisma.BranchTransferWhereInput) {
    return prisma.branchTransfer.count({ where: { tenantId, ...extra } });
  },

  countPulloutsByStatus(tenantId: string, scope?: Prisma.BranchPulloutWhereInput) {
    return prisma.branchPullout.groupBy({
      by: ["statusCodeId"],
      where: { tenantId, ...scope },
      _count: { id: true },
    });
  },

  countAllPullouts(tenantId: string, scope?: Prisma.BranchPulloutWhereInput) {
    return prisma.branchPullout.count({ where: { tenantId, ...scope } });
  },

  countDeliveriesByStatusCodes(
    tenantId: string,
    codes: string[],
    scope?: Prisma.BranchDeliveryWhereInput,
  ) {
    if (codes.length === 0) return Promise.resolve(0);
    return prisma.branchDelivery.count({
      where: { tenantId, statusCode: { code: { in: codes } }, ...scope },
    });
  },

  countTransfersByStatusCodes(
    tenantId: string,
    codes: string[],
    extra?: Prisma.BranchTransferWhereInput,
  ) {
    if (codes.length === 0) return Promise.resolve(0);
    return prisma.branchTransfer.count({
      where: { tenantId, statusCode: { code: { in: codes } }, ...extra },
    });
  },

  countPulloutsByStatusCodes(
    tenantId: string,
    codes: string[],
    scope?: Prisma.BranchPulloutWhereInput,
  ) {
    if (codes.length === 0) return Promise.resolve(0);
    return prisma.branchPullout.count({
      where: { tenantId, statusCode: { code: { in: codes } }, ...scope },
    });
  },

  async listDeliveries(
    tenantId: string,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: DeliveryListSort; dir?: LogisticsListSortDir },
    status?: string,
    spApproved?: DateRangeFilter,
    scope?: Prisma.BranchDeliveryWhereInput,
    q?: string,
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    // AND keeps the branch-scope OR and the search OR from overwriting each other.
    const where: Prisma.BranchDeliveryWhereInput = {
      tenantId,
      AND: [
        scope ?? {},
        q ? deliverySearchWhere(q) : {},
        status ? { statusCode: { code: status } } : {},
        deliverySpApprovedWhere(spApproved),
      ],
    };
    const orderBy = sort?.field
      ? deliveryPrismaOrderBy(sort.field, sort.dir ?? "desc")
      : { createdAt: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.branchDelivery.findMany({
        where,
        include: deliveryListInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.branchDelivery.count({ where }),
    ]);

    return toPaginatedResult(items, total, page, limit);
  },

  async listTransfers(
    tenantId: string,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: TransferListSort; dir?: LogisticsListSortDir },
    extra?: Prisma.BranchTransferWhereInput,
    q?: string,
    status?: string,
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    // AND keeps the branch-scope OR and the search OR from overwriting each other.
    const where: Prisma.BranchTransferWhereInput = {
      tenantId,
      AND: [
        extra ?? {},
        q ? transferSearchWhere(q) : {},
        status ? { statusCode: { code: status } } : {},
      ],
    };
    const orderBy = sort?.field
      ? transferPrismaOrderBy(sort.field, sort.dir ?? "desc")
      : { createdAt: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.branchTransfer.findMany({
        where,
        include: transferListInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.branchTransfer.count({ where }),
    ]);

    return toPaginatedResult(items, total, page, limit);
  },

  async listPullouts(
    tenantId: string,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: PulloutListSort; dir?: LogisticsListSortDir },
    q?: string,
    status?: string,
    /** Request date (`createdAt`), Manila days, inclusive. */
    requested?: DateRangeFilter,
    scope?: Prisma.BranchPulloutWhereInput,
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    const requestedBounds = dateRangeBounds(requested);
    const where: Prisma.BranchPulloutWhereInput = {
      tenantId,
      AND: [
        scope ?? {},
        q ? pulloutSearchWhere(q) : {},
        status ? { statusCode: { code: status } } : {},
        requestedBounds ? { createdAt: requestedBounds } : {},
      ],
    };
    const orderBy = sort?.field
      ? pulloutPrismaOrderBy(sort.field, sort.dir ?? "desc")
      : { createdAt: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.branchPullout.findMany({
        where,
        include: pulloutListInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.branchPullout.count({ where }),
    ]);

    return toPaginatedResult(items, total, page, limit);
  },
};
