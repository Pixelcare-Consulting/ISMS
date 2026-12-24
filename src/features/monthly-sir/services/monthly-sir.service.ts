import type { MonthlySirRequestStatus } from "@prisma/client";

import { aorService } from "@/features/aors/services/aor.service";
import { auditService } from "@/features/audit/services/audit.service";
import { DIRECT_UPLOAD_REVIEW_REMARKS } from "@/features/monthly-sir/constants/monthly-sir";
import { MONTHLY_SIR_APPROVE_EXTRA_SLUG } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import { PCOUNT_EXCLUDED_SYSTEM_STATUSES } from "@/features/monthly-sir/constants/pcount-excluded-status";
import {
  isPcountUploadStatus,
  normalizePcountUploadStatus,
  pcountMissingRemark,
  pcountRemarkForUploadedRow,
  uncataloguedSerialVarianceDescription,
  uploadedPcountStatusText,
} from "@/features/monthly-sir/constants/pcount-upload";
import {
  buildOpenPcountBlockerSummary,
  expectedLineTotalsBySession,
  manilaMonthBounds,
  monthlySirLineProgress,
  monthlySirWorkflowStage,
  resolveMonthlySirValidationPeriods,
  type MonthlySirLineProgress,
  type MonthlySirStageFilter,
  type MonthlySirSummary,
  type MonthlySirWorkflowStage,
  type OpenPcountBlockerSummary,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import {
  assertPcountUploadKindAllowed,
  pcountMonthWindows,
  resolvePcountAllowanceRole,
  resolvePcountUploadAllowance,
  type PcountUploadAllowance,
  type PcountUploadKind,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";
import {
  monthlySirRepository,
  type MonthlySirRequestRecord,
} from "@/features/monthly-sir/repositories/monthly-sir.repository";
import { monthlySirPolicyService } from "@/features/monthly-sir/services/monthly-sir-policy.service";
import {
  buildMonthlySirBlankTemplate,
  buildMonthlySirTemplate,
  buildMonthlySirVarianceWorkbook,
  parseMonthlySirUpload,
} from "@/features/monthly-sir/services/monthly-sir.workbook";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import { RESERVED_STATUS } from "@/features/stock-audit/lib/reserved-line";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import { prisma } from "@/lib/database/client";

async function assertBranchAccess(
  tenantId: string,
  userId: string,
  branchId: string,
  unrestricted: boolean,
) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!branch) throw new Error("Branch not found");
  if (unrestricted) return;
  const branchIds = await aorService.getBranchIdsForUser(tenantId, userId);
  if (!branchIds.includes(branchId)) {
    throw new Error("Branch is outside your area of responsibility");
  }
}

const EXTRA_COUNT_APPROVAL_REQUIRED =
  "Another count this month waits for Accounting. Approve extra monthly count is required.";

/**
 * Approved rows for this account at this branch in the Manila month.
 * Managers do not set `usesFreeSlot`, so the slot is status approved.
 */
async function loadApprovedCountForAllowance(input: {
  tenantId: string;
  userId: string;
  branchId: string;
  at?: Date;
}) {
  const windows = pcountMonthWindows(input.at);
  const approvedInMonth = await monthlySirRepository.countApprovedByRequester(
    input.tenantId,
    {
      requestedById: input.userId,
      branchId: input.branchId,
      createdAtFrom: windows.monthStart,
      createdAtToExclusive: windows.monthEndExclusive,
    },
  );
  return { windows, approvedInMonth };
}

async function assertExtraCountMayBeApproved(input: {
  tenantId: string;
  branchId: string;
  requestedById: string;
  createdAt: Date;
  permissions: readonly string[] | undefined;
}) {
  const { approvedInMonth } = await loadApprovedCountForAllowance({
    tenantId: input.tenantId,
    userId: input.requestedById,
    branchId: input.branchId,
    at: input.createdAt,
  });
  if (approvedInMonth < 1) return;
  if (input.permissions?.includes(MONTHLY_SIR_APPROVE_EXTRA_SLUG)) return;
  throw new Error(EXTRA_COUNT_APPROVAL_REQUIRED);
}

