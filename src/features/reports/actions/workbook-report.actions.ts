"use server";

import { branchService } from "@/features/branches/services/branch.service";
import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { INVENTORY_REPORT_ACCESS, SALES_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import {
  narrowBranchScope,
  resolveReportBranchScope,
  type UnassignedBranchRule,
} from "@/features/reports/lib/report-branch-scope";
import { reportPeriodLabel, reportPersonName } from "@/features/reports/lib/report-display";
import {
  parseReportDateRange,
  requireBoundedReportRange,
} from "@/features/reports/lib/workbook-report-math";
import { agingReportService } from "@/features/reports/services/aging-report.service";
import { diiReportService } from "@/features/reports/services/dii-report.service";
import { returnReportService } from "@/features/reports/services/return-report.service";
import { varianceReportService } from "@/features/reports/services/variance-report.service";
import { requireAnyPermission } from "@/lib/auth/permissions";
import type { AppSession } from "@/lib/auth/session";

function resolveReportBranchIds(session: AppSession, unassigned: UnassignedBranchRule = "NO_BRANCHES") {
  return resolveReportBranchScope(
    {
      tenantId: session.user.tenantId,
      userId: session.user.id,
      permissions: session.user.permissions ?? [],
    },
    unassigned,
  );
}

function stamp() {
  return manilaTodayIso();
}

export async function listDiiReportBrandsAction() {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  return diiReportService.listBrands(session.user.tenantId);
}

export async function exportDiiReportCsvAction(input?: { from?: string; to?: string; brandId?: string }) {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const bounded = requireBoundedReportRange(input?.from, input?.to);
  if (!bounded.ok) return { error: bounded.error };

  const branchIds = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const result = await diiReportService.generateCsv(session.user.tenantId, {
    branchIds,
    brandId: input?.brandId,
    range: bounded.range,
    days: bounded.days,
    generatedAt: new Date(),
  });
  if ("error" in result) return result;

  return {
    success: true as const,
    csv: result.csv,
    filename: `dii-report-${stamp()}.csv`,
  };
}

export async function exportAgingReportXlsxAction(input?: { from?: string; to?: string }) {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const parsed = parseReportDateRange(input?.from, input?.to);
  if (!parsed.ok) return { error: parsed.error };

  const branchIds = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const buffer = await agingReportService.generateWorkbook(session.user.tenantId, {
    branchIds,
    range: parsed.range,
    generatedAt: new Date(),
  });

  return {
    success: true as const,
    base64: buffer.toString("base64"),
    filename: `ageing-report-${stamp()}.xlsx`,
  };
}

export async function exportServiceReturnReportCsvAction(input?: { from?: string; to?: string }) {
  const session = await requireAnyPermission([...SALES_REPORT_ACCESS]);
  const parsed = parseReportDateRange(input?.from, input?.to);
  if (!parsed.ok) return { error: parsed.error };

  const branchIds = await resolveReportBranchIds(session);
  const csv = await returnReportService.generateCsv(session.user.tenantId, "service", {
    branchIds,
    range: parsed.range,
  });

  return {
    success: true as const,
    csv,
    filename: `service-returns-${stamp()}.csv`,
  };
}

export async function exportBranchReturnReportCsvAction(input?: { from?: string; to?: string }) {
  const session = await requireAnyPermission([...SALES_REPORT_ACCESS]);
  const parsed = parseReportDateRange(input?.from, input?.to);
  if (!parsed.ok) return { error: parsed.error };

  const branchIds = await resolveReportBranchIds(session);
  const csv = await returnReportService.generateCsv(session.user.tenantId, "branch", {
    branchIds,
    range: parsed.range,
  });

  return {
    success: true as const,
    csv,
    filename: `branch-returns-${stamp()}.csv`,
  };
}

export async function listVarianceReportBranchesAction() {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const scope = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const all = await branchService.listBranches(session.user.tenantId);
  const branches = scope === undefined ? all : all.filter((branch) => scope.includes(branch.id));
  return branches.map((branch) => ({
    id: branch.id,
    name: branch.name,
    dealerId: branch.dealer?.id ?? null,
    dealerName: branch.dealer?.name ?? null,
  }));
}

export async function exportVarianceReportXlsxAction(input?: {
  branchId?: string;
  dealerId?: string;
  from?: string;
  to?: string;
}) {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const parsed = parseReportDateRange(input?.from, input?.to);
  if (!parsed.ok) return { error: parsed.error };

  const scope = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const dealerId = input?.dealerId?.trim() || undefined;
  let dealerScope = scope;
  if (dealerId) {
    const all = await branchService.listBranches(session.user.tenantId);
    const ofDealer = all.filter((branch) => branch.dealer?.id === dealerId).map((branch) => branch.id);
    dealerScope = scope === undefined ? ofDealer : ofDealer.filter((id) => scope.includes(id));
  }

  const requestedId = input?.branchId?.trim() || undefined;
  const branchIds = narrowBranchScope(dealerScope, requestedId);
  if (branchIds === null) return { error: "Branch is outside your assigned area or the chosen dealer." };

  const result = await varianceReportService.generateVarianceWorkbook(
    session.user.tenantId,
    {
      branchIds,
      requestedBranch: Boolean(requestedId),
      range: parsed.range,
      narrowed: Boolean(dealerId || input?.from || input?.to),
    },
    { generatedBy: reportPersonName(session.user), generatedAt: new Date() },
  );
  if ("error" in result) return result;

  return {
    success: true as const,
    base64: result.buffer.toString("base64"),
    filename: `variance-discrepancy-${stamp()}.xlsx`,
  };
}

export async function exportConsolidatedDiscrepancyXlsxAction(input?: { from?: string; to?: string }) {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const parsed = parseReportDateRange(input?.from, input?.to);
  if (!parsed.ok) return { error: parsed.error };

  const branchIds = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const buffer = await varianceReportService.generateConsolidatedWorkbook(
    session.user.tenantId,
    {
      branchIds,
      range: parsed.range,
      periodLabel: reportPeriodLabel(input?.from, input?.to),
    },
    { generatedBy: reportPersonName(session.user), generatedAt: new Date() },
  );

  return {
    success: true as const,
    base64: buffer.toString("base64"),
    filename: `consolidated-discrepancy-${stamp()}.xlsx`,
  };
}
