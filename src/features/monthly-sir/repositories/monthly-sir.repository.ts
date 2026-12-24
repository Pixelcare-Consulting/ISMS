import type { MonthlySirRequestStatus, Prisma } from "@prisma/client";

import {
  EMPTY_MONTHLY_SIR_SUMMARY,
  MONTHLY_SIR_IN_PROGRESS_SESSION_STATUSES,
  MONTHLY_SIR_OPEN_STAGE_EXCLUDED_SESSION_STATUSES,
  type MonthlySirExpectedLineGroup,
  type MonthlySirStageFilter,
  type MonthlySirSummary,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import { IN_TRANSIT_STATUS } from "@/features/stock-audit/lib/in-transit-line";
import { RESERVED_STATUS } from "@/features/stock-audit/lib/reserved-line";
import { prisma } from "@/lib/database/client";
import { resolvePagination, toPaginatedResult } from "@/lib/shared/pagination";

const requestInclude = {
  branch: { select: { id: true, name: true, sapCode: true } },
  requestedBy: { select: { id: true, name: true, email: true } },
  reviewedBy: { select: { id: true, name: true, email: true } },
  uploadedBy: { select: { id: true, name: true, email: true } },
  stockCountSession: {
    select: { id: true, sessionNo: true, status: true },
  },
} satisfies Prisma.MonthlySirRequestInclude;

export type MonthlySirRequestRecord = Prisma.MonthlySirRequestGetPayload<{
  include: typeof requestInclude;
}>;

export interface MonthlySirListFilters {
  branchIds?: string[];
  branchId?: string;
  status?: MonthlySirRequestStatus;
  /** Inclusive Asia/Manila month start. Applied only with monthEndExclusive. */
  monthStart?: Date;
  /** Exclusive Asia/Manila month end. */
  monthEndExclusive?: Date;
  /** Branch name, branch code, session number, or purpose. */
  q?: string;
  stage?: MonthlySirStageFilter;
  page?: number;
  limit?: number;
}

export interface MonthlySirSummaryFilters {
  branchIds?: string[];
  branchId?: string;
  monthStart?: Date;
  monthEndExclusive?: Date;
}

/**
 * Approved / Uploaded stay available when the session is missing.
 * Closed and locally posted sessions leave those chips. Mirrors monthlySirMatchesStage.
 */
function sessionStillOnOpenStage(): Prisma.MonthlySirRequestWhereInput {
  return {
    OR: [
      { stockCountSessionId: null },
      {
        stockCountSession: {
          is: {
            status: { notIn: [...MONTHLY_SIR_OPEN_STAGE_EXCLUDED_SESSION_STATUSES] },
          },
        },
      },
    ],
  };
}

/** One predicate per stage, shared by the list and the KPI counts so a card matches its rows. */
function stageWhere(
  stage: MonthlySirStageFilter | undefined,
): Prisma.MonthlySirRequestWhereInput | null {
  switch (stage) {
    case undefined:
    case "all":
      return null;
    case "in_progress":
      return {
        status: "approved",
        stockCountSession: {
          is: { status: { in: [...MONTHLY_SIR_IN_PROGRESS_SESSION_STATUSES] } },
        },
      };
    case "for_approval":
      return { status: "pending" };
    case "disapproved":
      return { status: "rejected" };
    case "completed":
      return {
        stockCountSession: {
          is: { status: { in: [...MONTHLY_SIR_OPEN_STAGE_EXCLUDED_SESSION_STATUSES] } },
        },
      };
    case "uploaded":
      return {
        AND: [
          { status: "approved" },
          { uploadedAt: { not: null } },
          sessionStillOnOpenStage(),
        ],
      };
    case "approved":
      return {
        AND: [
          { status: "approved" },
          { uploadedAt: null },
          sessionStillOnOpenStage(),
        ],
      };
    default: {
      const _exhaustive: never = stage;
      return _exhaustive;
    }
  }
}

function searchWhere(q: string): Prisma.MonthlySirRequestWhereInput {
  return {
    OR: [
      { purpose: { contains: q, mode: "insensitive" } },
      { branch: { is: { name: { contains: q, mode: "insensitive" } } } },
      { branch: { is: { sapCode: { contains: q, mode: "insensitive" } } } },
      {
        stockCountSession: {
          is: { sessionNo: { contains: q, mode: "insensitive" } },
        },
      },
    ],
  };
}

function scopeWhere(
  tenantId: string,
  filters: MonthlySirSummaryFilters,
): Prisma.MonthlySirRequestWhereInput | null {
  if (filters.branchIds && filters.branchIds.length === 0) return null;
  const and: Prisma.MonthlySirRequestWhereInput[] = [{ tenantId }];
  if (filters.branchId) {
    and.push({ branchId: filters.branchId });
  } else if (filters.branchIds) {
    and.push({ branchId: { in: filters.branchIds } });
  }
  if (filters.monthStart && filters.monthEndExclusive) {
    and.push({
      createdAt: {
        gte: filters.monthStart,
        lt: filters.monthEndExclusive,
      },
    });
  }
  return { AND: and };
}

function listWhere(
  tenantId: string,
  filters: MonthlySirListFilters,
): Prisma.MonthlySirRequestWhereInput | null {
  const scope = scopeWhere(tenantId, filters);
  if (!scope) return null;
  const and: Prisma.MonthlySirRequestWhereInput[] = [scope];
  if (filters.status) and.push({ status: filters.status });
  const stage = stageWhere(filters.stage);
  if (stage) and.push(stage);
  const q = filters.q?.trim();
  if (q) and.push(searchWhere(q));
  return { AND: and };
}

export const monthlySirRepository = {
  list(tenantId: string, filters: MonthlySirListFilters) {
    const { page, limit, skip } = resolvePagination(filters);
    const where = listWhere(tenantId, filters);
    if (!where) {
      return Promise.resolve(toPaginatedResult([], 0, page, limit));
    }
    return Promise.all([
      prisma.monthlySirRequest.findMany({
        where,
        include: requestInclude,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.monthlySirRequest.count({ where }),
    ]).then(([items, total]) => toPaginatedResult(items, total, page, limit));
  },

  /**
   * KPI counts for the same AOR, branch, and Manila month as the list.
   * Search text and stage chips do not change these totals.
   */
  async summarize(
    tenantId: string,
    filters: MonthlySirSummaryFilters,
  ): Promise<MonthlySirSummary> {
    const where = scopeWhere(tenantId, filters);
    if (!where) return EMPTY_MONTHLY_SIR_SUMMARY;
    const countStage = (stage: MonthlySirStageFilter) => {
      const predicate = stageWhere(stage);
      return prisma.monthlySirRequest.count({
        where: predicate ? { AND: [where, predicate] } : where,
      });
    };
    const [total, forApproval, inProgress] = await Promise.all([
      countStage("all"),
      countStage("for_approval"),
      countStage("in_progress"),
    ]);
    return { total, forApproval, inProgress };
  },

  /** One grouped count for the current page. Does not load serials. */
  async groupExpectedLines(
    sessionIds: string[],
  ): Promise<MonthlySirExpectedLineGroup[]> {
    if (sessionIds.length === 0) return [];
    const rows = await prisma.stockCountLine.groupBy({
      by: ["sessionId", "status", "expectedInCount"],
      where: {
        sessionId: { in: sessionIds },
        // Uncounted in-transit and reserved units are not waiting to be counted
        // (`isInTransitLine`, `isUncountedReservedLine`).
        // The null branch keeps lines without a note, which SQL NOT would drop.
        OR: [
          { status: { not: "pending" } },
          { notes: null },
          { notes: { notIn: [IN_TRANSIT_STATUS, RESERVED_STATUS] } },
        ],
      },
      _count: { id: true },
    });
    return rows.map((row) => ({
      sessionId: row.sessionId,
      status: row.status,
      expectedInCount: row.expectedInCount,
      count: row._count.id,
    }));
  },

  /** AOR-scoped count for a single status (sidebar For approval badge). */
  countByStatus(
    tenantId: string,
    filters: {
      branchIds?: string[];
      status: MonthlySirRequestStatus;
    },
  ) {
    if (filters.branchIds && filters.branchIds.length === 0) {
      return Promise.resolve(0);
    }
    const where: Prisma.MonthlySirRequestWhereInput = {
      tenantId,
      status: filters.status,
      ...(filters.branchIds ? { branchId: { in: filters.branchIds } } : {}),
    };
    return prisma.monthlySirRequest.count({ where });
  },

  findById(tenantId: string, id: string) {
    return prisma.monthlySirRequest.findFirst({
      where: { id, tenantId },
      include: requestInclude,
    });
  },

  create(data: {
    tenantId: string;
    branchId: string;
    requestedById: string;
    purpose: string;
    status?: MonthlySirRequestStatus;
    reviewedById?: string;
    reviewedAt?: Date;
    reviewRemarks?: string;
    stockCountSessionId?: string;
    /** True for free/direct Start; false for request/approval extras. */
    usesFreeSlot?: boolean;
  }) {
    return prisma.monthlySirRequest.create({
      data: {
        tenantId: data.tenantId,
        branchId: data.branchId,
        requestedById: data.requestedById,
        purpose: data.purpose,
        status: data.status ?? "pending",
        reviewedById: data.reviewedById,
        reviewedAt: data.reviewedAt,
        reviewRemarks: data.reviewRemarks,
        stockCountSessionId: data.stockCountSessionId,
        usesFreeSlot: data.usesFreeSlot ?? false,
      },
      include: requestInclude,
    });
  },

  /**
   * Approved requests this account created at the branch in the window.
   * Pending and rejected rows do not use the monthly slot. `usesFreeSlot` is
   * not required, so a manager's direct start still counts.
   */
  countApprovedByRequester(
    tenantId: string,
    filters: {
      requestedById: string;
      branchId: string;
      createdAtFrom: Date;
      createdAtToExclusive: Date;
    },
  ) {
    return prisma.monthlySirRequest.count({
      where: {
        tenantId,
        requestedById: filters.requestedById,
        branchId: filters.branchId,
        status: "approved",
        createdAt: {
          gte: filters.createdAtFrom,
          lt: filters.createdAtToExclusive,
        },
      },
    });
  },

  /**
   * Count free/direct Starts (`usesFreeSlot`) by createdAt window.
   * Request+approval extras are excluded so they do not consume free slots.
   */
  countFreeSlotStartsByRequester(
    tenantId: string,
    filters: {
      requestedById: string;
      branchId: string;
      createdAtFrom: Date;
      createdAtToExclusive: Date;
    },
  ) {
    return prisma.monthlySirRequest.count({
      where: {
        tenantId,
        requestedById: filters.requestedById,
        branchId: filters.branchId,
        usesFreeSlot: true,
        createdAt: {
          gte: filters.createdAtFrom,
          lt: filters.createdAtToExclusive,
        },
      },
    });
  },

  claimForReview(tenantId: string, id: string, status: MonthlySirRequestStatus) {
    return prisma.monthlySirRequest.updateMany({
      where: { id, tenantId, status: "pending" },
      data: { status },
    });
  },

  finishApproval(
    tenantId: string,
    id: string,
    data: {
      stockCountSessionId: string;
      reviewedById: string;
      reviewRemarks?: string;
    },
  ) {
    return prisma.monthlySirRequest.update({
      where: { id, tenantId },
      data: {
        ...data,
        reviewedAt: new Date(),
      },
      include: requestInclude,
    });
  },

  finishRejection(
    tenantId: string,
    id: string,
    reviewedById: string,
    reviewRemarks?: string,
  ) {
    return prisma.monthlySirRequest.update({
      where: { id, tenantId },
      data: { reviewedById, reviewRemarks, reviewedAt: new Date() },
      include: requestInclude,
    });
  },

  releaseReviewClaim(tenantId: string, id: string) {
    return prisma.monthlySirRequest.updateMany({
      where: { id, tenantId, status: "approved", stockCountSessionId: null },
      data: { status: "pending" },
    });
  },

  markUploaded(tenantId: string, id: string, uploadedById: string) {
    return prisma.monthlySirRequest.update({
      where: { id, tenantId },
      data: { uploadedAt: new Date(), uploadedById },
    });
  },

  /**
   * Pending Monthly SIR requests and incomplete P-Count sessions for one branch
   * inside a period window (linked or standalone sessions).
   */
  async findOpenPcountsInPeriod(
    tenantId: string,
    filters: {
      branchId: string;
      periodStart: Date;
      periodEndExclusive: Date;
    },
  ): Promise<{
    pendingRequests: number;
    incompleteSessions: { sessionNo: string | null; status: string }[];
  }> {
    const window = {
      gte: filters.periodStart,
      lt: filters.periodEndExclusive,
    };
    const [openRequests, openSessions] = await Promise.all([
      prisma.monthlySirRequest.findMany({
        where: {
          tenantId,
          branchId: filters.branchId,
          createdAt: window,
          OR: [
            { status: "pending" },
            {
              status: "approved",
              OR: [
                { stockCountSessionId: null },
                {
                  stockCountSession: {
                    is: {
                      status: {
                        notIn: [...MONTHLY_SIR_OPEN_STAGE_EXCLUDED_SESSION_STATUSES],
                      },
                    },
                  },
                },
              ],
            },
          ],
        },
        select: {
          id: true,
          status: true,
          stockCountSession: { select: { id: true, sessionNo: true, status: true } },
        },
      }),
      prisma.stockCountSession.findMany({
        where: {
          tenantId,
          branchId: filters.branchId,
          createdAt: window,
          status: {
            notIn: [...MONTHLY_SIR_OPEN_STAGE_EXCLUDED_SESSION_STATUSES],
          },
        },
        select: { id: true, sessionNo: true, status: true },
      }),
    ]);

    let pendingRequests = 0;
    const sessionMap = new Map<string, { sessionNo: string | null; status: string }>();
    let unlinkedApproved = 0;

    for (const request of openRequests) {
      if (request.status === "pending") {
        pendingRequests += 1;
      } else if (request.stockCountSession) {
        sessionMap.set(request.stockCountSession.id, {
          sessionNo: request.stockCountSession.sessionNo,
          status: request.stockCountSession.status,
        });
      } else {
        unlinkedApproved += 1;
      }
    }

    for (const session of openSessions) {
      if (!sessionMap.has(session.id)) {
        sessionMap.set(session.id, {
          sessionNo: session.sessionNo,
          status: session.status,
        });
      }
    }

    const incompleteSessions = [...sessionMap.values()];
    for (let index = 0; index < unlinkedApproved; index += 1) {
      incompleteSessions.push({ sessionNo: null, status: "approved" });
    }

    return { pendingRequests, incompleteSessions };
  },
};
