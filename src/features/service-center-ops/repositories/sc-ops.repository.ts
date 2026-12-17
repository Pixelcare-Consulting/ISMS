import type { BranchOrderStatus } from "@prisma/client";

import type { Prisma } from "@/lib/database/generated/prisma/client";
import { prisma } from "@/lib/database/client";
import { dateRangeBounds, type DateRangeFilter } from "@/utils/date-range-filter";
import {
  resolvePagination,
  toPaginatedResult,
  type PaginationInput,
} from "@/lib/shared/pagination";

export type ScPulloutListSort = "pulloutNo" | "serviceCenter" | "reason" | "status";

export const SC_DELIVERY_LIST_SORTS = ["deliveryNo", "orderNumber", "serviceCenter", "status"] as const;
export type ScDeliveryListSort = (typeof SC_DELIVERY_LIST_SORTS)[number];

function scDeliveryOrderBy(
  field: ScDeliveryListSort | undefined,
  dir: "asc" | "desc",
): Prisma.ServiceCenterDeliveryOrderByWithRelationInput {
  switch (field) {
    case "deliveryNo":
      return { deliveryNo: dir };
    case "orderNumber":
      return { order: { orderNumber: dir } };
    case "serviceCenter":
      return { serviceCenter: { name: dir } };
    case "status":
      return { statusCode: { code: dir } };
    default:
      return { createdAt: dir };
  }
}

function scPulloutWhere(
  tenantId: string,
  serviceCenterIds: string[] | null,
): Prisma.ServiceCenterPulloutWhereInput {
  return {
    tenantId,
    statusCodeId: { not: null },
    ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
  };
}

/** Matches an SC pull-out by its number, service center, reason, status, or the serial of any of its units. */
function scPulloutSearchWhere(q: string): Prisma.ServiceCenterPulloutWhereInput {
  const contains = { contains: q, mode: "insensitive" as const };
  return {
    OR: [
      { pulloutNo: contains },
      { serviceCenter: { name: contains } },
      { reasonStatusCode: { OR: [{ name: contains }, { code: contains }] } },
      { statusCode: { OR: [{ name: contains }, { code: contains }] } },
      { details: { some: { serialNumber: { serialNo: contains } } } },
    ],
  };
}

function scPulloutOrderBy(
  field: ScPulloutListSort,
  dir: "asc" | "desc",
): Prisma.ServiceCenterPulloutOrderByWithRelationInput {
  switch (field) {
    case "pulloutNo":
      return { pulloutNo: dir };
    case "serviceCenter":
      return { serviceCenter: { name: dir } };
    case "reason":
      return { reasonStatusCode: { name: dir } };
    case "status":
      return { statusCode: { code: dir } };
    default: {
      const unreachable: never = field;
      return unreachable;
    }
  }
}

