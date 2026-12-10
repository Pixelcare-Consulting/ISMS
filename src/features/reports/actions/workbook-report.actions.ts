"use server";

import { branchService } from "@/features/branches/services/branch.service";
import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { INVENTORY_REPORT_ACCESS, SALES_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import {
  resolveReportBranchScope,
  type UnassignedBranchRule,
} from "@/features/reports/lib/report-branch-scope";
import { reportPeriodLabel, reportPersonName } from "@/features/reports/lib/report-display";
import {
  varianceDateInputs,
  varianceDealerOptions,
  varianceExportBranchIds,
} from "@/features/reports/lib/variance-report-filters";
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

export async function listVarianceReportDealersAction() {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const scope = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const branches = await branchService.listBranches(session.user.tenantId);
  return varianceDealerOptions(
    branches.map((branch) => ({
      id: branch.id,
      dealerId: branch.dealer?.id ?? null,
      dealerName: branch.dealer?.name ?? null,
    })),
    scope,
  );
}

export async function exportVarianceReportXlsxAction(input?: { from?: string; to?: string; dealerId?: string }) {
  const session = await requireAnyPermission([...INVENTORY_REPORT_ACCESS]);
  const dates = varianceDateInputs("CUSTOM", input?.from ?? "", input?.to ?? "");
  if ("error" in dates) return { error: dates.error };
  const parsed = parseReportDateRange(dates.from, dates.to);
  if (!parsed.ok) return { error: parsed.error };

  const scope = await resolveReportBranchIds(session, "ALL_BRANCHES");
  const branches = await branchService.listBranches(session.user.tenantId);
  const narrowed = varianceExportBranchIds(
    branches.map((branch) => ({
      id: branch.id,
      dealerId: branch.dealer?.id ?? null,
      dealerName: branch.dealer?.name ?? null,
    })),
    scope,
    input?.dealerId?.trim() || undefined,
  );
  if ("error" in narrowed) return narrowed;

  const result = await varianceReportService.generateVarianceWorkbook(
    session.user.tenantId,
    {
      branchIds: narrowed.branchIds,
      range: parsed.range,
      dealerLabel: narrowed.dealerLabel,
      periodLabel: reportPeriodLabel(dates.from, dates.to),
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
