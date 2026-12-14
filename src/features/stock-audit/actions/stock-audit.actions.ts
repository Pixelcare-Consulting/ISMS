"use server";

import { parseKpiStatusParam } from "@/lib/kpi-cards/status-filter";
import {
  PCOUNT_REPORT_ACCESS,
  isPcountReportUnrestricted,
} from "@/features/stock-audit/constants/pcount-report-access";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseTablePageSize } from "@/components/data-table/table-page-size";
import {
  hasPermission,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "@/lib/auth/permissions";
import { aorService } from "@/features/aors/services/aor.service";
import { branchRepository } from "@/features/branches/repositories/branch.repository";
import { MONTHLY_SIR_RECOUNT_SLUG } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import { STOCK_COUNT_PERMISSION_MESSAGE } from "@/features/stock-audit/constants/stock-count-permissions";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import type {
  StockCountListSort,
  StockCountListSortDir,
} from "@/features/stock-audit/repositories/stock-audit.repository";

const STOCK_COUNT_SORT_FIELDS = new Set<StockCountListSort>([
  "session",
  "branch",
  "status",
  "createdBy",
]);

function parseStockCountSort(value?: string): StockCountListSort | undefined {
  if (value && STOCK_COUNT_SORT_FIELDS.has(value as StockCountListSort)) {
    return value as StockCountListSort;
  }
  return undefined;
}

function parseStockCountSortDir(value?: string): StockCountListSortDir | undefined {
  return value === "asc" || value === "desc" ? value : undefined;
}

/** Soft permission check for client-called manage actions — returns error instead of redirecting. */
async function requireStockCountManage() {
  const session = await requireAuth();
  if (!hasPermission(session.user.permissions, "inventory.manage")) {
    return { error: STOCK_COUNT_PERMISSION_MESSAGE as string, session: null };
  }
  return { error: null, session };
}

function revalidateStockCountPaths(sessionId?: string) {
  revalidatePath("/inventory/stock-count");
  revalidatePath("/reports/pcount");
  revalidatePath("/dashboard/pcount");
  revalidatePath("/inventory");
  if (sessionId) {
    revalidatePath(`/inventory/stock-count/${sessionId}`);
  }
}

export async function listBranchesForStockCountAction() {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  const unrestricted = isPcountReportUnrestricted(session.user.permissions);
  if (unrestricted) {
    const branches = await branchRepository.listByTenant(session.user.tenantId);
    return {
      branches: branches.map((b) => ({ id: b.id, name: b.name, sapCode: b.sapCode })),
    };
  }
  const branchIds = await aorService.getBranchIdsForUser(
    session.user.tenantId,
    session.user.id,
  );
  if (!branchIds.length) return { branches: [] };
  const branches = await branchRepository.listByTenant(session.user.tenantId);
  return {
    branches: branches
      .filter((b) => branchIds.includes(b.id))
      .map((b) => ({ id: b.id, name: b.name, sapCode: b.sapCode })),
  };
}

export async function listStockCountSessionsAction(input?: {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  /** Status KPI card filter (`?status=`). */
  status?: string;
}) {
  const session = await requirePermission("inventory.view");
  const unrestricted = isPcountReportUnrestricted(session.user.permissions);
  const limit = parseTablePageSize(input?.limit);
  return stockAuditService.listForUser(
    session.user.tenantId,
    session.user.id,
    unrestricted,
    { page: input?.page, limit },
    { field: parseStockCountSort(input?.sort), dir: parseStockCountSortDir(input?.sortDir) },
    parseKpiStatusParam(input?.status),
  );
}

export async function getStockCountKpisAction() {
  const session = await requirePermission("inventory.view");
  const unrestricted = isPcountReportUnrestricted(session.user.permissions);
  return stockAuditService.getKpis(
    session.user.tenantId,
    session.user.id,
    unrestricted,
  );
}

export async function getStockCountSessionAction(sessionId: string) {
  const session = await requirePermission("inventory.view");
  return stockAuditService.getSessionDetail(session.user.tenantId, sessionId);
}

const createSessionSchema = z.object({ branchId: z.string().min(1) });

export async function createStockCountSessionAction(input: unknown) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  const parsed = createSessionSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };

  try {
    const row = await stockAuditService.createSession({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      branchId: parsed.data.branchId,
    });
    revalidateStockCountPaths(row?.id);
    return { success: true as const, sessionId: row?.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to create count session" };
  }
}

export async function startStockCountAction(sessionId: string) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  try {
    await stockAuditService.startCounting(
      session.user.tenantId,
      session.user.id,
      sessionId,
    );
    revalidateStockCountPaths(sessionId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to start counting" };
  }
}

export async function recordStockCountLineAction(sessionId: string, lineId: string) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  try {
    await stockAuditService.recordCount(
      session.user.tenantId,
      session.user.id,
      sessionId,
      lineId,
    );
    revalidateStockCountPaths(sessionId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to record count" };
  }
}