export const scOpsRepository = {
  /** Every order in scope: the table searches and pages them in the browser. */
  listOrders(tenantId: string, serviceCenterIds: string[] | null, status?: BranchOrderStatus) {
    return prisma.serviceCenterOrder.findMany({
      where: {
        tenantId,
        ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        serviceCenter: {
          select: { id: true, name: true, sapCode: true },
        },
        serviceCenterLocation: {
          select: { id: true, name: true, code: true },
        },
        details: {
          include: {
            model: { select: { id: true, skuCode: true, name: true } },
          },
        },
        deliveries: {
          where: { sapDocEntry: { not: null } },
          select: { id: true, sapDocNo: true },
          orderBy: { sapDocEntry: "asc" },
        },
        _count: { select: { deliveries: true } },
        // A special order carries its Service Replacement's ATR/ODRF.
        scReturnRequest: { select: { id: true, status: true, atrOdrfPdfPath: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  /** SC orders in scope per status, for the KPI strip. */
  countOrdersByStatus(tenantId: string, serviceCenterIds: string[] | null) {
    return prisma.serviceCenterOrder.groupBy({
      by: ["status"],
      where: {
        tenantId,
        ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
      },
      _count: { id: true },
    });
  },

  async listDeliveries(
    tenantId: string,
    serviceCenterIds: string[] | null,
    pagination: PaginationInput,
    sort?: { field?: ScDeliveryListSort; dir?: "asc" | "desc" },
    status?: string,
  ) {
    const { page, limit, skip, take } = resolvePagination(pagination);
    const where = {
      tenantId,
      ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
      ...(status ? { statusCode: { code: status } } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.serviceCenterDelivery.count({ where }),
      prisma.serviceCenterDelivery.findMany({
        where,
        include: {
          serviceCenter: {
            select: {
              id: true,
              name: true,
              sapCode: true,
              // Accept asks for one when a SAP delivery arrived without a location.
              locations: { select: { id: true, code: true, name: true }, orderBy: { code: "asc" } },
            },
          },
          serviceCenterLocation: {
            select: { id: true, name: true, code: true },
          },
          statusCode: {
            select: { id: true, code: true, name: true, color: true },
          },
          order: { select: { id: true, orderNumber: true, status: true } },
          // The SAP DR's serials; empty on deliveries made in ISMS before Check SAP.
          lines: {
            select: {
              serialNumberId: true,
              acceptedAt: true,
              returnedAt: true,
              serialNumber: {
                select: { serialNo: true, model: { select: { skuCode: true } } },
              },
            },
            orderBy: { serialNumber: { serialNo: "asc" } },
          },
          // Rejected column, newest first.
          returnRequests: {
            select: { id: true, requestNo: true, status: true, sapError: true },
            orderBy: { requestedAt: "desc" },
          },
          _count: { select: { backloads: true } },
        },
        orderBy: scDeliveryOrderBy(sort?.field, sort?.dir ?? "desc"),
        skip,
        take,
      }),
    ]);

    return toPaginatedResult(items, total, page, limit);
  },

  /** SC deliveries in scope per status, for the KPI strip. */
  countDeliveriesByStatus(tenantId: string, serviceCenterIds: string[] | null) {
    return prisma.serviceCenterDelivery.groupBy({
      by: ["statusCodeId"],
      where: {
        tenantId,
        ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
      },
      _count: { id: true },
    });
  },

  /** One SC delivery with its DR units, order, and the audit rows its progress reads. */
  async findDeliveryDetail(tenantId: string, deliveryId: string) {
    const delivery = await prisma.serviceCenterDelivery.findFirst({
      where: { id: deliveryId, tenantId },
      select: {
        id: true,
        deliveryNo: true,
        serviceCenterId: true,
        sapDocNo: true,
        sapDocDate: true,
        remarks: true,
        createdAt: true,
        serviceCenter: {
          select: {
            name: true,
            locations: { select: { id: true, code: true, name: true }, orderBy: { code: "asc" } },
          },
        },
        serviceCenterLocation: { select: { id: true, code: true, name: true } },
        statusCode: { select: { code: true, name: true, color: true } },
        order: {
          select: {
            orderNumber: true,
            sapDocNum: true,
            sapDocNums: true,
            approvalLevels: {
              where: { approvedAt: { not: null } },
              select: { approvedAt: true },
              orderBy: { approvedAt: "desc" },
              take: 1,
            },
          },
        },
        lines: {
          select: {
            serialNumberId: true,
            acceptedAt: true,
            returnedAt: true,
            serialNumber: {
              select: { serialNo: true, model: { select: { skuCode: true, name: true } } },
            },
          },
          orderBy: { serialNumber: { serialNo: "asc" } },
        },
        returnRequests: {
          select: {
            id: true,
            requestNo: true,
            status: true,
            reason: true,
            sapDocNo: true,
            sapError: true,
            lines: { select: { serialNumberId: true } },
          },
          orderBy: { requestedAt: "desc" },
        },
      },
    });
    if (!delivery) return null;
    const audits = await prisma.auditLog.findMany({
      where: { tenantId, entityType: "ServiceCenterDelivery", entityId: deliveryId },
      select: { id: true, action: true, createdAt: true, user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    });
    return { delivery, audits };
  },

  /** SC pull-outs in scope, shaped like the branch pull-out list rows. */
  async listPullouts(
    tenantId: string,
    serviceCenterIds: string[] | null,
    pagination: PaginationInput,
    sort?: { field?: ScPulloutListSort; dir?: "asc" | "desc" },
    q?: string,
    status?: string,
    /** Request date (`createdAt`), Manila days, inclusive. */
    requested?: DateRangeFilter,
  ) {
    const { page, limit, skip, take } = resolvePagination(pagination);
    const scopeWhere = scPulloutWhere(tenantId, serviceCenterIds);
    const requestedBounds = dateRangeBounds(requested);
    const where = {
      AND: [
        scopeWhere,
        q ? scPulloutSearchWhere(q) : {},
        status ? { statusCode: { code: status } } : {},
        requestedBounds ? { createdAt: requestedBounds } : {},
      ],
    };
    const dir = sort?.dir ?? "desc";

    const [total, items] = await Promise.all([
      prisma.serviceCenterPullout.count({ where }),
      prisma.serviceCenterPullout.findMany({
        where,
        select: {
          id: true,
          pulloutNo: true,
          serviceCenter: { select: { name: true } },
          statusCode: { select: { id: true, code: true, name: true, color: true } },
          reasonStatusCode: { select: { id: true, code: true, name: true, color: true } },
        },
        orderBy: sort?.field ? scPulloutOrderBy(sort.field, dir) : { createdAt: "desc" },
        skip,
        take,
      }),
    ]);

    // `scPulloutWhere` leaves out rows with no status, so every row has one.
    const rows = items.flatMap(({ serviceCenter, statusCode, ...row }) =>
      statusCode ? [{ ...row, statusCode, place: serviceCenter }] : [],
    );
    return toPaginatedResult(rows, total, page, limit);
  },

  countPulloutsByStatus(tenantId: string, serviceCenterIds: string[] | null) {
    return prisma.serviceCenterPullout.groupBy({
      by: ["statusCodeId"],
      where: scPulloutWhere(tenantId, serviceCenterIds),
      _count: { id: true },
    });
  },

  countAllPullouts(tenantId: string, serviceCenterIds: string[] | null) {
    return prisma.serviceCenterPullout.count({ where: scPulloutWhere(tenantId, serviceCenterIds) });
  },
};
