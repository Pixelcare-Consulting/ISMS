import type { StockCountSessionStatus } from "@prisma/client";

import { auditService } from "@/features/audit/services/audit.service";
import { aorService } from "@/features/aors/services/aor.service";
import { reasonStatusRepository } from "@/features/reason-status/repositories/reason-status.repository";
import { isPcountExcludedStatus } from "@/features/monthly-sir/constants/pcount-excluded-status";
import { pcountDisplayRemark } from "@/features/monthly-sir/constants/pcount-upload";
import { IN_TRANSIT_STATUS } from "@/features/stock-audit/lib/in-transit-line";
import { investigationNotesText, recountResult } from "@/features/stock-audit/lib/recount-result";
import { RESERVED_STATUS } from "@/features/stock-audit/lib/reserved-line";
import { stockAuditRepository } from "@/features/stock-audit/repositories/stock-audit.repository";
import type {
  StockCountListSort,
  StockCountListSortDir,
} from "@/features/stock-audit/repositories/stock-audit.repository";
import {
  POSTABLE_VARIANCE_STATUSES,
  STOCK_COUNT_SESSION_LABELS,
  VARIANCE_TYPES,
} from "@/features/stock-audit/constants/stock-count-workflow";
import { recountRequiresCountedStatus } from "@/features/stock-audit/lib/recount-status";
import {
  shouldRefreshExpectedLines,
  toStockCountSessionDetailDto,
  type StockCountSessionDetailDto,
} from "@/features/stock-audit/services/stock-count-session-detail";
import { prisma } from "@/lib/database/client";

function nextSessionNo() {
  return `CNT-${Date.now().toString(36).toUpperCase()}`;
}

export interface StockCountStatusKpi {
  code: string;
  name: string;
  count: number;
}

export interface StockCountKpis {
  totalSessions: number;
  statuses: StockCountStatusKpi[];
}

const SESSION_STATUS_ORDER = Object.keys(
  STOCK_COUNT_SESSION_LABELS,
) as StockCountSessionStatus[];

const REVIEW_STATUSES: StockCountSessionStatus[] = [
  "counting_complete",
  "variances_under_investigation",
  "pending_adjustment",
];

async function findInventorySystemCode(tenantId: string, raw: string) {
  const trimmed = raw.trim();
  const exact = await reasonStatusRepository.findCodeId(
    tenantId,
    "inventory_system",
    trimmed,
  );
  if (exact) return exact;
  const upper = trimmed.toUpperCase();
  if (upper === trimmed) return null;
  return reasonStatusRepository.findCodeId(tenantId, "inventory_system", upper);
}

/** Known P-Count code for a missing or mismatched line. Undefined when a status is not required. */
async function countedStatusForRecount(
  tenantId: string,
  line: {
    expectedInCount: boolean;
    status: string;
    countedStatusCode: string | null;
    variance: { varianceType: string } | null;
  },
  countedStatusCode: string | null | undefined,
): Promise<string | undefined> {
  const required = recountRequiresCountedStatus({
    expectedInCount: line.expectedInCount,
    status: line.status,
    countedStatusCode: line.countedStatusCode,
    varianceType: line.variance?.varianceType ?? null,
  });
  if (!required) return undefined;

  const raw = countedStatusCode?.trim() ?? "";
  if (!raw) {
    throw new Error("Choose an inventory status before recounting this serial.");
  }

  const known = await findInventorySystemCode(tenantId, raw);
  if (!known) {
    throw new Error("That inventory status is not recognized.");
  }
  return known.code;
}