/** Scheduled follows the Manila upload days; Not Scheduled is the Team Leader button. */
function assertCallerMayUploadPcount(input: {
  kind: PcountUploadKind;
  permissions: string[] | undefined;
  unrestricted: boolean;
  at?: Date;
}) {
  const windows = pcountMonthWindows(input.at);
  assertPcountUploadKindAllowed({
    kind: input.kind,
    permissions: input.permissions,
    unrestricted: input.unrestricted,
    year: windows.year,
    month: windows.month,
    day: windows.day,
  });
}

async function listPcountStatusCodes(tenantId: string): Promise<string[]> {
  const codes = await reasonStatusService.listActiveCodes(
    tenantId,
    "inventory_system",
  );
  return codes.map((row) => row.code);
}

/**
 * Stock-count createSession stays Stock-only. Monthly SIR then adds every other
 * unit currently at the branch as an expected line. Sold and pulled-out units (SLD, OFS, PO,
 * FPO) are not part of the count. Inventory status is not changed.
 */
async function seedBranchUnitsForMonthlySir(input: {
  tenantId: string;
  sessionId: string;
  branchId: string;
}) {
  const [existingLines, inventory] = await Promise.all([
    prisma.stockCountLine.findMany({
      where: { sessionId: input.sessionId },
      select: { serialNumberId: true },
    }),
    prisma.branchInventory.findMany({
      where: {
        tenantId: input.tenantId,
        branchId: input.branchId,
        statusCode: { code: { notIn: [...PCOUNT_EXCLUDED_SYSTEM_STATUSES] } },
      },
      select: {
        id: true,
        serialNumberId: true,
        statusCodeId: true,
        serialNumber: { select: { modelId: true } },
      },
    }),
  ]);
  const existing = new Set(existingLines.map((line) => line.serialNumberId));
  const toAdd = inventory.filter((item) => !existing.has(item.serialNumberId));
  if (toAdd.length === 0) return;
  await prisma.stockCountLine.createMany({
    data: toAdd.map((item) => ({
      sessionId: input.sessionId,
      branchInventoryId: item.id,
      serialNumberId: item.serialNumberId,
      modelId: item.serialNumber.modelId,
      systemStatusCodeId: item.statusCodeId,
      expectedInCount: true,
      status: "pending",
    })),
  });
}

async function createLinkedCountSession(input: {
  tenantId: string;
  userId: string;
  branchId: string;
}) {
  const countSession = await stockAuditService.createSession({
    tenantId: input.tenantId,
    userId: input.userId,
    branchId: input.branchId,
  });
  if (!countSession?.id) {
    throw new Error("Count session could not be created");
  }
  await stockAuditService.startCounting(
    input.tenantId,
    input.userId,
    countSession.id,
  );
  await stockAuditService.ensureExpectedLinesFromStk(
    input.tenantId,
    countSession.id,
  );
  await seedBranchUnitsForMonthlySir({
    tenantId: input.tenantId,
    sessionId: countSession.id,
    branchId: input.branchId,
  });
  return countSession;
}

export interface MonthlySirListItem extends MonthlySirRequestRecord {
  workflowStage: MonthlySirWorkflowStage;
  expectedTotal: number;
  expectedCounted: number;
  /** Null when there is no session or the expected-line denominator is 0. */
  progress: MonthlySirLineProgress | null;
}

export interface MonthlySirListResult {
  items: MonthlySirListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: MonthlySirSummary;
}

