import type { Prisma, ReturnRequestStatus } from "@prisma/client";

import { saleBranchScopeWhere } from "@/features/sales/repositories/sales.repository";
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

/** AOR scope for Returns / Replacement counts. null = unrestricted for that side. */
export interface ReturnsScope {
  branchIds: string[] | null;
  serviceCenterIds: string[] | null;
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

/** Branch return requests, limited to the user's AOR sold branches when scoped. */
function branchReturnScopeWhere(
  tenantId: string,
  branchIds: string[] | null,
): Prisma.BranchReturnRequestWhereInput {
  return branchIds === null
    ? { tenantId }
    : { tenantId, sale: saleBranchScopeWhere(branchIds) };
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
  async getBranchKpis(tenantId: string, branchIds: string[] | null): Promise<ReturnsKpis> {
    const where = branchReturnScopeWhere(tenantId, branchIds);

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
    scope: ReturnsScope,
  ): Promise<ReturnsKpis> {
    const approvalStatuses = [...APPROVAL_STATUS_ORDER];
    const { branchIds, serviceCenterIds } = scope;

    const branchWhere = {
      ...branchReturnScopeWhere(tenantId, branchIds),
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

  async getAllTabsKpis(tenantId: string, scope: ReturnsScope): Promise<ReturnsKpisByTab> {
    const [branch, approvals] = await Promise.all([
      this.getBranchKpis(tenantId, scope.branchIds),
      this.getApprovalsKpis(tenantId, scope),
    ]);

    return { branch, approvals };
  },

  /**
   * Sidebar badge: Approvals-queue rows the viewer can evaluate / approve / complete.
   * Same AOR scope as the Approvals list: branch returns by sold branch, SC returns by SC.
   */
  async countActionableApprovals(
    tenantId: string,
    scope: ReturnsScope,
    statuses: ReturnRequestStatus[],
  ): Promise<number> {
    if (statuses.length === 0) return 0;
    const { branchIds, serviceCenterIds } = scope;

    const branchWhere = {
      ...branchReturnScopeWhere(tenantId, branchIds),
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
