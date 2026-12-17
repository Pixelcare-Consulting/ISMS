"use server";

import { branchService } from "@/features/branches/services/branch.service";
import { manilaDayWindow } from "@/features/orders/utils/manila-calendar";
import { exportInventoryReportSchema } from "@/features/reports/schemas/inventory-report.schema";
import { reportsService } from "@/features/reports/services/reports.service";
import { requirePermission } from "@/lib/auth/permissions";
import {
  dailyStockReportService,
  resolveDailyStockRange,
} from "@/features/reports/services/daily-stock-report.service";
import { inventoryReportService } from "@/features/reports/services/inventory-report.service";
import { processedOrdersReportService } from "@/features/reports/services/processed-orders-report.service";
import { transferReportService } from "@/features/reports/services/transfer-report.service";
import { salesReportService } from "@/features/reports/services/sales-report.service";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import {
  narrowBranchScope,
  narrowReportScope,
  REPORT_DEALER_BRANCH_SCOPE_ERROR,
  resolveReportBranchScope,
  type UnassignedBranchRule,
} from "@/features/reports/lib/report-branch-scope";
import type { AppSession } from "@/lib/auth/session";

/** Order-based reports: approvers/branch managers see all, others their AOR (none without one). */
function resolveReportBranchIds(session: AppSession, unassigned: UnassignedBranchRule = "NO_BRANCHES") {
  return resolveReportBranchScope(
    { tenantId: session.user.tenantId, userId: session.user.id, permissions: session.user.permissions ?? [] },
    unassigned,
  );
}

export async function listProcessedOrdersReportAction(input?: {
  from?: string;
  to?: string;
  q?: string;
}) {
  const session = await requirePermission("reports.view");
  const branchIds = await resolveReportBranchIds(session);
  return reportsService.listProcessedOrders(session.user.tenantId, {
    branchIds,
    from: input?.from ? new Date(input.from) : undefined,
    to: input?.to ? new Date(input.to) : undefined,
    q: input?.q?.trim() || undefined,
  });
}

export async function listDailyStockReportAction(input: { date: string }) {
  const session = await requirePermission("reports.view");
  const day = manilaDayWindow(input.date);
  if (!day) return [];
  const branchIds = await resolveReportBranchIds(session);
  return reportsService.listDailyStock(session.user.tenantId, { day, branchIds });
}

export async function listTransfersReportAction(input?: { from?: string; to?: string }) {
  const session = await requirePermission("reports.view");
  const branchIds = await resolveReportBranchIds(session);
  return reportsService.listTransfers(session.user.tenantId, {
    branchIds,
    from: input?.from ? new Date(input.from) : undefined,
    to: input?.to ? new Date(input.to) : undefined,
  });
}

export async function exportProcessedOrdersCsvAction(input: {
  processedFrom?: string;
  processedTo?: string;
}) {
  const session = await requirePermission("reports.view");
  const branchIds = await resolveReportBranchIds(session);

  const csv = await processedOrdersReportService.generateCsv(session.user.tenantId, {
    processedFrom: input.processedFrom ? new Date(input.processedFrom) : undefined,
    processedTo: input.processedTo
      ? new Date(`${input.processedTo}T23:59:59.999Z`)
      : undefined,
    branchIds,
  });

  return {
    success: true as const,
    csv,
    filename: `processed-orders-${new Date().toISOString().slice(0, 10)}.csv`,
  };
}

export async function exportDailyStockCsvAction(input: {
  date?: string;
  from?: string;
  to?: string;
  branchId?: string;
}) {
  const session = await requirePermission("reports.view");
  const fromIso = input.from?.trim() || input.date?.trim() || "";
  const range = resolveDailyStockRange(fromIso, input.to);
  if ("error" in range) return { error: range.error };
  const branchIds = narrowBranchScope(await resolveReportBranchIds(session), input.branchId?.trim() || undefined);
  if (branchIds === null) return { error: "Branch is outside your assigned area" };

  const csv = await dailyStockReportService.generateCsv(session.user.tenantId, {
    from: range.from,
    to: range.to,
    branchIds,
  });

  const filename =
    range.from.date === range.to.date
      ? `daily-stock-${range.from.date}.csv`
      : `daily-stock-${range.from.date}-to-${range.to.date}.csv`;

  return {
    success: true as const,
    csv,
    filename,
  };
}

export async function exportTransferReportCsvAction(input?: {
  from?: string;
  to?: string;
}) {
  const session = await requirePermission("reports.view");
  const branchIds = await resolveReportBranchIds(session);

  const csv = await transferReportService.generateCsv(session.user.tenantId, {
    from: input?.from ? new Date(input.from) : undefined,
    to: input?.to ? new Date(`${input.to}T23:59:59.999Z`) : undefined,
    branchIds,
  });

  return {
    success: true as const,
    csv,
    filename: `transfer-report-${new Date().toISOString().slice(0, 10)}.csv`,
  };
}