async function attachListProgress(
  items: MonthlySirRequestRecord[],
): Promise<MonthlySirListItem[]> {
  const sessionIds = [
    ...new Set(
      items.flatMap((item) =>
        item.stockCountSession ? [item.stockCountSession.id] : [],
      ),
    ),
  ];
  const groups = await monthlySirRepository.groupExpectedLines(sessionIds);
  const totals = expectedLineTotalsBySession(groups);
  return items.map((item) => {
    const sessionId = item.stockCountSession?.id ?? null;
    const counts = sessionId
      ? totals.get(sessionId) ?? { expectedTotal: 0, expectedCounted: 0 }
      : { expectedTotal: 0, expectedCounted: 0 };
    return {
      ...item,
      workflowStage: monthlySirWorkflowStage({
        status: item.status,
        sessionStatus: item.stockCountSession?.status ?? null,
        uploadedAt: item.uploadedAt,
      }),
      expectedTotal: counts.expectedTotal,
      expectedCounted: counts.expectedCounted,
      progress: monthlySirLineProgress({
        hasSession: sessionId !== null,
        expectedTotal: counts.expectedTotal,
        expectedCounted: counts.expectedCounted,
      }),
    };
  });
}

export const monthlySirService = {
  async list(
    tenantId: string,
    userId: string,
    unrestricted: boolean,
    filters: {
      branchId?: string;
      status?: MonthlySirRequestStatus;
      month?: string;
      q?: string;
      stage?: MonthlySirStageFilter;
      page?: number;
      limit?: number;
    },
  ): Promise<MonthlySirListResult> {
    const branchIds = unrestricted
      ? undefined
      : await aorService.getBranchIdsForUser(tenantId, userId);
    const bounds = filters.month ? manilaMonthBounds(filters.month) : null;
    const scope = {
      branchIds,
      branchId: filters.branchId,
      monthStart: bounds?.start,
      monthEndExclusive: bounds?.endExclusive,
    };
    const [page, summary] = await Promise.all([
      monthlySirRepository.list(tenantId, {
        ...scope,
        status: filters.status,
        q: filters.q,
        stage: filters.stage,
        page: filters.page,
        limit: filters.limit,
      }),
      monthlySirRepository.summarize(tenantId, scope),
    ]);
    const items = await attachListProgress(page.items);
    return { ...page, items, summary };
  },

  /** Sidebar: For approval requests the reviewer can act on (AOR-scoped). */
  async countPendingForUser(
    tenantId: string,
    userId: string,
    unrestricted: boolean,
  ): Promise<number> {
    const branchIds = unrestricted
      ? undefined
      : await aorService.getBranchIdsForUser(tenantId, userId);
    return monthlySirRepository.countByStatus(tenantId, {
      branchIds,
      status: "pending",
    });
  },

  async getUploadAllowance(input: {
    tenantId: string;
    userId: string;
    branchId: string;
    permissions: string[] | undefined;
    unrestricted: boolean;
    at?: Date;
  }): Promise<PcountUploadAllowance> {
    await assertBranchAccess(
      input.tenantId,
      input.userId,
      input.branchId,
      input.unrestricted,
    );
    const role = resolvePcountAllowanceRole(input.permissions, {
      unrestricted: input.unrestricted,
      today: pcountMonthWindows(input.at),
    });
    const [counts, policy] = await Promise.all([
      loadApprovedCountForAllowance({
        tenantId: input.tenantId,
        userId: input.userId,
        branchId: input.branchId,
        at: input.at,
      }),
      monthlySirPolicyService.getPolicy(input.tenantId),
    ]);
    return resolvePcountUploadAllowance({
      role,
      manilaYear: counts.windows.year,
      manilaMonth: counts.windows.month,
      manilaDay: counts.windows.day,
      tlFreeStartsInMonth: counts.approvedInMonth,
      approvedInMonth: counts.approvedInMonth,
      tlMonthlyFreeSlots: policy.tlMonthlyFreeSlots,
    });
  },

  async getOpenPcountBlocker(input: {
    tenantId: string;
    userId: string;
    branchId: string;
    unrestricted: boolean;
    month?: string | null;
    at?: Date;
  }): Promise<OpenPcountBlockerSummary> {
    await assertBranchAccess(
      input.tenantId,
      input.userId,
      input.branchId,
      input.unrestricted,
    );
    const periods = resolveMonthlySirValidationPeriods(input.month, input.at);
    let lastSummary: OpenPcountBlockerSummary | null = null;
    for (const bounds of periods) {
      const open = await monthlySirRepository.findOpenPcountsInPeriod(
        input.tenantId,
        {
          branchId: input.branchId,
          periodStart: bounds.start,
          periodEndExclusive: bounds.endExclusive,
        },
      );
      const summary = buildOpenPcountBlockerSummary({
        periodKey: bounds.monthKey,
        pendingRequests: open.pendingRequests,
        incompleteSessions: open.incompleteSessions,
      });
      if (summary.blocked) return summary;
      lastSummary = summary;
    }
    return lastSummary!;
  },

  async createRequest(input: {
    tenantId: string;
    userId: string;
    branchId: string;
    purpose: string;
    unrestricted: boolean;
    permissions: string[] | undefined;
    mode?: "direct" | "request";
    month?: string;
  }) {
    const mode = input.mode ?? "request";
    if (mode === "direct") {
      return this.startDirectUpload(input);
    }

    await assertBranchAccess(
      input.tenantId,
      input.userId,
      input.branchId,
      input.unrestricted,
    );
    const blocker = await this.getOpenPcountBlocker({
      tenantId: input.tenantId,
      userId: input.userId,
      branchId: input.branchId,
      unrestricted: input.unrestricted,
      month: input.month,
    });
    if (blocker.blocked && blocker.message) {
      throw new Error(blocker.message);
    }
    const allowance = await this.getUploadAllowance({
      tenantId: input.tenantId,
      userId: input.userId,
      branchId: input.branchId,
      permissions: input.permissions,
      unrestricted: input.unrestricted,
    });
    if (allowance.canDirectUpload) {
      throw new Error(
        "You still have a free P-COUNT upload slot. Use Upload P-COUNT instead of requesting.",
      );
    }

    const request = await monthlySirRepository.create({
      tenantId: input.tenantId,
      branchId: input.branchId,
      requestedById: input.userId,
      purpose: input.purpose,
    });
    await auditService.log({
      tenantId: input.tenantId,
      userId: input.userId,
      action: "monthly_sir.requested",
      entityType: "MonthlySirRequest",
      entityId: request.id,
      metadata: { branchId: input.branchId, mode: "request" },
    });
    return request;
  },

  /**
   * Direct path for this account's first approved count at the branch this
   * Manila month: already approved, with a linked in-progress count session.
   * A later start is not direct. TL/PS free starts still set `usesFreeSlot`.
   */
  async startDirectUpload(input: {
    tenantId: string;
    userId: string;
    branchId: string;
    purpose: string;
    unrestricted: boolean;
    permissions: string[] | undefined;
    month?: string;
  }) {
    await assertBranchAccess(
      input.tenantId,
      input.userId,
      input.branchId,
      input.unrestricted,
    );
    const blocker = await this.getOpenPcountBlocker({
      tenantId: input.tenantId,
      userId: input.userId,
      branchId: input.branchId,
      unrestricted: input.unrestricted,
      month: input.month,
    });
    if (blocker.blocked && blocker.message) {
      throw new Error(blocker.message);
    }
    const allowance = await this.getUploadAllowance({
      tenantId: input.tenantId,
      userId: input.userId,
      branchId: input.branchId,
      permissions: input.permissions,
      unrestricted: input.unrestricted,
    });
    if (!allowance.canDirectUpload) {
      throw new Error(
        allowance.message ??
          "No free P-COUNT upload slot available. Submit a request instead.",
      );
    }

    const usesFreeSlot =
      allowance.role === "tl" || allowance.role === "ps";

    const countSession = await createLinkedCountSession({
      tenantId: input.tenantId,
      userId: input.userId,
      branchId: input.branchId,
    });
    const request = await monthlySirRepository.create({
      tenantId: input.tenantId,
      branchId: input.branchId,
      requestedById: input.userId,
      purpose: input.purpose,
      status: "approved",
      reviewedById: input.userId,
      reviewedAt: new Date(),
      reviewRemarks: DIRECT_UPLOAD_REVIEW_REMARKS,
      stockCountSessionId: countSession.id,
      usesFreeSlot,
    });
    if (!request.stockCountSessionId) {
      throw new Error("Count session was not linked to this request");
    }
    await auditService.log({
      tenantId: input.tenantId,
      userId: input.userId,
      action: "monthly_sir.direct_upload_started",
      entityType: "MonthlySirRequest",
      entityId: request.id,
      metadata: {
        branchId: input.branchId,
        stockCountSessionId: countSession.id,
        allowanceRole: allowance.role,
        usesFreeSlot,
      },
    });
    return request;
  },

  async review(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    decision: "approve" | "reject";
    remarks?: string;
    unrestricted: boolean;
    permissions?: readonly string[];
  }) {
    const request = await monthlySirRepository.findById(
      input.tenantId,
      input.requestId,
    );
    if (!request) throw new Error("Monthly SIR request not found");
    await assertBranchAccess(
      input.tenantId,
      input.userId,
      request.branchId,
      input.unrestricted,
    );

    if (input.decision === "approve") {
      await assertExtraCountMayBeApproved({
        tenantId: input.tenantId,
        branchId: request.branchId,
        requestedById: request.requestedById,
        createdAt: request.createdAt,
        permissions: input.permissions,
      });
    }

    const targetStatus = (input.decision === "approve"
      ? "approved"
      : "rejected") satisfies MonthlySirRequestStatus;
    const claim = await monthlySirRepository.claimForReview(
      input.tenantId,
      request.id,
      targetStatus,
    );
    if (claim.count !== 1) throw new Error("This request has already been reviewed");

    if (input.decision === "reject") {
      const rejected = await monthlySirRepository.finishRejection(
        input.tenantId,
        request.id,
        input.userId,
        input.remarks,
      );
      await auditService.log({
        tenantId: input.tenantId,
        userId: input.userId,
        action: "monthly_sir.rejected",
        entityType: "MonthlySirRequest",
        entityId: request.id,
        metadata: { remarks: input.remarks },
      });
      return rejected;
    }

    try {
      const countSession = await createLinkedCountSession({
        tenantId: input.tenantId,
        userId: input.userId,
        branchId: request.branchId,
      });
      const approved = await monthlySirRepository.finishApproval(
        input.tenantId,
        request.id,
        {
          stockCountSessionId: countSession.id,
          reviewedById: input.userId,
          reviewRemarks: input.remarks,
        },
      );
      if (!approved.stockCountSessionId) {
        throw new Error("Count session was not linked to this request");
      }
      await auditService.log({
        tenantId: input.tenantId,
        userId: input.userId,
        action: "monthly_sir.approved",
        entityType: "MonthlySirRequest",
        entityId: request.id,
        metadata: { stockCountSessionId: countSession.id },
      });
      return approved;
    } catch (error) {
      await monthlySirRepository.releaseReviewClaim(input.tenantId, request.id);
      throw error;
    }
  },

  async getApprovedRequest(
    tenantId: string,
    userId: string,
    requestId: string,
    unrestricted: boolean,
  ) {
    const request = await monthlySirRepository.findById(tenantId, requestId);
    if (!request) throw new Error("Monthly SIR request not found");
    await assertBranchAccess(
      tenantId,
      userId,
      request.branchId,
      unrestricted,
    );
    if (request.status !== "approved" || !request.stockCountSessionId) {
      throw new Error("This action is available only after approval");
    }
    return request;
  },

  async buildTemplate(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    unrestricted: boolean;
    generatedBy: string;
  }) {
    const request = await this.getApprovedRequest(
      input.tenantId,
      input.userId,
      input.requestId,
      input.unrestricted,
    );
    if (!request.uploadedAt) {
      return buildMonthlySirBlankTemplate({
        tenantId: input.tenantId,
        sessionId: request.stockCountSessionId!,
      });
    }
    return buildMonthlySirTemplate({
      tenantId: input.tenantId,
      sessionId: request.stockCountSessionId!,
      generatedBy: input.generatedBy,
      uploadedAt: request.uploadedAt,
      uploadedBy: request.uploadedBy?.name ?? request.uploadedBy?.email,
    });
  },

  async validateScans(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    unrestricted: boolean;
    serialNos: string[];
  }) {
    const request = await this.getApprovedRequest(
      input.tenantId,
      input.userId,
      input.requestId,
      input.unrestricted,
    );
    if (request.stockCountSession?.status !== "in_progress") {
      throw new Error("The linked count session is no longer accepting scans");
    }
    const serialNos = [...new Set(
      input.serialNos.map((serialNo) => serialNo.trim().toUpperCase()),
    )];
    const serials = await prisma.serialNumber.findMany({
      where: {
        tenantId: input.tenantId,
        deletedAt: null,
        OR: serialNos.map((serialNo) => ({
          serialNo: { equals: serialNo, mode: "insensitive" as const },
        })),
      },
      select: { serialNo: true },
    });
    const knownByKey = new Map(
      serials.map((serial) => [serial.serialNo.toUpperCase(), serial.serialNo]),
    );
    return {
      results: serialNos.map((serialNo) => ({
        serialNo: knownByKey.get(serialNo) ?? serialNo,
        valid: knownByKey.has(serialNo),
      })),
    };
  },

  async buildTemplateFromScans(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    unrestricted: boolean;
    generatedBy: string;
    serialNos: string[];
  }) {
    const request = await this.getApprovedRequest(
      input.tenantId,
      input.userId,
      input.requestId,
      input.unrestricted,
    );
    if (request.stockCountSession?.status !== "in_progress") {
      throw new Error("The linked count session is no longer accepting scans");
    }
    return buildMonthlySirTemplate({
      tenantId: input.tenantId,
      sessionId: request.stockCountSessionId!,
      generatedBy: input.generatedBy,
      scannedSerialNos: input.serialNos,
    });
  },

  async previewUpload(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    kind: PcountUploadKind;
    unrestricted: boolean;
    permissions: string[] | undefined;
    file: Buffer;
  }) {
    const request = await this.getApprovedRequest(
      input.tenantId,
      input.userId,
      input.requestId,
      input.unrestricted,
    );
    assertCallerMayUploadPcount(input);
    if (request.stockCountSession?.status !== "in_progress") {
      throw new Error("The linked count session is no longer accepting uploads");
    }
    const allowedCodes = await listPcountStatusCodes(input.tenantId);
    const rows = (await parseMonthlySirUpload(input.file)).map((row) => ({
      ...row,
      pcount: normalizePcountUploadStatus(row.pcount),
    }));
    const invalidStatuses = rows
      .filter((row) => !isPcountUploadStatus(row.pcount, allowedCodes))
      .map((row) => `${row.pcount} (row ${row.rowNumber})`);
    const counts = Object.entries(
      rows.reduce<Record<string, number>>((summary, row) => {
        summary[row.pcount] = (summary[row.pcount] ?? 0) + 1;
        return summary;
      }, {}),
    )
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => a.status.localeCompare(b.status));
    return { rowCount: rows.length, counts, invalidSerials: [], invalidStatuses };
  },

  async applyUpload(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    kind: PcountUploadKind;
    unrestricted: boolean;
    permissions: string[] | undefined;
    file: Buffer;
  }) {
    const request = await this.getApprovedRequest(
      input.tenantId,
      input.userId,
      input.requestId,
      input.unrestricted,
    );
    assertCallerMayUploadPcount(input);
    const sessionId = request.stockCountSessionId!;
    if (request.stockCountSession?.status !== "in_progress") {
      throw new Error("The linked count session is no longer accepting uploads");
    }
    const preview = await this.previewUpload(input);
    if (preview.invalidStatuses.length > 0) {
      throw new Error(`Invalid P-COUNT statuses: ${preview.invalidStatuses.join(", ")}`);
    }

    const rows = (await parseMonthlySirUpload(input.file)).map((row) => ({
      ...row,
      pcount: normalizePcountUploadStatus(row.pcount),
    }));
    await seedBranchUnitsForMonthlySir({
      tenantId: input.tenantId,
      sessionId,
      branchId: request.branchId,
    });
    const session = await prisma.stockCountSession.findFirst({
      where: { id: sessionId, tenantId: input.tenantId },
      include: {
        lines: {
          include: {
            serialNumber: { select: { serialNo: true } },
            branchInventory: {
              select: {
                branchId: true,
                statusCode: { select: { code: true } },
              },
            },
          },
        },
      },
    });
    if (!session) throw new Error("Linked count session not found");
    const lineBySerial = new Map(
      session.lines.map((line) => [line.serialNumber.serialNo.toUpperCase(), line]),
    );
    const catalog = rows.length
      ? await prisma.serialNumber.findMany({
          where: {
            tenantId: input.tenantId,
            OR: rows.map((row) => ({
              serialNo: { equals: row.serialNo, mode: "insensitive" as const },
            })),
          },
          select: { id: true, serialNo: true, modelId: true },
        })
      : [];
    const catalogBySerial = new Map(
      catalog.map((row) => [row.serialNo.toUpperCase(), row]),
    );
    const inventories = catalog.length
      ? await prisma.branchInventory.findMany({
          where: {
            tenantId: input.tenantId,
            branchId: session.branchId,
            serialNumberId: { in: catalog.map((row) => row.id) },
          },
          select: {
            id: true,
            branchId: true,
            serialNumberId: true,
            statusCodeId: true,
            statusCode: { select: { code: true } },
          },
        })
      : [];
    const inventoryBySerialId = new Map(
      inventories.map((row) => [row.serialNumberId, row]),
    );

    let matched = 0;
    let surplus = 0;
    let statusMismatch = 0;
    const uploadedLineIds = new Set<string>();
    for (const row of rows) {
      const key = row.serialNo.toUpperCase();
      const fileStatus = uploadedPcountStatusText(row.pcount);
      const existing = lineBySerial.get(key);
      const catalogSerial = catalogBySerial.get(key);
      const branchInventory = catalogSerial
        ? inventoryBySerialId.get(catalogSerial.id)
        : undefined;
      const atBranch = existing
        ? existing.branchInventory?.branchId === session.branchId
        : Boolean(branchInventory);
      const systemCode = atBranch
        ? existing?.branchInventory?.branchId === session.branchId
          ? existing.branchInventory.statusCode.code
          : branchInventory?.statusCode.code ?? null
        : null;
      const differsFromSystem = Boolean(
        atBranch && systemCode && systemCode.toUpperCase() !== fileStatus,
      );
      // A reserved unit stays RSV whatever the file says, so it is not a variance.
      const reserved = differsFromSystem && systemCode?.toUpperCase() === RESERVED_STATUS;
      const statusDiffers = differsFromSystem && !reserved;
      const remark = reserved
        ? RESERVED_STATUS
        : pcountRemarkForUploadedRow({
            pcount: fileStatus,
            atBranch,
            systemStatus: systemCode,
          });
      if (existing) {
        uploadedLineIds.add(existing.id);
        if (existing.status === "pending") {
          await stockAuditService.recordCount(
            input.tenantId,
            input.userId,
            sessionId,
            existing.id,
          );
        } else if (existing.status !== "counted") {
          throw new Error(`Serial ${row.serialNo} cannot be counted in its current state`);
        }
        await prisma.stockCountLine.update({
          where: { id: existing.id },
          data: { notes: remark, countedStatusCode: fileStatus },
        });
        matched += 1;
        if (statusDiffers) {
          await prisma.$transaction([
            prisma.stockCountLine.update({
              where: { id: existing.id },
              data: { status: "variance" },
            }),
            prisma.stockVariance.create({
              data: {
                tenantId: input.tenantId,
                sessionId,
                lineId: existing.id,
                varianceType: "status_mismatch",
                status: "open",
                description: `System ${systemCode}; P-COUNT ${fileStatus}`,
              },
            }),
          ]);
          statusMismatch += 1;
        }
        continue;
      }

      if (!catalogSerial) {
        await prisma.stockVariance.create({
          data: {
            tenantId: input.tenantId,
            sessionId,
            varianceType: "surplus",
            status: "open",
            description: uncataloguedSerialVarianceDescription(row.serialNo, fileStatus),
          },
        });
        surplus += 1;
        continue;
      }

      if (branchInventory) {
        const created = await prisma.stockCountLine.create({
          data: {
            sessionId,
            branchInventoryId: branchInventory.id,
            serialNumberId: catalogSerial.id,
            modelId: catalogSerial.modelId,
            systemStatusCodeId: branchInventory.statusCodeId,
            expectedInCount: true,
            status: statusDiffers ? "variance" : "counted",
            countedAt: new Date(),
            countedById: input.userId,
            countedStatusCode: fileStatus,
            notes: remark,
          },
        });
        uploadedLineIds.add(created.id);
        matched += 1;
        if (statusDiffers) {
          await prisma.stockVariance.create({
            data: {
              tenantId: input.tenantId,
              sessionId,
              lineId: created.id,
              varianceType: "status_mismatch",
              status: "open",
                description: `System ${systemCode}; P-COUNT ${fileStatus}`,
            },
          });
          statusMismatch += 1;
        }
        continue;
      }

      const scanned = await stockAuditService.scanSerial(
        input.tenantId,
        input.userId,
        sessionId,
        row.serialNo,
      );
      await prisma.stockCountLine.update({
        where: { id: scanned.lineId },
        data: { notes: remark, countedStatusCode: fileStatus },
      });
      surplus += 1;
    }

    // Units still at the branch and missing from the file. Notes name the live status.
    // completeCounting then marks those pending expected lines as missing variances, except
    // units in transit (DIT) or reserved (RSV), and drops units sold or pulled out since.
    for (const line of session.lines) {
      if (line.status !== "pending" || !line.expectedInCount) continue;
      if (uploadedLineIds.has(line.id)) continue;
      const atBranch = line.branchInventory?.branchId === session.branchId;
      const liveStatus = atBranch ? line.branchInventory?.statusCode.code : "";
      await prisma.stockCountLine.update({
        where: { id: line.id },
        data: {
          notes: pcountMissingRemark(liveStatus),
          // Not in this file, so a status kept from a recount no longer applies.
          ...(line.countedStatusCode ? { countedStatusCode: null } : {}),
        },
      });
    }

    // The button decides the report columns: Scheduled → P.COUNT/SIR, Not Scheduled → TL.
    await prisma.stockCountSession.update({
      where: { id: sessionId },
      data: { uploadKind: input.kind },
    });
    await monthlySirRepository.markUploaded(
      input.tenantId,
      request.id,
      input.userId,
    );
    await stockAuditService.completeCounting(
      input.tenantId,
      input.userId,
      sessionId,
    );
    await auditService.log({
      tenantId: input.tenantId,
      userId: input.userId,
      action: "monthly_sir.uploaded",
      entityType: "MonthlySirRequest",
      entityId: request.id,
      metadata: { rowCount: rows.length, matched, surplus, statusMismatch },
    });
    return { rowCount: rows.length, matched, surplus, statusMismatch };
  },

  async buildVariance(input: {
    tenantId: string;
    userId: string;
    requestId: string;
    unrestricted: boolean;
    generatedBy: string;
  }) {
    const request = await this.getApprovedRequest(
      input.tenantId,
      input.userId,
      input.requestId,
      input.unrestricted,
    );
    return buildMonthlySirVarianceWorkbook({
      tenantId: input.tenantId,
      sessionId: request.stockCountSessionId!,
      generatedBy: input.generatedBy,
    });
  },
};
