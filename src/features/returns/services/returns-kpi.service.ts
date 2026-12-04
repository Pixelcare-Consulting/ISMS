import type { ReturnRequestStatus } from "@prisma/client";

import { prisma } from "@/lib/database/client";
import type { KpiStatusCount } from "@/lib/kpi-cards";

const RETURN_STATUS_ORDER: ReturnRequestStatus[] = [
  "pending_cs",
  "pending_tl",
  "approved",
  "pending_sc",
  "awaiting_stock",
  "rejected",
  "cancelled",
  "completed",
];

/** Narrows a `?status=` value to a return request status, or undefined when it is not one. */
export function parseReturnRequestStatus(
  value: string | null | undefined,
): ReturnRequestStatus | undefined {
  return RETURN_STATUS_ORDER.find((status) => status === value);
}

const APPROVAL_STATUS_ORDER: ReturnRequestStatus[] = [
  "pending_cs",
  "pending_tl",
  "approved",
];

const RETURN_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending_cs: "Pending CS",
  pending_tl: "Pending TL",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  completed: "Completed",
  pending_sc: "Pending SC",
  awaiting_stock: "Awaiting Stock",
};

export interface ReturnsKpis {
  totalReturns: number;
  statuses: KpiStatusCount[];
}

export interface ReturnsKpisByTab {
  branch: ReturnsKpis;
  approvals: ReturnsKpis;
}

function buildKpisFromGroups(
  groups: Array<{ status: ReturnRequestStatus; _count: { id: number } }>,
  totalReturns: number,
  order: ReturnRequestStatus[],
): ReturnsKpis {
  const countByStatus = new Map(
    groups.map((g) => [g.status, g._count.id] as const),
  );

  return {
    totalReturns,
    statuses: order.map((status) => ({
      code: status,
      name: RETURN_STATUS_LABELS[status],
      count: countByStatus.get(status) ?? 0,
    })),
  };
}

function mergeStatusGroups(
  groups: Array<{ status: ReturnRequestStatus; _count: { id: number } }>[],
): Map<ReturnRequestStatus, number> {
  const merged = new Map<ReturnRequestStatus, number>();
  for (const groupList of groups) {
    for (const group of groupList) {
      merged.set(
        group.status,
        (merged.get(group.status) ?? 0) + group._count.id,
      );
    }
  }
  return merged;
}

export const returnsKpiService = {
  /** Every branch sale return, Service Return / Replacement document types included. */
  async getBranchKpis(tenantId: string): Promise<ReturnsKpis> {
    const where = { tenantId };

    const [groups, totalReturns] = await Promise.all([
      prisma.branchReturnRequest.groupBy({
        by: ["status"],
        where,
        _count: { id: true },
      }),
      prisma.branchReturnRequest.count({ where }),
    ]);

    return buildKpisFromGroups(groups, totalReturns, RETURN_STATUS_ORDER);
  },

  async getApprovalsKpis(
    tenantId: string,
    serviceCenterIds: string[] | null,
  ): Promise<ReturnsKpis> {
    const approvalStatuses = [...APPROVAL_STATUS_ORDER];

    const branchWhere = {
      tenantId,
      status: { in: approvalStatuses },
    };
    const serviceWhere = {
      tenantId,
      status: { in: approvalStatuses },
      sale: {
        ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
      },
    };

    const [branchGroups, scGroups, branchTotal, scTotal] = await Promise.all([
      prisma.branchReturnRequest.groupBy({
        by: ["status"],
        where: branchWhere,
        _count: { id: true },
      }),
      prisma.serviceCenterReturnRequest.groupBy({
        by: ["status"],
        where: serviceWhere,
        _count: { id: true },
      }),
      prisma.branchReturnRequest.count({ where: branchWhere }),
      prisma.serviceCenterReturnRequest.count({ where: serviceWhere }),
    ]);

    const merged = mergeStatusGroups([branchGroups, scGroups]);
    const totalReturns = branchTotal + scTotal;

    return {
      totalReturns,
      statuses: APPROVAL_STATUS_ORDER.map((status) => ({
        code: status,
        name: RETURN_STATUS_LABELS[status],
        count: merged.get(status) ?? 0,
      })),
    };
  },

  async getAllTabsKpis(
    tenantId: string,
    serviceCenterIds: string[] | null,
  ): Promise<ReturnsKpisByTab> {
    const [branch, approvals] = await Promise.all([
      this.getBranchKpis(tenantId),
      this.getApprovalsKpis(tenantId, serviceCenterIds),
    ]);

    return { branch, approvals };
  },

  /**
   * Sidebar badge: Approvals-queue rows the viewer can evaluate / approve / complete.
   * Branch returns are tenant-wide (same as Approvals list); SC returns respect AOR SC scope.
   */
  async countActionableApprovals(
    tenantId: string,
    serviceCenterIds: string[] | null,
    statuses: ReturnRequestStatus[],
  ): Promise<number> {
    if (statuses.length === 0) return 0;

    const branchWhere = {
      tenantId,
      status: { in: statuses },
    };
    const serviceWhere = {
      tenantId,
      status: { in: statuses },
      sale: {
        ...(serviceCenterIds ? { serviceCenterId: { in: serviceCenterIds } } : {}),
      },
    };

    const [branchTotal, scTotal] = await Promise.all([
      prisma.branchReturnRequest.count({ where: branchWhere }),
      prisma.serviceCenterReturnRequest.count({ where: serviceWhere }),
    ]);

    return branchTotal + scTotal;
  },
};