export const stockAuditService = {
  async listForUser(
    tenantId: string,
    userId: string,
    isUnrestricted: boolean,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: StockCountListSort; dir?: StockCountListSortDir },
    /** Status KPI card filter. Unknown codes are ignored. */
    statusFilter?: string,
  ) {
    const branchIds = isUnrestricted
      ? undefined
      : await aorService.getBranchIdsForUser(tenantId, userId);
    const status = SESSION_STATUS_ORDER.find((code) => code === statusFilter);

    if (!isUnrestricted && (!branchIds || branchIds.length === 0)) {
      return stockAuditRepository.listSessions(tenantId, [], pagination, sort, status);
    }

    return stockAuditRepository.listSessions(tenantId, branchIds, pagination, sort, status);
  },

  async getKpis(
    tenantId: string,
    userId: string,
    isUnrestricted: boolean,
  ): Promise<StockCountKpis> {
    const emptyStatuses = SESSION_STATUS_ORDER.map((status) => ({
      code: status,
      name: STOCK_COUNT_SESSION_LABELS[status],
      count: 0,
    }));

    const branchIds = isUnrestricted
      ? undefined
      : await aorService.getBranchIdsForUser(tenantId, userId);

    if (!isUnrestricted && (!branchIds || branchIds.length === 0)) {
      return { totalSessions: 0, statuses: emptyStatuses };
    }

    const [statusGroups, totalSessions] = await Promise.all([
      stockAuditRepository.countByStatus(tenantId, branchIds),
      stockAuditRepository.countAll(tenantId, branchIds),
    ]);

    const countByStatus = new Map(
      statusGroups.map((g) => [g.status, g._count.id]),
    );

    return {
      totalSessions,
      statuses: SESSION_STATUS_ORDER.map((status) => ({
        code: status,
        name: STOCK_COUNT_SESSION_LABELS[status],
        count: countByStatus.get(status) ?? 0,
      })),
    };
  },

  async getSession(tenantId: string, sessionId: string) {
    return stockAuditRepository.findSessionById(tenantId, sessionId);
  },

  /**
   * Load a session for the detail page: backfill expected STK lines when an
   * in-progress Monthly SIR count was opened before stock existed, then return
   * a plain DTO safe to pass into the client panel.
   */
  async getSessionDetail(
    tenantId: string,
    sessionId: string,
  ): Promise<StockCountSessionDetailDto | null> {
    const session = await this.ensureExpectedLinesFromStk(tenantId, sessionId);
    if (!session) return null;
    return toStockCountSessionDetailDto(session);
  },

  /**
   * When counting is open but expected lines are empty, seed them from current
   * branch STK (e.g. approve ran before SAP→Stock replicate).
   */
  async ensureExpectedLinesFromStk(tenantId: string, sessionId: string) {
    const session = await stockAuditRepository.findSessionById(
      tenantId,
      sessionId,
    );
    if (!session || !shouldRefreshExpectedLines(session)) {
      return session;
    }

    const stkCode = await reasonStatusRepository.findCodeId(
      tenantId,
      "inventory_system",
      "STK",
    );
    if (!stkCode) return session;

    const existingSerialIds = new Set(
      session.lines.map((line) => line.serialNumber.id),
    );
    const inventory = await prisma.branchInventory.findMany({
      where: {
        tenantId,
        branchId: session.branchId,
        statusCodeId: stkCode.id,
      },
      select: {
        id: true,
        serialNumberId: true,
        statusCodeId: true,
        serialNumber: { select: { modelId: true } },
      },
    });

    const toAdd = inventory.filter(
      (item) => !existingSerialIds.has(item.serialNumberId),
    );
    if (toAdd.length === 0) return session;

    await stockAuditRepository.createLines(
      toAdd.map((item) => ({
        sessionId: session.id,
        branchInventoryId: item.id,
        serialNumberId: item.serialNumberId,
        modelId: item.serialNumber.modelId,
        systemStatusCodeId: item.statusCodeId,
        expectedInCount: true,
        status: "pending",
      })),
    );

    return stockAuditRepository.findSessionById(tenantId, sessionId);
  },

  /** Generate count list from branch STK inventory (B1 Inventory Counting — Open). */
  async createSession(input: {
    tenantId: string;
    userId: string;
    branchId: string;
  }) {
    const stkCode = await reasonStatusRepository.findCodeId(
      input.tenantId,
      "inventory_system",
      "STK",
    );
    if (!stkCode) {
      throw new Error("STK inventory status code is not configured");
    }

    const inventory = await prisma.branchInventory.findMany({
      where: {
        tenantId: input.tenantId,
        branchId: input.branchId,
        statusCodeId: stkCode.id,
      },
      select: {
        id: true,
        serialNumberId: true,
        statusCodeId: true,
        serialNumber: { select: { modelId: true } },
      },
    });

    const session = await stockAuditRepository.createSession({
      tenantId: input.tenantId,
      branchId: input.branchId,
      sessionNo: nextSessionNo(),
      createdById: input.userId,
    });

    if (inventory.length > 0) {
      await stockAuditRepository.createLines(
        inventory.map((item) => ({
          sessionId: session.id,
          branchInventoryId: item.id,
          serialNumberId: item.serialNumberId,
          modelId: item.serialNumber.modelId,
          systemStatusCodeId: item.statusCodeId,
          expectedInCount: true,
          status: "pending",
        })),
      );
    }

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.userId,
      action: "stock_count.session_created",
      entityType: "StockCountSession",
      entityId: session.id,
      metadata: {
        sessionNo: session.sessionNo,
        branchId: input.branchId,
        lineCount: inventory.length,
      },
    });

    return stockAuditRepository.findSessionById(input.tenantId, session.id);
  },

  async startCounting(tenantId: string, userId: string, sessionId: string) {
    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");
    if (session.status !== "draft") {
      throw new Error("Only draft sessions can be started");
    }

    await stockAuditRepository.updateSessionStatus(tenantId, sessionId, "in_progress");

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.started",
      entityType: "StockCountSession",
      entityId: sessionId,
      metadata: { sessionNo: session.sessionNo },
    });
  },

  /** Mark an expected line as counted (button or after SN match). */
  async recordCount(tenantId: string, userId: string, sessionId: string, lineId: string) {
    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");
    if (session.status !== "in_progress") {
      throw new Error("Session is not in counting mode");
    }

    const line = await stockAuditRepository.findLine(sessionId, lineId);
    if (!line) throw new Error("Count line not found");
    if (line.status !== "pending") {
      throw new Error("Line already counted");
    }

    await stockAuditRepository.markLineCounted(lineId, userId);

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.line_recorded",
      entityType: "StockCountLine",
      entityId: lineId,
      metadata: { sessionId, sessionNo: session.sessionNo },
    });
  },

  /**
   * Scan a serial number: match expected line, or add unexpected serial as surplus candidate.
   */
  async scanSerial(
    tenantId: string,
    userId: string,
    sessionId: string,
    serialNoRaw: string,
  ): Promise<{
    kind: "counted" | "surplus";
    lineId: string;
    serialNo: string;
    countedStatusCode: string | null;
  }> {
    const serialNo = serialNoRaw.trim();
    if (!serialNo) throw new Error("Serial number is required");

    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");
    if (session.status !== "in_progress") {
      throw new Error("Session is not in counting mode");
    }

    const serial = await prisma.serialNumber.findFirst({
      where: { tenantId, serialNo: { equals: serialNo, mode: "insensitive" } },
      select: { id: true, serialNo: true, modelId: true },
    });
    if (!serial) {
      throw new Error(`Serial ${serialNo} is not registered in the catalog`);
    }

    const existingLine = await stockAuditRepository.findLineBySerial(sessionId, serial.id);
    if (existingLine) {
      if (existingLine.status === "pending") {
        const updated = await stockAuditRepository.markLineCounted(existingLine.id, userId);
        await auditService.log({
          tenantId,
          userId,
          action: "stock_count.line_scanned",
          entityType: "StockCountLine",
          entityId: existingLine.id,
          metadata: { sessionId, sessionNo: session.sessionNo, serialNo: serial.serialNo },
        });
        return {
          kind: "counted",
          lineId: existingLine.id,
          serialNo: serial.serialNo,
          countedStatusCode: updated.countedStatusCode,
        };
      }
      throw new Error(`Serial ${serial.serialNo} is already recorded on this count`);
    }

    const stkCode = await reasonStatusRepository.findCodeId(tenantId, "inventory_system", "STK");
    if (!stkCode) throw new Error("STK inventory status code is not configured");

    const branchInv = await prisma.branchInventory.findFirst({
      where: {
        tenantId,
        branchId: session.branchId,
        serialNumberId: serial.id,
      },
      select: { id: true, statusCodeId: true, statusCode: { select: { code: true } } },
    });
    // Sold and pulled-out units are not listed in the count. Scanning one records it, but it
    // is still on this branch's books, so it is not a surplus variance.
    const excluded = isPcountExcludedStatus(branchInv?.statusCode.code);

    const line = await stockAuditRepository.createLine({
      sessionId,
      branchInventoryId: branchInv?.id ?? null,
      serialNumberId: serial.id,
      modelId: serial.modelId,
      systemStatusCodeId: branchInv?.statusCodeId ?? stkCode.id,
      expectedInCount: excluded,
      status: "counted",
      countedAt: new Date(),
      countedById: userId,
      notes: excluded ? null : "Unexpected serial scanned during count",
    });

    await auditService.log({
      tenantId,
      userId,
      action: excluded ? "stock_count.line_scanned" : "stock_count.surplus_scanned",
      entityType: "StockCountLine",
      entityId: line.id,
      metadata: { sessionId, sessionNo: session.sessionNo, serialNo: serial.serialNo },
    });

    return {
      kind: excluded ? "counted" : "surplus",
      lineId: line.id,
      serialNo: serial.serialNo,
      countedStatusCode: line.countedStatusCode,
    };
  },

  /** Clear Counted flag and reopen for recount (before posting). */
  async recountLine(
    tenantId: string,
    userId: string,
    sessionId: string,
    lineId: string,
    countedStatusCode?: string | null,
  ) {
    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");

    const allowed: StockCountSessionStatus[] = [
      "in_progress",
      ...REVIEW_STATUSES,
    ];
    if (!allowed.includes(session.status)) {
      throw new Error("Line cannot be recounted in the current session status");
    }

    const line = await stockAuditRepository.findLine(sessionId, lineId);
    if (!line) throw new Error("Count line not found");

    if (
      line.variance &&
      !["open", "investigating", "rejected"].includes(line.variance.status)
    ) {
      throw new Error("Posted or SAP-handed variances cannot be recounted here");
    }

    const statusToStore = await countedStatusForRecount(tenantId, line, countedStatusCode);
    const { serialNo } = line.serialNumber;
    // The variance is deleted below, so its investigation notes move to the line.
    const notes = investigationNotesText(line.variance?.investigationNotes);
    const withNotes = (remark: string | null) =>
      [remark, notes ? `(${notes})` : ""].filter(Boolean).join(" ") || null;
    const recountedBefore = Boolean(line.recountedFromRemark || line.recountedFromStatus);
    const before = recountedBefore
      ? notes
        ? {
            recountedFromRemark: withNotes(line.recountedFromRemark),
            recountedFromStatus: line.recountedFromStatus,
          }
        : undefined
      : {
            recountedFromRemark: withNotes(
              pcountDisplayRemark({
                expectedInCount: line.expectedInCount,
                lineStatus: line.status,
                varianceType: line.variance?.varianceType,
                notes: line.notes,
                countedStatusCode: line.countedStatusCode,
              }),
            ),
            // A mismatch names the status it was compared with at upload.
            recountedFromStatus:
              /^System ([A-Z0-9_]+);/.exec(line.variance?.description ?? "")?.[1] ??
              (await stockAuditRepository.findStatusCode(line.systemStatusCodeId)),
          };

    if (line.variance) {
      await stockAuditRepository.deleteVariance(tenantId, line.variance.id);
    }

    if (line.expectedInCount) {
      await stockAuditRepository.clearLineCounted(lineId, statusToStore, before);
    } else {
      // Unexpected surplus line — remove from session so it can be re-scanned
      await prisma.stockCountLine.delete({ where: { id: lineId } });
    }
    if (!session.recountedSerialNos.includes(serialNo)) {
      await stockAuditRepository.addRecountedSerial(tenantId, sessionId, serialNo);
    }

    if (session.status !== "in_progress") {
      await stockAuditRepository.updateSessionStatus(tenantId, sessionId, "in_progress");
    }

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.line_recount",
      entityType: "StockCountLine",
      entityId: lineId,
      metadata: { sessionId, sessionNo: session.sessionNo, serialNo },
    });
  },

  /**
   * Complete counting and generate missing + surplus variances. A unit in transit (DIT) or
   * reserved (RSV) that was not counted is tagged with that status instead of missing. One
   * sold or pulled out since the count opened leaves the count. A recounted unit with a
   * P-Count status is not missing: it is compared again with its system status now.
   */
  async completeCounting(tenantId: string, userId: string, sessionId: string) {
    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");
    if (session.status !== "in_progress") {
      throw new Error("Session is not in counting mode");
    }

    const recounted = session.lines.filter(
      (l) =>
        l.expectedInCount &&
        (l.status === "pending" || l.status === "counted") &&
        Boolean(l.countedStatusCode?.trim()) &&
        session.recountedSerialNos.includes(l.serialNumber.serialNo),
    );
    const recountedIds = new Set(recounted.map((l) => l.id));
    const uncountedLines = session.lines.filter(
      (l) => l.status === "pending" && l.expectedInCount && !recountedIds.has(l.id),
    );
    const liveStatuses = await stockAuditRepository.findLiveLineStatuses(
      session.branchId,
      [...recounted, ...uncountedLines].map((l) => l.id),
    );
    const recountedLines = recounted.map((l) => {
      const live = liveStatuses.get(l.id);
      return {
        lineId: l.id,
        systemStatusCodeId: live?.id,
        countedById: l.status === "pending" ? userId : undefined,
        ...recountResult(l.countedStatusCode ?? "", live?.code ?? null),
      };
    });

    const inTransitIds: string[] = [];
    const reservedIds: string[] = [];
    const excludedIds: string[] = [];
    const missingLines: typeof uncountedLines = [];
    for (const line of uncountedLines) {
      const code = liveStatuses.get(line.id)?.code;
      if (code === IN_TRANSIT_STATUS) inTransitIds.push(line.id);
      else if (code === RESERVED_STATUS) reservedIds.push(line.id);
      else if (isPcountExcludedStatus(code)) excludedIds.push(line.id);
      else missingLines.push(line);
    }
    const surplusLines = session.lines.filter(
      (l) => l.status === "counted" && !l.expectedInCount,
    );
    const varianceCount =
      missingLines.length +
      surplusLines.length +
      recountedLines.filter((l) => l.variance).length +
      session.variances.length;
    const nextStatus: StockCountSessionStatus =
      varianceCount > 0 ? "variances_under_investigation" : "counting_complete";

    await stockAuditRepository.completeCountingTx(
      tenantId,
      sessionId,
      missingLines.map((l) => l.id),
      surplusLines.map((l) => l.id),
      { inTransitIds, reservedIds, excludedIds },
      nextStatus,
      recountedLines,
    );

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.completed",
      entityType: "StockCountSession",
      entityId: sessionId,
      metadata: {
        sessionNo: session.sessionNo,
        missingCount: missingLines.length,
        surplusCount: surplusLines.length,
        inTransitCount: inTransitIds.length,
        reservedCount: reservedIds.length,
        excludedCount: excludedIds.length,
        recountedCount: recountedLines.length,
      },
    });
  },

  /** TL investigation notes. */
  async investigateVariance(
    tenantId: string,
    userId: string,
    varianceId: string,
    notes: string,
  ) {
    const variance = await stockAuditRepository.findVariance(tenantId, varianceId);
    if (!variance) throw new Error("Variance not found");
    if (!["open", "investigating"].includes(variance.status)) {
      throw new Error("Variance cannot be investigated in current status");
    }

    await stockAuditRepository.updateVariance(tenantId, varianceId, {
      status: "investigating",
      investigatedById: userId,
      investigatedAt: new Date(),
      investigationNotes: notes,
    });

    await stockAuditRepository.updateSessionStatus(
      tenantId,
      variance.sessionId,
      "variances_under_investigation",
    );

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.variance_investigated",
      entityType: "StockVariance",
      entityId: varianceId,
      metadata: { sessionId: variance.sessionId, notes },
    });
  },

  /** Reject a variance without SAP / stock effect. */
  async rejectVariance(
    tenantId: string,
    userId: string,
    varianceId: string,
    notes?: string,
  ) {
    const variance = await stockAuditRepository.findVariance(tenantId, varianceId);
    if (!variance) throw new Error("Variance not found");
    if (!["open", "investigating"].includes(variance.status)) {
      throw new Error("Only open or investigating variances can be rejected");
    }

    await stockAuditRepository.updateVariance(tenantId, varianceId, {
      status: "rejected",
      investigatedById: userId,
      investigatedAt: new Date(),
      investigationNotes: notes?.trim()
        ? notes.trim()
        : variance.investigationNotes ?? "Rejected without posting",
    });

    if (variance.lineId) {
      await prisma.stockCountLine.update({
        where: { id: variance.lineId },
        data: { status: "resolved" },
      });
    }

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.variance_rejected",
      entityType: "StockVariance",
      entityId: varianceId,
      metadata: { sessionId: variance.sessionId },
    });
  },

  /**
   * Session-level Post differences: close the posted variances and resolve their lines.
   *
   * A P-Count never changes inventory. Missing, surplus and status-mismatch results are
   * recorded on the session (variance report, serial history at close) for follow-up,
   * but every unit keeps its current inventory status and placement.
   */
  async postDifferences(tenantId: string, userId: string, sessionId: string) {
    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");

    if (
      ![
        "counting_complete",
        "variances_under_investigation",
        "pending_adjustment",
      ].includes(session.status)
    ) {
      throw new Error("Session is not ready to post differences");
    }

    const variances = await stockAuditRepository.findVariancesForPosting(
      tenantId,
      sessionId,
      POSTABLE_VARIANCE_STATUSES,
    );

    if (variances.length === 0) {
      // No differences left — mark ready to close
      await stockAuditRepository.updateSessionStatus(
        tenantId,
        sessionId,
        "counting_complete",
      );
      return {
        postedCount: 0,
        sapMode: "none" as const,
        sapDocRef: null as string | null,
        message: "No open differences to post",
      };
    }

    await stockAuditRepository.updateSessionStatus(tenantId, sessionId, "posting");

    const lineIds = variances
      .map((variance) => variance.line?.id)
      .filter((id): id is string => Boolean(id));
    const varianceIds = variances.map((v) => v.id);

    await prisma.$transaction([
      prisma.stockCountLine.updateMany({
        where: { id: { in: lineIds } },
        data: { status: "resolved" },
      }),
      prisma.stockVariance.updateMany({
        where: { id: { in: varianceIds }, tenantId },
        data: {
          status: "closed",
          adjustmentRequestedAt: new Date(),
          adjustmentRequestedById: userId,
        },
      }),
    ]);
    await stockAuditRepository.updateSessionStatus(
      tenantId,
      sessionId,
      "counting_complete",
    );

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.differences_posted",
      entityType: "StockCountSession",
      entityId: sessionId,
      metadata: {
        sessionNo: session.sessionNo,
        postedCount: variances.length,
        inventoryChanged: false,
      },
    });

    return {
      postedCount: variances.length,
      sapMode: "none" as const,
      sapDocRef: null as string | null,
      message: "Differences posted. Inventory statuses were not changed.",
    };
  },

  async closeSession(tenantId: string, userId: string, sessionId: string) {
    const session = await stockAuditRepository.findSessionById(tenantId, sessionId);
    if (!session) throw new Error("Count session not found");
    if (session.status === "closed") {
      throw new Error("Session is already closed");
    }

    const openVariances = session.variances.filter(
      (v) => !["closed", "rejected"].includes(v.status),
    );
    if (openVariances.length > 0) {
      throw new Error(
        "All variances must be closed or rejected before closing the session",
      );
    }

    const closedAt = new Date();
    const { historyCount } = await stockAuditRepository.closeSessionWithPcountHistory(
      tenantId,
      sessionId,
      userId,
      session.sessionNo,
      closedAt,
    );

    await auditService.log({
      tenantId,
      userId,
      action: "stock_count.session_closed",
      entityType: "StockCountSession",
      entityId: sessionId,
      metadata: {
        sessionNo: session.sessionNo,
        pcountHistoryCount: historyCount,
      },
    });
  },

  /** Closed sessions summary for /reports/pcount. */
  async listClosedForReport(
    tenantId: string,
    userId: string,
    isUnrestricted: boolean,
    filters?: {
      branchId?: string;
      dealerId?: string;
      from?: Date;
      to?: Date;
      page?: number;
      /** Page size; the Stimulsoft dataset asks for one large page. */
      limit?: number;
      sort?: string;
      sortDir?: "asc" | "desc";
    },
  ) {
    const branchIds = isUnrestricted
      ? undefined
      : await aorService.getBranchIdsForUser(tenantId, userId);
    const sort = { field: filters?.sort, dir: filters?.sortDir };

    if (!isUnrestricted && (!branchIds || branchIds.length === 0)) {
      return stockAuditRepository.listClosedSessions(
        tenantId,
        { branchIds: [] },
        { page: filters?.page, limit: filters?.limit },
        sort,
      );
    }

    return stockAuditRepository.listClosedSessions(
      tenantId,
      {
        branchIds,
        branchId: filters?.branchId,
        dealerId: filters?.dealerId,
        from: filters?.from,
        to: filters?.to,
      },
      { page: filters?.page, limit: filters?.limit },
      sort,
    );
  },
};