export async function exportSalesReportCsvAction(input?: {
  from?: string;
  to?: string;
  dealerId?: string;
  branchId?: string;
}) {
  const session = await requirePermission("reports.view");
  const branchIds = await narrowReportScope(session.user.tenantId, await resolveReportBranchIds(session), {
    dealerId: input?.dealerId,
    branchId: input?.branchId,
  });
  if (branchIds === null) return { error: REPORT_DEALER_BRANCH_SCOPE_ERROR };

  const csv = await salesReportService.generateCsv(session.user.tenantId, {
    from: input?.from ? new Date(input.from) : undefined,
    to: input?.to ? new Date(`${input.to}T23:59:59.999Z`) : undefined,
    branchIds,
  });

  return {
    success: true as const,
    csv,
    filename: `sales-report-${new Date().toISOString().slice(0, 10)}.csv`,
  };
}

export async function listInventoryReportBranchesAction() {
  const session = await requirePermission("reports.view");
  const scope = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const all = await branchService.listBranches(session.user.tenantId);
  const branches = scope === undefined ? all : all.filter((b) => scope.includes(b.id));
  return branches.map((b) => ({ id: b.id, name: b.name }));
}

export async function listInventoryReportStatusOptionsAction() {
  const session = await requirePermission("reports.view");
  const codes = await reasonStatusService.listActiveCodes(
    session.user.tenantId,
    "inventory_system",
  );
  return codes.map((c) => ({
    id: c.code,
    code: c.code,
    name: c.name,
  }));
}

/** Pull-outs report filter choices: the branches the report covers for this person, and pull-out reasons. */
/** Branches the viewer may filter a report by: their report scope, as id and name. */
async function listScopedBranchOptions(session: AppSession) {
  const [scope, branches] = await Promise.all([
    resolveReportBranchIds(session),
    branchService.listBranches(session.user.tenantId),
  ]);
  return branches
    .filter((branch) => scope === undefined || scope.includes(branch.id))
    .map((branch) => ({ id: branch.id, name: branch.name }));
}

/** Branch filter choices for Order summary and Daily stock. */
export async function listReportBranchOptionsAction() {
  const session = await requirePermission("reports.view");
  return listScopedBranchOptions(session);
}

/** Branch and dealer filters for Sales & Returns: the viewer's report branches, each with its dealer. */
export async function listSalesReportBranchOptionsAction() {
  const session = await requirePermission("reports.view");
  const [scope, branches] = await Promise.all([
    resolveReportBranchIds(session),
    branchService.listBranches(session.user.tenantId),
  ]);
  return branches
    .filter((branch) => scope === undefined || scope.includes(branch.id))
    .map((branch) => ({
      id: branch.id,
      name: branch.name,
      dealerId: branch.dealer?.id ?? null,
      dealerName: branch.dealer?.name ?? null,
    }));
}

export async function listPulloutReportFilterOptionsAction() {
  const session = await requirePermission("reports.view");
  const [branches, reasons] = await Promise.all([
    listScopedBranchOptions(session),
    reasonStatusService.listActiveCodes(session.user.tenantId, "pullout_reason"),
  ]);
  return {
    branches,
    reasons: reasons.map((reason) => ({ id: reason.id, code: reason.code, name: reason.name })),
  };
}

export async function exportInventoryReportXlsxAction(input?: unknown) {
  const session = await requirePermission("reports.view");
  const parsed = exportInventoryReportSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return { error: "Invalid export filters" as const };
  }

  const scope = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const branchIds = narrowBranchScope(scope, parsed.data.branchId?.trim());
  if (branchIds === null) {
    return { error: "Branch is outside your assigned area" as const };
  }

  // Omitted → STK only; empty array → all statuses.
  const statusCodes =
    parsed.data.statusCodes === undefined ? ["STK"] : parsed.data.statusCodes;

  const buffer = await inventoryReportService.generateWorkbook(
    session.user.tenantId,
    {
      from: parsed.data.from ? new Date(parsed.data.from) : undefined,
      to: parsed.data.to
        ? new Date(`${parsed.data.to}T23:59:59.999Z`)
        : undefined,
      branchIds,
      sku: parsed.data.sku?.trim() || undefined,
      statusCodes,
    },
  );

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    success: true as const,
    base64: buffer.toString("base64"),
    filename: `inventory-report-${stamp}.xlsx`,
  };
}