const scanSerialSchema = z.object({
  sessionId: z.string().min(1),
  serialNo: z.string().min(1),
});

export async function scanStockCountSerialAction(input: unknown) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  const parsed = scanSerialSchema.safeParse(input);
  if (!parsed.success) return { error: "Serial number is required" };

  try {
    const result = await stockAuditService.scanSerial(
      session.user.tenantId,
      session.user.id,
      parsed.data.sessionId,
      parsed.data.serialNo,
    );
    revalidateStockCountPaths(parsed.data.sessionId);
    return { success: true as const, ...result };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to scan serial" };
  }
}

export async function recountStockCountLineAction(
  sessionId: string,
  lineId: string,
  countedStatusCode?: string,
) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };
  if (!hasPermission(session.user.permissions, MONTHLY_SIR_RECOUNT_SLUG)) {
    return {
      error: "You need the Recount permission to recount a variance on an open P-Count.",
    };
  }

  try {
    await stockAuditService.recountLine(
      session.user.tenantId,
      session.user.id,
      sessionId,
      lineId,
      countedStatusCode,
    );
    revalidateStockCountPaths(sessionId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to recount line" };
  }
}

export async function completeStockCountAction(sessionId: string) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  try {
    await stockAuditService.completeCounting(
      session.user.tenantId,
      session.user.id,
      sessionId,
    );
    revalidateStockCountPaths(sessionId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to complete counting" };
  }
}

const investigateSchema = z.object({ notes: z.string().min(1) });

export async function investigateStockVarianceAction(
  varianceId: string,
  input: unknown,
) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  const parsed = investigateSchema.safeParse(input);
  if (!parsed.success) return { error: "Investigation notes are required" };

  try {
    await stockAuditService.investigateVariance(
      session.user.tenantId,
      session.user.id,
      varianceId,
      parsed.data.notes,
    );
    revalidateStockCountPaths();
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to investigate variance" };
  }
}

const rejectSchema = z.object({ notes: z.string().optional() });

export async function rejectStockVarianceAction(varianceId: string, input?: unknown) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  const parsed = rejectSchema.safeParse(input ?? {});
  if (!parsed.success) return { error: "Invalid input" };

  try {
    await stockAuditService.rejectVariance(
      session.user.tenantId,
      session.user.id,
      varianceId,
      parsed.data.notes,
    );
    revalidateStockCountPaths();
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to reject variance" };
  }
}

/** @deprecated Prefer postStockCountDifferencesAction (session-level Post differences). */
export async function requestStockAdjustmentAction(varianceId: string) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  void varianceId;
  void session;
  return {
    error:
      "Per-variance SAP adjustment is retired. Use Post differences on the count session instead.",
  };
}

export async function postStockCountDifferencesAction(sessionId: string) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  try {
    const result = await stockAuditService.postDifferences(
      session.user.tenantId,
      session.user.id,
      sessionId,
    );
    revalidateStockCountPaths(sessionId);
    return { success: true as const, ...result };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to post differences" };
  }
}

export async function closeStockCountSessionAction(sessionId: string) {
  const { error, session } = await requireStockCountManage();
  if (error || !session) return { error: error ?? STOCK_COUNT_PERMISSION_MESSAGE };

  try {
    await stockAuditService.closeSession(
      session.user.tenantId,
      session.user.id,
      sessionId,
    );
    revalidateStockCountPaths(sessionId);
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to close session" };
  }
}

export async function listPcountReportAction(input?: {
  branchId?: string;
  dealerId?: string;
  from?: string;
  to?: string;
  page?: number;
  sort?: string;
  sortDir?: "asc" | "desc";
}) {
  const session = await requireAnyPermission([...PCOUNT_REPORT_ACCESS]);
  const unrestricted = isPcountReportUnrestricted(session.user.permissions);
  return stockAuditService.listClosedForReport(
    session.user.tenantId,
    session.user.id,
    unrestricted,
    {
      branchId: input?.branchId || undefined,
      dealerId: input?.dealerId || undefined,
      from: input?.from ? new Date(input.from) : undefined,
      to: input?.to ? new Date(`${input.to}T23:59:59.999Z`) : undefined,
      page: input?.page,
      sort: input?.sort,
      sortDir: input?.sortDir,
    },
  );
}

export async function listBranchesForPcountReportAction() {
  const session = await requireAnyPermission([...PCOUNT_REPORT_ACCESS]);
  const unrestricted = isPcountReportUnrestricted(session.user.permissions);
  if (unrestricted) {
    const branches = await branchRepository.listByTenant(session.user.tenantId);
    return branches.map((b) => ({ id: b.id, name: b.name }));
  }
  const branchIds = await aorService.getBranchIdsForUser(
    session.user.tenantId,
    session.user.id,
  );
  if (!branchIds.length) return [];
  const branches = await branchRepository.listByTenant(session.user.tenantId);
  return branches
    .filter((b) => branchIds.includes(b.id))
    .map((b) => ({ id: b.id, name: b.name }));
}
