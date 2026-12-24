import type { Prisma, StockCountSessionStatus } from "@prisma/client";
import type { PostableVarianceStatus } from "@/features/stock-audit/constants/stock-count-workflow";
import {
  resolvePagination,
  toPaginatedResult,
} from "@/lib/shared/pagination";
import { IN_TRANSIT_STATUS, isInTransitLine } from "@/features/stock-audit/lib/in-transit-line";
import type { RecountResult } from "@/features/stock-audit/lib/recount-result";
import { isUncountedReservedLine, RESERVED_STATUS } from "@/features/stock-audit/lib/reserved-line";
import { prisma } from "@/lib/database/client";

/** A recounted line with its new remark, ready to save when counting is completed. */
export type RecountedLineUpdate = RecountResult & {
  lineId: string;
  /** Status the unit has now. Undefined when it left the branch. */
  systemStatusCodeId?: string;
  /** Set when the line was reopened and not scanned again. */
  countedById?: string;
};

/** Uncounted lines that are not missing, by why. */
export type SetAsideLineIds = {
  inTransitIds: string[];
  reservedIds: string[];
  /** Sold or pulled out since the count opened. */
  excludedIds: string[];
};

const sessionListInclude = {
  branch: { select: { id: true, name: true, sapCode: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  _count: { select: { lines: true, variances: true } },
} satisfies Prisma.StockCountSessionInclude;

const sessionDetailInclude = {
  branch: { select: { id: true, name: true, sapCode: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  lines: {
    orderBy: { serialNumber: { serialNo: "asc" } },
    include: {
      serialNumber: { select: { id: true, serialNo: true } },
      model: {
        select: {
          id: true,
          skuCode: true,
          name: true,
          brand: { select: { name: true } },
        },
      },
      countedBy: { select: { name: true, email: true } },
      variance: true,
    },
  },
  variances: {
    orderBy: { createdAt: "asc" },
    include: {
      line: {
        include: {
          serialNumber: { select: { serialNo: true } },
          model: { select: { skuCode: true, name: true } },
        },
      },
      investigatedBy: { select: { name: true, email: true } },
      adjustmentRequestedBy: { select: { name: true, email: true } },
    },
  },
  monthlySirRequest: {
    select: {
      id: true,
      status: true,
      purpose: true,
      createdAt: true,
      uploadedAt: true,
    },
  },
} satisfies Prisma.StockCountSessionInclude;

function resolveClosedSessionOrderBy(
  sort?: { field?: string; dir?: "asc" | "desc" },
): Prisma.StockCountSessionOrderByWithRelationInput[] {
  const dir = sort?.dir ?? "desc";
  switch (sort?.field) {
    case "session":
      return [{ sessionNo: dir }];
    case "branch":
      return [{ branch: { name: dir } }];
    case "closed":
      return [{ closedAt: dir }];
    case "lines":
      return [{ lines: { _count: dir } }];
    case "variances":
      return [{ variances: { _count: dir } }];
    default:
      return [{ closedAt: "desc" }, { createdAt: "desc" }];
  }
}

function sessionScopeWhere(
  tenantId: string,
  branchIds: string[] | undefined,
): Prisma.StockCountSessionWhereInput {
  return {
    tenantId,
    ...(branchIds?.length ? { branchId: { in: branchIds } } : {}),
  };
}

export type StockCountListSort = "session" | "branch" | "status" | "createdBy";
export type StockCountListSortDir = "asc" | "desc";

function stockCountPrismaOrderBy(
  field: StockCountListSort,
  dir: StockCountListSortDir,
): Prisma.StockCountSessionOrderByWithRelationInput {
  switch (field) {
    case "session":
      return { sessionNo: dir };
    case "branch":
      return { branch: { name: dir } };
    case "status":
      return { status: dir };
    case "createdBy":
      return { createdBy: { name: dir } };
    default:
      return { createdAt: dir };
  }
}

export const stockAuditRepository = {
  listSessions(
    tenantId: string,
    branchIds: string[] | undefined,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: StockCountListSort; dir?: StockCountListSortDir },
    status?: StockCountSessionStatus,
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    const where = {
      ...sessionScopeWhere(tenantId, branchIds),
      ...(status ? { status } : {}),
    };
    const orderBy = sort?.field
      ? stockCountPrismaOrderBy(sort.field, sort.dir ?? "desc")
      : { createdAt: "desc" as const };

    return Promise.all([
      prisma.stockCountSession.findMany({
        where,
        include: sessionListInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.stockCountSession.count({ where }),
    ]).then(([items, total]) => toPaginatedResult(items, total, page, limit));
  },

  countAll(tenantId: string, branchIds: string[] | undefined) {
    return prisma.stockCountSession.count({
      where: sessionScopeWhere(tenantId, branchIds),
    });
  },

  countByStatus(tenantId: string, branchIds: string[] | undefined) {
    return prisma.stockCountSession.groupBy({
      by: ["status"],
      where: sessionScopeWhere(tenantId, branchIds),
      _count: { id: true },
    });
  },

  /** Branch of a session, without loading its lines. Null when it does not exist. */
  async findSessionBranchId(tenantId: string, sessionId: string): Promise<string | null> {
    const session = await prisma.stockCountSession.findFirst({
      where: { id: sessionId, tenantId },
      select: { branchId: true },
    });
    return session?.branchId ?? null;
  },

  findSessionById(tenantId: string, sessionId: string) {
    return prisma.stockCountSession.findFirst({
      where: { id: sessionId, tenantId },
      include: sessionDetailInclude,
    });
  },

  createSession(data: {
    tenantId: string;
    branchId: string;
    sessionNo: string;
    createdById: string;
  }) {
    return prisma.stockCountSession.create({
      data: {
        tenantId: data.tenantId,
        branchId: data.branchId,
        sessionNo: data.sessionNo,
        createdById: data.createdById,
        status: "draft",
      },
      include: sessionListInclude,
    });
  },

  updateSessionStatus(
    tenantId: string,
    sessionId: string,
    status: Prisma.StockCountSessionUpdateInput["status"],
    extra?: { closedAt?: Date },
  ) {
    return prisma.stockCountSession.update({
      where: { id: sessionId, tenantId },
      data: { status, ...extra },
    });
  },

  createLines(
    lines: Prisma.StockCountLineCreateManyInput[],
  ) {
    return prisma.stockCountLine.createMany({ data: lines });
  },

  findLine(sessionId: string, lineId: string) {
    return prisma.stockCountLine.findFirst({
      where: { id: lineId, sessionId },
      include: {
        serialNumber: { select: { id: true, serialNo: true } },
        variance: true,
      },
    });
  },

  findLineBySerial(sessionId: string, serialNumberId: string) {
    return prisma.stockCountLine.findFirst({
      where: { sessionId, serialNumberId },
      include: {
        serialNumber: { select: { id: true, serialNo: true } },
        variance: true,
      },
    });
  },

  markLineCounted(lineId: string, userId: string) {
    return prisma.stockCountLine.update({
      where: { id: lineId },
      data: {
        status: "counted",
        countedAt: new Date(),
        countedById: userId,
      },
    });
  },

  /**
   * Reopen a line for counting. A supplied P-Count status is stored.
   * countedStatusCode is never cleared here. `before` is what the line was before
   * its first recount, plus investigation notes from each recount.
   */
  clearLineCounted(
    lineId: string,
    countedStatusCode?: string,
    before?: { recountedFromRemark: string | null; recountedFromStatus: string | null },
  ) {
    const statusCode = countedStatusCode?.trim();
    return prisma.stockCountLine.update({
      where: { id: lineId },
      data: {
        status: "pending",
        countedAt: null,
        countedById: null,
        ...(statusCode ? { countedStatusCode: statusCode } : {}),
        ...before,
      },
    });
  },

  /** Remember that a serial was recounted, for the variance sheet's ACTION column. */
  addRecountedSerial(tenantId: string, sessionId: string, serialNo: string) {
    return prisma.stockCountSession.update({
      where: { id: sessionId, tenantId },
      data: { recountedSerialNos: { push: serialNo } },
    });
  },

  createLine(data: Prisma.StockCountLineUncheckedCreateInput) {
    return prisma.stockCountLine.create({ data });
  },

  createVariance(data: Prisma.StockVarianceUncheckedCreateInput) {
    return prisma.stockVariance.create({ data });
  },

  deleteVariance(tenantId: string, varianceId: string) {
    return prisma.stockVariance.delete({
      where: { id: varianceId, tenantId },
    });
  },

  async findStatusCode(id: string): Promise<string | null> {
    const row = await prisma.reasonStatusCode.findUnique({ where: { id }, select: { code: true } });
    return row?.code ?? null;
  },

  /** System status now, by line id. Lines whose unit left the branch are not in the map. */
  async findLiveLineStatuses(branchId: string, lineIds: string[]) {
    const live = new Map<string, { id: string; code: string }>();
    if (lineIds.length === 0) return live;
    const rows = await prisma.stockCountLine.findMany({
      where: { id: { in: lineIds }, branchInventory: { branchId } },
      select: { id: true, branchInventory: { select: { statusCode: { select: { id: true, code: true } } } } },
    });
    for (const row of rows) {
      if (row.branchInventory) live.set(row.id, row.branchInventory.statusCode);
    }
    return live;
  },

  /**
   * Mark pending expected lines as missing variances and counted unexpected
   * lines as surplus variances, then advance session status. In-transit and
   * reserved lines only get their DIT or RSV note, and excluded lines are removed. Recounted lines get a new remark, and a variance if they still differ.
   */
  completeCountingTx(
    tenantId: string,
    sessionId: string,
    missingLineIds: string[],
    surplusLineIds: string[],
    setAside: SetAsideLineIds,
    nextStatus: Prisma.StockCountSessionUpdateInput["status"],
    recountedLines: RecountedLineUpdate[] = [],
  ) {
    return prisma.$transaction(async (tx) => {
      for (const [ids, notes] of [
        [setAside.inTransitIds, IN_TRANSIT_STATUS],
        [setAside.reservedIds, RESERVED_STATUS],
      ] as const) {
        if (ids.length === 0) continue;
        await tx.stockCountLine.updateMany({
          where: { id: { in: ids }, sessionId },
          data: { notes },
        });
      }
      if (setAside.excludedIds.length > 0) {
        await tx.stockCountLine.deleteMany({
          where: { id: { in: setAside.excludedIds }, sessionId, status: "pending" },
        });
      }
      if (missingLineIds.length > 0) {
        // Tagged DIT or RSV by an earlier completion, and missing now: the tag no longer applies.
        await tx.stockCountLine.updateMany({
          where: {
            id: { in: missingLineIds },
            sessionId,
            notes: { in: [IN_TRANSIT_STATUS, RESERVED_STATUS] },
          },
          data: { notes: null },
        });
      }
      for (const line of recountedLines) {
        await tx.stockCountLine.update({
          where: { id: line.lineId },
          data: {
            status: line.variance ? "variance" : "counted",
            notes: line.remark,
            ...(line.systemStatusCodeId ? { systemStatusCodeId: line.systemStatusCodeId } : {}),
            ...(line.countedById ? { countedAt: new Date(), countedById: line.countedById } : {}),
          },
        });
        if (line.variance) {
          await tx.stockVariance.create({
            data: {
              tenantId,
              sessionId,
              lineId: line.lineId,
              varianceType: line.variance.type,
              status: "open",
              description: line.variance.description,
            },
          });
        }
      }
      for (const lineId of missingLineIds) {
        await tx.stockCountLine.update({
          where: { id: lineId },
          data: { status: "variance" },
        });
        await tx.stockVariance.create({
          data: {
            tenantId,
            sessionId,
            lineId,
            varianceType: "missing",
            status: "open",
            description: "Expected unit not scanned during physical count",
          },
        });
      }
      for (const lineId of surplusLineIds) {
        await tx.stockCountLine.update({
          where: { id: lineId },
          data: { status: "variance" },
        });
        await tx.stockVariance.create({
          data: {
            tenantId,
            sessionId,
            lineId,
            varianceType: "surplus",
            status: "open",
            description: "Unexpected serial found during physical count",
          },
        });
      }
      await tx.stockCountSession.update({
        where: { id: sessionId, tenantId },
        data: { status: nextStatus },
      });
    });
  },

  findVariancesForPosting(
    tenantId: string,
    sessionId: string,
    statuses: readonly PostableVarianceStatus[],
  ) {
    return prisma.stockVariance.findMany({
      where: {
        tenantId,
        sessionId,
        status: { in: [...statuses] },
      },
      include: {
        line: {
          include: {
            serialNumber: { select: { id: true, serialNo: true } },
            model: { select: { id: true, skuCode: true, name: true } },
            branchInventory: { select: { id: true, statusCodeId: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  },

  updateVariance(
    tenantId: string,
    varianceId: string,
    data: Prisma.StockVarianceUncheckedUpdateInput,
  ) {
    return prisma.stockVariance.update({
      where: { id: varianceId, tenantId },
      data,
    });
  },

  findVariance(tenantId: string, varianceId: string) {
    return prisma.stockVariance.findFirst({
      where: { id: varianceId, tenantId },
      include: { session: { select: { id: true, sessionNo: true, branchId: true } } },
    });
  },

  countPendingLines(sessionId: string) {
    return prisma.stockCountLine.count({
      where: { sessionId, status: "pending" },
    });
  },

  /**
   * Close session and write SerialNumberHistory (txnType: pcount) for counted serials.
   */
  closeSessionWithPcountHistory(
    tenantId: string,
    sessionId: string,
    userId: string,
    sessionNo: string,
    closedAt: Date,
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.stockCountSession.update({
        where: { id: sessionId, tenantId },
        data: { status: "closed", closedAt },
      });

      // Counted lines, plus expected units the count did not find, so a missing
      // unit's serial log still shows this session.
      const countedLines = await tx.stockCountLine.findMany({
        where: {
          sessionId,
          OR: [{ countedAt: { not: null } }, { expectedInCount: true }],
        },
        select: { serialNumberId: true, status: true, countedAt: true, notes: true },
      });

      if (countedLines.length === 0) return { historyCount: 0 };

      await tx.serialNumberHistory.createMany({
        data: countedLines.map((line) => ({
          tenantId,
          serialNumberId: line.serialNumberId,
          txnType: "pcount" as const,
          details: line.countedAt
            ? `P-Count session ${sessionNo}`
            : isInTransitLine(line)
              ? `P-Count session ${sessionNo}: in transit (${IN_TRANSIT_STATUS}), not counted`
              : isUncountedReservedLine(line)
                ? `P-Count session ${sessionNo}: reserved (${RESERVED_STATUS}), not counted`
                : `P-Count session ${sessionNo}: not found in the count`,
          status: isInTransitLine(line)
            ? IN_TRANSIT_STATUS
            : isUncountedReservedLine(line)
              ? RESERVED_STATUS
              : line.status,
          createdById: userId,
          createdAt: closedAt,
        })),
      });

      return { historyCount: countedLines.length };
    });
  },

  listClosedSessions(
    tenantId: string,
    filters: {
      /** `undefined` = all branches; `[]` = no access (empty result). */
      branchIds?: string[];
      branchId?: string;
      /** Only branches of this dealer. */
      dealerId?: string;
      from?: Date;
      to?: Date;
    },
    pagination?: { page?: number; limit?: number },
    sort?: { field?: string; dir?: "asc" | "desc" },
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    const orderBy = resolveClosedSessionOrderBy(sort);

    if (filters.branchIds && filters.branchIds.length === 0) {
      return Promise.resolve(toPaginatedResult([], 0, page, limit));
    }

    if (
      filters.branchId &&
      filters.branchIds &&
      !filters.branchIds.includes(filters.branchId)
    ) {
      return Promise.resolve(toPaginatedResult([], 0, page, limit));
    }

    const where: Prisma.StockCountSessionWhereInput = {
      tenantId,
      status: "closed",
      ...(filters.branchId
        ? { branchId: filters.branchId }
        : filters.branchIds
          ? { branchId: { in: filters.branchIds } }
          : {}),
      ...(filters.dealerId ? { branch: { dealerId: filters.dealerId } } : {}),
      ...(filters.from || filters.to
        ? {
            closedAt: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };

    return Promise.all([
      prisma.stockCountSession.findMany({
        where,
        include: {
          ...sessionListInclude,
          createdBy: {
            select: {
              id: true,
              name: true,
              email: true,
              userRoles: {
                where: { role: { tenantId, deletedAt: null } },
                select: { role: { select: { name: true } } },
              },
            },
          },
          lines: {
            select: { status: true, countedAt: true },
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.stockCountSession.count({ where }),
    ]).then(([items, total]) => {
      const mapped = items.map((session) => {
        const { lines, createdBy, ...rest } = session;
        const { userRoles, ...creator } = createdBy;
        const countedCount = lines.filter((l) => l.countedAt != null).length;
        return {
          ...rest,
          createdBy: creator,
          /** The creator's role names in this tenant, comma separated. Blank when none. */
          createdByRole: [...new Set(userRoles.map((membership) => membership.role.name.trim()))]
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b))
            .join(", "),
          countedCount,
          varianceCount: session._count.variances,
          lineCount: session._count.lines,
        };
      });
      return toPaginatedResult(mapped, total, page, limit);
    });
  },
};
